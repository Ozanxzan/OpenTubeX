import { boundEntryTextValue, boundInvidiousEntryText, createInvidiousFeedParsers, MAX_POST_TEXT_LENGTH, normalizeEntryCounts, normalizeLengthSeconds } from './invidious-feed-parsers'
import store from '../../store/index'
import { checkHistoryRepairResponse } from '../../../historyRepair'
import { getRelativeTimeFromDate } from '../utils'
import { isNullOrEmpty } from '../strings'
import { isRecord } from '../../../sharedUtils.js'
import { enrichFallbackInvidiousPublicationDates } from './invidious-channel-videos'
import { filterUnavailableInvidiousPlaylistVideos } from './invidious-playlists'
import { classifyInvidiousMusicMediaType } from '../player/musicMediaType'
import { getCompatibleAdaptiveFormats } from '../player/compatibleAdaptiveFormats'
import autolinker from 'autolinker'
import { FormatUtils, Misc, Player } from 'youtubei.js'
import { parseVideoClipsParams } from './shared'
import { ensureAndroidLocalNetworkAccess } from '../androidLocalNetwork.js'
import { createAbortError } from './requestErrors.js'
import { createInvalidApiResponseError, createInvidiousHttpError, formatApiFetchError } from './invidiousErrors.js'
import { waitForRequest } from './requestWait.js'
import { isRecoverableNetworkError, markNonNetworkError } from '../networkRecovery.js'
import {
  YatteeUnsupportedError,
  createYatteeResponseError,
  fillYatteeVideoAuthors,
  normalizeYatteeChannel,
  normalizeYatteeComments,
  normalizeYatteePlaylist,
  normalizeYatteeSearchItem,
  normalizeYatteeSuggestions,
  normalizeYatteeVideo
} from './yattee.js'
import i18n from '../../i18n/index'
import { MAX_PLATFORM_RESPONSE_BYTES, readLimitedText } from '../../../platforms/request.js'
import { boundedText, count, MAX_DISPLAY_NAME_LENGTH, MAX_TITLE_LENGTH } from '../../../platforms/normalize.js'
import { SEARCH_CHAR_LIMIT } from '../../../constants'
import { normalizeSearchSuggestions } from './search-suggestions.js'
import { boundedMediaUrl, limitMediaList, MAX_ALLOWED_REGIONS, MAX_CAPTION_TRACKS, MAX_CHANNEL_TABS, MAX_LATEST_VIDEOS, MAX_MEDIA_FORMATS, MAX_MUSIC_TRACKS, MAX_PAGE_ENTRIES, MAX_PLAYLIST_PAGE_VIDEOS, MAX_RECOMMENDED_VIDEOS, MAX_RELATED_CHANNELS, MAX_THUMBNAILS, MAX_VIDEO_KEYWORDS } from '../../../mediaLimits.js'
import { MAX_STORYBOARD_SPECS, MAX_STORYBOARD_URL_LENGTH } from '../../../main/ytDlpStoryboard.js'

const {
  parseInvidiousCommunityData,
  youtubeImageUrlToInvidious,
  normalizeInvidiousRecommendedVideos,
  normalizeManyInvidiousVideosAttributes,
  normalizeOneInvidiousVideoAttributes,
  setMultiplePublishedTimestamps,
  setPublishedTimestamp
} = createInvidiousFeedParsers(getCurrentInstanceUrl, () => !isYatteeBackend())
export { youtubeImageUrlToInvidious }

function isYatteeBackend() {
  return store.getters.getBackendPreference === 'yattee'
}

/** The record entries of a list field an instance sent, or none when it sent another shape. */
function objectList(value, limit) {
  return Array.isArray(value) ? value.slice(0, limit).filter(isRecord) : []
}

/** Media entries whose address is one to parse, store, or request. */
function mediaList(value, limit) {
  return objectList(value, limit).filter(entry => boundedMediaUrl(entry.url) !== null)
}

/**
 * A continuation goes back to the instance as a query parameter, so it
 * takes the bound of the address it rides in: another shape would go out
 * as "[object Object]", and an absurd one only fails the next page.
 * @param {unknown} value
 * @returns {string | null}
 */
function boundContinuation(value) {
  return boundedMediaUrl(value)
}

/** The thumbnail lists of one video entry, bounded like the video's own. */
function boundEntryThumbnails(entry) {
  if (Array.isArray(entry.videoThumbnails)) entry.videoThumbnails = mediaList(entry.videoThumbnails, MAX_THUMBNAILS)
  if (Array.isArray(entry.authorThumbnails)) entry.authorThumbnails = mediaList(entry.authorThumbnails, MAX_THUMBNAILS)
}

/** A retained page entry's own lists: its thumbnails and, for a playlist, its preview videos. */
function boundEntryLists(entry) {
  boundInvidiousEntryText(entry)
  normalizeEntryCounts(entry)
  normalizeLengthSeconds(entry)
  boundEntryThumbnails(entry)
  if (Array.isArray(entry.videos)) {
    entry.videos = objectList(entry.videos, MAX_PAGE_ENTRIES)
    entry.videos.forEach(video => {
      boundInvidiousEntryText(video)
      normalizeEntryCounts(video)
      normalizeLengthSeconds(video)
      boundEntryThumbnails(video)
    })
  }
}

/**
 * A channel, playlist or video response in another shape is no answer at all:
 * returning an empty one would hide it from the other backend's fallback and
 * leave callers holding an undefined ID. Lists in another shape read as empty.
 */
function invalidResponseError() {
  return createInvalidApiResponseError(new Error('Response is not an object'), {
    instanceUrl: getCurrentInstanceUrl(),
    isYattee: isYatteeBackend(),
    t: i18n.global.t
  })
}

/** Yattee channel tabs leave out the channel name, so it comes from a loaded channel page or the subscriptions. */
const yatteeChannelNames = new Map()
const MAX_YATTEE_CHANNEL_NAMES = 1000

/**
 * @param {string} channelId
 */
function getYatteeChannelName(channelId) {
  return yatteeChannelNames.get(channelId) ??
    store.getters.getSubscribedChannelsById.get(channelId)?.name ?? ''
}

/**
 * @param {string} feature
 */
function assertSupportedByYattee(feature) {
  if (isYatteeBackend()) {
    throw new YatteeUnsupportedError(feature)
  }
}

/**
 * An instance anyone can run must not exhaust memory with an endless answer,
 * so its JSON and RSS are read under the same cap as the platform lists, as
 * are YouTube's own RSS feeds. The largest answers, a full playlist or
 * channel tab, are a few megabytes.
 * @param {Response} response
 */
export function readInvidiousText(response) {
  return readLimitedText(response, MAX_PLATFORM_RESPONSE_BYTES)
}

/**
 * @param {Response} response
 */
export async function readInvidiousJson(response) {
  return JSON.parse(await readInvidiousText(response))
}

/**
 * @param {Response} response
 */
async function createYatteeApiError(response) {
  const error = createYatteeResponseError(response, await readInvidiousJson(response).catch(() => null))

  if (response.status === 401) {
    error.message = i18n.global.t('Yattee Server.Errors.Invalid credentials')
  } else if (response.status === 429) {
    error.message = i18n.global.t('Yattee Server.Errors.Rate limited')
  }

  return error
}

