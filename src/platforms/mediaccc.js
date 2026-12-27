// @ts-check
import { boundedText, channelResults, count, dateTimestamp, emptyPage, httpsUrl, itemResults, MAX_CHANNEL_DESCRIPTION_LENGTH, MAX_DISPLAY_NAME_LENGTH, MAX_TITLE_LENGTH, siteUrl, text } from './normalize.js'
import { platformFetch, readPlatformResponse } from './request.js'
import { getPlatformMetadata } from './routes.js'

/**
 * media.ccc.de, the recordings of the Chaos Computer Club and other events.
 * Conferences are the channels, identified by their acronym, and their talks
 * are the items.
 *
 * @import { Platform, PlatformChannel, PlatformFetch, PlatformItem, PlatformPage, PlatformResult } from './types.js'
 */

const PLATFORM = 'mediaccc'
const API_URL = 'https://api.media.ccc.de/public'
const WEB_URL = 'https://media.ccc.de'
const WEB_HOSTS = ['media.ccc.de', 'www.media.ccc.de']
/** The talks of a conference the subscription feed gets */
const LATEST_COUNT = 20
/** The talks per page of search results */
const SEARCH_PAGE_SIZE = 25
/** The talks per page of a conference, which the API lists at once */
const PAGE_SIZE = 50
/** How many conferences or conference searches, and for how long, keep their lists for their later pages */
const CONFERENCE_CACHE_SIZE = 4
/** Talks or conferences of one cached list, far more than a conference or search holds */
const MAX_CACHED_RESULTS = 10_000
const CONFERENCE_CACHE_MS = 10 * 60_000

/** Acronyms are case-sensitive, and some have spaces. Dot-only ones would climb API paths. */
const ACRONYM_PATTERN = /^(?!\.+$)[\w. -]{1,100}$/
/** Talk GUIDs are UUIDs, older and imported ones shorter words with hyphens */
const GUID_PATTERN = /^[\w-]{1,100}$/
const PAGE_PATTERN = /^[1-9]\d{0,5}$/

/**
 * yt-dlp plays this page, so only talk pages on the site qualify.
 * @param {unknown} value
 */
