import store from '../store/index'
import packageDetails from '../../../package.json'
import { normalizeServerUrl } from '../../apiBackends'
import { selectSponsorBlockFullVideoLabel } from './player/sponsorBlockFullVideo'
import { MAX_PLATFORM_RESPONSE_BYTES, readLimitedText, ResponseTooLargeError } from '../../platforms/request.js'

/**
 * The server a setting names, or its default when it names none. The
 * settings field cleans what is typed, but an imported or synced value
 * can be empty or carry a query, and appending the API path to that
 * would send the request to the app's own origin or swallow the path.
 * @param {unknown} value
 * @param {string} fallback
 */
function serverUrl(value, fallback) {
  return normalizeServerUrl(value).replace(/\/api$/, '') || fallback
}

const sponsorBlockServerUrl = () => serverUrl(store.getters.getSponsorBlockUrl, 'https://sponsor.ajay.app')
const deArrowThumbnailServerUrl = () => serverUrl(store.getters.getDeArrowThumbnailGeneratorUrl, 'https://dearrow-thumb.ajay.app')

const SPONSOR_BLOCK_ID_CHARSET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
const SPONSOR_BLOCK_USER_ID_LENGTH = 30
// Each entry covers every video sharing a hash prefix, so cards with the same
// prefix and remounted cards reuse one response.
const SPONSOR_BLOCK_VIDEO_LABEL_CACHE_SIZE = 256
/** @type {Map<string, Promise<{ videoID: string, segments: object[] }[]>>} */
const sponsorBlockVideoLabelCache = new Map()
const MAX_SPONSOR_BLOCK_SEGMENTS = 1000
const VIDEO_HASH_CACHE_SIZE = 1024
/** @type {Map<string, Promise<string>>} */
const videoHashCache = new Map()

/**
 * The SponsorBlock and DeArrow servers are user-configurable, so their
 * answers are read under the same 16 MiB cap as the other instance and
 * add-on responses instead of buffering whatever a server sends. An
 * answer past the cap fails like any other failed request, which the
 * callers already handle without disturbing playback.
 * @param {Response} response
 * @returns {Promise<any>}
 */
async function readSponsorBlockJson(response) {
  return JSON.parse(await readLimitedText(response, MAX_PLATFORM_RESPONSE_BYTES))
}

/**
 * Answers whose body is not read are cancelled, so a server cannot keep
 * streaming one nobody is waiting for.
 * @param {Response} response
 */
async function discardResponseBody(response) {
  try { await response.body?.cancel() } catch { /* Already gone */ }
}

/**
 * SponsorBlock answers failed requests with a plain-text reason, which the
 * submission UI shows. It labels those `text/html`, so the body decides: proxies
 * and gateways in front of it answer with an HTML page, which reduces to its
 * title or status line. An empty body yields no message, so callers can fall
 * back to their own.
 * @param {Response} response
 * @returns {Promise<string>}
 */
async function readSponsorBlockErrorMessage(response) {
  let body
  try {
    body = (await readLimitedText(response, MAX_PLATFORM_RESPONSE_BYTES)).trim()
  } catch (error) {
    // An error answer past the cap still names the failure by its status line
    if (!(error instanceof ResponseTooLargeError)) throw error
    return `HTTP ${response.status} ${response.statusText}`.trim()
  }
  if (body === '') {
    return ''
  }

  // Parsing decodes character references in the title; DOMParser runs no scripts.
  const page = new DOMParser().parseFromString(body, 'text/html')
  if (page.title !== '') {
    return page.title
  }

  // The parser adds the document wrappers itself, so an error page is told
  // apart by a doctype, elements, or wrappers and comments written in the body.
  // Character references and a stray `<` alone leave plain text as it is.
  const isPage = page.doctype !== null ||
    page.head.childElementCount > 0 ||
    page.body.childElementCount > 0 ||
    /<\/?(?:html|head|body)\b|<!--/i.test(body)
  if (!isPage) {
    return body
  }

  return `HTTP ${response.status} ${response.statusText}`.trim()
}

function generateSponsorBlockUserId() {
  const randomValues = new Uint32Array(SPONSOR_BLOCK_USER_ID_LENGTH)
  crypto.getRandomValues(randomValues)

  return Array.from(randomValues, value => {
    return SPONSOR_BLOCK_ID_CHARSET[value % SPONSOR_BLOCK_ID_CHARSET.length]
  }).join('')
}