/** @typedef {{url: string, width: number, height: number}} InvidiousImageObject */
/** @typedef {{quality: string, url: string, width: number, height: number}} InvidiousThumbnailObject */
/** @typedef {{type: 'video', title: string, videoId: string, author: string, authorId: string, authorUrl: string, authorVerified: boolean, videoThumbnails: InvidiousThumbnailObject[], description: string?, descriptionHtml: string?, viewCount: number, viewCountText: string, lengthSeconds: number, published: number, publishedText: string, premiereTimestamp: number, liveNow: boolean, premium: boolean, isUpcoming: boolean, hasCaptions: boolean, is3d: boolean, is4k: boolean, is8k: boolean, isNew: boolean, isVr180: boolean, isVr360: boolean}} InvidiousVideoType */
/** @typedef {{type: 'channel', author: string, authorId: string, authorUrl: string, authorVerified: boolean, authorThumbnails: InvidiousThumbnailObject[], autoGenerated: boolean, subCount: number, videoCount: number, description: string, descriptionHtml: string}} InvidiousChannelObject */
/** @typedef {{type: 'playlist', title: string, playlistId: string, playlistThumbnail: string, author: string, authorId: string, authorUrl: string, authorVerified: boolean, videoCount: number, videos: {title: string, videoId: string, lengthSeconds: number, videoThumbnails: InvidiousThumbnailObject[]}[]}} InvidiousPlaylistObject */
/** @typedef {{type: 'hashtag', title: string, url: string, channelCount: number, videoCount: number}} InvidiousHashtagObject */

/**
 * @returns {string}
 */
function getCurrentInstanceUrl() {
  return store.getters.getApiServerUrl
}

/**
 * @param {string} uri
 */
export function getProxyUrl(uri) {
  const currentInstance = getCurrentInstanceUrl()

  const url = new URL(uri)
  const { origin } = url
  // Instances can be served under a path, so the origin alone does not show
  // whether the URL already goes through the instance
  if (origin === currentInstance || `${origin}${url.pathname}`.startsWith(`${currentInstance}/`)) {
    return url.toString()
  }
  if (!url.searchParams.has('host')) {
    // invidious requires host param to be filled with the origin of the stream
    url.searchParams.append('host', origin.replace('https://', ''))
  }
  return url.toString().replace(origin, currentInstance)
}

/**
 * IDs come from addresses and instance responses, so one must stay a single
 * path segment instead of adding path, query or fragment parts of its own.
 * @param {string} id
 */
export function encodeInvidiousApiId(id) {
  // A lone dot segment resolves away in a URL, even encoded, so keep it
  // from resolving; no real ID is a dot segment, and the server finds none
  return id === '.' || id === '..' ? encodeURIComponent(`${id}/`) : encodeURIComponent(id)
}

/**
 * @param {string | URL} url
 * @param {AbortSignal} [signal]
 */
export async function invidiousFetch(url, signal) {
  const requestUrl = String(url)
  const authorization = getServerAuthorization(requestUrl)
  // Yattee servers reject CORS preflights without credentials, which prevents
  // authenticated requests from the WebView. On iOS, WebKit's fetch can fail
  // before it sends anything, with only "Load failed", where the native client
  // reaches the same instance.
  if (process.env.IS_IOS || (process.env.IS_CAPACITOR && isYatteeBackend())) {
    const { capacitorHttpFetch } = await import('./capacitor-http')
    return await capacitorHttpFetch(requestUrl, {
      signal,
      allowHttp: true,
      ...(authorization ? { headers: { Authorization: authorization } } : {})
    })
  }

  if (process.env.IS_ANDROID) {
    if (signal?.aborted) throw createAbortError()
    await waitForRequest(ensureAndroidLocalNetworkAccess({ url: requestUrl }), signal)
  }

  if (authorization) {
    return fetch(requestUrl, {
      signal,
      // Electron's response-header hook runs too late to control the HTTP cache.
      cache: 'no-store',
      headers: {
        Authorization: authorization
      }
    })
  } else {
    return fetch(requestUrl, { signal })
  }
}

/**
 * The credentials of the server that `url` belongs to, read in the same tick
 * as the URL, so a backend switch can't send them to another server.
 * @param {string} url
 */
function getServerAuthorization(url) {
  const isOn = (/** @type {string} */ base) => base !== '' && (url === base || url.startsWith(`${base}/`) || url.startsWith(`${base}?`))
  if (isOn(store.getters.getApiServerUrl)) return store.getters.getApiServerAuthorization
  if (isOn(store.getters.getCurrentInvidiousInstanceUrl)) return store.getters.getCurrentInvidiousInstanceAuthorization
  return null
}

function invidiousAPICall({ resource, id = '', params = {}, doLogError = true, subResource = '', signal }) {
  const isYattee = isYatteeBackend()
  const instanceUrl = getCurrentInstanceUrl()
  if (instanceUrl === '') {
    return Promise.reject(new Error(
      isYattee
        ? i18n.global.t('Yattee Server.Errors.Not configured')
        : i18n.global.t('Invidious.Errors.Not configured')
    ))
  }

  return new Promise((resolve, reject) => {
    // Yattee servers redirect paths with a trailing slash, using the wrong scheme behind TLS proxies
    const path = isYattee && id === '' ? resource : resource + '/' + encodeInvidiousApiId(id)
    const requestUrl = instanceUrl + '/api/v1/' + path + (!isNullOrEmpty(subResource) ? `/${subResource}` : '') + '?' + new URLSearchParams(params).toString()
    invidiousFetch(requestUrl, signal)
      .catch((error) => {
        const formatted = formatApiFetchError(error, {
          instanceUrl,
          isYattee,
          isWeb: !process.env.IS_NATIVE,
          t: i18n.global.t
        })
        if (formatted !== error && !isRecoverableNetworkError(error)) {
          markNonNetworkError(formatted)
        }
        throw formatted
      })
      .then(async (response) => {
        if (!response.ok) {
          // Yattee servers report errors with HTTP status codes and a `detail` message
          if (isYattee) {
            throw await createYatteeApiError(response)
          }
          const json = await readInvidiousJson(response).catch((error) => {
            if (signal?.aborted || error?.name === 'AbortError') throw error
            return null
          })
          if (json !== null) return json
          throw createInvidiousHttpError(response.status, {
            instanceUrl,
            t: i18n.global.t
          })
        }

        return readInvidiousJson(response).catch((error) => {
          // Cancellation and connections that drop while reading the body keep their own error
          if (!(error instanceof SyntaxError)) throw error
          throw createInvalidApiResponseError(error, { instanceUrl, isYattee, t: i18n.global.t })
        })
      })
      .then((json) => {
        if (json?.error !== undefined) {
          // community is empty, no need to display error.
          // This code can be removed when: https://github.com/iv-org/invidious/issues/3814 is reolved
          if (json.error === 'This channel hasn\'t posted yet') {
            resolve({ comments: [] })
          } else {
            throw new Error(json.error)
          }
        }
        resolve(json)
      })
      .catch((error) => {
        if (doLogError && !signal?.aborted) {
          console.error('Invidious API error', requestUrl, error)
        }
        reject(error)
      })
  })
}

async function resolveUrl(url, signal) {
  return await invidiousAPICall({
    resource: 'resolveurl',
    params: {
      url
    },
    doLogError: false,
    signal
  })
}

/**
 * Whether a channel lookup failed before the server could say if the channel
 * exists, so another backend can still find it: a connection that failed or
 * was cancelled, or an error page or response that isn't the API's. The API's
 * own errors, and a Yattee server's missing handle, mean there is no channel.
 * @param {any} error
 */
function isFailedChannelLookup(error) {
  return error?.cause !== undefined || error?.name === 'AbortError' || isRecoverableNetworkError(error) ||
    (Number.isInteger(error?.status) && error.status !== 400 && error.status !== 404)
}

