// @ts-check
import { loadChannelWithPage } from './channelWithPage.js'
import { boundedText, count, dateTimestamp, emptyPage, httpsUrl, MAX_CHANNEL_DESCRIPTION_LENGTH, MAX_DISPLAY_NAME_LENGTH, MAX_HTTPS_URL_LENGTH, MAX_TITLE_LENGTH, siteUrl } from './normalize.js'
import { MAX_PLATFORM_RESPONSE_BYTES, platformFetch, readLimitedText } from './request.js'
import { getPlatformMetadata } from './routes.js'

/**
 * @typedef {import('./types.js').Platform} Platform
 * @typedef {import('./types.js').PlatformFetch} PlatformFetch
 * @typedef {import('./types.js').PlatformChannel} PlatformChannel
 * @typedef {import('./types.js').PlatformItem} PlatformItem
 * @typedef {import('./types.js').PlatformPlaylist} PlatformPlaylist
 * @typedef {import('./types.js').PlatformPage} PlatformPage
 * @typedef {import('./types.js').PlatformResult} PlatformResult
 * @typedef {import('./types.js').PlatformChannelTab} PlatformChannelTab
 * @typedef {import('./types.js').PlatformSearchType} PlatformSearchType
 */

const PLATFORM = 'soundcloud'
const WEB_URL = 'https://soundcloud.com'
const API_ORIGIN = 'https://api-v2.soundcloud.com'
const PAGE_SIZE = 20
/** Requests for one page of a list at most, when pages come back empty */
const MAX_REQUESTS_PER_PAGE = 4
/** Tracks per playlist page, also the most that /tracks?ids= answers at once */
const PLAYLIST_PAGE_SIZE = 50

const ID_PATTERN = /^\d{1,20}$/
const PERMALINK_PATTERN = /^[\w-]{1,100}$/
const PLAYLIST_PATH_PATTERN = /^[\w-]{1,100}\/sets\/[\w-]{1,255}$/
const OFFSET_PATTERN = /^\d{1,6}$/
const SCRIPT_SRC = 'src="https://a-v2.sndcdn.com/assets/'
const CLIENT_ID_PATTERN = /client_id\s*:\s*"([0-9a-zA-Z]{32})"/
const HOSTS = ['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com']
/** First path segments of SoundCloud pages that aren't users */
const RESERVED_PATHS = new Set([
  'apps', 'artists', 'charts', 'checkout', 'community-guidelines', 'connect', 'creators', 'discover', 'embed',
  'feed', 'for', 'go', 'help', 'imprint', 'jobs', 'legal', 'library', 'login', 'logout', 'messages', 'mobile',
  'notifications', 'oauth', 'pages', 'people', 'player', 'popular', 'premium', 'press', 'pro', 'search',
  'settings', 'signin', 'signup', 'stations', 'stream', 'tags', 'terms-of-use', 'upgrade', 'upload', 'you'
])
/** Pages below a user's page that still show the user */
const USER_SUBPAGES = new Set([
  'albums', 'comments', 'followers', 'following', 'likes', 'popular-tracks', 'reposts', 'sets', 'spotlight', 'tracks'
])

/** @type {Record<string, (id: string) => string>} */
const CHANNEL_TAB_PATHS = {
  tracks: id => `/users/${id}/tracks`,
  // Includes albums, which the single playlists tab also lists
  playlists: id => `/users/${id}/playlists`
}

/** The filters of the track search, by those of `searchFilters.js` */
const SEARCH_CREATED_AT = /** @type {Record<string, string | undefined>} */ ({ today: 'last_day', week: 'last_week', month: 'last_month', year: 'last_year' })
const SEARCH_DURATIONS = /** @type {Record<string, string | undefined>} */ ({ '-2': 'short', '2-10': 'medium', '10-30': 'long', '30-': 'epic' })
/** @type {Record<string, string>} */
const SEARCH_PATHS = {
  tracks: '/search/tracks',
  channels: '/search/users',
  playlists: '/search/playlists'
}

/** The client ID of SoundCloud's web app, which the API requires */
let clientId = ''
/** @type {Promise<string> | null} */
let pendingClientId = null

/** Forgets the client ID, for tests. */
export function resetSoundCloudClientId() {
  clientId = ''
  pendingClientId = null
}

/**
 * @param {unknown} value
 * @returns {Record<string, unknown>}
 */
function object(value) {
  return value !== null && typeof value === 'object' ? /** @type {Record<string, unknown>} */ (value) : {}
}