/**
 * SponsorBlock and DeArrow look videos up by the same hash prefix and list
 * cards request both, so the digest only runs once per video.
 * @param {string} videoId
 * @returns {Promise<string>}
 */
function getVideoHash(videoId) {
  let hash = videoHashCache.get(videoId)

  if (!hash) {
    hash = digestVideoHash(videoId)

    if (videoHashCache.size >= VIDEO_HASH_CACHE_SIZE) {
      videoHashCache.delete(videoHashCache.keys().next().value)
    }
    videoHashCache.set(videoId, hash)
  }

  return hash
}

async function digestVideoHash(videoId) {
  const videoIdBuffer = new TextEncoder().encode(videoId)

  const hashBuffer = await crypto.subtle.digest('SHA-256', videoIdBuffer)
  const hashArray = new Uint8Array(hashBuffer)

  return hashArray[0].toString(16).padStart(2, '0') +
    hashArray[1].toString(16).padStart(2, '0')
}

/** @type {Map<string, Promise<string>>} */
const userHashCache = new Map()
const USER_HASH_CACHE_LIMIT = 8

async function getUserHash(userId) {
  const cached = userHashCache.get(userId)
  if (cached) return cached
  const textEncoder = new TextEncoder()
  const pending = (async () => {
    let hashHex = userId
    for (let round = 0; round < 5000; round++) {
      const hashBuffer = await crypto.subtle.digest('SHA-256', textEncoder.encode(hashHex))
      const bytes = new Uint8Array(hashBuffer)
      let next = ''
      for (let i = 0; i < bytes.length; i++) {
        const b = bytes[i]
        next += b < 16 ? `0${b.toString(16)}` : b.toString(16)
      }
      hashHex = next
    }
    return hashHex
  })().catch(error => {
    // A retry after this request was evicted keeps its own entry
    if (userHashCache.get(userId) === pending) userHashCache.delete(userId)
    throw error
  })
  if (userHashCache.size >= USER_HASH_CACHE_LIMIT) {
    userHashCache.delete(userHashCache.keys().next().value)
  }
  userHashCache.set(userId, pending)
  return pending
}

/**
 * @typedef {'sponsor' | 'selfpromo' | 'interaction' | 'intro' | 'outro' | 'preview' | 'hook' | 'music_offtopic' | 'filler' | 'poi_highlight' | 'exclusive_access' | 'chapter'} SponsorBlockCategory
 */

/**
 * @typedef {'skip' | 'mute' | 'full' | 'poi' | 'chapter'} SponsorBlockActionType
 */

/**
 * @param {string} videoId
 * @param {SponsorBlockCategory[]} categories
 * @param {SponsorBlockActionType[]} [actionTypes=['skip']]
 * @returns {Promise<{
 *   UUID: string,
 *   actionType: string,
 *   category: SponsorBlockCategory,
 *   description: string,
 *   locked: 1|0,
 *   segment: [
 *     number,
 *     number
 *   ],
 *   videoDuration: number,
 *   votes: number
 * }[]>}
 */