function talkUrl(value) {
  const url = httpsUrl(value)
  if (!url) return ''
  const { hostname, port, pathname } = new URL(url)
  return WEB_HOSTS.includes(hostname) && !port && pathname.startsWith('/v/') ? url : ''
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isAcronym(value) {
  return typeof value === 'string' && ACRONYM_PATTERN.test(value)
}

/**
 * The acronym at the end of a conference's API URL.
 * @param {unknown} value
 */
function conferenceAcronym(value) {
  const url = httpsUrl(value)
  const prefix = `${API_URL}/conferences/`
  if (!url.startsWith(prefix)) return ''
  try {
    const acronym = decodeURIComponent(url.slice(prefix.length))
    return isAcronym(acronym) ? acronym : ''
  } catch {
    return ''
  }
}

/**
 * @param {string} acronym
 */
function conferencePage(acronym) {
  return `${WEB_URL}/c/${encodeURIComponent(acronym)}`
}

/**
 * @param {any} data a conference in an API response
 * @returns {PlatformChannel | null}
 */
function parseConference(data) {
  if (!data || typeof data !== 'object' || !isAcronym(data.acronym)) return null
  /** @type {PlatformChannel} */
  const channel = {
    platform: PLATFORM,
    id: data.acronym,
    name: boundedText(data.title, MAX_DISPLAY_NAME_LENGTH) || data.acronym,
    url: conferencePage(data.acronym)
  }
  const avatar = httpsUrl(data.logo_url)
  const description = boundedText(data.description, MAX_CHANNEL_DESCRIPTION_LENGTH)
  if (avatar) channel.avatar = avatar
  if (description) channel.description = description
  return channel
}

/**
 * @param {any} event a talk in an API response
 * @param {{ id: string, name: string } | null} conference the conference that lists it
 * @returns {PlatformItem | null}
 */
function parseEvent(event, conference) {
  // A GUID past the pattern would be retained whole in the cached
  // conference lists and the item's seen key, however long the answer made it
  if (!event || typeof event !== 'object' || typeof event.guid !== 'string' || !GUID_PATTERN.test(event.guid)) return null
  const url = talkUrl(event.frontend_link)
  if (!url) return null
  const author = boundedText(conference?.name, MAX_DISPLAY_NAME_LENGTH) || boundedText(event.conference_title, MAX_DISPLAY_NAME_LENGTH)
  /** @type {PlatformItem} */
  const item = {
    platform: PLATFORM,
    id: event.guid,
    url,
    title: boundedText(event.title, MAX_TITLE_LENGTH) || author,
    author,
    channelId: conference?.id ?? conferenceAcronym(event.conference_url),
    thumbnail: httpsUrl(event.thumb_url) || httpsUrl(event.poster_url),
    // Recordings come out after the talk, and may come out again later
    published: dateTimestamp(event.release_date) ?? dateTimestamp(event.date)
  }
  const duration = count(event.length) || count(event.duration)
  const viewCount = count(event.view_count)
  if (duration) item.duration = duration
  if (viewCount !== undefined) item.viewCount = viewCount
  return item
}

/**
 * @param {PlatformFetch} fetch
 * @param {string} url
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ data: any, headers: Headers } | null>} null for unknown conferences
 */
async function request(fetch, url, signal) {
  const response = await platformFetch(fetch, url, {}, signal)
  const data = await readPlatformResponse(response, 'media.ccc.de')
  return data && { data, headers: response.headers }
}

/**
 * @param {PlatformFetch} fetch
 * @param {string} acronym
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ channel: PlatformChannel, items: PlatformItem[] } | null>} its talks newest first
 */
async function getConference(fetch, acronym, signal) {
  if (!isAcronym(acronym)) return null
  const response = await request(fetch, `${API_URL}/conferences/${encodeURIComponent(acronym)}`, signal)
  const channel = parseConference(response?.data)
  if (!channel) return null
  const events = Array.isArray(response?.data.events) ? response.data.events : []
  // The whole conference stays cached for its later pages, so an answer
  // naming far more talks than a conference holds keeps only its newest
  // ones instead of retaining them all in each of the cached conferences
  const items = events.flatMap(event => parseEvent(event, channel) ?? [])
    .sort((a, b) => (b.published ?? 0) - (a.published ?? 0))
    .slice(0, MAX_CACHED_RESULTS)
  return { channel, items }
}

/** @type {Map<string, { loaded: number, order: number, conference: { channel: PlatformChannel, items: PlatformItem[] } }>} */
const loadedConferences = new Map()
let conferenceLoadOrder = 0

/**
 * A conference for a page of its talks. The first page loads it again, so
 * reopening a conference shows its newest talks; later pages reuse the
 * list the API gave at once instead of downloading it again per page.
 * Paging keeps that list: its age and place in the cache renew on use, so
 * a slow reader's later pages slice the list their first page showed
 * instead of a newer one whose talks have shifted between pages.
 * @param {PlatformFetch} fetch
 * @param {string} acronym
 * @param {number} page
 * @param {AbortSignal} [signal]
 */
async function conferenceForPage(fetch, acronym, page, signal) {
  const cached = loadedConferences.get(acronym)
  if (page > 1 && cached && Date.now() - cached.loaded < CONFERENCE_CACHE_MS) {
    loadedConferences.delete(acronym)
    loadedConferences.set(acronym, { ...cached, loaded: Date.now() })
    return cached.conference
  }
  const order = ++conferenceLoadOrder
  const conference = await getConference(fetch, acronym, signal)
  if (!conference) return null
  // A load that started later already cached a newer list; this older
  // snapshot must not replace it for the pages that follow that one.
  if ((loadedConferences.get(acronym)?.order ?? 0) < order) {
    loadedConferences.delete(acronym)
    loadedConferences.set(acronym, { loaded: Date.now(), order, conference })
    if (loadedConferences.size > CONFERENCE_CACHE_SIZE) {
      loadedConferences.delete(/** @type {string} */ (loadedConferences.keys().next().value))
    }
  }
  return conference
}

/**
 * One page of a conference's talks, newest first.
 * @param {{ items: PlatformItem[] } | null} conference
 * @param {number} page
 * @returns {PlatformPage}
 */
function talksPage(conference, page) {
  const items = conference?.items ?? []
  return {
    results: items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).flatMap(itemResults),
    continuation: page * PAGE_SIZE < items.length ? String(page + 1) : null
  }
}

/**
 * Conference pages, also when they show the talks of one of its tracks.
 * @param {string} url
 * @returns {string | null}
 */
function parseChannelUrl(url) {
  const page = siteUrl(url, WEB_HOSTS)
  if (!page) return null
  try {
    const [section, acronym] = page.pathname.split('/').slice(1).map(decodeURIComponent)
    return section === 'c' && isAcronym(acronym) ? acronym : null
  } catch {
    return null
  }
}

/** Conference searches by query, whose later pages slice them instead of downloading the list again @type {Map<string, { loaded: number, order: number, results: PlatformResult[] }>} */
const conferenceSearches = new Map()
let conferenceSearchOrder = 0

/**
 * Conferences whose title, acronym or path has every word of the query. The API
 * only searches talks, so this filters the list of all conferences, in pages
 * like a conference's talks: a common word matches most of them, and channel
 * cards render at once instead of lazily like talk cards.
 * @param {PlatformFetch} fetch
 * @param {string} query
 * @param {number} page
 * @param {AbortSignal} [signal]
 * @returns {Promise<PlatformPage>}
 */