/**
 * SoundCloud IDs are numbers in its JSON.
 * @param {unknown} value
 * @returns {string}
 */
function idString(value) {
  const id = typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? String(value) : value
  return typeof id === 'string' && ID_PATTERN.test(id) ? id : ''
}

/**
 * Pages that yt-dlp and the app open, so they must be SoundCloud's own.
 * @param {unknown} value
 * @returns {string}
 */
function soundCloudUrl(value) {
  const url = httpsUrl(value)
  return url && new URL(url).hostname === 'soundcloud.com' ? url : ''
}

/**
 * Artwork and avatars come in their small `-large` size of 100 px.
 * @param {unknown} value
 * @returns {string}
 */
function image(value) {
  const url = httpsUrl(value)
  const larger = url.replace(/-large(\.\w+)$/, '-t500x500$1')
  // The larger size must not push the address past the cap; the small
  // image it names is still usable
  return larger.length <= MAX_HTTPS_URL_LENGTH ? larger : url
}

/**
 * @param {Record<string, unknown>} value
 */
function isPrivate(value) {
  return value.public === false || value.sharing === 'private'
}

/**
 * @param {unknown} value
 * @returns {PlatformChannel | null}
 */
function parseUser(value) {
  const user = object(value)
  const id = idString(user.id)
  const url = soundCloudUrl(user.permalink_url)
  if (user.kind !== 'user' || !id || !url) return null
  const avatar = image(user.avatar_url)
  const visuals = object(user.visuals).visuals
  const banner = httpsUrl(Array.isArray(visuals) ? object(visuals[0]).visual_url : '')
  const description = boundedText(user.description, MAX_CHANNEL_DESCRIPTION_LENGTH)
  const followerCount = count(user.followers_count)
  return {
    platform: PLATFORM,
    id,
    name: boundedText(user.username, MAX_DISPLAY_NAME_LENGTH) || boundedText(user.permalink, MAX_DISPLAY_NAME_LENGTH) || id,
    url,
    ...(avatar ? { avatar } : {}),
    ...(banner ? { banner } : {}),
    ...(description ? { description } : {}),
    ...(followerCount === undefined ? {} : { followerCount })
  }
}

/**
 * @param {unknown} value
 * @returns {PlatformItem | null}
 */
function parseTrack(value) {
  const track = object(value)
  const id = idString(track.id)
  const url = soundCloudUrl(track.permalink_url)
  if (track.kind !== 'track' || !id || !url || isPrivate(track)) return null
  const user = object(track.user)
  const author = boundedText(user.username, MAX_DISPLAY_NAME_LENGTH)
  const avatar = image(user.avatar_url)
  const duration = count(track.duration)
  const viewCount = count(track.playback_count)
  return {
    platform: PLATFORM,
    id,
    url,
    title: boundedText(track.title, MAX_TITLE_LENGTH) || author,
    author,
    channelId: idString(user.id) || idString(track.user_id),
    ...(avatar ? { authorAvatar: avatar } : {}),
    thumbnail: image(track.artwork_url) || avatar,
    published: dateTimestamp(track.display_date) ?? dateTimestamp(track.created_at),
    ...(duration === undefined ? {} : { duration: Math.round(duration / 1000) }),
    ...(viewCount === undefined ? {} : { viewCount }),
    isAudio: true
  }
}

/**
 * @param {unknown} value
 * @returns {PlatformPlaylist | null}
 */
function parsePlaylist(value) {
  const playlist = object(value)
  const id = idString(playlist.id)
  const url = soundCloudUrl(playlist.permalink_url)
  if (playlist.kind !== 'playlist' || !id || !url || isPrivate(playlist)) return null
  const user = object(playlist.user)
  const tracks = Array.isArray(playlist.tracks) ? playlist.tracks : []
  const artwork = image(playlist.artwork_url)
  // Like SoundCloud, sets without artwork show the artwork of their first
  // track that has one; the rest of a set naming very many tracks is not
  // looked at, and values that can't be an https address are skipped
  // without parsing them as one. Bare tracks are skipped however many
  // there are, but a set naming endless unusable addresses must not keep
  // the lookup parsing them
  let trackArtwork = ''
  let unusable = 0
  if (!artwork) {
    for (const track of tracks) {
      const url = object(track).artwork_url
      if (typeof url !== 'string' || !/^\s*https:/i.test(url)) continue
      trackArtwork = image(url)
      if (trackArtwork || ++unusable >= 50) break
    }
  }
  const avatar = image(user.avatar_url)
  const itemCount = count(playlist.track_count)
  return {
    platform: PLATFORM,
    id,
    url,
    title: boundedText(playlist.title, MAX_TITLE_LENGTH) || boundedText(playlist.permalink, MAX_TITLE_LENGTH) || id,
    author: boundedText(user.username, MAX_DISPLAY_NAME_LENGTH),
    channelId: idString(user.id) || idString(playlist.user_id),
    ...(avatar ? { authorAvatar: avatar } : {}),
    thumbnail: artwork || trackArtwork || avatar,
    ...(itemCount === undefined ? {} : { itemCount })
  }
}