export async function sponsorBlockSkipSegments(videoId, categories, actionTypes = ['skip']) {
  const videoIdHashPrefix = await getVideoHash(videoId)
  const requestUrl = `${sponsorBlockServerUrl()}/api/skipSegments/${videoIdHashPrefix}` +
    `?categories=${encodeURIComponent(JSON.stringify(categories))}` +
    `&actionTypes=${encodeURIComponent(JSON.stringify(actionTypes))}`

  try {
    const response = await fetch(requestUrl)

    // 404 means that there are no segments registered for the video
    if (response.status === 404) {
      await discardResponseBody(response)
      return []
    }

    // Sometimes the sponsor block server goes down or returns other errors
    if (!response.ok) {
      throw new Error(await readSponsorBlockErrorMessage(response))
    }

    const json = await readSponsorBlockJson(response)

    // The server is user-configurable, so one malformed entry must not
    // lose every valid segment (skip, mute and chapters alike). A video
    // carries dozens of segments and each kept one becomes a seek-bar
    // marker element, so the kept list stops where a real one never
    // reaches instead of growing with a hostile answer under the size cap.
    if (!Array.isArray(json)) return []
    const segments = []
    for (const result of json) {
      if (segments.length >= MAX_SPONSOR_BLOCK_SEGMENTS) break
      if (result?.videoID !== videoId || !Array.isArray(result.segments)) continue
      for (const segment of result.segments) {
        if (segments.length >= MAX_SPONSOR_BLOCK_SEGMENTS) break
        if (!Array.isArray(segment?.segment) ||
          !Number.isFinite(segment.segment[0]) || !Number.isFinite(segment.segment[1]) ||
          segment.segment[0] < 0 || segment.segment[1] < segment.segment[0] ||
          !categories.includes(segment.category) ||
          (segment.actionType != null && !actionTypes.includes(segment.actionType))) continue
        segments.push({
          ...segment,
          // A real UUID is a short hex string; a longer one is not an
          // identifier to retain or send back when voting
          UUID: typeof segment.UUID === 'string' && segment.UUID.length <= 128 ? segment.UUID : '',
          // Chapter descriptions render as titles, so they are cut like one;
          // the cut can split an emoji, whose orphaned half is not text
          description: typeof segment.description === 'string'
            ? segment.description.slice(0, 500).replace(/[\uD800-\uDBFF]$/, '')
            : '',
          locked: segment.locked ? 1 : 0,
          votes: Number.isFinite(segment.votes) ? segment.votes : 0,
          videoDuration: Number.isFinite(segment.videoDuration) && segment.videoDuration >= 0
            ? segment.videoDuration
            : 0,
        })
      }
    }
    return segments
  } catch (error) {
    console.error('failed to fetch SponsorBlock segments', requestUrl, error)
    throw error
  }
}

/**
 * @param {string} videoId
 * @returns {Promise<{
 *   UUID: string,
 *   actionType: 'full',
 *   category: 'sponsor' | 'exclusive_access' | 'selfpromo',
 *   locked: 1|0,
 *   segment: [0, 0],
 *   videoDuration: number,
 *   votes: number
 * } | null>}
 */
export async function getSponsorBlockVideoLabel(videoId) {
  const sponsorBlockUrl = sponsorBlockServerUrl()
  const videoIdHashPrefix = await getVideoHash(videoId)
  const cacheKey = `${sponsorBlockUrl}:${videoIdHashPrefix}`
  let results = sponsorBlockVideoLabelCache.get(cacheKey)

  if (!results) {
    const requestUrl = `${sponsorBlockUrl}/api/videoLabels/${videoIdHashPrefix}`

    results = (async () => {
      try {
        const response = await fetch(requestUrl)
        // 404 means that no video with this hash prefix has labels
        if (response.status === 404) {
          await discardResponseBody(response)
          return []
        }

        if (!response.ok) {
          throw new Error(await readSponsorBlockErrorMessage(response))
        }

        return await readSponsorBlockJson(response)
      } catch (error) {
        sponsorBlockVideoLabelCache.delete(cacheKey)
        console.error('failed to fetch SponsorBlock video label', requestUrl, error)
        throw error
      }
    })()

    if (sponsorBlockVideoLabelCache.size >= SPONSOR_BLOCK_VIDEO_LABEL_CACHE_SIZE) {
      sponsorBlockVideoLabelCache.delete(sponsorBlockVideoLabelCache.keys().next().value)
    }
    sponsorBlockVideoLabelCache.set(cacheKey, results)
  }

  const labels = await results
  const segments = Array.isArray(labels)
    ? labels.find(result => result?.videoID === videoId)?.segments
    : null
  return selectSponsorBlockFullVideoLabel(
    Array.isArray(segments) ? segments.filter(segment => segment && typeof segment === 'object') : []
  )
}

/** @type {Map<string, Promise<Record<string, object>>>} */
const deArrowPrefixCache = new Map()
const DE_ARROW_PREFIX_CACHE_SIZE = 256

/** @type {Map<string, Promise<object | undefined>>} */
const pendingDeArrowData = new Map()

export function deArrowData(videoId) {
  // Cards showing the same video (for example on overlapping home shelves)
  // share one request until the result lands in the store cache.
  let pending = pendingDeArrowData.get(videoId)
  if (pending === undefined) {
    pending = fetchDeArrowData(videoId).finally(() => pendingDeArrowData.delete(videoId))
    pendingDeArrowData.set(videoId, pending)
  }
  return pending
}

