import { isRecord } from '../../../sharedUtils.js'
import { mapConcurrently } from '../concurrent-map.js'
import { calculatePublishedDate, escapeHTML } from '../feed-metadata.js'
import { linkifyDescription } from '../descriptionLinks.js'
import { MAX_PLATFORM_RESPONSE_BYTES, readLimitedText } from '../../../platforms/request.js'
import { count } from '../../../platforms/normalize.js'
import { getYouTubeStoryboardInterval, isUsableStoryboardSpec, MAX_STORYBOARD_SPECS, MAX_STORYBOARD_URL_LENGTH } from '../../../main/ytDlpStoryboard.js'
import { boundedMediaUrl, limitMediaList, MAX_ALLOWED_REGIONS, MAX_CAPTION_TRACKS, MAX_CHANNEL_TAGS, MAX_LATEST_VIDEOS, MAX_MEDIA_FORMATS, MAX_PAGE_ENTRIES, MAX_PLAYLIST_VIDEOS, MAX_RECOMMENDED_VIDEOS, MAX_RELATED_CHANNELS, MAX_THUMBNAILS, MAX_VIDEO_KEYWORDS } from '../../../mediaLimits.js'

export { createYatteeAuthorization } from './yatteeAuthorization.js'

// yattee-server (https://github.com/yattee/yattee-server) mostly follows the
// Invidious API. These helpers adapt the parts where its responses differ.

/** The channel tabs yattee-server implements, using OpenTubeX's tab names. */
const YATTEE_CHANNEL_TABS = ['videos', 'shorts', 'live', 'playlists', 'about']

// The server builds absolute URLs for these routes from the request's Host
// header, which is wrong when a reverse proxy doesn't forward it.
const SERVER_ROUTE_REGEX = /\/(?:proxy\/(?:relay|fast\/)|api\/v1\/(?:captions|thumbnails)\/|api\/v1\/channels\/[^/]+\/avatar\/)/

export class YatteeUnsupportedError extends Error {
  constructor(feature) {
    super(`The Yattee server does not support ${feature}.`)
    this.name = 'YatteeUnsupportedError'
  }
}

/**
 * Android's WebView, which plays the streams, blocks plain HTTP from its HTTPS origin
 * unless the server is on the device itself.
 * @param {string} serverUrl
 */
export function isYatteeServerPlayableOnAndroid(serverUrl) {
  const url = URL.parse(serverUrl)
  return !!url && (url.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.hostname.endsWith('.localhost'))
}

/**
 * Resolves relative and protocol-relative URLs and moves server routes to the
 * configured server URL. Query strings, which carry the server's signatures, are kept.
 * @param {string} url
 * @param {string} serverUrl
 */
export function resolveYatteeUrl(url, serverUrl) {
  if (typeof url !== 'string' || url === '') return url
  if (url.startsWith('//')) return `https:${url}`
  if (url.startsWith('/')) return serverUrl + url
  if (url.startsWith(`${serverUrl}/`)) return url

  const parsed = URL.parse(url)
  if (!parsed) return url

  const match = SERVER_ROUTE_REGEX.exec(parsed.pathname)
  return match ? serverUrl + parsed.pathname.slice(match.index) + parsed.search : url
}

/**
 * @param {string} url
 * @returns {string} the YouTube URL behind a signed relay URL
 */
export function getYatteeUpstreamUrl(url) {
  const parsed = URL.parse(url)
  return parsed?.pathname.endsWith('/proxy/relay') ? parsed.searchParams.get('url') ?? url : url
}

/**
 * Relay URLs expire on their own schedule, in addition to the YouTube URL they wrap.
 * @param {string} url
 * @returns {Date | null}
 */
export function getYatteeStreamExpiry(url) {
  const relayUrl = URL.parse(url)
  const upstreamUrl = URL.parse(getYatteeUpstreamUrl(url))
  if (!relayUrl || !upstreamUrl) return null

  // Manifest URLs carry their parameters in the path. Both places count, so
  // a corrupt query value cannot hide a usable path expiry (or the reverse).
  const timestamps = [
    Number(upstreamUrl.searchParams.get('expire')),
    Number(/\/expire\/(\d+)/.exec(upstreamUrl.pathname)?.[1]),
  ]
  if (relayUrl.pathname.endsWith('/proxy/relay')) {
    timestamps.push(Number(relayUrl.searchParams.get('exp')))
  }

  // Past the largest Date the result would be an Invalid Date, which every
  // expiry comparison reads as "not expired"
  const valid = timestamps.filter(timestamp => Number.isFinite(timestamp) && timestamp > 0 && timestamp <= 8_640_000_000_000)
  return valid.length > 0 ? new Date(Math.min(...valid) * 1000) : null
}

