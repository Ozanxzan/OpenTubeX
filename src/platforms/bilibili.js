// @ts-check
import { md5 } from '@noble/hashes/legacy.js'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'

import { mapConcurrently } from '../renderer/helpers/concurrent-map.js'
import { boundedText, continuationPage, count, decodeEntities, emptyPage, httpsUrl, itemResults, MAX_CHANNEL_DESCRIPTION_LENGTH, MAX_DISPLAY_NAME_LENGTH, MAX_HTTPS_URL_LENGTH, MAX_TITLE_LENGTH, siteUrl, stripTags, text, unixTimestamp } from './normalize.js'
import { PlatformChannelNotFoundError, platformFetch, readPlatformResponse } from './request.js'
import { getPlatformMetadata } from './routes.js'
import { searchTimeStart } from './searchFilters.js'

/**
 * Bilibili, without an account. Channels, uploads and search come from the
 * API of Bilibili's Android app, which signs its requests with the app's key
 * instead of the cookies and fingerprints that the web API's risk control
 * asks for. Collections, series and live rooms come from public web APIs.
 * Channels are users, identified by their numeric mid, videos by their BV ID.
 *
 * @import { Platform, PlatformChannel, PlatformFetch, PlatformItem, PlatformPage, PlatformPlaylist, PlatformResult } from './types.js'
 */

const PLATFORM = 'bilibili'
const APP_API_URL = 'https://app.bilibili.com'
const WEB_API_URL = 'https://api.bilibili.com'
const LIVE_API_URL = 'https://api.live.bilibili.com'
const WEB_URL = 'https://www.bilibili.com'
const SPACE_URL = 'https://space.bilibili.com'
const LIVE_URL = 'https://live.bilibili.com'
/** The public key and secret of Bilibili's Android app, which sign its API requests */
const APP_KEY = '1d8b6e7d45233436'
const APP_SECRET = '560c52ccd288fed045859ed18bffd973'
const APP_PARAMS = { build: '7000000', mobi_app: 'android', platform: 'android' }
const PAGE_SIZE = 20
/** The filters of the app's search, by those of `searchFilters.js` */
const SEARCH_ORDERS = /** @type {Record<string, string | undefined>} */ ({ popularity: 'click', date: 'pubdate' })
const SEARCH_DURATIONS = /** @type {Record<string, string | undefined>} */ ({ '-10': '1', '10-30': '2', '30-60': '3', '60-': '4' })
/** Videos per page of a collection, which the API lists at once */
const SEASON_PAGE_SIZE = 50
/** How many collections, and for how long, keep their videos for their later pages */
const SEASON_CACHE_SIZE = 4
/** Videos of one collection kept for its later pages, far more than a collection holds */
const MAX_SEASON_ITEMS = 10_000
const SEASON_CACHE_MS = 10 * 60_000
/** How many channels' live rooms one request looks up */
const LIVE_STATUS_BATCH = 50
/** How many channels' uploads the feed loads at once */
const FEED_CONCURRENCY = 4
/**
 * Codes of API answers when risk control rejects a request. Requests without
 * cookies get them at random from some web APIs, and pass when repeated.
 */
const RISK_CONTROL_CODES = new Set([-352, -412])
const RISK_CONTROL_ATTEMPTS = 3
/** Codes of API answers for users, collections and series that don't exist */
const NOT_FOUND_CODES = new Set([-404, 147002])

const MID_PATTERN = /^[1-9]\d{0,19}$/
const BVID_PATTERN = /^BV1[1-9A-HJ-NP-Za-km-z]{9}$/
const AID_PATTERN = /^[1-9]\d{0,19}$/
/** Collections (seasons) and series, which the API identifies separately */
const PLAYLIST_ID_PATTERN = /^(season|series):([1-9]\d{0,19})$/
/** Pages below a user's page that still show the user */
const SPACE_SUBPAGES = new Set(['article', 'audio', 'dynamic', 'favlist', 'lists', 'upload', 'video'])
/** Image sizes that Bilibili's image servers scale to */
const THUMBNAIL_SIZE = '@480w_270h_1c.webp'
const AVATAR_SIZE = '@176w_176h_1c.webp'

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isMid(value) {
  return typeof value === 'string' && MID_PATTERN.test(value)
}

/**
 * @param {unknown} value a number or string in an API response
 * @returns {string} the mid, or empty for other values
 */