/**
 * Looks up a video's DeArrow branding and stores it in the DeArrow cache, also
 * when it has none, so cards and the watch page don't ask again. Failed
 * requests leave the cache empty so the next lookup retries.
 * @param {string} videoId
 * @returns {Promise<boolean>} whether the cache now has an entry for the video
 */
export async function loadDeArrowBranding(videoId) {
  const cacheData = { videoId, title: null, videoDuration: null, thumbnail: null, thumbnailTimestamp: null }

  let data
  try {
    data = await deArrowData(videoId)
  } catch {
    // Already logged
    return false
  }

  if (Array.isArray(data?.titles) && typeof data.titles[0]?.title === 'string' && (data.titles[0].locked || data.titles[0].votes >= 0)) {
    // remove dearrow formatting markers https://github.com/ajayyy/DeArrow/blob/0da266485be902fe54259214c3cd7c942f2357c5/src/titles/titleFormatter.ts#L460
    cacheData.title = data.titles[0].title.replaceAll(/(^|\s)>(\S)/g, '$1$2').trim()
  }

  const videoDuration = Number.isFinite(data?.videoDuration) && data.videoDuration > 0
    ? data.videoDuration
    : null
  const thumbnail = Array.isArray(data?.thumbnails) ? data.thumbnails[0] : null
  if (thumbnail && (thumbnail.locked || thumbnail.votes >= 0) &&
    Number.isFinite(thumbnail.timestamp) && thumbnail.timestamp >= 0 &&
    (videoDuration === null || thumbnail.timestamp <= videoDuration)) {
    cacheData.thumbnailTimestamp = thumbnail.timestamp
  } else if (videoDuration !== null && Number.isFinite(data.randomTime) &&
    data.randomTime >= 0 && data.randomTime <= 1) {
    cacheData.thumbnailTimestamp = videoDuration * data.randomTime
  }

  cacheData.videoDuration = videoDuration === null ? null : Math.floor(videoDuration)

  store.commit('addVideoToDeArrowCache', cacheData)
  return true
}

async function fetchDeArrowData(videoId) {
  const sponsorBlockUrl = sponsorBlockServerUrl()
  const videoIdHashPrefix = await getVideoHash(videoId)
  const cacheKey = `${sponsorBlockUrl}:${videoIdHashPrefix}`
  let prefixRequest = deArrowPrefixCache.get(cacheKey)

  if (!prefixRequest) {
    const requestUrl = `${sponsorBlockUrl}/api/branding/${videoIdHashPrefix}`
    prefixRequest = (async () => {
      try {
        const response = await fetch(requestUrl)
        // 404 means that there are no segments registered for this hash prefix
        if (response.status === 404) {
          await discardResponseBody(response)
          return {}
        }
        // Other failures are temporary; callers must not cache them as "no data".
        if (!response.ok) {
          await discardResponseBody(response)
          throw new Error(`HTTP ${response.status}`)
        }
        return await readSponsorBlockJson(response)
      } catch (error) {
        if (deArrowPrefixCache.get(cacheKey) === prefixRequest) deArrowPrefixCache.delete(cacheKey)
        console.error('failed to fetch DeArrow data', requestUrl, error)
        throw error
      }
    })()

    if (deArrowPrefixCache.size >= DE_ARROW_PREFIX_CACHE_SIZE) {
      deArrowPrefixCache.delete(deArrowPrefixCache.keys().next().value)
    }
    deArrowPrefixCache.set(cacheKey, prefixRequest)
  }

  const json = await prefixRequest
  const data = json && typeof json === 'object' ? json[videoId] : null
  return data && typeof data === 'object' ? data : undefined
}

export async function deArrowThumbnail(videoId, timestamp) {
  let requestUrl = `${deArrowThumbnailServerUrl()}/api/v1/getThumbnail?videoID=${encodeURIComponent(videoId)}`
  if (Number.isFinite(timestamp) && timestamp >= 0) {
    requestUrl += `&time=${timestamp}`
  }

  try {
    const response = await fetch(requestUrl)

    // 204 means that there are no thumbnails found for the video
    if (response.status === 204) {
      await discardResponseBody(response)
      return undefined
    }

    if (response.ok) {
      // Only the address is used, so the image itself is not downloaded here
      await discardResponseBody(response)
      return response.url
    }

    // this usually means that a thumbnail was not generated on the server yet so we'll log the error but otherwise ignore it.
    const json = await readSponsorBlockJson(response)
    console.error(json)
    return undefined
  } catch (error) {
    console.error('failed to fetch DeArrow data', requestUrl, error)
    throw error
  }
}