/**
 * yt-dlp extractions repeat the plain text where Invidious returns HTML.
 * @param {string | null | undefined} html
 * @param {string} text
 */
function hasHtml(html, text) {
  return typeof html === 'string' && html !== text
}

/** The record entries of a list field a server sent, or none when it sent another shape. */
function objectList(value, limit) {
  return Array.isArray(value) ? value.slice(0, limit).filter(isRecord) : []
}

/**
 * @param {{url: string}[] | undefined} thumbnails
 * @param {string} serverUrl
 */
function resolveThumbnails(thumbnails, serverUrl) {
  return objectList(thumbnails, MAX_THUMBNAILS)
    .map(thumbnail => ({ ...thumbnail, url: boundedMediaUrl(thumbnail.url) === null ? '' : resolveYatteeUrl(thumbnail.url, serverUrl) }))
    .filter(thumbnail => boundedMediaUrl(thumbnail.url) !== null)
}

/**
 * Converts a video response into the Invidious shape. With proxying enabled, media that
 * the server returned without wrapping it in its relay is dropped, so that playback can't
 * silently connect to YouTube directly.
 * @param {object} video
 * @param {string} serverUrl
 * @param {boolean} proxyVideos
 */
export function normalizeYatteeVideo(video, serverUrl, proxyVideos) {
  if (!isRecord(video)) video = {}
  // An address past the bound is dropped before resolving parses it whole
  const resolve = url => boundedMediaUrl(url) === null ? '' : resolveYatteeUrl(url, serverUrl)
  const isAllowed = url => boundedMediaUrl(url) !== null && (!proxyVideos || url.startsWith(`${serverUrl}/`))
  const isHls = format => format.container === 'hls' || /mpegurl/i.test(format.type ?? '')

  const formatStreams = objectList(video.formatStreams, MAX_MEDIA_FORMATS)
    .map(format => ({ ...format, url: resolve(format.url) }))
    .filter(format => isAllowed(format.url))

  const hlsUrl = [resolve(video.hlsUrl), ...formatStreams.filter(isHls).map(format => format.url)]
    .find(isAllowed) ?? null

  const description = typeof video.description === 'string' ? video.description : ''

  return {
    ...video,
    description,
    descriptionHtml: hasHtml(video.descriptionHtml, description)
      ? video.descriptionHtml
      : linkifyDescription(escapeHTML(description).replaceAll('\n', '<br>')),
    keywords: limitMediaList(video.keywords, MAX_VIDEO_KEYWORDS).filter(keyword => typeof keyword === 'string'),
    isListed: video.isListed ?? true,
    authorThumbnails: resolveThumbnails(video.authorThumbnails, serverUrl),
    videoThumbnails: resolveThumbnails(video.videoThumbnails, serverUrl),
    // The server leaves the channel IDs of recommendations empty
    recommendedVideos: objectList(video.recommendedVideos, MAX_RECOMMENDED_VIDEOS).map(recommendation => ({
      ...recommendation,
      authorId: recommendation.authorId || null,
      ...(Array.isArray(recommendation.videoThumbnails)
        ? { videoThumbnails: resolveThumbnails(recommendation.videoThumbnails, serverUrl) }
        : {}),
      ...(Array.isArray(recommendation.authorThumbnails)
        ? { authorThumbnails: resolveThumbnails(recommendation.authorThumbnails, serverUrl) }
        : {}),
    })),
    hlsUrl,
    dashUrl: null,
    formatStreams: formatStreams
      .filter(format => !isHls(format))
      .map(format => ({
        ...format,
        size: format.width && format.height ? `${format.width}x${format.height}` : '0x0',
        qualityLabel: format.qualityLabel ?? format.resolution ?? format.quality,
      })),
    adaptiveFormats: objectList(video.adaptiveFormats, MAX_MEDIA_FORMATS)
      .map(format => ({ ...format, url: resolve(format.url) }))
      .filter(format => isAllowed(format.url)),
    captions: objectList(video.captions, MAX_CAPTION_TRACKS)
      .map(caption => ({
        label: caption.label,
        language_code: caption.languageCode ?? caption.language_code,
        url: resolve(caption.url),
      }))
      .filter(caption => isAllowed(caption.url)),
    // A video has a few storyboard levels, not a list to resolve whole,
    // and a sheet address past the bound is not one to keep or resolve
    storyboards: objectList(video.storyboards, MAX_STORYBOARD_SPECS).map(storyboard => {
      const templateUrl = typeof storyboard.templateUrl === 'string' &&
        storyboard.templateUrl.length <= MAX_STORYBOARD_URL_LENGTH
        ? resolve(storyboard.templateUrl)
        : ''
      return {
        ...storyboard,
        templateUrl: typeof templateUrl === 'string' && templateUrl.length <= MAX_STORYBOARD_URL_LENGTH
          ? templateUrl
          : ''
      }
    }),
  }
}