/**
 * Gets the channel ID for a channel URL
 * used to get the ID for channel usernames and handles
 * @param {string} url
 * @param {object} [options]
 * @param {boolean} [options.throwOnRequestFailure] whether a failed request throws
 *   instead of reading as an address without a channel
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<string?>} channel ID
 */
export async function invidiousGetChannelId(url, { throwOnRequestFailure = false, signal } = {}) {
  if (isYatteeBackend()) {
    return await yatteeGetChannelId(url, throwOnRequestFailure, signal)
  }

  try {
    const response = await resolveUrl(url, signal)

    if (response.pageType === 'WEB_PAGE_TYPE_CHANNEL') {
      return response.ucid
    } else {
      return null
    }
  } catch (error) {
    if (signal?.aborted || (throwOnRequestFailure && isFailedChannelLookup(error))) throw error
    return null
  }
}

/**
 * Yattee servers can't resolve URLs, but they look channels up by their handles.
 * @param {string} url
 * @param {boolean} throwOnRequestFailure
 * @param {AbortSignal} [signal]
 * @returns {Promise<string?>} channel ID
 */
async function yatteeGetChannelId(url, throwOnRequestFailure, signal) {
  try {
    const { pathname } = new URL(url)
    const channelId = /^\/channel\/(UC[\w-]{22})(?:\/|$)/.exec(pathname)?.[1]
    if (channelId) return channelId

    // Handles can arrive percent-encoded, like `/%40name`
    const handle = /^\/(?:@|%40)([^/]+)(?:\/|$)/i.exec(pathname)?.[1]
    if (!handle) return null

    // The path keeps the handle encoded; the API call encodes it as one segment again
    const channel = await invidiousAPICall({ resource: 'channels', id: '@' + decodeURIComponent(handle), doLogError: false, signal })
    return channel.authorId ?? null
  } catch (error) {
    if (signal?.aborted || (throwOnRequestFailure && isFailedChannelLookup(error))) throw error
    return null
  }
}

/**
 * @param {string} channelId
 * @param {AbortSignal} [signal]
 * @returns {Promise<{
 *  author: string,
 *  authorId: string,
 *  authorUrl: string,
 *  authorVerified: boolean,
 *  authorBanners: InvidiousImageObject[],
 *  authorThumbnails: InvidiousImageObject[],
 *  subCount: number | null,
 *  totalViews: number | null,
 *  joined: number,
 *  autoGenerated: boolean,
 *  isFamilyFriendly: boolean,
 *  description: string,
 *  descriptionHtml: string,
 *  allowedRegions: string[],
 *  tabs: ('home' | 'videos' | 'shorts' | 'live' | 'podcasts' | 'releases' | 'courses' | 'shows' | 'playlists' | 'community')[],
 *  latestVideos: InvidiousVideoType[],
 *  relatedChannels: InvidiousChannelObject[]
 * }>}
 */
export async function invidiousGetChannelInfo(channelId, signal) {
  const channelInfo = await invidiousAPICall({
    resource: 'channels',
    id: channelId,
    signal,
  })

  if (!isRecord(channelInfo)) throw invalidResponseError()

  let channel
  if (isYatteeBackend()) {
    channel = normalizeYatteeChannel(channelInfo, getCurrentInstanceUrl())
  } else {
    channel = channelInfo
    channel.tabs = limitMediaList(channel.tabs, MAX_CHANNEL_TABS).map(tab => {
      if (tab === 'streams') return 'live'
      if (tab === 'posts') return 'community'
      return tab
    })
  }
  // Callers take the ID and thumbnails as given, so a missing one keeps the
  // requested ID and an empty list instead of undefined.
  channel.authorId ||= channelId
  // A broken count hides its row (null) instead of showing NaN or ∞, and a
  // fractional or huge one must not reach the plural choice or the label.
  channel.totalViews = count(channel.totalViews) ?? null
  channel.subCount = count(channel.subCount) ?? null
  // Joined is epoch seconds and 0 means unknown: anything else broken would
  // become NaN in the saved channel index, or an empty Joined row when the
  // value is infinite or past the Date range once read as milliseconds.
  channel.joined = Number.isFinite(channel.joined) && channel.joined > 0 && channel.joined <= 8.64e12
    ? channel.joined
    : 0
  channel.authorThumbnails = objectList(channel.authorThumbnails, MAX_THUMBNAILS)
  channel.authorBanners = objectList(channel.authorBanners, MAX_THUMBNAILS)
  channel.latestVideos = objectList(channel.latestVideos, MAX_LATEST_VIDEOS)
  channel.latestVideos.forEach(boundEntryLists)
  boundInvidiousEntryText(channel)
  if ('descriptionHtml' in channel) channel.descriptionHtml = boundEntryTextValue(channel.descriptionHtml, MAX_POST_TEXT_LENGTH)
  channel.relatedChannels = objectList(channel.relatedChannels, MAX_RELATED_CHANNELS)
  for (const related of channel.relatedChannels) {
    boundInvidiousEntryText(related)
    normalizeEntryCounts(related)
    related.authorThumbnails = objectList(related.authorThumbnails, MAX_THUMBNAILS)
  }

  if (isYatteeBackend()) {
    yatteeChannelNames.delete(channel.authorId)
    yatteeChannelNames.set(channel.authorId, channel.author)
    // Channels are added as they are visited; subscriptions still name the others.
    if (yatteeChannelNames.size > MAX_YATTEE_CHANNEL_NAMES) yatteeChannelNames.delete(yatteeChannelNames.keys().next().value)
  }
  return channel
}

/**
 * @param {string} tab
 * @param {string} channelId
 * @param {string | undefined | null} continuation
 * @param {string | undefined} sortBy
 * @param {AbortSignal} [signal]
 */
async function getInvidiousChannelTab(tab, channelId, continuation, sortBy, signal) {
  const params = {}

  if (isYatteeBackend() && !['videos', 'shorts', 'streams', 'playlists'].includes(tab)) {
    throw new YatteeUnsupportedError(`the ${tab} channel tab`)
  }

  if (continuation) {
    params.continuation = continuation
  }

  if (sortBy) {
    params.sort_by = sortBy
  }

  const response = await invidiousAPICall({
    resource: 'channels',
    id: channelId,
    subResource: tab,
    params,
    signal,
  })
  if (!isRecord(response)) return {}
  response.continuation = boundContinuation(response.continuation)
  return response
}

/**
 * @param {string} channelId
 * @param {string | undefined} sortBy
 * @param {string | undefined | null} continuation
 * @param {{signal?: AbortSignal, enrichPublicationDates?: boolean}} [options]
 */
export async function getInvidiousChannelVideos(channelId, sortBy, continuation, { signal, enrichPublicationDates = true } = {}) {
  /** @type {{continuation: string?, videos: InvidiousVideoType[]}}  */
  const response = await getInvidiousChannelTab('videos', channelId, continuation, sortBy, signal)
  response.videos = objectList(response?.videos, MAX_PAGE_ENTRIES)
  response.videos.forEach(boundEntryLists)

  if (isYatteeBackend()) {
    fillYatteeVideoAuthors(response.videos, channelId, getYatteeChannelName(channelId))
  }
  normalizeManyInvidiousVideosAttributes(response.videos, channelId)
  setMultiplePublishedTimestamps(response.videos)
  if (enrichPublicationDates) {
    response.videos = await enrichFallbackInvidiousPublicationDates(
      response.videos,
      invidiousGetVideoInformation
    )
  }

  return response
}