/**
 * @param {string} rawUserId
 * @returns {string}
 */
export function validateSponsorBlockUserId(rawUserId) {
  return rawUserId.trim()
}

/**
 * @returns {string}
 */
function getExistingSponsorBlockUserId() {
  const importedUserId = validateSponsorBlockUserId(store.getters.getSponsorBlockUserId)
  return importedUserId || store.getters.getSponsorBlockGeneratedUserId
}

/**
 * @returns {Promise<{
 *   segmentCount: number,
 *   viewCount: number,
 *   minutesSaved: number
 * } | null>}
 */
export async function getSponsorBlockContributionStats() {
  const userId = getExistingSponsorBlockUserId()
  if (userId === '') {
    return null
  }

  const searchParams = new URLSearchParams({
    publicUserID: await getUserHash(userId),
    values: JSON.stringify(['segmentCount', 'viewCount', 'minutesSaved'])
  })
  const requestUrl = `${sponsorBlockServerUrl()}/api/userInfo?${searchParams}`

  try {
    const response = await fetch(requestUrl)
    if (!response.ok) {
      throw new Error(await readSponsorBlockErrorMessage(response))
    }

    const stats = await readSponsorBlockJson(response)
    return Object.fromEntries(
      ['segmentCount', 'viewCount', 'minutesSaved'].map((key) => {
        const value = Number(stats[key])
        return [key, Number.isFinite(value) && value >= 0 ? value : 0]
      })
    )
  } catch (error) {
    console.error('failed to fetch SponsorBlock contribution stats', requestUrl, error)
    throw error
  }
}

/**
 * @returns {Promise<string>}
 */
export async function getOrCreateSponsorBlockUserId() {
  const importedUserId = validateSponsorBlockUserId(store.getters.getSponsorBlockUserId)
  if (importedUserId !== '') {
    return importedUserId
  }

  let generatedUserId = store.getters.getSponsorBlockGeneratedUserId
  if (generatedUserId === '') {
    generatedUserId = generateSponsorBlockUserId()
    await store.dispatch('updateSponsorBlockGeneratedUserId', generatedUserId)
  }

  return generatedUserId
}

/**
 * @param {string} videoId
 * @param {number} videoDuration
 * @param {{
 *   segment: [number, number]
 *   category: SponsorBlockCategory
 *   actionType: 'skip' | 'mute' | 'full' | 'poi'
 *   description: string
 * }[]} segments
 */
export async function submitSponsorBlockSegments(videoId, videoDuration, segments) {
  const userID = await getOrCreateSponsorBlockUserId()
  const requestUrl = `${sponsorBlockServerUrl()}/api/skipSegments`

  try {
    const response = await fetch(requestUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        videoID: videoId,
        userID,
        videoDuration,
        userAgent: `${packageDetails.productName}/${packageDetails.version}`,
        segments
      })
    })

    if (!response.ok) {
      const error = new Error(await readSponsorBlockErrorMessage(response))
      error.name = `SponsorBlockSubmitError:${response.status}`
      throw error
    }

    return await readSponsorBlockJson(response)
  } catch (error) {
    console.error('failed to submit SponsorBlock segments', requestUrl, error)
    throw error
  }
}

/**
 * @param {string} videoId
 * @param {string} uuid
 * @param {0|1|20|SponsorBlockCategory} vote
 */
export async function voteOnSponsorBlockSegment(videoId, uuid, vote) {
  const userID = await getOrCreateSponsorBlockUserId()
  const searchParams = new URLSearchParams({
    UUID: uuid,
    videoID: videoId,
    userID,
    ...(typeof vote === 'string' ? { category: vote } : { type: String(vote) })
  })
  const requestUrl = `${sponsorBlockServerUrl()}/api/voteOnSponsorTime?${searchParams}`

  try {
    const response = await fetch(requestUrl, { method: 'POST' })

    if (!response.ok) {
      const error = new Error(await readSponsorBlockErrorMessage(response))
      error.name = `SponsorBlockVoteError:${response.status}`
      throw error
    }

    await discardResponseBody(response)
  } catch (error) {
    console.error('failed to vote on SponsorBlock segment', requestUrl, error)
    throw error
  }
}