/**
 * @param {{templateUrl: string, width: number, height: number, count: number, interval: number, storyboardWidth: number, storyboardHeight: number}[]} storyboards
 * @param {number} lengthSeconds
 * @returns the largest storyboard that is at most 90 pixels high, in the shape of YouTube.js' storyboards
 */
export function getYatteeStoryboard(storyboards, lengthSeconds) {
  // The server's counts and interval decide how many cues
  // buildVTTFileLocally generates synchronously and where they land, so
  // only a usable spec is offered, and the next sheet can still win
  const storyboard = (Array.isArray(storyboards) ? storyboards : [])
    .slice(0, MAX_STORYBOARD_SPECS)
    .filter(sheet => sheet !== null && typeof sheet === 'object' && sheet.height <= 90 &&
      typeof sheet.templateUrl === 'string' && sheet.templateUrl.length <= MAX_STORYBOARD_URL_LENGTH &&
      // The coarsest level is a single default.jpg sheet with no $M
      // placeholder; it can only serve that one sheet
      (sheet.templateUrl.includes('$M.jpg') ||
        (!sheet.templateUrl.split('?')[0].includes('$M') &&
          sheet.count <= sheet.storyboardWidth * sheet.storyboardHeight)) &&
      isUsableStoryboardSpec({
        templateUrl: sheet.templateUrl,
        width: sheet.width,
        height: sheet.height,
        rows: sheet.storyboardHeight,
        columns: sheet.storyboardWidth,
        count: sheet.count,
        // A missing interval is derived from the video length later
        intervalMs: sheet.interval ?? 0
      }))
    .sort((a, b) => b.height - a.height)[0]

  if (!storyboard) return null

  const youTubeInterval = getYouTubeStoryboardInterval(storyboard.templateUrl, storyboard.count, lengthSeconds)

  return {
    template_url: storyboard.templateUrl,
    thumbnail_width: storyboard.width,
    thumbnail_height: storyboard.height,
    thumbnail_count: storyboard.count,
    interval: youTubeInterval ? youTubeInterval * 1000 : storyboard.interval ?? 0,
    columns: storyboard.storyboardWidth,
    rows: storyboard.storyboardHeight,
  }
}

/**
 * yattee-server puts the handle where Invidious puts the subscriber count,
 * and the subscriber count where Invidious puts the video count.
 * @param {object} item
 */
export function normalizeYatteeSearchItem(item) {
  if (isRecord(item) && item.type === 'channel' && typeof item.subCountText === 'string' && item.subCountText.startsWith('@')) {
    return { ...item, channelHandle: item.subCountText, subCount: item.subCount ?? item.videoCount, videoCount: null }
  }
  return item
}

/**
 * Videos in channel tabs come without the channel's details.
 * @param {{author: string, authorId: string}[]} videos
 * @param {string} channelId
 * @param {string} [channelName]
 */
export function fillYatteeVideoAuthors(videos, channelId, channelName = '') {
  if (!Array.isArray(videos)) return []
  videos = videos.slice(0, MAX_PAGE_ENTRIES)
  for (const video of videos) {
    if (!isRecord(video)) continue
    video.author ||= channelName
    video.authorId ||= channelId
    video.authorUrl ||= `/channel/${channelId}`
  }
  return videos
}

/**
 * Yattee servers return Shorts without the publication dates that subscriptions need
 * for their order and New badges. Dates come from earlier refreshes, and only Shorts
 * that appeared since then are looked up, because each lookup makes the server
 * extract the whole video. Failed lookups are marked, so the next refresh retries them.
 * @param {{ videoId: string, published?: number, isYatteePublicationDateMissing?: boolean }[]} shorts
 * @param {{ videoId: string, published?: number, isYatteePublicationDateMissing?: boolean }[] | undefined} cachedShorts the channel's Shorts from the previous refresh
 * @param {(videoId: string) => Promise<{ published?: number }>} getVideo
 */