/**
 * @param {string} channelId
 * @param {string | undefined} sortBy
 * @param {string | undefined | null} continuation
 * @param {AbortSignal} [signal]
 */
export async function getInvidiousChannelShorts(channelId, sortBy, continuation, signal) {
  /** @type {{continuation: string?, videos: InvidiousVideoType[]}}  */
  const response = await getInvidiousChannelTab('shorts', channelId, continuation, sortBy, signal)
  response.videos = objectList(response?.videos, MAX_PAGE_ENTRIES)
  response.videos.forEach(boundEntryLists)

  if (isYatteeBackend()) {
    fillYatteeVideoAuthors(response.videos, channelId, getYatteeChannelName(channelId))
  }

  // workaround for Invidious sending incorrect information
  // https://github.com/iv-org/invidious/issues/3801
  response.videos.forEach(video => {
    normalizeLengthSeconds(video)
    video.isUpcoming = false
    video.isShort = true
    delete video.published
    delete video.premiereTimestamp
  })

  return response
}

/**
 * @param {string} channelId
 * @param {string | undefined} sortBy
 * @param {string | undefined | null} continuation
 * @param {AbortSignal} [signal]
 */
export async function getInvidiousChannelLive(channelId, sortBy, continuation, signal) {
  /** @type {{continuation: string?, videos: InvidiousVideoType[]}}  */
  const response = await getInvidiousChannelTab('streams', channelId, continuation, sortBy, signal)
  response.videos = objectList(response?.videos, MAX_PAGE_ENTRIES)
  response.videos.forEach(boundEntryLists)

  if (isYatteeBackend()) {
    fillYatteeVideoAuthors(response.videos, channelId, getYatteeChannelName(channelId))
  }

  normalizeManyInvidiousVideosAttributes(response.videos, channelId)
  setMultiplePublishedTimestamps(response.videos)

  return response
}

/**
 * @param {string} channelId
 * @param {string | undefined} sortBy
 * @param {string | undefined | null} continuation
 * @param {AbortSignal} [signal]
 */
export async function getInvidiousChannelPlaylists(channelId, sortBy, continuation, signal) {
  /** @type {{continuation: string?, playlists: InvidiousPlaylistObject[]}} */
  const response = await getInvidiousChannelTab('playlists', channelId, continuation, sortBy, signal)
  response.playlists = objectList(response.playlists, MAX_PAGE_ENTRIES)
  response.playlists.forEach(boundEntryLists)
  return response
}

/**
 * @param {string} channelId
 * @param {string | undefined | null} continuation
 * @param {AbortSignal} [signal]
 */
export async function getInvidiousChannelReleases(channelId, continuation, signal = undefined) {
  /** @type {{continuation: string?, playlists: InvidiousPlaylistObject[]}} */
  const releases = await getInvidiousChannelTab('releases', channelId, continuation, undefined, signal)

  releases.playlists = objectList(releases.playlists, MAX_PAGE_ENTRIES)
  for (const releasePlaylist of releases.playlists) {
    releasePlaylist.isAlbum = true
    boundEntryLists(releasePlaylist)
  }
  return releases
}

/**
 * @param {string} channelId
 * @param {string | undefined | null} continuation
 * @param {AbortSignal} [signal]
 */
export async function getInvidiousChannelPodcasts(channelId, continuation, signal = undefined) {
  /** @type {{continuation: string?, playlists: InvidiousPlaylistObject[]}} */
  const podcasts = await getInvidiousChannelTab('podcasts', channelId, continuation, undefined, signal)

  podcasts.playlists = objectList(podcasts.playlists, MAX_PAGE_ENTRIES)
  for (const podcastPlaylist of podcasts.playlists) {
    podcastPlaylist.isPodcast = true
    boundEntryLists(podcastPlaylist)
  }
  return podcasts
}

/**
 * @param {string} channelId
 * @param {string | undefined | null} continuation
 * @param {AbortSignal} [signal]
 */
export async function getInvidiousChannelCourses(channelId, continuation, signal = undefined) {
  /** @type {{continuation: string?, playlists: InvidiousPlaylistObject[]}} */
  const courses = await getInvidiousChannelTab('courses', channelId, continuation, undefined, signal)
  courses.playlists = objectList(courses.playlists, MAX_PAGE_ENTRIES)
  for (const coursePlaylist of courses.playlists) {
    coursePlaylist.isCourse = true
    boundEntryLists(coursePlaylist)
  }
  return courses
}

/**
 * @param {string} channelId
 * @param {string | undefined | null} continuation
 * @param {AbortSignal} [signal]
 */
export async function getInvidiousChannelShows(channelId, continuation, signal = undefined) {
  /** @type {{continuation: string?, playlists: InvidiousPlaylistObject[]}} */
  const shows = await getInvidiousChannelTab('shows', channelId, continuation, undefined, signal)
  shows.playlists = objectList(shows.playlists, MAX_PAGE_ENTRIES)
  for (const showPlaylist of shows.playlists) {
    showPlaylist.isShow = true
    boundEntryLists(showPlaylist)
  }
  return shows
}

/**
 * @param {string} channelId
 * @param {string} query
 * @param {number} page
 * @param {AbortSignal} [signal]
 */
export async function searchInvidiousChannel(channelId, query, page, signal = undefined) {
  /** @type {(InvidiousVideoType | InvidiousPlaylistObject)[]} */
  let response = await invidiousAPICall({
    resource: 'channels',
    id: channelId,
    subResource: 'search',
    params: {
      q: query,
      page
    },
    signal
  })

  // Yattee servers wrap the results like the channel tabs do
  if (isYatteeBackend() && !Array.isArray(response)) {
    response = fillYatteeVideoAuthors(objectList(response?.videos, MAX_PAGE_ENTRIES), channelId, getYatteeChannelName(channelId))
  }
  response = objectList(response, MAX_PAGE_ENTRIES)

  response.forEach((item) => {
    boundEntryLists(item)
    if (item.type === 'video') {
      normalizeOneInvidiousVideoAttributes(item, channelId)
      setPublishedTimestamp(item)
    }
  })

  return response
}

/**
 * @param {string} playlistId
 * @param {number} [page]
 * @param {AbortSignal} [signal]
 * @returns {Promise<{
 *  title: string,
 *  playlistId: string,
 *  author: string,
 *  authorId: string,
 *  authorThumbnails: InvidiousImageObject[],
 *  description: string,
 *  descriptionHtml: string,
 *  videoCount: number,
 *  viewCount: number,
 *  updated: number | null,
 *  videos: {
 *    title: string,
 *    videoId: string,
 *    author: string,
 *    authorId: string,
 *    authorUrl: string,
 *    videoThumbnails: InvidiousThumbnailObject[],
 *    index: number,
 *    lengthSeconds: number
 *  }[],
 *  pageVideoCount: number
 * }>}
 */
