export const DEFAULT_SEARCH_SETTINGS = Object.freeze({
  prioritize: 'relevance',
  time: '',
  type: 'all',
  duration: '',
  features: Object.freeze([]),
})

// Entries arrive from imports and sync as well as from searches here. A
// search is at most 1,000 characters on a platform and a pasted link entry
// holds an address, so a far longer query is not one to store, suggest, or
// build a key from; a title is cut like other titles. The settings name a
// platform and a handful of short filter values.
const MAX_SEARCH_QUERY_LENGTH = 2048
const MAX_SEARCH_TITLE_LENGTH = 500
const MAX_SEARCH_SETTING_LENGTH = 64
const MAX_SEARCH_FEATURES = 32
// A device clock can run ahead, but a use dated far in the future would
// stay newest forever, outlive retention, and evict real entries at the cap
const MAX_SEARCH_FUTURE_MS = 24 * 60 * 60 * 1000

/**
 * A removal or clear dated far in the future, by a device whose clock runs
 * ahead or a damaged synced collection, would hide every later search
 * forever. Clamped like a use, it still removes what it meant to and then
 * stops hiding new searches.
 * @param {number} at
 * @param {number} [now]
 * @returns {number}
 */
export function clampSearchHistoryMarkTime(at, now = Date.now()) {
  return Math.min(at, now + MAX_SEARCH_FUTURE_MS)
}

/**
 * @param {unknown} value
 * @param {number} maxLength
 * @returns {unknown} the string cut to `maxLength`, other shapes unchanged
 */
function boundSearchText(value, maxLength) {
  // The cut can split an emoji in half; its orphaned half is not text
  return typeof value === 'string' && value.length > maxLength
    ? value.slice(0, maxLength).replace(/[\uD800-\uDBFF]$/, '')
    : value
}

/**
 * @param {unknown} value
 * @param {string} fallback
 * @returns {string}
 */
function searchSetting(value, fallback) {
  return typeof value === 'string' && value.length <= MAX_SEARCH_SETTING_LENGTH ? value : fallback
}

/**
 * `platform` names other platforms than YouTube only, so searches on YouTube
 * keep the records and keys that FreeTube and older versions know.
 * @param {object | null | undefined} searchSettings
 * @returns {{ platform?: string, prioritize: string, time: string, type: string, duration: string, features: string[] }}
 */
export function normalizeSearchSettings(searchSettings) {
  const platform = searchSettings?.platform
  return {
    ...(typeof platform === 'string' && platform !== '' && platform !== 'youtube' &&
      platform.length <= MAX_SEARCH_SETTING_LENGTH
      ? { platform }
      : {}),
    prioritize: searchSetting(searchSettings?.prioritize, DEFAULT_SEARCH_SETTINGS.prioritize),
    time: searchSetting(searchSettings?.time, DEFAULT_SEARCH_SETTINGS.time),
    type: searchSetting(searchSettings?.type, DEFAULT_SEARCH_SETTINGS.type),
    duration: searchSetting(searchSettings?.duration, DEFAULT_SEARCH_SETTINGS.duration),
    features: Array.isArray(searchSettings?.features)
      ? [...new Set(searchSettings.features.slice(0, MAX_SEARCH_FEATURES)
          .filter(feature => typeof feature === 'string' && feature.length <= MAX_SEARCH_SETTING_LENGTH))].sort()
      : [],
  }
}

/**
 * @param {{ _id: string, query?: string }} entry
 * @returns {string}
 */
export function getSearchHistoryEntryQuery(entry) {
  return typeof entry.query === 'string' ? entry.query : entry._id
}

/**
 * @param {string} query
 * @param {object | null | undefined} searchSettings
 * @returns {string}
 */
export function getSearchHistoryEntryKey(query, searchSettings) {
  const settings = normalizeSearchSettings(searchSettings)
  return JSON.stringify([
    query,
    settings.prioritize,
    settings.time,
    settings.type,
    settings.duration,
    settings.features,
    ...(settings.platform === undefined ? [] : [settings.platform]),
  ])
}

/**
 * @param {{ _id: string, query?: string, searchSettings?: object }} entry
 * @returns {string}
 */