export async function fillYatteeShortDates(shorts, cachedShorts, getVideo) {
  shorts = objectList(shorts, MAX_PAGE_ENTRIES)
  // A date outside the Date range, or before the epoch, is no date: kept, it
  // would order the feed by it, be cached as exact, and never be looked up
  // again. The lookup answers in seconds, the entries and cache in
  // milliseconds, as in enrichFallbackInvidiousPublicationDates.
  const isValidPublishedMs = value => Number.isFinite(value) && value >= 0 && value <= 8.64e15
  const withoutPublished = short => {
    const copy = { ...short }
    delete copy.published
    delete copy.isPublishedExact
    return copy
  }
  const withPublished = (short, published) => {
    const copy = { ...short, published, isPublishedExact: true }
    delete copy.isYatteePublicationDateMissing
    return copy
  }
  if (!cachedShorts) {
    return shorts.map(short => isValidPublishedMs(short.published) || !('published' in short)
      ? short
      : withoutPublished(short))
  }

  const cached = new Map(objectList(cachedShorts, MAX_PAGE_ENTRIES).map(short => [short.videoId, short]))
  return await mapConcurrently(shorts, 3, async short => {
    if (isValidPublishedMs(short.published)) return short

    const cachedShort = cached.get(short.videoId)
    if (cachedShort && !cachedShort.isYatteePublicationDateMissing && isValidPublishedMs(cachedShort.published)) {
      return withPublished(short, cachedShort.published)
    }
    // A cached entry without a usable date still needs its lookup, like one
    // whose lookup failed; only an undated entry the cache already knows
    // stays undated without one.
    if (cachedShort && !cachedShort.isYatteePublicationDateMissing && cachedShort.published === undefined) {
      return withoutPublished(short)
    }

    try {
      const seconds = (await getVideo(short.videoId)).published
      if (Number.isFinite(seconds) && seconds >= 0 && seconds * 1000 <= 8.64e15) {
        return withPublished(short, seconds * 1000)
      }
    } catch { }
    return { ...withoutPublished(short), isYatteePublicationDateMissing: true }
  })
}

/**
 * @param {object} channel
 * @param {string} serverUrl
 */
export function normalizeYatteeChannel(channel, serverUrl) {
  if (!isRecord(channel)) channel = {}
  const description = typeof channel.description === 'string' ? channel.description : ''

  return {
    authorUrl: `/channel/${channel.authorId}`,
    autoGenerated: false,
    isFamilyFriendly: true,
    joined: 0,
    ...channel,
    allowedRegions: limitMediaList(channel.allowedRegions, MAX_ALLOWED_REGIONS),
    latestVideos: objectList(channel.latestVideos, MAX_LATEST_VIDEOS),
    relatedChannels: objectList(channel.relatedChannels, MAX_RELATED_CHANNELS),
    tags: limitMediaList(channel.tags, MAX_CHANNEL_TAGS),
    authorThumbnails: resolveThumbnails(channel.authorThumbnails, serverUrl),
    authorBanners: resolveThumbnails(channel.authorBanners, serverUrl),
    description,
    descriptionHtml: typeof channel.descriptionHtml === 'string' ? channel.descriptionHtml : escapeHTML(description).replaceAll('\n', '<br>'),
    tabs: YATTEE_CHANNEL_TABS,
  }
}

/**
 * The server returns the whole playlist at once and ignores the page parameter.
 * @param {object} playlist
 * @param {string} [serverUrl]
 */
export function normalizeYatteePlaylist(playlist, serverUrl = '') {
  if (!isRecord(playlist)) playlist = {}
  const description = typeof playlist.description === 'string' ? playlist.description : ''

  return {
    author: '',
    authorId: '',
    updated: null,
    ...playlist,
    // A broken view count hides its row (-1) instead of reaching the plural choice.
    viewCount: count(playlist.viewCount) ?? -1,
    authorThumbnails: resolveThumbnails(playlist.authorThumbnails, serverUrl),
    description,
    descriptionHtml: escapeHTML(description).replaceAll('\n', '<br>'),
    // Each video's thumbnails are bounded like a recommended video's, so
    // one entry cannot carry a list the page then sweeps whole
    videos: objectList(playlist.videos, MAX_PLAYLIST_VIDEOS).map((video, index) => ({
      index,
      ...video,
      ...(Array.isArray(video.videoThumbnails)
        ? { videoThumbnails: resolveThumbnails(video.videoThumbnails, serverUrl) }
        : {}),
      ...(Array.isArray(video.authorThumbnails)
        ? { authorThumbnails: resolveThumbnails(video.authorThumbnails, serverUrl) }
        : {}),
    })),
  }
}

/**
 * @param {{comments: object[]}} response
 */