export async function invidiousGetPlaylistInfo(playlistId, page, signal) {
  if (isYatteeBackend()) {
    return await yatteeGetPlaylistInfo(playlistId, page, signal)
  }

  const playlist = await invidiousAPICall({
    resource: 'playlists',
    id: playlistId,
    params: page == null ? {} : { page },
    signal,
  })

  if (!isRecord(playlist)) throw invalidResponseError()
  boundInvidiousEntryText(playlist)
  if ('descriptionHtml' in playlist) playlist.descriptionHtml = boundEntryTextValue(playlist.descriptionHtml, MAX_POST_TEXT_LENGTH)
  playlist.authorThumbnails = objectList(playlist.authorThumbnails, MAX_THUMBNAILS)
  playlist.videos = objectList(playlist.videos, MAX_PLAYLIST_PAGE_VIDEOS)
  playlist.pageVideoCount = playlist.videos.length
  playlist.videos = filterUnavailableInvidiousPlaylistVideos(playlist.videos)
  playlist.videos.forEach(boundEntryLists)
  // RD playlists redirect to /mixes, which returns only title, mixId and videos.
  // Expose the returned batch as a playlist to both the playlist page and player.
  if (playlist.mixId != null) {
    Object.assign(playlist, {
      playlistId: playlist.mixId,
      author: '',
      authorId: '',
      authorThumbnails: [],
      description: '',
      descriptionHtml: '',
      videoCount: playlist.videos.length,
      viewCount: -1,
      updated: null,
    })
  }
  // A broken count falls back to the videos in hand, and a broken view
  // count hides its row (-1), instead of reaching the plural choice.
  playlist.videoCount = count(playlist.videoCount) ?? playlist.videos.length
  playlist.viewCount = count(playlist.viewCount) ?? -1
  normalizeManyInvidiousVideosAttributes(playlist.videos)
  setMultiplePublishedTimestamps(playlist.videos)

  return playlist
}

/**
 * The first page of a Yattee server playlist already contains all of its videos.
 * @param {string} playlistId
 * @param {number} [page]
 */
async function yatteeGetPlaylistInfo(playlistId, page, signal) {
  if (page != null && page > 1) {
    return { playlistId, videos: [], pageVideoCount: 0 }
  }

  const response = await invidiousAPICall({ resource: 'playlists', id: playlistId, signal })
  if (!isRecord(response)) throw invalidResponseError()
  const playlist = normalizeYatteePlaylist(response, getCurrentInstanceUrl())
  boundInvidiousEntryText(playlist)
  playlist.videos.forEach(boundInvidiousEntryText)

  playlist.videos = filterUnavailableInvidiousPlaylistVideos(playlist.videos)
  playlist.pageVideoCount = playlist.videos.length
  // YouTube's count includes the unavailable videos that the server leaves out
  playlist.videoCount = playlist.videos.length
  normalizeManyInvidiousVideosAttributes(playlist.videos)
  setMultiplePublishedTimestamps(playlist.videos)

  return playlist
}

/** Fetch only related metadata from the configured instance. */
export async function getInvidiousRelatedVideos(videoId, signal) {
  const response = await invidiousAPICall({ resource: 'videos', id: videoId, params: { fields: 'recommendedVideos' }, signal })
  const videos = objectList(response?.recommendedVideos, MAX_RECOMMENDED_VIDEOS)
  videos.forEach(boundEntryThumbnails)
  normalizeInvidiousRecommendedVideos(videos)
  return videos.map(video => ({ ...video, type: 'video' }))
}

/** Request only the streams needed for a muted preview, without backend fallback. */
export async function getInvidiousPreviewFormats(videoId, signal) {
  const yattee = isYatteeBackend()
  const proxy = store.getters.getYatteeProxyVideos
  const server = getCurrentInstanceUrl()
  const response = await invidiousAPICall({
    resource: 'videos',
    id: videoId,
    params: yattee
      ? { proxy: String(proxy) }
      : { fields: 'videoId,liveNow,isUpcoming,isPostLiveDvr,adaptiveFormats,formatStreams' },
    doLogError: false,
    signal
  })
  if (response?.videoId !== videoId || response.liveNow || response.isUpcoming || response.isPostLiveDvr) return []
  const video = yattee ? normalizeYatteeVideo(response, server, proxy) : response
  return [...mediaList(video?.adaptiveFormats, MAX_MEDIA_FORMATS), ...mediaList(video?.formatStreams, MAX_MEDIA_FORMATS)]
}

/**
 * The fields the watch page takes as given, in the shape it expects.
 * @param {object} video
 */
function finishVideoInformation(video) {
  if (typeof video.title !== 'string') video.title = ''
  // The watch page renders the title, author, and description whole, so
  // they are cut like a feed entry's, the HTML description like a
  // channel's or playlist's, instead of being retained absurdly long
  boundInvidiousEntryText(video)
  normalizeEntryCounts(video)
  // The watch page saves this length to the history record as given
  normalizeLengthSeconds(video)
  if ('descriptionHtml' in video) video.descriptionHtml = boundEntryTextValue(video.descriptionHtml, MAX_POST_TEXT_LENGTH)
  // The watch page sweeps and builds from these lists whole, so they are
  // capped at this boundary, with addresses past the bound dropped
  video.formatStreams = mediaList(video.formatStreams, MAX_MEDIA_FORMATS)
  video.adaptiveFormats = mediaList(video.adaptiveFormats, MAX_MEDIA_FORMATS)
  video.captions = mediaList(video.captions, MAX_CAPTION_TRACKS)
  video.videoThumbnails = mediaList(video.videoThumbnails, MAX_THUMBNAILS)
  video.authorThumbnails = mediaList(video.authorThumbnails, MAX_THUMBNAILS)
  video.hlsUrl = boundedMediaUrl(video.hlsUrl)
  video.dashUrl = boundedMediaUrl(video.dashUrl)
  video.recommendedVideos = objectList(video.recommendedVideos, MAX_RECOMMENDED_VIDEOS)
  video.recommendedVideos.forEach(boundEntryThumbnails)
  video.keywords = limitMediaList(video.keywords, MAX_VIDEO_KEYWORDS)
    .filter(keyword => typeof keyword === 'string')
    .map(keyword => boundEntryTextValue(keyword, MAX_TITLE_LENGTH))
  video.allowedRegions = limitMediaList(video.allowedRegions, MAX_ALLOWED_REGIONS)
  video.musicTracks = objectList(video.musicTracks, MAX_MUSIC_TRACKS)
  // The credited fields render whole in the description, so each is cut
  // like a platform title or display name at this boundary too, instead of
  // an absurd one being retained in the video object until it renders
  const musicTrackFieldLimits = [['song', MAX_TITLE_LENGTH], ['artist', MAX_DISPLAY_NAME_LENGTH], ['album', MAX_TITLE_LENGTH], ['license', MAX_TITLE_LENGTH]]
  for (const track of video.musicTracks) {
    for (const [field, maxLength] of musicTrackFieldLimits) {
      if (Object.hasOwn(track, field)) track[field] = boundedText(track[field], maxLength)
    }
  }
  // A video has a few storyboard levels, and a sheet address past the
  // bound is not one to keep, as on the Yattee side
  video.storyboards = objectList(video.storyboards, MAX_STORYBOARD_SPECS)
  for (const storyboard of video.storyboards) {
    for (const field of ['url', 'templateUrl']) {
      if (Object.hasOwn(storyboard, field) &&
        (typeof storyboard[field] !== 'string' || storyboard[field].length > MAX_STORYBOARD_URL_LENGTH)) {
        storyboard[field] = ''
      }
    }
  }
  normalizeInvidiousRecommendedVideos(video.recommendedVideos)
  video.musicMediaType = classifyInvidiousMusicMediaType(video)
  return video
}