/**
 * @param {unknown} value
 * @returns {PlatformResult | null}
 */
function parseResult(value) {
  switch (object(value).kind) {
    case 'track': {
      const item = parseTrack(value)
      return item && { kind: 'item', item }
    }
    case 'user': {
      const channel = parseUser(value)
      return channel && { kind: 'channel', channel }
    }
    case 'playlist': {
      const playlist = parsePlaylist(value)
      return playlist && { kind: 'playlist', playlist }
    }
    default:
      return null
  }
}

/**
 * @param {PlatformFetch} fetcher
 * @param {string} url
 * @param {AbortSignal} [signal]
 */
function get(fetcher, url, signal) {
  return platformFetch(fetcher, url, {}, signal)
}

/**
 * The app script addresses of the home page, as matching
 * `<script[^>]+src="(https://a-v2\.sndcdn\.com/assets/[\w.-]+\.js)"`
 * globally did. The greedy `[^>]+` claims the last such `src` before the
 * next `>`, or the end of the page, and a `<script` with none before that
 * `>` means no later one before it has one either, so the search resumes
 * after it. Scanning each run by index instead keeps a page of repeated
 * `<script ` without any `>` from rescanning the rest of the page for
 * every one of them, which was quadratic. Exported for tests.
 * @param {string} html
 * @returns {Generator<string>}
 */
export function * scriptUrls(html) {
  let pos = 0
  for (;;) {
    const start = html.indexOf('<script', pos)
    if (start === -1) return
    const close = html.indexOf('>', start + 7)
    const run = html.slice(start, close === -1 ? html.length : close)
    // The `[^>]+` needs a character before the `src`, so it starts at 8
    /** @type {{ url: string, end: number } | null} */
    let found = null
    for (let src = run.indexOf(SCRIPT_SRC, 8); src !== -1; src = run.indexOf(SCRIPT_SRC, src + 1)) {
      const nameStart = src + SCRIPT_SRC.length
      let end = nameStart
      while (end < run.length) {
        const code = run.charCodeAt(end)
        const name = (code >= 48 && code <= 57) || (code >= 65 && code <= 90) ||
          (code >= 97 && code <= 122) || code === 95 || code === 46 || code === 45
        if (!name) break
        end++
      }
      // `[\w.-]+\.js"`: the name run ends at the quote, at least one
      // character of it before the `.js`
      if (end - nameStart >= 4 && run[end] === '"' && run.startsWith('.js', end - 3)) {
        found = { url: run.slice(src + 5, end), end: end + 1 }
      }
    }
    if (!found) {
      if (close === -1) return
      pos = close + 1
      continue
    }
    yield found.url
    pos = start + found.end
  }
}

/**
 * Finds the client ID in the scripts of SoundCloud's web app, like yt-dlp.
 * The later scripts hold it, so they are searched first.
 * @param {PlatformFetch} fetcher
 * @returns {Promise<string>}
 */
async function scrapeClientId(fetcher) {
  const response = await get(fetcher, `${WEB_URL}/`)
  if (!response.ok) throw new Error(`SoundCloud returned HTTP ${response.status}`)
  // The later scripts hold it; a page naming endless scripts must not keep
  // the lookup going through all of them, so only the last 20 distinct ones
  // are kept, in the order their last mention leaves them, newest first.
  // Keeping them as they stream by holds no list of every script on the page
  /** @type {string[]} */
  const scripts = []
  const seen = new Set()
  for (const script of scriptUrls(await readLimitedText(response, MAX_PLATFORM_RESPONSE_BYTES))) {
    if (seen.has(script)) scripts.splice(scripts.indexOf(script), 1)
    else if (scripts.length === 20) seen.delete(/** @type {string} */ (scripts.shift()))
    seen.add(script)
    scripts.push(script)
  }
  scripts.reverse()
  for (const script of scripts) {
    const scriptResponse = await get(fetcher, script).catch(() => null)
    if (!scriptResponse?.ok) {
      try { await scriptResponse?.body?.cancel() } catch { /* Already gone */ }
      continue
    }
    const match = CLIENT_ID_PATTERN.exec(await readLimitedText(scriptResponse, MAX_PLATFORM_RESPONSE_BYTES).catch(() => ''))
    if (match) return match[1]
  }
  throw new Error('SoundCloud client ID not found')
}