async function searchConferences(fetch, query, page, signal) {
  let results
  const cached = conferenceSearches.get(query)
  if (page > 1 && cached && Date.now() - cached.loaded < CONFERENCE_CACHE_MS) {
    // Paging renews the list, so a slow reader's pages keep slicing it
    conferenceSearches.delete(query)
    conferenceSearches.set(query, { ...cached, loaded: Date.now() })
    results = cached.results
  } else {
    const order = ++conferenceSearchOrder
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const response = await request(fetch, `${API_URL}/conferences`, signal)
    const conferences = Array.isArray(response?.data.conferences) ? response.data.conferences : []
    results = conferences
      .filter(data => {
        // Paths like congress/2024 find conferences of a series
        const name = `${text(data?.title)} ${text(data?.acronym)} ${text(data?.slug)}`.toLowerCase()
        return words.every(word => name.includes(word))
      })
      // The newest conferences first
      .sort((a, b) => (dateTimestamp(b.event_last_released_at) ?? 0) - (dateTimestamp(a.event_last_released_at) ?? 0))
      .flatMap(data => {
        return channelResults(parseConference(data))
      })
      // As with a conference's talks, only the newest of the cached list
      .slice(0, MAX_CACHED_RESULTS)
    // A search that started later already cached its list; this older one
    // must not replace it for the pages that follow that one.
    if ((conferenceSearches.get(query)?.order ?? 0) < order) {
      conferenceSearches.delete(query)
      conferenceSearches.set(query, { loaded: Date.now(), order, results })
      if (conferenceSearches.size > CONFERENCE_CACHE_SIZE) {
        conferenceSearches.delete(/** @type {string} */ (conferenceSearches.keys().next().value))
      }
    }
  }
  return {
    results: results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    continuation: page * PAGE_SIZE < results.length ? String(page + 1) : null
  }
}

/** @type {Platform} */
const mediaccc = {
  ...getPlatformMetadata(PLATFORM),
  parseChannelUrl,

  async getChannel(fetch, id, signal) {
    return (await getConference(fetch, id, signal))?.channel ?? null
  },

  // Conferences list all their talks at once, which come in pages here so
  // a conference with thousands of talks does not render them all at once
  async getChannelPage(fetch, channel, tab, continuation, signal) {
    if (tab !== 'videos' || (continuation !== null && !PAGE_PATTERN.test(continuation))) return emptyPage()
    const page = continuation === null ? 1 : Number(continuation)
    return talksPage(await conferenceForPage(fetch, channel.id, page, signal), page)
  },

  async getChannelWithPage(fetch, id, tab, signal) {
    const conference = await conferenceForPage(fetch, id, 1, signal)
    return conference && {
      channel: conference.channel,
      page: Promise.resolve(tab === 'videos' ? talksPage(conference, 1) : emptyPage())
    }
  },

  async getLatestItems(fetch, channel, signal) {
    return (await getConference(fetch, channel.id, signal))?.items.slice(0, LATEST_COUNT) ?? []
  },

  async search(fetch, query, type, continuation, signal) {
    const terms = query.trim()
    if (!terms || terms.length > 200) return emptyPage()
    if (type === 'channels') {
      if (continuation !== null && !PAGE_PATTERN.test(continuation)) return emptyPage()
      return searchConferences(fetch, terms, continuation === null ? 1 : Number(continuation), signal)
    }
    if (type !== 'videos' || (continuation !== null && !PAGE_PATTERN.test(continuation))) return emptyPage()
    const page = continuation === null ? 1 : Number(continuation)
    const url = new URL(`${API_URL}/events/search`)
    url.searchParams.set('q', terms)
    url.searchParams.set('page', String(page))
    const response = await request(fetch, url.href, signal)
    const events = Array.isArray(response?.data.events) ? response.data.events : []
    const headerCount = name => {
      const value = response?.headers.get(name) ?? ''
      return /^\d{1,9}$/.test(value) ? Number(value) : null
    }
    const total = headerCount('total')
    // Only the page that was asked for: more events than a page holds belong
    // to the next page, and a response naming far more, or a `per-page`
    // header naming a far larger page than search results come in, must not
    // mount them all. A smaller page than usual still counts as its size
    const perPage = Math.min(headerCount('per-page') || SEARCH_PAGE_SIZE, SEARCH_PAGE_SIZE)
    const hasMore = events.length > perPage ||
      (events.length > 0 && (total === null ? events.length >= perPage : page * perPage < total))
    return {
      results: events.slice(0, perPage).flatMap(event => itemResults(parseEvent(event, null))),
      continuation: hasMore ? String(page + 1) : null
    }
  },

  async getPlaylist() {
    return { playlist: null, page: emptyPage() }
  }
}

export default mediaccc