/**
 * @param {string} videoId
 * @returns {Promise<{
 *  error: string,
 *  type: 'video' | 'published',
 *  title: string,
 *  videoId: string,
 *  videoThumbnails: InvidiousThumbnailObject[],
 *  storyboards: {
 *    url: string,
 *    templateUrl: string,
 *    width: number,
 *    height: number,
 *    count: number,
 *    interval: number,
 *    storyboardWidth: number,
 *    storyboardHeight: number,
 *    storyboardCount: number
 *  }[],
 *  description: string,
 *  descriptionHtml: string,
 *  published: number,
 *  publishedText: string,
 *  keywords: string[],
 *  viewCount: number,
 *  likeCount: number,
 *  dislikeCount: number,
 *  paid: boolean,
 *  premium: boolean,
 *  isFamilyFriendly: boolean | null,
 *  allowedRegions: string[],
 *  genre: string,
 *  genreUrl: string,
 *  author: string,
 *  authorId: string
 *  authorUrl: string,
 *  authorVerified: boolean,
 *  authorThumbnails: InvidiousImageObject[],
 *  subCountText: string,
 *  lengthSeconds: number,
 *  allowRatings: boolean,
 *  rating: number,
 *  isListed: boolean,
 *  liveNow: boolean,
 *  isPostLiveDvr: boolean,
 *  isUpcoming: boolean,
 *  dashUrl: string,
 *  premiereTimestamp: number?,
 *  hlsUrl: string?,
 *  adaptiveFormats: {
 *    index: string,
 *    bitrate: string,
 *    init: string,
 *    url: string,
 *    itag: string,
 *    type; string,
 *    clen: string,
 *    lmt: string,
 *    projectionType: string,
 *    container: string,
 *    encoding: string,
 *    qualityLabel: string?,
 *    fps: number?,
 *    size: string?,
 *    resolution: string?,
 *    targetDurationSec: int?,
 *    maxDvrDurationSec: int?,
 *    audioQuality: string?,
 *    audioSampleRate: string?,
 *    audioChannels: string?,
 *    colorInfo: string?,
 *    captionTrack: string?
 *  }[],
 *  formatStreams: {
 *    url: string,
 *    itag: string,
 *    type: string,
 *    quality: string,
 *    bitrate: string?,
 *    fps: int?,
 *    container: string,
 *    encoding: string,
 *    qualityLabel: string,
 *    resolution: string,
 *    size: string
 *  }[],
 *  captions: {
 *    label: string,
 *    language_code: string,
 *    url: string
 *  }[],
 *  musicTracks: {
 *    song: string,
 *    artist: string,
 *    album: string,
 *    license: string
 *  }[]?,
 *  musicMediaType: import('../player/musicMediaType').MusicMediaType,
 *  recommendedVideos: InvidiousVideoType[]
 * }>}
 */
export async function invidiousGetVideoInformation(videoId, signal = undefined) {
  if (isYatteeBackend()) {
    const proxyVideos = store.getters.getYatteeProxyVideos
    const response = await invidiousAPICall({
      resource: 'videos',
      id: videoId,
      params: { proxy: String(proxyVideos) },
      signal,
    })
    if (!isRecord(response)) throw invalidResponseError()
    const video = normalizeYatteeVideo(response, getCurrentInstanceUrl(), proxyVideos)
    return finishVideoInformation(video)
  }

  const video = await invidiousAPICall({
    resource: 'videos',
    id: videoId,
    signal,
  })
  if (!isRecord(video)) throw invalidResponseError()

  // Invidious reports false when YouTube omits the player microformat, which also
  // supplies the category and allowed regions. Age-restricted videos fail outright.
  if (video.isFamilyFriendly === false && !video.genre && video.allowedRegions?.length === 0) {
    video.isFamilyFriendly = null
  }

  return finishVideoInformation(video)
}

/**
 * The complete Triforce, or one or more components of the Triforce.
 * @typedef {object} InvidiousComment
 * @property {string} id
 * @property {string} authorLink
 * @property {string | null} authorThumb
 * @property {string} author
 * @property {boolean} authorVerified
 * @property {number} likes
 * @property {string} text
 * @property {string} translationText
 * @property {string} dataType
 * @property {boolean} isOwner
 * @property {boolean} isPinned
 * @property {number} numReplies
 * @property {boolean} hasReplyToken
 * @property {string} replyToken
 * @property {boolean} showReplies
 * @property {InvidiousComment[]} replies
 * @property {boolean} isHearted
 * @property {string} creatorThumbnail avatar of the channel that hearted the comment
 * @property {boolean} isMember
 * @property {string} memberIconUrl
 * @property {string} time
 * @property {boolean} isEdited
 */
/** @typedef {{commentCount: number, videoId: string, continuation: string?, comments: InvidiousComment[]}} InvidiousCommentResponse */

export async function invidiousGetComments({ id, nextPageToken = '', sortNewest = true, signal = undefined }) {
  const payload = {
    resource: 'comments',
    id: id,
    params: {
      continuation: nextPageToken ?? '',
      sort_by: sortNewest ? 'new' : 'top'
    },
    signal
  }

  /** @type {InvidiousCommentResponse} */
  const response = await invidiousAPICall(payload)
  if (isYatteeBackend()) {
    normalizeYatteeComments(response)
  } else if (isRecord(response)) {
    response.comments = limitMediaList(response.comments, MAX_PAGE_ENTRIES)
  }
  if (isRecord(response)) response.continuation = boundContinuation(response.continuation)

  const commentData = parseInvidiousCommentData(response)

  return { response, commentData }
}

export async function invidiousGetCommentReplies({ id, replyToken }) {
  const payload = {
    resource: 'comments',
    id: id,
    params: {
      continuation: replyToken
    }
  }

  const response = await invidiousAPICall(payload)
  if (isYatteeBackend()) {
    normalizeYatteeComments(response)
  } else if (isRecord(response)) {
    response.comments = limitMediaList(response.comments, MAX_PAGE_ENTRIES)
  }
  return { commentData: parseInvidiousCommentData(response), continuation: boundContinuation(response?.continuation) }
}

/**
 * @param {string} query
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ query: string, suggestions: string[]}>}
 */
export async function getInvidiousSearchSuggestions(query, signal) {
  // The suggestions endpoint rejects queries longer than SEARCH_CHAR_LIMIT,
  // like the local one.
  if (query.length > SEARCH_CHAR_LIMIT) return { query, suggestions: [] }

  const response = await invidiousAPICall({
    resource: 'search/suggestions',
    signal,
    id: '',
    params: {
      q: query
    }
  })

  const normalized = isYatteeBackend() ? normalizeYatteeSuggestions(response, query) : response
  return {
    query,
    suggestions: normalizeSearchSuggestions(normalized?.suggestions)
  }
}

/**
 * @returns {Promise<{
 *  type: 'shortVideo',
 *  title: string,
 *  videoId: string,
 *  videoThumbnails: InvidiousThumbnailObject[],
 *  lengthSeconds: number,
 *  viewCount: number,
 *  author: string,
 *  authorId: string,
 *  authorUrl: string,
 *  published: number,
 *  publishedText: string
 * }[]>}
 */
export async function getInvidiousPopularFeed() {
  const response = await invidiousAPICall({
    resource: 'popular',
    id: '',
    params: {}
  })

  const items = limitMediaList(response, MAX_PAGE_ENTRIES).filter((item) => {
    return item?.type === 'video' || item?.type === 'shortVideo' || item?.type === 'channel' || item?.type === 'playlist'
  })

  items.forEach((item) => {
    boundEntryLists(item)
    if (item.type === 'video' || item.type === 'shortVideo') {
      normalizeOneInvidiousVideoAttributes(item)
      setPublishedTimestamp(item)
    }
  })

  return items
}