/**
 * The cached client ID, or a new one when there is none or the API rejected
 * `rejected`. Concurrent callers share one lookup, which isn't tied to any of
 * their signals, so that one caller giving up doesn't fail the others.
 * @param {PlatformFetch} fetcher
 * @param {string} [rejected]
 * @returns {Promise<string>}
 */
async function getClientId(fetcher, rejected = '') {
  if (clientId && clientId !== rejected) return clientId
  if (!pendingClientId) {
    /** @type {Promise<string>} */
    const pending = scrapeClientId(fetcher)
      .then(id => {
        if (pendingClientId === pending) clientId = id
        return id
      })
      .finally(() => {
        if (pendingClientId === pending) pendingClientId = null
      })
    pendingClientId = pending
  }
  return pendingClientId
}

/**
 * Requests the API with the client ID, and once more with a new one when
 * SoundCloud rejects it, since it changes with each release of the web app.
 * @param {PlatformFetch} fetcher
 * @param {URL} url
 * @param {AbortSignal} [signal]
 * @returns {Promise<unknown>} null for things that don't exist
 */
async function api(fetcher, url, signal) {
  /** @param {string} id */
  const attempt = id => {
    const request = new URL(url)
    request.searchParams.set('client_id', id)
    return get(fetcher, request.href, signal)
  }
  const id = await getClientId(fetcher)
  let response = await attempt(id)
  if (response.status === 401 || response.status === 403) {
    try { await response.body?.cancel() } catch { /* Already gone */ }
    response = await attempt(await getClientId(fetcher, id))
  }
  if (response.status === 404 || !response.ok) {
    try { await response.body?.cancel() } catch { /* Already gone */ }
    if (response.status === 404) return null
    throw new Error(`SoundCloud returned HTTP ${response.status}`)
  }
  try {
    return JSON.parse(await readLimitedText(response, MAX_PLATFORM_RESPONSE_BYTES))
  } catch (error) {
    // A cancelled, timed out or oversized body read is not malformed data
    if (error?.name === 'AbortError' || error?.name === 'TimeoutError' || error?.name === 'ResponseTooLargeError') throw error
    throw new Error('SoundCloud returned no data', { cause: error })
  }
}

/**
 * @param {string} path
 * @param {Record<string, string>} [params]
 */
function apiUrl(path, params = {}) {
  const url = new URL(path, API_ORIGIN)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  return url
}

/**
 * @param {unknown} value
 * @param {string} pathname
 * @returns {URL | null}
 */
function nextPageUrl(value, pathname) {
  const href = httpsUrl(value)
  const url = href ? new URL(href) : null
  return url?.origin === API_ORIGIN && url.pathname === pathname ? url : null
}

/**
 * Loads a page of a list. `continuation` is the `next_href` of the previous
 * page, which must lead to the same list.
 * @param {PlatformFetch} fetcher
 * @param {string} pathname
 * @param {Record<string, string>} params
 * @param {string | null} continuation
 * @param {AbortSignal} [signal]
 * @returns {Promise<PlatformPage>}
 */
async function listPage(fetcher, pathname, params, continuation, signal) {
  let url = continuation === null ? apiUrl(pathname, params) : nextPageUrl(continuation, pathname)
  if (!url) throw new Error('Invalid SoundCloud continuation')
  // SoundCloud picks a page before it leaves out what it doesn't show, such as
  // private sets, so pages can be empty in the middle of a list. A few of them
  // are skipped in one go, and after that the next page is still offered.
  for (let request = 1; ; request++) {
    url.searchParams.set('limit', String(PAGE_SIZE))
    url.searchParams.set('linked_partitioning', '1')
    const data = object(await api(fetcher, url, signal))
    const collection = Array.isArray(data.collection) ? data.collection : []
    // Only the page that was asked for: more entries than `limit` belong to
    // the next page `next_href` names, which stays as the server sent it,
    // and a response naming far more must not mount them all
    const results = collection.slice(0, PAGE_SIZE).map(parseResult).filter(result => result !== null)
    let next = nextPageUrl(data.next_href, pathname)
    // A next page that doesn't move past this one would load it again and
    // again; some lists page by a cursor in the offset instead of a number
    const offset = /^\d+$/.test(url.searchParams.get('offset') ?? '') ? Number(url.searchParams.get('offset')) : 0
    const nextOffset = next?.searchParams.get('offset')
    if (next && (next.href === url.href || (nextOffset != null && /^\d+$/.test(nextOffset) && Number(nextOffset) <= offset))) next = null
    if (results.length > 0 || !next || request === MAX_REQUESTS_PER_PAGE) return { results, continuation: next ? next.href : null }
    url = next
  }
}