export function getSearchHistoryEntryKeyFromEntry(entry) {
  return getSearchHistoryEntryKey(getSearchHistoryEntryQuery(entry), entry.searchSettings)
}

/**
 * @param {string} query
 * @param {object | null | undefined} searchSettings
 * @returns {string}
 */
export function getSearchHistoryEntryId(query, searchSettings) {
  return `search-history:${getSearchHistoryEntryKey(query, searchSettings)}`
}

/**
 * Preserve an existing ID for a matching query and filter preset. A matching
 * entry saved later keeps its newer date and title.
 * @param {{ _id?: string, query: string, lastUpdatedAt: number, searchSettings?: object }} entry
 * @param {{ _id: string, query?: string, lastUpdatedAt: number, searchSettings?: object }[]} existingEntries
 * @returns {ReturnType<typeof normalizeSearchHistoryEntry>}
 */
export function resolveSearchHistoryEntry(entry, existingEntries) {
  const normalizedEntry = normalizeSearchHistoryEntry(entry)
  const entryQuery = getSearchHistoryEntryQuery(normalizedEntry)
  const entryKey = getSearchHistoryEntryKeyFromEntry(normalizedEntry)
  // Only entries with the same query need their full key built.
  const existingEntry = existingEntries.find(candidate => {
    return getSearchHistoryEntryQuery(candidate) === entryQuery &&
      getSearchHistoryEntryKeyFromEntry(candidate) === entryKey
  })

  const resolvedEntry = {
    ...normalizedEntry,
    _id: existingEntry?._id ?? normalizedEntry._id ?? getSearchHistoryEntryId(
      normalizedEntry.query,
      normalizedEntry.searchSettings
    ),
  }
  if (existingEntry == null) return resolvedEntry

  // A link save that waited for its title can finish after a newer save of the same link.
  const isNewer = existingEntry.lastUpdatedAt > resolvedEntry.lastUpdatedAt
  if (isNewer) resolvedEntry.lastUpdatedAt = existingEntry.lastUpdatedAt
  const existingTitle = resolvedEntry.linkType != null && existingEntry.linkType === resolvedEntry.linkType
    ? normalizeSearchHistoryEntry(existingEntry).title
    : undefined
  if (existingTitle !== undefined && (isNewer || resolvedEntry.title === undefined)) resolvedEntry.title = existingTitle
  return resolvedEntry
}

/** Link entries open a video or channel instead of searching for their query, the pasted link. */
export const SEARCH_HISTORY_LINK_TYPES = Object.freeze(['video', 'channel'])

/**
 * Keeps `linkType` and `title` only when they are valid, as imports can
 * contain anything. Clients that predate them ignore both and show the link.
 * @param {{ _id: string, query?: string, lastUpdatedAt: number, searchSettings?: object, linkType?: unknown, title?: unknown }} entry
 * @returns {{ _id: string, query: string, lastUpdatedAt: number, searchSettings: ReturnType<typeof normalizeSearchSettings>, linkType?: 'video' | 'channel', title?: string }}
 */
export function normalizeSearchHistoryEntry(entry) {
  const { linkType, title, ...rest } = entry
  const normalizedEntry = {
    ...rest,
    query: boundSearchText(getSearchHistoryEntryQuery(entry), MAX_SEARCH_QUERY_LENGTH),
    searchSettings: normalizeSearchSettings(entry.searchSettings),
  }
  if (Number.isFinite(normalizedEntry.lastUpdatedAt)) {
    normalizedEntry.lastUpdatedAt = Math.min(normalizedEntry.lastUpdatedAt, Date.now() + MAX_SEARCH_FUTURE_MS)
  }

  if (SEARCH_HISTORY_LINK_TYPES.includes(linkType)) {
    normalizedEntry.linkType = linkType
    if (typeof title === 'string' && title.trim() !== '') {
      normalizedEntry.title = boundSearchText(title, MAX_SEARCH_TITLE_LENGTH)
    }
  }

  return normalizedEntry
}

/**
 * Reads a record of an OpenTubeX or FreeTube search history export.
 * @param {unknown} record
 * @returns {ReturnType<typeof normalizeSearchHistoryEntry> | null} null for a record without the required fields
 */