/**
 * The search parameters an instance takes. Settings from an address or the
 * history can hold values no backend knows, which instances reject, and an
 * unmapped duration would go out as the text "undefined".
 * @param {string} query
 * @param {number} page
 * @param {any} searchSettings
 */
export function getInvidiousSearchParams(query, page, searchSettings) {
  const durations = {
    under_three_mins: 'short',
    three_to_twenty_mins: 'medium',
    over_twenty_mins: 'long',
  }
  const sorts = {
    relevance: 'relevance',
    popularity: 'views',
    // Sorts older versions offered, which instances still take
    date: 'date',
    rating: 'rating',
  }
  const features = ['live', '4k', 'hd', 'subtitles', 'creative_commons', '360', 'vr180', '3d', 'hdr', 'location', 'purchased']

  return {
    q: query,
    page,
    // Own keys only, so a setting such as "constructor" finds no sort
    sort: Object.hasOwn(sorts, searchSettings.prioritize) ? sorts[searchSettings.prioritize] : 'relevance',
    date: ['today', 'week', 'month', 'year'].includes(searchSettings.time) ? searchSettings.time : '',
    duration: Object.hasOwn(durations, searchSettings.duration) ? durations[searchSettings.duration] : '',
    type: ['all', 'video', 'shorts', 'channel', 'playlist', 'movie'].includes(searchSettings.type) ? searchSettings.type : 'all',
    features: (Array.isArray(searchSettings.features) ? searchSettings.features : [])
      .filter(feature => features.includes(feature)).join(',')
  }
}

/**
 * @param {string} query
 * @param {number} page
 * @param {any} searchSettings
 * @param {AbortSignal} [signal]
 */
export async function getInvidiousSearchResults(query, page, searchSettings, signal) {
  /** @type {(InvidiousChannelObject | InvidiousPlaylistObject | InvidiousVideoType | InvidiousHashtagObject)[] | null} */
  let results = await invidiousAPICall({
    resource: 'search',
    id: '',
    signal,
    params: getInvidiousSearchParams(query, page, searchSettings)
  })

  if (!Array.isArray(results)) {
    return {
      results: null,
      validResultsCount: 0,
      rawResultsCount: 0,
    }
  }

  const rawResultsCount = results.length
  results = results.slice(0, MAX_PAGE_ENTRIES).filter((item) => {
    return item?.type === 'video' || item?.type === 'shortVideo' || item?.type === 'channel' || item?.type === 'playlist' || item?.type === 'hashtag'
  })

  if (isYatteeBackend()) {
    results = results.map(normalizeYatteeSearchItem)
  }

  results.forEach((item) => {
    boundEntryLists(item)
    if (item.type === 'video' || item.type === 'shortVideo') {
      normalizeOneInvidiousVideoAttributes(item)
      setPublishedTimestamp(item)
    }
  })

  return {
    results,
    validResultsCount: results.length,
    rawResultsCount,
  }
}

/**
 * @param {string} url
 * @param {string?} currentInstance
 * @returns {string}
 */
export function invidiousImageUrlToInvidious(url, currentInstance = null) {
  return typeof url === 'string' ? url.replaceAll('/ggpht/', `${currentInstance}/ggpht/`) : ''
}

/**
 * @param {InvidiousCommentResponse} response
 */
function parseInvidiousCommentData(response) {
  return (Array.isArray(response?.comments) ? response.comments : []).map((rawComment) => {
    const comment = rawComment && typeof rawComment === 'object' ? rawComment : {}
    const replyToken = boundContinuation(comment.replies?.continuation) ?? ''
    return {
      id: comment.commentId,
      authorLink: comment.authorId,
      authorId: comment.authorId,
      authorThumb: youtubeImageUrlToInvidious(comment.authorThumbnail || comment.authorThumbnails?.at(-1)?.url),
      author: boundEntryTextValue(comment.author, MAX_DISPLAY_NAME_LENGTH),
      authorVerified: comment.verified === true,
      likes: count(comment.likeCount),
      // Cut before the autolinker sweeps it, like a community post's text
      text: autolinker.link(invidiousImageUrlToInvidious(boundEntryTextValue(comment.contentHtml, MAX_POST_TEXT_LENGTH), getCurrentInstanceUrl())),
      translationText: boundEntryTextValue(comment.content, MAX_POST_TEXT_LENGTH),
      dataType: 'invidious',
      isOwner: comment.authorIsChannelOwner,
      isPinned: comment.isPinned,
      numReplies: count(comment.replies?.replyCount) ?? 0,
      hasReplyToken: replyToken !== '',
      replyToken,
      showReplies: false,
      replies: [],
      isHearted: comment.creatorHeart !== undefined,
      // Invidious has no channel avatar for collaboration videos to fall back on.
      creatorThumbnail: youtubeImageUrlToInvidious(comment.creatorHeart?.creatorThumbnail) ?? '',
      isMember: comment.isSponsor,
      memberIconUrl: youtubeImageUrlToInvidious(comment.sponsorIconUrl),
      time: getRelativeTimeFromDate(comment.published * 1000, false),
      published: comment.published * 1000,
      isEdited: comment.isEdited
    }
  })
}

export async function invidiousGetCommunityPosts(channelId, continuation = null, signal) {
  assertSupportedByYattee('posts')
  const payload = {
    resource: 'channels',
    id: channelId,
    subResource: 'community',
    signal,
    params: {}
  }

  if (continuation) {
    payload.params.continuation = continuation
  }

  const response = await invidiousAPICall(payload)
  const posts = limitMediaList(response?.comments, MAX_PAGE_ENTRIES)
    .map(communityPost => parseInvidiousCommunityData(communityPost))
  return { posts, continuation: boundContinuation(response?.continuation) }
}

/**
 * @param {string} postId
 * @param {string} [authorId] resolved from the post when missing
 * @param {AbortSignal} [signal]
 * @returns the post, or `null` when it was deleted or never existed
 */
export async function getInvidiousCommunityPost(postId, authorId = null, signal = undefined) {
  assertSupportedByYattee('posts')
  if (!authorId) {
    try {
      authorId = (await resolveUrl('https://www.youtube.com/post/' + postId, signal))?.ucid
    } catch (error) {
      // YouTube cannot resolve the links of deleted and nonexistent posts
      if (error?.message?.includes('returned status code 404')) return null
      throw error
    }
  }

  const response = await invidiousAPICall({
    resource: 'post',
    id: postId,
    // Instances that can't read the author from the post's link resolve it themselves
    params: authorId ? { ucid: authorId } : {},
    signal
  })

  const rawPost = Array.isArray(response?.comments) ? response.comments[0] : null
  if (!rawPost) return null

  const post = parseInvidiousCommunityData(rawPost)
  post.authorId = authorId || response.authorId

  return post
}

export async function getInvidiousCommunityPostComments({ postId, authorId, signal = undefined }) {
  assertSupportedByYattee('posts')
  const payload = {
    resource: 'post',
    id: postId,
    subResource: 'comments',
    params: {
      ucid: authorId
    },
    signal
  }

  const response = await invidiousAPICall(payload)
  if (isRecord(response)) {
    response.comments = limitMediaList(response.comments, MAX_PAGE_ENTRIES)
    response.continuation = boundContinuation(response.continuation)
  }
  const commentData = parseInvidiousCommentData(response)

  return { response, commentData }
}

