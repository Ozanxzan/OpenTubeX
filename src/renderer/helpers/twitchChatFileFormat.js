// @ts-check
import { TWITCH_ID_PATTERN, isTwitchLogin } from '../../twitchUrls.js'
import { getTwitchReplayBadges } from '../views/ExternalMedia/twitchBadges.js'
import { getTwitchReplayEmotes } from '../views/ExternalMedia/twitchEmotes.js'

/**
 * Reads the saved chat of a Twitch VOD: the JSON files of TwitchDownloader
 * (https://github.com/lay295/TwitchDownloader), which
 * src/ytDlpPlugins/opentubex_twitch_chat.py also writes for the app's own
 * downloads. The messages are the same as those of an online replay.
 *
 * @typedef {'twitch' | 'badges' | 'bttv' | 'ffz' | '7tv'} ChatImageService
 * @typedef {object} ChatMessage
 * @property {string} id
 * @property {string} login
 * @property {string} name
 * @property {string} text
 * @property {string} color
 * @property {number} offset seconds from the start of the VOD
 * @property {import('../views/ExternalMedia/twitchEmotes.js').TwitchEmoteRange[]} emotes
 * @property {string[]} badges
 *
 * @typedef {object} ChatVideo
 * @property {string | null} id the VOD's, also for a chat of a part or clip of it
 * @property {string | null} title
 * @property {string | null} description
 * @property {string | null} category
 * @property {number | null} createdAt in ms since the epoch
 * @property {number | null} viewCount
 * @property {number} start the second of the VOD that the chat starts at, above 0 for a part of it
 * @property {number | null} end
 * @property {number | null} length the VOD's
 * @property {{ start_time: number, end_time: number, title: string }[]} chapters
 * @property {string | null} channelId
 * @property {string | null} channelLogin
 * @property {string | null} channelName
 *
 * @typedef {object} ChatImages
 * @property {ChatImageService[]} services whose images the file holds, so they needn't load
 * @property {[string, Blob][]} twitch the images of Twitch's emotes by ID
 * @property {{ name: string, image: Blob, zeroWidth: boolean, provider?: string }[]} thirdParty
 *   TwitchDownloader doesn't say whose emotes they are
 * @property {{ key: string, title: string, image: Blob }[]} badges
 *
 * @typedef {{ video: ChatVideo, messages: ChatMessage[], images: ChatImages }} ChatFile
 */

/** @type {ChatImageService[]} */
const SERVICES = ['twitch', 'badges', 'bttv', 'ffz', '7tv']
const GZIP_MAGIC = [0x1f, 0x8b]
// A whole chat holds hundreds of thousands of messages, far past the 16 MiB
// a single platform page may be, so it takes the bound a whole library
// backup may hold. Without it, a small chosen file could gzip-expand
// without limit into memory before anything checks it. The fetch in
// twitchChatFile.js reads at most this many bytes too, so a plain file
// past it never reaches this parser whole.
const MAX_CHAT_FILE_BYTES = 256 * 1024 * 1024
// The fields and lists a chat file names take the same bounds as the
// Twitch answers they stand in for: a title, a name, a chapter list. A
// chosen file must not hand the page a megabyte-long name to render, or
// tens of thousands of embedded images to turn into object URLs.
const MAX_TITLE_CHARS = 500
const MAX_DESCRIPTION_CHARS = 2000
const MAX_NAME_CHARS = 200
const MAX_MESSAGE_CHARS = 2000
const MAX_MESSAGE_FRAGMENTS = 500
const MAX_CHAPTERS = 500
const MAX_EMBEDDED_IMAGES = 10000
const MAX_IMAGE_DATA_CHARS = 8 * 1024 * 1024

/**
 * @param {unknown} value
 * @param {number} [maxChars]
 */
const text = (value, maxChars = MAX_TITLE_CHARS) => typeof value === 'string' && value.trim() !== ''
  ? value.slice(0, maxChars).replace(/[\uD800-\uDBFF]$/, '')
  : null
/** @param {unknown} value */
const number = value => typeof value === 'number' && Number.isFinite(value) ? value : null
/**
 * @param {unknown} value
 * @returns {any[]}
 */
const list = value => Array.isArray(value) ? value : []

/**
 * @param {ArrayBuffer} buffer the file, which TwitchDownloader can compress
 * @returns {Promise<ChatFile>}
 * @throws when it isn't the chat of a Twitch VOD
 */