export function normalizeYatteeComments(response) {
  if (!isRecord(response)) return response
  response.comments = objectList(response.comments, MAX_PAGE_ENTRIES)
  for (const comment of response.comments) {
    if (typeof comment.published !== 'number') {
      const published = calculatePublishedDate(comment.publishedText)
      comment.published = published === undefined ? Date.now() / 1000 : published / 1000
    }

    if (comment.isHearted && comment.creatorHeart === undefined) {
      comment.creatorHeart = {}
    }

    if (!hasHtml(comment.contentHtml, comment.content)) {
      comment.contentHtml = escapeHTML(typeof comment.content === 'string' ? comment.content : '')
    }
  }

  return response
}

/**
 * @param {string[] | {suggestions: string[]}} response
 * @param {string} query
 */
export function normalizeYatteeSuggestions(response, query) {
  return Array.isArray(response) ? { query, suggestions: response } : response
}

/**
 * @param {Response} response
 * @param {any} body the parsed response body
 * @returns {Error}
 */
export function createYatteeResponseError(response, body) {
  let detail = body?.error ?? `HTTP ${response.status}`
  if (typeof body?.detail === 'string') {
    detail = body.detail
  } else if (body?.detail != null) {
    // FastAPI reports validation errors as a list
    detail = JSON.stringify(body.detail)
  }
  const error = new Error(detail)
  error.status = response.status
  return error
}

/** @typedef {'invalid-url' | 'unreachable' | 'not-yattee' | 'credentials-required' | 'invalid-credentials' | 'rate-limited' | 'server-error' | 'cors' | 'https-required'} YatteeConnectionError */

/**
 * Verifies that the server is a Yattee server and accepts the credentials.
 * @param {string} serverUrl
 * @param {string | null} authorization
 * @param {object} [options]
 * @param {typeof fetch} [options.fetch] for the API requests
 * @param {typeof fetch | null} [options.mediaFetch] checks that the player may load the server's streams
 * @param {typeof fetch | null} [options.probeFetch] tells a server that blocks this origin from one that does not answer
 * @param {boolean} [options.requireHttps] whether the player needs HTTPS, see {@link isYatteeServerPlayableOnAndroid}
 * @param {number} [options.timeout] milliseconds to wait for each response
 * @returns {Promise<{ ok: true, version: string | null } | { ok: false, error: YatteeConnectionError, status?: number }>}
 */
export async function checkYatteeServer(serverUrl, authorization, { fetch: fetchFunction = fetch, mediaFetch = null, probeFetch = null, requireHttps = false, timeout = 15_000 } = {}) {
  if (serverUrl === '') return { ok: false, error: 'invalid-url' }

  let response
  try {
    // A server that drops packets would otherwise keep the test running until the system gives up
    response = await fetchFunction(`${serverUrl}/info`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(timeout),
      ...(authorization ? { headers: { Authorization: authorization } } : {}),
    })
  } catch (error) {
    if (!probeFetch || error?.name === 'TimeoutError') return { ok: false, error: 'unreachable' }
    try {
      // The browser hides why a request failed. Without CORS, it only fails when the server does not answer.
      await probeFetch(`${serverUrl}/health`, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(timeout) })
      return { ok: false, error: 'cors' }
    } catch {
      return { ok: false, error: 'unreachable' }
    }
  }

  if (response.status === 401) return { ok: false, error: 'invalid-credentials', status: 401 }
  if (response.status === 429) return { ok: false, error: 'rate-limited', status: 429 }

  let info = null
  try {
    // A server anyone can run must not exhaust memory with an endless answer
    info = JSON.parse(await readLimitedText(response, MAX_PLATFORM_RESPONSE_BYTES))
  } catch { }

  if (!response.ok) {
    return { ok: false, error: response.status >= 500 ? 'server-error' : 'not-yattee', status: response.status }
  }

  // Without credentials, a server that requires them only reports its name
  if (info?.name === 'yattee-server') return { ok: false, error: 'credentials-required' }
  if (info?.name !== 'Yattee Server') return { ok: false, error: 'not-yattee' }

  if (requireHttps && !isYatteeServerPlayableOnAndroid(serverUrl)) {
    return { ok: false, error: 'https-required' }
  }

  // The player's requests need CORS headers, unlike the API requests on mobile
  if (mediaFetch) {
    try {
      await mediaFetch(`${serverUrl}/health`, { cache: 'no-store', signal: AbortSignal.timeout(timeout) })
    } catch (error) {
      // A slow server is not a CORS problem
      return { ok: false, error: error?.name === 'TimeoutError' ? 'unreachable' : 'cors' }
    }
  }

  // The version is shown in Settings, so an absurd one is no version at all
  const version = typeof info.version === 'string' ? info.version.split('-')[0] : null
  return { ok: true, version: version !== null && version.length <= 64 ? version : null }
}