/**
 * The user a page belongs to, for the pages of the user itself. All-digit
 * permalinks such as soundcloud.com/123 exist, so they get an `@` to keep them
 * apart from user IDs.
 * @param {string} input
 * @returns {string | null}
 */
function parseChannelUrl(input) {
  const segments = soundCloudPath(input)
  if (!segments || segments.length < 1 || segments.length > 2) return null
  const [permalink, subpage] = segments
  if (!PERMALINK_PATTERN.test(permalink) || RESERVED_PATHS.has(permalink) ||
    (subpage !== undefined && !USER_SUBPAGES.has(subpage))) return null
  return ID_PATTERN.test(permalink) ? `@${permalink}` : permalink
}

/**
 * The lowercase path segments of a SoundCloud page.
 * @param {unknown} input
 * @returns {string[] | null}
 */
function soundCloudPath(input) {
  return siteUrl(input, HOSTS, { bareHost: true })?.pathname.toLowerCase().split('/').filter(Boolean) ?? null
}

/**
 * Takes a user ID, or a permalink from `parseChannelUrl`.
 * @param {PlatformFetch} fetcher
 * @param {string} id
 * @param {AbortSignal} [signal]
 * @returns {Promise<PlatformChannel | null>}
 */
async function getChannel(fetcher, id, signal) {
  if (typeof id !== 'string') return null
  const permalink = id.replace(/^@/, '').toLowerCase()
  let url
  if (ID_PATTERN.test(id)) {
    url = apiUrl(`/users/${id}`)
  } else if (PERMALINK_PATTERN.test(permalink) && !RESERVED_PATHS.has(permalink)) {
    url = apiUrl('/resolve', { url: `${WEB_URL}/${encodeURIComponent(permalink)}` })
  } else {
    return null
  }
  return parseUser(await api(fetcher, url, signal))
}

/**
 * @param {PlatformFetch} fetcher
 * @param {PlatformChannel} channel
 * @param {PlatformChannelTab} tab
 * @param {string | null} continuation
 * @param {AbortSignal} [signal]
 * @returns {Promise<PlatformPage>}
 */
async function getChannelPage(fetcher, channel, tab, continuation, signal) {
  return userPage(fetcher, channel.id, tab, continuation, signal)
}

/**
 * @param {PlatformFetch} fetcher
 * @param {string} id
 * @param {PlatformChannelTab} tab
 * @param {string | null} continuation
 * @param {AbortSignal} [signal]
 * @returns {Promise<PlatformPage>}
 */
async function userPage(fetcher, id, tab, continuation, signal) {
  const path = Object.hasOwn(CHANNEL_TAB_PATHS, tab) ? CHANNEL_TAB_PATHS[tab] : null
  if (!path) throw new Error(`SoundCloud channels have no ${tab} tab`)
  if (!ID_PATTERN.test(id)) return emptyPage()
  return listPage(fetcher, path(id), {}, continuation, signal)
}

/**
 * User IDs load the page alongside the channel, permalinks resolve first.
 * @param {PlatformFetch} fetcher
 * @param {string} id
 * @param {PlatformChannelTab} tab
 * @param {AbortSignal} [signal]
 */
function getChannelWithPage(fetcher, id, tab, signal) {
  const early = ID_PATTERN.test(id) ? userPage(fetcher, id, tab, null, signal) : undefined
  return loadChannelWithPage({ getChannel, getChannelPage }, fetcher, id, tab, signal, early)
}

/**
 * @param {PlatformFetch} fetcher
 * @param {PlatformChannel} channel
 * @param {AbortSignal} [signal]
 * @returns {Promise<PlatformItem[]>}
 */
async function getLatestItems(fetcher, channel, signal) {
  const { results } = await getChannelPage(fetcher, channel, 'tracks', null, signal)
  return results.flatMap(result => result.kind === 'item' ? [result.item] : [])
    .sort((a, b) => (b.published ?? -Infinity) - (a.published ?? -Infinity))
}