export async function getInvidiousCommunityPostCommentReplies({ postId, replyToken, authorId }) {
  assertSupportedByYattee('posts')
  const payload = {
    resource: 'post',
    id: postId,
    subResource: 'comments',
    params: {
      ucid: authorId,
      continuation: replyToken
    }
  }

  const response = await invidiousAPICall(payload)
  if (isRecord(response)) response.comments = limitMediaList(response.comments, MAX_PAGE_ENTRIES)
  return { commentData: parseInvidiousCommentData(response), continuation: boundContinuation(response?.continuation) }
}

/**
 * @param {string} hashtag
 * @param {number} page
 * @param {AbortSignal} [signal]
 */
export async function getHashtagInvidious(hashtag, page = 1, signal = undefined) {
  assertSupportedByYattee('hashtags')
  /** @type {{results: InvidiousVideoType[]}} */
  const response = await invidiousAPICall({
    resource: 'hashtag',
    id: hashtag,
    params: {
      page
    },
    signal
  })

  const results = objectList(response?.results, MAX_PAGE_ENTRIES)
  results.forEach(boundEntryLists)
  normalizeManyInvidiousVideosAttributes(results)
  setMultiplePublishedTimestamps(results)

  return results
}

/**
 * @param {string} clipId
 * @param {AbortSignal} [signal]
 */
export async function getClipInvidious(clipId, signal) {
  assertSupportedByYattee('clips')
  if (process.env.SUPPORTS_LOCAL_API) {
    // reuse parsing from local api
    const response = await resolveUrl('https://www.youtube.com/clip/' + clipId, signal)
    return parseVideoClipsParams(response.videoId, response.params)
  }

  // fallback to invidious clips api when local api isn't available (makes an expensive fetch video call)
  const clipResponse = await invidiousAPICall({
    resource: 'clips',
    id: clipId,
    signal
  })

  return {
    videoId: clipResponse.video.videoId,
    startTime: clipResponse.startTime,
    endTime: clipResponse.endTime,
    clipTitle: clipResponse.clipTitle,
  }
}

/**
 * Generates a DASH manifest locally from Invidious' adaptive formats and manifest,
 * doing so allows us to support multiple audio tracks, which Invidious doesn't support yet
 * @param {import('youtubei.js').Misc.Format[]} formats
 */
export async function generateInvidiousDashManifestLocally(formats) {
  // create a dummy player, as deciphering requires making requests to YouTube,
  // which we want to avoid when Invidious is selected as the backend
  const player = new Player()
  player.decipher = async (url) => url

  let urlTransformer

  if (store.getters.getProxyVideos) {
    /**
     * @param {URL} url
     */
    urlTransformer = (url) => {
      return new URL(getProxyUrl(url.toString()))
    }
  }

  return await FormatUtils.toDash({
    adaptive_formats: getCompatibleAdaptiveFormats(formats)
  }, false, urlTransformer, undefined, undefined, player)
}

export function convertInvidiousToLocalFormat(format) {
  const [initStart, initEnd] = format.init.split('-')
  const [indexStart, indexEnd] = format.index.split('-')

  const url = new URL(format.url)

  const duration = parseInt(parseFloat(url.searchParams.get('dur')) * 1000)

  // only converts the properties that are needed to generate a DASH manifest with YouTube.js
  // audioQuality and qualityLabel don't go inside the DASH manifest, but are used by YouTube.js
  // to determine whether a format is an audio or video stream respectively.

  const localFormat = new Misc.Format({
    itag: format.itag,
    mimeType: format.type,
    bitrate: format.bitrate,
    width: format.width,
    height: format.height,
    initRange: {
      start: initStart,
      end: initEnd
    },
    indexRange: {
      start: indexStart,
      end: indexEnd
    },
    // lastModified: format.lmt,
    // contentLength: format.clen,
    url: format.url,
    approxDurationMs: duration,
    ...(format.type.startsWith('audio/')
      ? {
          audioQuality: format.audioQuality,
          audioSampleRate: format.audioSampleRate,
          audioChannels: format.audioChannels
        }
      : {
          fps: format.fps,
          qualityLabel: format.qualityLabel,
          ...(format.colorInfo ? { colorInfo: format.colorInfo } : {})
        })
  })

  if (localFormat.has_audio && url.searchParams.has('xtags')) {
    const xtags = url.searchParams.get('xtags').split(':')

    localFormat.language = xtags.find((tag) => tag.startsWith('lang='))?.split('=')[1] || null
    localFormat.is_drc = xtags.includes('drc=1')

    const audioContent = xtags.find((tag) => tag.startsWith('acont='))?.split('=')[1]
    localFormat.is_dubbed = audioContent === 'dubbed'
    localFormat.is_descriptive = audioContent === 'descriptive'
    localFormat.is_secondary = audioContent === 'secondary'
    localFormat.is_auto_dubbed = audioContent === 'dubbed-auto'
    localFormat.is_original = audioContent === 'original' ||
      (
        !localFormat.is_dubbed &&
        !localFormat.is_descriptive &&
        !localFormat.is_secondary &&
        !localFormat.is_auto_dubbed &&
        !localFormat.is_drc
      )
  }

  return localFormat
}

/**
 * @param {any} format
 */
export function mapInvidiousLegacyFormat(format) {
  const [stringWidth, stringHeight] = format.size.split('x')

  return {
    itag: format.itag,
    qualityLabel: format.qualityLabel,
    fps: format.fps,
    bitrate: parseInt(format.bitrate),
    mimeType: format.type,
    height: parseInt(stringHeight),
    width: parseInt(stringWidth),
    url: format.url
  }
}

export async function getInvidiousHistoryMetadata(videoId, signal) {
  const params = new URLSearchParams({ fields: 'videoId,title,author,authorId,description,lengthSeconds,published,liveNow,isUpcoming,genre' })
  const response = checkHistoryRepairResponse(await invidiousFetch(`${getCurrentInstanceUrl()}/api/v1/videos/${encodeInvidiousApiId(videoId)}?${params}`, signal))
  return boundInvidiousEntryText(await readInvidiousJson(response))
}

/**
 * The category of a video, such as "Music".
 * @param {string} videoId
 * @param {AbortSignal} [signal]
 */
export async function getInvidiousVideoCategory(videoId, signal) {
  const response = await invidiousFetch(`${getCurrentInstanceUrl()}/api/v1/videos/${encodeInvidiousApiId(videoId)}?fields=genre`, signal)
  if (!response.ok) throw new Error(`Category request failed with HTTP ${response.status}`)
  const { genre } = await readInvidiousJson(response)
  if (typeof genre !== 'string') throw new Error('Video category unavailable')
  return boundEntryTextValue(genre, MAX_TITLE_LENGTH)
}

/** Whether a video exists, and whether it is listed, see `classifyInvidiousAvailability`. */
export async function getInvidiousVideoAvailability(videoId, signal) {
  const response = await invidiousFetch(`${getCurrentInstanceUrl()}/api/v1/videos/${encodeInvidiousApiId(videoId)}?fields=videoId,isListed`, signal)
  // Server and rate-limit failures say nothing about the video itself.
  if (!response.ok && ![403, 404, 410].includes(response.status)) {
    throw new Error(`Availability check failed with HTTP ${response.status}`)
  }
  const json = await readInvidiousJson(response)
  // Yattee servers pass yt-dlp's error message on as `detail`
  if (isYatteeBackend() && typeof json.detail === 'string') {
    json.error ??= json.detail
  }
  if (json && typeof json === 'object') {
    if ('error' in json) json.error = boundEntryTextValue(json.error, MAX_TITLE_LENGTH)
    if ('detail' in json) json.detail = boundEntryTextValue(json.detail, MAX_TITLE_LENGTH)
  }
  return json
}