export function parseExportedSearchHistoryEntry(record) {
  if (record === null || typeof record !== 'object' || Array.isArray(record) ||
    typeof record._id !== 'string' || record._id === '' || record._id.length > 4096 ||
    (typeof record.query === 'string' && record.query.length > MAX_SEARCH_QUERY_LENGTH) ||
    !Number.isFinite(record.lastUpdatedAt) || record.lastUpdatedAt < 0) {
    return null
  }

  const { searchSettings } = record
  return normalizeSearchHistoryEntry({
    _id: record._id,
    query: typeof record.query === 'string' && record.query !== '' ? record.query : record._id,
    lastUpdatedAt: record.lastUpdatedAt,
    searchSettings: searchSettings !== null && typeof searchSettings === 'object' && !Array.isArray(searchSettings)
      ? searchSettings
      : undefined,
    linkType: record.linkType,
    title: record.title,
  })
}

/**
 * Whether a search history entry is suggested for the text typed so far.
 * Links also match by any part of their title, ignoring case.
 * @param {{ _id: string, query?: string, title?: string }} entry
 * @param {string} text
 * @param {string} lowerCaseText `text` in lower case
 */
export function searchHistoryEntryMatches(entry, text, lowerCaseText) {
  return getSearchHistoryEntryQuery(entry).startsWith(text) ||
    (typeof entry.title === 'string' && entry.title.toLowerCase().includes(lowerCaseText))
}

/**
 * Merge search history without collapsing the same query with different filters.
 * @param {{ _id: string, query?: string, lastUpdatedAt: number, searchSettings?: object }[]} currentEntries
 * @param {{ _id: string, query?: string, lastUpdatedAt: number, searchSettings?: object }[]} importedEntries
 * @param {{ preferImported?: boolean }} [options] `preferImported` lets an
 *   imported copy of the same use replace the current one, for merges that
 *   already chose between the two. An untitled copy never replaces a titled
 *   one, as the title may have arrived after the merge read the current copy
 * @returns {ReturnType<typeof normalizeSearchHistoryEntry>[]}
 */
export function mergeSearchHistoryEntries(currentEntries, importedEntries, { preferImported = false } = {}) {
  const entriesByKey = new Map()

  for (const entry of currentEntries) {
    const normalizedEntry = normalizeSearchHistoryEntry(entry)
    entriesByKey.set(getSearchHistoryEntryKeyFromEntry(normalizedEntry), normalizedEntry)
  }

  for (const entry of importedEntries) {
    const normalizedEntry = normalizeSearchHistoryEntry(entry)
    const key = getSearchHistoryEntryKeyFromEntry(normalizedEntry)
    const existingEntry = entriesByKey.get(key)

    // The same use without the title a link save waited for takes it.
    if (existingEntry == null || normalizedEntry.lastUpdatedAt > existingEntry.lastUpdatedAt ||
        (normalizedEntry.lastUpdatedAt === existingEntry.lastUpdatedAt &&
          normalizedEntry.title !== undefined && (preferImported || existingEntry.title === undefined))) {
      entriesByKey.set(key, {
        ...normalizedEntry,
        _id: existingEntry?._id ?? getSearchHistoryEntryId(normalizedEntry.query, normalizedEntry.searchSettings),
      })
    }
  }

  return Array.from(entriesByKey.values())
}

/**
 * Sorts search history in place from the most recent entry to the oldest.
 * @param {{ lastUpdatedAt: number }[]} historyItems
 * @returns {{ lastUpdatedAt: number }[]}
 */
export function sortSearchHistoryByLastUpdatedAt(historyItems) {
  return historyItems.sort((a, b) => b.lastUpdatedAt - a.lastUpdatedAt)
}

/**
 * Search filters are stored per tab on platforms with logical tabs (Electron and Capacitor).
 * @param {string | null | undefined} presentedTabId
 * @returns {string}
 */
export function getSearchFilterTabId(presentedTabId) {
  return process.env.IS_NATIVE ? (presentedTabId ?? 'web') : 'web'
}