/**
 * @param {PlatformFetch} fetcher
 * @param {string} query
 * @param {PlatformSearchType} type
 * @param {string | null} continuation
 * @param {AbortSignal} [signal]
 * @param {import('./types.js').PlatformSearchOptions} [options]
 * @returns {Promise<PlatformPage>}
 */
async function search(fetcher, query, type, continuation, signal, options) {
  const path = Object.hasOwn(SEARCH_PATHS, type) ? SEARCH_PATHS[type] : null
  if (!path) throw new Error(`SoundCloud can't search for ${type}`)
  const q = typeof query === 'string' ? query.trim() : ''
  if (!q) return emptyPage()
  const createdAt = type === 'tracks' && Object.hasOwn(SEARCH_CREATED_AT, options?.time ?? '') ? SEARCH_CREATED_AT[options?.time ?? ''] : undefined
  const duration = type === 'tracks' && Object.hasOwn(SEARCH_DURATIONS, options?.duration ?? '') ? SEARCH_DURATIONS[options?.duration ?? ''] : undefined
  // The addresses of the next pages keep the filters
  return listPage(fetcher, path, {
    q,
    ...(createdAt ? { 'filter.created_at': createdAt } : {}),
    ...(duration ? { 'filter.duration': duration } : {})
  }, continuation, signal)
}

/**
 * Loads a set and a page of its tracks. SoundCloud only sends the first few
 * tracks in full and the others as bare IDs, which are looked up per page.
 * `continuation` is the position of the page.
 * @param {PlatformFetch} fetcher
 * @param {string} id a playlist ID, or a set path such as `user/sets/name`
 * @param {string | null} continuation
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ playlist: PlatformPlaylist | null, page: PlatformPage }>}
 */
async function getPlaylist(fetcher, id, continuation, signal) {
  const empty = { playlist: null, page: emptyPage() }
  if (continuation !== null && !OFFSET_PATTERN.test(continuation)) throw new Error('Invalid SoundCloud continuation')
  let url
  if (ID_PATTERN.test(id)) {
    url = apiUrl(`/playlists/${id}`)
  } else if (typeof id === 'string' && PLAYLIST_PATH_PATTERN.test(id.toLowerCase())) {
    url = apiUrl('/resolve', { url: `${WEB_URL}/${id.toLowerCase().split('/').map(encodeURIComponent).join('/')}` })
  } else {
    return empty
  }

  const data = await api(fetcher, url, signal)
  const playlist = parsePlaylist(data)
  if (!playlist) return empty

  const trackList = object(data).tracks
  /** @type {unknown[]} */
  const tracks = Array.isArray(trackList) ? trackList : []
  /** @param {unknown} track */
  const isStub = track => typeof object(track).permalink_url !== 'string'
  // Like empty pages of lists, a few slices whose tracks are all gone are skipped
  let offset = continuation === null ? 0 : Number(continuation)
  for (let requests = 0; ;) {
    const slice = tracks.slice(offset, offset + PLAYLIST_PAGE_SIZE)
    const missing = [...new Set(slice.filter(isStub).map(track => idString(object(track).id)).filter(Boolean))]

    /** @type {Map<string, unknown>} */
    const filled = new Map()
    if (missing.length > 0) {
      requests++
      // Tracks that were deleted or made private are left out of the answer.
      // Only the tracks that were asked for are kept, however many the
      // answer names
      const wanted = new Set(missing)
      const found = await api(fetcher, apiUrl('/tracks', { ids: missing.join(',') }), signal)
      for (const track of Array.isArray(found) ? found : []) {
        const id = idString(object(track).id)
        if (wanted.has(id)) filled.set(id, track)
      }
    }

    const results = slice
      .map(track => parseTrack(isStub(track) ? filled.get(idString(object(track).id)) : track))
      .flatMap(item => item ? [{ kind: /** @type {const} */ ('item'), item }] : [])
    offset += PLAYLIST_PAGE_SIZE
    const next = offset < tracks.length ? String(offset) : null
    if (results.length > 0 || next === null || requests >= MAX_REQUESTS_PER_PAGE) {
      return { playlist, page: { results, continuation: next } }
    }
  }
}

/** @type {Platform} */
export default {
  ...getPlatformMetadata(PLATFORM),
  parseChannelUrl,
  getChannel,
  getChannelPage,
  getChannelWithPage,
  getLatestItems,
  search,
  getPlaylist
}