export async function parseTwitchChatFile(buffer) {
  const bytes = new Uint8Array(buffer)
  const compressed = bytes[0] === GZIP_MAGIC[0] && bytes[1] === GZIP_MAGIC[1]
  // A plain file is refused at the same bound the gzip expansion stops
  // at, before decoding makes a second copy of it. A compressed file
  // larger than the bound can only expand past it or hold padding, and
  // the fetch that read it already stopped at the bound.
  if (bytes.byteLength > MAX_CHAT_FILE_BYTES) throw new Error('The chat file is too large')
  const json = compressed
    ? await decompressChatFile(bytes)
    : new TextDecoder().decode(bytes)
  const root = JSON.parse(json)
  if (!root || typeof root !== 'object' || !Array.isArray(root.comments)) throw new Error('Not a Twitch chat')
  const messages = root.comments.flatMap(parseComment).sort((a, b) => a.offset - b.offset)
  return { video: parseVideo(root), messages, images: parseImages(root.embeddedData ?? root.emotes) }
}

/**
 * @param {Uint8Array<ArrayBuffer>} bytes the gzip file
 * @returns {Promise<string>} its JSON, refused past {@link MAX_CHAT_FILE_BYTES}
 */
async function decompressChatFile(bytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const decoder = new TextDecoder()
  const parts = []
  let total = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      total += value.byteLength
      // Stop as soon as the chat passes the bound, instead of holding the
      // whole expansion and refusing it afterwards.
      if (total > MAX_CHAT_FILE_BYTES) throw new Error('The chat file is too large')
      parts.push(decoder.decode(value, { stream: true }))
    }
  } catch (error) {
    await reader.cancel().catch(() => {})
    throw error
  } finally {
    reader.releaseLock()
  }
  parts.push(decoder.decode())
  return parts.join('')
}

/**
 * @param {any} comment
 * @returns {ChatMessage[]} empty for an invalid one
 */
function parseComment(comment) {
  const id = text(comment?._id, 128)
  const offset = number(comment?.content_offset_seconds)
  // An ID longer than any Twitch issues is not one, and a truncated one
  // could collide with another message's
  if (id === null || id.length !== comment._id.length || offset === null) return []
  const message = comment.message ?? {}
  // Reading stops at the message bound, so the rest of a huge fragment
  // list is never walked and no fragment's text is copied whole. Twitch
  // messages hold at most 500 characters, far inside the bound.
  const fragments = []
  let textLength = 0
  for (const fragment of list(message.fragments)) {
    if (fragments.length >= MAX_MESSAGE_FRAGMENTS || textLength >= MAX_MESSAGE_CHARS) break
    const fragmentText = typeof fragment?.text === 'string'
      ? fragment.text.slice(0, MAX_MESSAGE_CHARS - textLength).replace(/[\uD800-\uDBFF]$/, '')
      : ''
    textLength += fragmentText.length
    fragments.push({
      text: fragmentText,
      emote: fragment?.emoticon ? { emoteID: String(fragment.emoticon.emoticon_id ?? '') } : null
    })
  }
  const color = message.user_color
  const login = isTwitchLogin(comment.commenter?.name) ? comment.commenter.name.toLowerCase() : ''
  return [{
    id,
    login,
    name: text(comment.commenter?.display_name, MAX_NAME_CHARS) ?? text(comment.commenter?.name, MAX_NAME_CHARS) ?? '',
    text: fragments.length > 0
      ? fragments.map(fragment => fragment.text).join('')
      : typeof message.body === 'string' ? message.body.slice(0, MAX_MESSAGE_CHARS).replace(/[\uD800-\uDBFF]$/, '') : '',
    color: typeof color === 'string' && /^#[\da-f]{6}$/i.test(color) ? color : '',
    offset,
    emotes: getTwitchReplayEmotes(fragments),
    badges: getTwitchReplayBadges(list(message.user_badges))
  }]
}

/**
 * @param {any} root
 * @returns {ChatVideo}
 */
function parseVideo({ video, streamer, comments }) {
  // Older versions only name the video and channel in each message
  const id = String(video?.id ?? comments[0]?.content_id ?? '')
  const channelId = String(streamer?.id || comments[0]?.channel_id || '')
  const login = streamer?.login ?? (isTwitchLogin(streamer?.name) ? streamer.name : null)
  const createdAt = Date.parse(video?.created_at ?? '')
  const start = Math.max(0, number(video?.start) ?? 0)
  const end = number(video?.end)
  const length = number(video?.length)
  return {
    id: TWITCH_ID_PATTERN.test(id) ? id : null,
    title: text(video?.title),
    description: text(video?.description, MAX_DESCRIPTION_CHARS),
    category: text(video?.game, MAX_NAME_CHARS),
    // Missing dates are saved as the year 1
    createdAt: createdAt > 0 ? createdAt : null,
    viewCount: number(video?.viewCount) || null,
    start,
    end: end !== null && end > start ? end : null,
    length: length !== null && length > 0 ? length : null,
    chapters: list(video?.chapters).slice(0, MAX_CHAPTERS).flatMap(chapter => {
      const from = number(chapter?.startMilliseconds)
      const duration = number(chapter?.lengthMilliseconds)
      const title = text(chapter?.gameDisplayName, MAX_NAME_CHARS) ?? text(chapter?.description, MAX_NAME_CHARS)
      return from === null || !duration || title === null ? [] : [{ start_time: from / 1000, end_time: (from + duration) / 1000, title }]
    }),
    channelId: TWITCH_ID_PATTERN.test(channelId) ? channelId : null,
    channelLogin: isTwitchLogin(login) ? login.toLowerCase() : null,
    channelName: text(streamer?.name, MAX_NAME_CHARS)
  }
}