function mid(value) {
  const id = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value
  return isMid(id) ? id : ''
}

/**
 * Text that the search marks its terms in with tags.
 * @param {unknown} value
 */
function plainText(value) {
  return decodeEntities(stripTags(text(value))).trim()
}

/**
 * An image on Bilibili's servers, scaled down where the server scales images.
 * Responses link some over plain HTTP or without a scheme.
 * @param {unknown} value
 * @param {string} [size] one of the sizes above
 */
function image(value, size = '') {
  if (typeof value === 'string' && value.length > MAX_HTTPS_URL_LENGTH) return ''
  const url = httpsUrl(text(value).replace(/^(?:http:)?\/\//, 'https://'))
  if (!url || !size) return url
  const parsed = new URL(url)
  const { hostname, pathname } = parsed
  const scalable = (hostname.endsWith('.hdslb.com') || hostname.endsWith('.biliimg.com')) &&
    pathname.startsWith('/bfs/') && !pathname.includes('@')
  if (!scalable) return url
  parsed.pathname += size
  // The size suffix must not push the address past the cap; the unscaled
  // image it names is still usable
  return parsed.href.length <= MAX_HTTPS_URL_LENGTH ? parsed.href : url
}

/**
 * Seconds from a length such as `1:02:03`, as the search lists them.
 * @param {unknown} value
 * @returns {number | undefined}
 */
function clockSeconds(value) {
  if (typeof value === 'number') return count(value)
  const parts = text(value).split(':')
  if (parts.length > 3 || !parts.every(part => /^\d{1,3}$/.test(part))) return undefined
  return parts.reduce((total, part) => total * 60 + Number(part), 0)
}

/**
 * The address of an API request that the app's key signs.
 * @param {string} path
 * @param {Record<string, string>} params
 */
function appUrl(path, params) {
  const query = Object.entries({ ...params, appkey: APP_KEY, ts: String(Math.floor(Date.now() / 1000)) })
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&')
  return `${APP_API_URL}${path}?${query}&sign=${bytesToHex(md5(utf8ToBytes(query + APP_SECRET)))}`
}

/**
 * @param {string} base
 * @param {string} path
 * @param {Record<string, string>} params
 */
function apiUrl(base, path, params) {
  return `${base}${path}?${new URLSearchParams(params)}`
}

/**
 * The data of an API answer.
 * @param {PlatformFetch} fetch
 * @param {string} url
 * @param {AbortSignal} [signal]
 * @returns {Promise<any>} the data, or null for users, collections and series that don't exist
 */
async function request(fetch, url, signal) {
  for (let attempt = 1; ; attempt++) {
    const response = await platformFetch(fetch, url, {}, signal)
    // Risk control answers some requests with an HTML page instead
    const rejected = response.status === 412
    if (rejected) try { await response.body?.cancel() } catch { /* Already gone */ }
    const answer = rejected ? null : await readPlatformResponse(response, 'Bilibili')
    if (rejected || RISK_CONTROL_CODES.has(answer?.code)) {
      if (attempt < RISK_CONTROL_ATTEMPTS) continue
      throw new Error('Bilibili\'s risk control rejected the request')
    }
    if (answer === null || NOT_FOUND_CODES.has(answer.code)) return null
    if (answer.code !== 0) throw new Error(`Bilibili returned code ${answer.code}`)
    return answer.data ?? null
  }
}

/**
 * @param {string} id
 * @returns {string}
 */
function channelUrl(id) {
  return `${SPACE_URL}/${id}`
}

/**
 * @param {{ bvid: unknown, title: unknown, cover: unknown, published: unknown, duration?: unknown, views?: unknown, author: string, channelId: string, authorAvatar?: string }} video
 * @returns {PlatformItem | null}
 */
function videoItem({ bvid, title, cover, published, duration, views, author, channelId, authorAvatar }) {
  if (typeof bvid !== 'string' || !BVID_PATTERN.test(bvid)) return null
  /** @type {PlatformItem} */
  const item = {
    platform: PLATFORM,
    id: bvid,
    url: `${WEB_URL}/video/${bvid}`,
    title: boundedText(plainText(title), MAX_TITLE_LENGTH) || boundedText(author, MAX_DISPLAY_NAME_LENGTH),
    author: boundedText(author, MAX_DISPLAY_NAME_LENGTH),
    channelId,
    thumbnail: image(cover, THUMBNAIL_SIZE),
    published: unixTimestamp(published)
  }
  if (authorAvatar) item.authorAvatar = authorAvatar
  const seconds = clockSeconds(duration)
  const viewCount = count(views)
  if (seconds !== undefined && seconds > 0) item.duration = seconds
  if (viewCount !== undefined) item.viewCount = viewCount
  return item
}

/**
 * An upload in a channel's list from the app API. Paid courses and videos
 * aren't on the video pages that yt-dlp plays.
 * @param {any} entry
 * @param {PlatformChannel} channel
 */
function uploadItem(entry, channel) {
  if (entry?.goto !== 'av' || entry.is_ugcpay === true || entry.ugc_pay === 1) return null
  return videoItem({
    bvid: entry.bvid,
    title: entry.title,
    cover: entry.cover,
    published: entry.ctime,
    duration: entry.duration,
    views: entry.play,
    // Videos made with others name them all
    author: channel.name,
    channelId: channel.id,
    authorAvatar: channel.avatar
  })
}

/**
 * The live stream of a live room, while it is live. Its ID changes with each
 * stream, so a watched stream doesn't mark the next one.
 * @param {any} status a room from the live status API
 * @returns {PlatformItem | null}
 */
function liveItem(status) {
  const roomId = typeof status?.room_id === 'number' && Number.isSafeInteger(status.room_id) && status.room_id > 0 ? status.room_id : 0
  const channelId = mid(status?.uid)
  if (status?.live_status !== 1 || !roomId || !channelId) return null
  const author = boundedText(status.uname, MAX_DISPLAY_NAME_LENGTH)
  const started = unixTimestamp(status.live_time)
  /** @type {PlatformItem} */
  const item = {
    platform: PLATFORM,
    id: `live${roomId}_${started ?? 0}`,
    url: `${LIVE_URL}/${roomId}`,
    title: boundedText(status.title, MAX_TITLE_LENGTH) || author,
    author,
    channelId,
    thumbnail: image(status.cover_from_user, THUMBNAIL_SIZE) || image(status.keyframe, THUMBNAIL_SIZE),
    published: started,
    isLive: true
  }
  const authorAvatar = image(status.face, AVATAR_SIZE)
  const category = boundedText(status.area_v2_name, MAX_DISPLAY_NAME_LENGTH)
  if (authorAvatar) item.authorAvatar = authorAvatar
  if (category) item.category = category
  return item
}

/**
 * The rooms of channels that have a live room, by channel ID.
 * @param {PlatformFetch} fetch
 * @param {string[]} ids
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ rooms: Map<string, any>, failed: Map<string, unknown> }>} `failed` has the
 * errors of the channels whose lookup failed, which may be live, by ID
 */
async function liveStatuses(fetch, ids, signal) {
  /** @type {Map<string, any>} */
  const rooms = new Map()
  /** @type {Map<string, unknown>} */
  const failed = new Map()
  const batches = []
  for (let start = 0; start < ids.length; start += LIVE_STATUS_BATCH) batches.push(ids.slice(start, start + LIVE_STATUS_BATCH))
  // Bounded like the feed's uploads: thousands of subscriptions would
  // otherwise fire every batch at the live API at once.
  await mapConcurrently(batches, FEED_CONCURRENCY, async (batch) => {
    const query = new URLSearchParams(batch.map(id => ['uids[]', id]))
    let data = null
    /** @type {unknown} */
    let failure = new Error('Bilibili returned no live rooms')
    try {
      data = await request(fetch, `${LIVE_API_URL}/room/v1/Room/get_status_info_by_uids?${query}`, signal)
    } catch (error) {
      if (signal?.aborted) throw error
      failure = error
    }
    // An answer without data is no list of rooms either
    if (data === null) {
      for (const id of batch) failed.set(id, failure)
      return
    }
    const wanted = new Set(batch)
    for (const room of Object.values(data && typeof data === 'object' ? data : {})) {
      const id = mid(room?.uid)
      // Only the rooms that were asked for, however many the answer names
      if (id && wanted.has(id)) rooms.set(id, room)
    }
  })
  return { rooms, failed }
}

/**
 * The live stream of a channel, or none when it isn't live or the lookup
 * failed, which doesn't fail the channel's page.
 * @param {PlatformFetch} fetch
 * @param {string} id
 * @param {AbortSignal} [signal]
 * @returns {Promise<PlatformItem | null>}
 */
async function channelLive(fetch, id, signal) {
  return liveItem((await liveStatuses(fetch, [id], signal)).rooms.get(id))
}

/**
 * A page of uploads from the app API. Continuations are the ID of the last
 * upload, after which the next page starts.
 * @param {any} archive the list in an answer of the app API
 * @param {PlatformChannel} channel
 * @returns {PlatformPage}
 */
function uploadsPage(archive, channel) {
  const entries = Array.isArray(archive?.item) ? archive.item : []
  // Only the page that was asked for: more entries than `ps` belong to the
  // next page, which starts after this page's last upload, and a response
  // naming far more must not mount them all
  const page = entries.slice(0, PAGE_SIZE)
  const last = text(page.at(-1)?.param)
  // The channel's page counts the uploads instead
  const hasNext = entries.length > PAGE_SIZE ||
    (typeof archive?.has_next === 'boolean' ? archive.has_next : (count(archive?.count) ?? 0) > entries.length)
  return {
    results: page.flatMap(entry => itemResults(uploadItem(entry, channel))),
    continuation: hasNext && AID_PATTERN.test(last) ? last : null
  }
}

/**
 * @param {PlatformFetch} fetch
 * @param {PlatformChannel} channel
 * @param {string | null} after the ID of the last upload of the page before
 * @param {AbortSignal} [signal]
 * @returns {Promise<PlatformPage>}
 */
async function loadUploads(fetch, channel, after, signal) {
  const params = { vmid: channel.id, order: 'pubdate', ps: String(PAGE_SIZE), mobi_app: APP_PARAMS.mobi_app, ...(after === null ? {} : { aid: after }) }
  return uploadsPage(await request(fetch, appUrl('/x/v2/space/archive/cursor', params), signal), channel)
}

/**
 * The live stream, where the channel is live, comes first.
 * @param {PlatformPage} page
 * @param {PlatformItem | null} live
 * @returns {PlatformPage}
 */
function withLive(page, live) {
  return live ? { ...page, results: [{ kind: 'item', item: live }, ...page.results] } : page
}

/**
 * @param {any} meta a collection or series in a channel's list of them
 * @param {'season' | 'series'} type
 * @param {PlatformChannel} channel
 * @param {string} [cover] the series' first video's, as series have none of their own
 * @returns {PlatformResult[]}
 */
function playlistResult(meta, type, channel, cover) {
  const id = mid(type === 'season' ? meta?.season_id : meta?.series_id)
  if (!id) return []
  /** @type {PlatformPlaylist} */
  const playlist = {
    platform: PLATFORM,
    id: `${type}:${id}`,
    url: `${SPACE_URL}/${channel.id}/lists/${id}?type=${type}`,
    title: boundedText(meta.title, MAX_TITLE_LENGTH) || boundedText(meta.name, MAX_TITLE_LENGTH),
    author: boundedText(channel.name, MAX_DISPLAY_NAME_LENGTH),
    channelId: channel.id,
    thumbnail: image(meta.cover || cover, THUMBNAIL_SIZE)
  }
  if (channel.avatar) playlist.authorAvatar = channel.avatar
  const itemCount = count(meta.total)
  if (itemCount !== undefined) playlist.itemCount = itemCount
  return [{ kind: 'playlist', playlist }]
}

/**
 * A page of a channel's collections and series, which share the pages.
 * @param {PlatformFetch} fetch
 * @param {PlatformChannel} channel
 * @param {string | null} continuation the number of the page
 * @param {AbortSignal} [signal]
 * @returns {Promise<PlatformPage>}
 */
async function loadPlaylists(fetch, channel, continuation, signal) {
  const page = continuationPage(continuation)
  if (page === null) return emptyPage()
  const data = await request(fetch, apiUrl(WEB_API_URL, '/x/polymer/web-space/seasons_series_list', {
    mid: channel.id, page_num: String(page), page_size: String(PAGE_SIZE)
  }), signal)
  const lists = data?.items_lists
  const seasons = Array.isArray(lists?.seasons_list) ? lists.seasons_list : []
  const series = Array.isArray(lists?.series_list) ? lists.series_list : []
  const total = count(lists?.page?.total) ?? 0
  // Collections and series share the page that was asked for: more than
  // `page_size` together belong to the next page, and a response naming far
  // more must not mount them all
  const pageSeasons = seasons.slice(0, PAGE_SIZE)
  const pageSeries = series.slice(0, PAGE_SIZE - pageSeasons.length)
  return {
    results: [
      ...pageSeasons.flatMap(season => playlistResult(season?.meta, 'season', channel)),
      ...pageSeries.flatMap(entry => playlistResult(entry?.meta, 'series', channel, entry?.archives?.[0]?.pic))
    ],
    continuation: seasons.length + series.length > PAGE_SIZE ||
      (seasons.length + series.length > 0 && page * PAGE_SIZE < total)
      ? String(page + 1)
      : null
  }
}

/**
 * A user from the app API's channel page.
 * @param {any} data
 * @param {string} id
 * @returns {PlatformChannel | null}
 */
function parseSpace(data, id) {
  const card = data?.card
  if (!card || mid(card.mid) !== id) return null
  /** @type {PlatformChannel} */
  const channel = { platform: PLATFORM, id, name: boundedText(card.name, MAX_DISPLAY_NAME_LENGTH) || id, url: channelUrl(id) }
  const avatar = image(card.face, AVATAR_SIZE)
  const description = boundedText(card.sign, MAX_CHANNEL_DESCRIPTION_LENGTH)
  const followerCount = count(card.fans)
  if (avatar) channel.avatar = avatar
  if (description) channel.description = description
  if (followerCount !== undefined) channel.followerCount = followerCount
  return channel
}

/**
 * A channel with its first page of uploads.
 * @param {PlatformFetch} fetch
 * @param {string} id
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ channel: PlatformChannel, uploads: PlatformPage } | null>}
 */
async function loadSpace(fetch, id, signal) {
  if (!isMid(id)) return null
  const data = await request(fetch, appUrl('/x/v2/space', { ...APP_PARAMS, vmid: id, ps: String(PAGE_SIZE) }), signal)
  const channel = parseSpace(data, id)
  return channel && { channel, uploads: uploadsPage(data.archive, channel) }
}

/**
 * A page of the app's search, which mixes videos with channels, live rooms
 * and other results. Continuations are the number of the next page.
 * @param {PlatformFetch} fetch
 * @param {string} query
 * @param {'videos' | 'channels'} type
 * @param {string | null} continuation
 * @param {AbortSignal} [signal]
 * @param {import('./types.js').PlatformSearchOptions} [options]
 * @returns {Promise<PlatformPage>}
 */
async function searchPage(fetch, query, type, continuation, signal, options) {
  const page = continuationPage(continuation)
  if (page === null) return emptyPage()
  const params = { ...APP_PARAMS, keyword: query, pn: String(page), ps: String(PAGE_SIZE) }
  if (type === 'channels') {
    const data = await request(fetch, appUrl('/x/v2/search/type', { ...params, type: '2' }), signal)
    const entries = Array.isArray(data?.items) ? data.items : []
    /** @type {PlatformResult[]} */
    // Only the page that was asked for, as in `uploadsPage`
    const results = entries.slice(0, PAGE_SIZE).flatMap((entry) => {
      const id = mid(entry?.param)
      if (entry?.goto !== 'author' || !id) return []
      /** @type {PlatformChannel} */
      const channel = { platform: PLATFORM, id, name: boundedText(plainText(entry.title), MAX_DISPLAY_NAME_LENGTH) || id, url: channelUrl(id) }
      const avatar = image(entry.cover, AVATAR_SIZE)
      const description = boundedText(entry.sign, MAX_CHANNEL_DESCRIPTION_LENGTH)
      const followerCount = count(entry.fans)
      if (avatar) channel.avatar = avatar
      if (description) channel.description = description
      if (followerCount !== undefined) channel.followerCount = followerCount
      return [{ kind: 'channel', channel }]
    })
    const pages = count(data?.pages) ?? 0
    return { results, continuation: entries.length > PAGE_SIZE || (entries.length > 0 && page < pages) ? String(page + 1) : null }
  }
  const order = Object.hasOwn(SEARCH_ORDERS, options?.sort ?? '') ? SEARCH_ORDERS[options?.sort ?? ''] : undefined
  const start = searchTimeStart(options?.time)
  const duration = Object.hasOwn(SEARCH_DURATIONS, options?.duration ?? '') ? SEARCH_DURATIONS[options?.duration ?? ''] : undefined
  const data = await request(fetch, appUrl('/x/v2/search', {
    ...params,
    ...(order ? { order } : {}),
    ...(start === null ? {} : { pubtime_begin_s: String(Math.floor(start / 1000)), pubtime_end_s: String(Math.floor(Date.now() / 1000)) }),
    ...(duration ? { duration_list: duration } : {})
  }), signal)
  const entries = Array.isArray(data?.item) ? data.item : []
  // Only the page that was asked for, as in `uploadsPage`
  const results = entries.slice(0, PAGE_SIZE).flatMap(entry => entry?.goto === 'av'
    ? itemResults(videoItem({
        bvid: entry.share?.video?.bvid,
        title: entry.title,
        cover: entry.cover,
        published: entry.ptime,
        duration: entry.duration,
        views: entry.play,
        author: boundedText(entry.author, MAX_DISPLAY_NAME_LENGTH),
        channelId: mid(entry.mid),
        authorAvatar: image(entry.face, AVATAR_SIZE)
      }))
    : [])
  // A short page is the last one; the app search names no page count for videos
  return { results, continuation: entries.length >= PAGE_SIZE ? String(page + 1) : null }
}

/**
 * A collection with all its videos, which the API lists at once.
 * @param {PlatformFetch} fetch
 * @param {string} id
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ playlist: PlatformPlaylist, items: PlatformItem[] } | null>}
 */
async function loadSeason(fetch, id, signal) {
  // The API lists every video at once, whatever page size it is asked for
  const data = await request(fetch, apiUrl(WEB_API_URL, '/x/space/fav/season/list', { season_id: id }), signal)
  const info = data?.info
  const channelId = mid(info?.upper?.mid)
  if (!info || !channelId) return null
  const author = boundedText(info.upper.name, MAX_DISPLAY_NAME_LENGTH)
  /** @type {PlatformPlaylist} */
  const playlist = {
    platform: PLATFORM,
    id: `season:${id}`,
    url: `${SPACE_URL}/${channelId}/lists/${id}?type=season`,
    title: boundedText(info.title, MAX_TITLE_LENGTH),
    author,
    channelId,
    thumbnail: image(info.cover, THUMBNAIL_SIZE)
  }
  const itemCount = count(info.media_count)
  if (itemCount !== undefined) playlist.itemCount = itemCount
  const medias = Array.isArray(data.medias) ? data.medias : []
  // The whole collection stays cached for its later pages, so an answer
  // naming far more videos than a collection holds keeps only its first
  // ones instead of retaining them all in each of the cached collections.
  // Entries without a usable video id don't spend that allowance, so a
  // run of them at the front can't push every showable video out.
  /** @type {PlatformItem[]} */
  const items = []
  for (const media of medias) {
    if (items.length >= MAX_SEASON_ITEMS) break
    const item = videoItem({
      bvid: media?.bvid,
      title: media?.title,
      cover: media?.cover,
      published: media?.pubtime,
      duration: media?.duration,
      views: media?.cnt_info?.play,
      author: boundedText(media?.upper?.name, MAX_DISPLAY_NAME_LENGTH) || author,
      channelId: mid(media?.upper?.mid) || channelId
    })
    if (item) items.push(item)
  }
  return { playlist, items }
}

/**
 * A series with a page of its videos, newest first. Series don't name their
 * channel, whose card loads alongside the videos.
 * @param {PlatformFetch} fetch
 * @param {string} id
 * @param {number} page
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ playlist: PlatformPlaylist, page: PlatformPage } | null>}
 */
async function loadSeries(fetch, id, page, signal) {
  const data = await request(fetch, apiUrl(WEB_API_URL, '/x/series/series', { series_id: id }), signal)
  const meta = data?.meta
  const channelId = mid(meta?.mid)
  if (!meta || !channelId) return null
  const [archives, card] = await Promise.all([
    request(fetch, apiUrl(WEB_API_URL, '/x/series/archives', {
      mid: channelId, series_id: id, pn: String(page), ps: String(PAGE_SIZE), sort: 'desc', only_normal: 'true'
    }), signal),
    request(fetch, apiUrl(WEB_API_URL, '/x/web-interface/card', { mid: channelId }), signal).catch((error) => {
      if (signal?.aborted) throw error
      return null
    })
  ])
  const author = boundedText(card?.card?.name, MAX_DISPLAY_NAME_LENGTH)
  const authorAvatar = image(card?.card?.face, AVATAR_SIZE)
  const entries = Array.isArray(archives?.archives) ? archives.archives : []
  // Only the page that was asked for, as in `uploadsPage`
  const items = entries.slice(0, PAGE_SIZE).flatMap(entry => videoItem({
    bvid: entry?.bvid,
    title: entry?.title,
    cover: entry?.pic,
    published: entry?.pubdate,
    duration: entry?.duration,
    views: entry?.stat?.view,
    author,
    channelId,
    authorAvatar
  }) ?? [])
  /** @type {PlatformPlaylist} */
  const playlist = {
    platform: PLATFORM,
    id: `series:${id}`,
    url: `${SPACE_URL}/${channelId}/lists/${id}?type=series`,
    title: boundedText(meta.name, MAX_TITLE_LENGTH),
    author,
    channelId,
    thumbnail: image(entries[0]?.pic, THUMBNAIL_SIZE)
  }
  if (authorAvatar) playlist.authorAvatar = authorAvatar
  const itemCount = count(meta.total)
  if (itemCount !== undefined) playlist.itemCount = itemCount
  const total = count(archives?.page?.total) ?? 0
  return {
    playlist,
    page: {
      results: items.flatMap(itemResults),
      continuation: entries.length > PAGE_SIZE || (entries.length > 0 && page * PAGE_SIZE < total) ? String(page + 1) : null
    }
  }
}

/**
 * Pages of a channel, at `space.bilibili.com/<mid>` and the mobile site's
 * `m.bilibili.com/space/<mid>`, without the pages of its collections.
 * @param {string} url
 * @returns {string | null}
 */
function parseChannelUrl(url) {
  const page = siteUrl(url, ['space.bilibili.com', 'm.bilibili.com'], { bareHost: true })
  if (!page) return null
  const segments = page.pathname.split('/').filter(Boolean)
  if (page.hostname === 'm.bilibili.com' && segments.shift() !== 'space') return null
  const [id, subpage, ...rest] = segments
  if (!isMid(id)) return null
  if (subpage === undefined) return id
  if (!SPACE_SUBPAGES.has(subpage) || rest.length > (subpage === 'upload' ? 1 : 0)) return null
  return id
}

/**
 * The collections whose first page loaded, by ID, so that their later pages
 * don't load the whole collection again.
 * @type {Map<string, { loaded: number, order: number, season: { playlist: PlatformPlaylist, items: PlatformItem[] } }>}
 */
const loadedSeasons = new Map()
let seasonLoadOrder = 0

/**
 * A collection for a page of it. The first page loads it again. Paging
 * renews the cached list's age and place, like media.ccc conferences, so
 * later pages slice the list the first page showed.
 * @param {PlatformFetch} fetch
 * @param {string} id
 * @param {number} page
 * @param {AbortSignal} [signal]
 */
async function seasonForPage(fetch, id, page, signal) {
  const cached = loadedSeasons.get(id)
  if (page > 1 && cached && Date.now() - cached.loaded < SEASON_CACHE_MS) {
    loadedSeasons.delete(id)
    loadedSeasons.set(id, { ...cached, loaded: Date.now() })
    return cached.season
  }
  const order = ++seasonLoadOrder
  const season = await loadSeason(fetch, id, signal)
  if (!season) return null
  // A load that started later already cached a newer list
  if ((loadedSeasons.get(id)?.order ?? 0) < order) {
    loadedSeasons.delete(id)
    loadedSeasons.set(id, { loaded: Date.now(), order, season })
    if (loadedSeasons.size > SEASON_CACHE_SIZE) loadedSeasons.delete(/** @type {string} */ (loadedSeasons.keys().next().value))
  }
  return season
}

/** @type {Platform} */
const bilibili = {
  ...getPlatformMetadata(PLATFORM),
  parseChannelUrl,

  async getChannel(fetch, id, signal) {
    return (await loadSpace(fetch, id, signal))?.channel ?? null
  },

  async getChannelPage(fetch, channel, tab, continuation, signal) {
    if (!isMid(channel.id)) return emptyPage()
    if (tab === 'playlists') return loadPlaylists(fetch, channel, continuation, signal)
    if (tab !== 'videos') return emptyPage()
    if (continuation !== null) {
      return AID_PATTERN.test(continuation) ? loadUploads(fetch, channel, continuation, signal) : emptyPage()
    }
    const [live, uploads] = await Promise.all([channelLive(fetch, channel.id, signal), loadUploads(fetch, channel, null, signal)])
    return withLive(uploads, live)
  },

  // The channel's page in the app API lists its first uploads
  async getChannelWithPage(fetch, id, tab, signal) {
    if (!isMid(id)) return null
    const live = tab === 'videos' ? channelLive(fetch, id, signal) : null
    // Unknown channels drop the live stream
    live?.catch(() => {})
    const space = await loadSpace(fetch, id, signal)
    if (!space) return null
    const { channel, uploads } = space
    const page = live
      ? live.then(stream => withLive(uploads, stream))
      : tab === 'playlists' ? loadPlaylists(fetch, channel, null, signal) : Promise.resolve(emptyPage())
    // Callers that moved on to another channel drop it too, and report its errors otherwise
    page.catch(() => {})
    return { channel, page }
  },

  async getLatestItems(fetch, channel, signal) {
    const page = await bilibili.getChannelPage(fetch, channel, 'videos', null, signal)
    return page.results.flatMap(result => result.kind === 'item' ? [result.item] : [])
  },

  // One request looks up the live rooms of many channels, and names the channels that have one.
  // Channels whose lookup failed fail too, so that they keep their live streams.
  async getFeed(fetch, channels, signal) {
    const { rooms, failed: unknownRooms } = await liveStatuses(fetch, channels.map(channel => channel.id).filter(isMid), signal)
    /** @type {PlatformChannel[]} */
    const current = []
    /** @type {PlatformItem[]} */
    const items = []
    const failed = new Map(unknownRooms)
    for (const { id } of channels) if (!isMid(id)) failed.set(id, new PlatformChannelNotFoundError('Bilibili'))
    await mapConcurrently(channels.filter(channel => !failed.has(channel.id)), FEED_CONCURRENCY, async (followed) => {
      const room = rooms.get(followed.id)
      const name = boundedText(room?.uname, MAX_DISPLAY_NAME_LENGTH)
      const avatar = image(room?.face, AVATAR_SIZE)
      /** @type {PlatformChannel} */
      const channel = name
        ? { platform: PLATFORM, id: followed.id, name, url: channelUrl(followed.id), ...(avatar ? { avatar } : {}) }
        : followed
      try {
        const uploads = await loadUploads(fetch, channel, null, signal)
        const live = liveItem(room)
        if (live) items.push(live)
        for (const result of uploads.results) if (result.kind === 'item') items.push(result.item)
        if (name) current.push(channel)
      } catch (error) {
        if (signal?.aborted) throw error
        failed.set(followed.id, error)
      }
    })
    return { channels: current, items, clips: [], failed }
  },

  search(fetch, query, type, continuation, signal, options) {
    const terms = query.trim()
    if (!terms || (type !== 'videos' && type !== 'channels')) return Promise.resolve(emptyPage())
    return searchPage(fetch, terms, type, continuation, signal, options)
  },

  // Collections list all their videos at once, which come in pages here, and series by page
  async getPlaylist(fetch, id, continuation, signal) {
    const match = PLAYLIST_ID_PATTERN.exec(typeof id === 'string' ? id : '')
    if (!match) return { playlist: null, page: emptyPage() }
    const [, type, playlistId] = match
    const page = continuationPage(continuation)
    if (page === null) return { playlist: null, page: emptyPage() }
    if (type === 'series') return await loadSeries(fetch, playlistId, page, signal) ?? { playlist: null, page: emptyPage() }
    const season = await seasonForPage(fetch, playlistId, page, signal)
    if (!season) return { playlist: null, page: emptyPage() }
    const items = season.items.slice((page - 1) * SEASON_PAGE_SIZE, page * SEASON_PAGE_SIZE)
    return {
      playlist: season.playlist,
      page: {
        results: items.flatMap(itemResults),
        continuation: page * SEASON_PAGE_SIZE < season.items.length ? String(page + 1) : null
      }
    }
  }
}

export default bilibili