/**
 * @param {unknown} data as Base64
 * @returns {Blob | null}
 */
function parseImage(data) {
  // An emote or badge image is far below this; past it the decode would
  // copy a large share of the whole file for one image
  if (typeof data !== 'string' || data === '' || data.length > MAX_IMAGE_DATA_CHARS) return null
  try {
    const decoded = atob(data)
    const bytes = new Uint8Array(decoded.length)
    for (let index = 0; index < decoded.length; index++) bytes[index] = decoded.charCodeAt(index)
    // Without a type, <img> reads it from the image and takes no SVG
    return new Blob([bytes])
  } catch {
    return null
  }
}

/**
 * @param {any} embedded
 * @returns {ChatImages}
 */
function parseImages(embedded) {
  // Each list stops at the bound instead of decoding every image a file
  // names: each kept one becomes an object URL in the page. The emotes
  // and badges a chat used are far fewer.
  /** @type {ChatImages['twitch']} */
  const twitch = []
  for (const emote of list(embedded?.firstParty)) {
    if (twitch.length >= MAX_EMBEDDED_IMAGES) break
    const id = String(emote?.id ?? '')
    const image = /^[\w-]{1,64}$/.test(id) ? parseImage(emote?.data) : null
    if (image) twitch.push([id, image])
  }
  /** @type {ChatImages['thirdParty']} */
  const thirdParty = []
  for (const emote of list(embedded?.thirdParty)) {
    if (thirdParty.length >= MAX_EMBEDDED_IMAGES) break
    const name = text(emote?.name, MAX_NAME_CHARS)
    const image = name === null ? null : parseImage(emote?.data)
    if (image && name !== null) {
      thirdParty.push({ name, image, zeroWidth: emote.isZeroWidth === true, ...(SERVICES.includes(emote.service) ? { provider: emote.service } : {}) })
    }
  }
  /** @type {ChatImages['badges']} */
  const badges = []
  for (const badge of list(embedded?.twitchBadges)) {
    if (badges.length >= MAX_EMBEDDED_IMAGES) break
    // Walked by key, not Object.entries, so reading stops at the bound
    // instead of listing every version first
    for (const version in badge?.versions ?? {}) {
      if (badges.length >= MAX_EMBEDDED_IMAGES) break
      const data = badge.versions[version]
      // Older versions save the image itself
      const image = parseImage(typeof data === 'string' ? data : data?.bytes)
      const [key] = getTwitchReplayBadges([{ setID: badge.name, version }])
      if (image && key) badges.push({ key, title: text(data?.title, MAX_NAME_CHARS) ?? text(badge.name, MAX_NAME_CHARS) ?? key, image })
    }
  }
  /** @type {ChatImageService[]} */
  const services = Array.isArray(embedded?.services)
    ? SERVICES.filter(service => embedded.services.includes(service))
    // TwitchDownloader saves the images of all of them or of none
    : [
        ...(twitch.length > 0 ? [SERVICES[0]] : []),
        ...(badges.length > 0 ? [SERVICES[1]] : []),
        ...(thirdParty.length > 0 ? SERVICES.slice(2) : [])
      ]
  return { services, twitch, thirdParty, badges }
}

/** How many messages a page of the replay has */
export const CHAT_PAGE_MESSAGES = 100
/** How many earlier messages show right away where playback starts or continues, like on Twitch */
const EARLIER_MESSAGES = 30

/**
 * A page of the replay.
 * @param {ChatMessage[]} messages
 * @param {number | { index: number }} position the second it starts at, or where the page before it ended
 * @returns {{ messages: ChatMessage[], next: { index: number } | null }}
 */
export function getChatPage(messages, position) {
  let index
  if (typeof position === 'number') {
    let low = 0
    let high = messages.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (messages[middle].offset < position) low = middle + 1
      else high = middle
    }
    index = Math.max(0, low - EARLIER_MESSAGES)
  } else {
    index = position.index
  }
  const end = index + CHAT_PAGE_MESSAGES
  return { messages: messages.slice(index, end), next: end < messages.length ? { index: end } : null }
}
