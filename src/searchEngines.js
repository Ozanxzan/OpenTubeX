export const DEFAULT_SEARCH_ENGINES = Object.freeze([
  {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    url: 'https://duckduckgo.com/?q=%s',
    enabled: false
  },
  {
    id: 'startpage',
    name: 'Startpage',
    url: 'https://www.startpage.com/sp/search?query=%s',
    enabled: false
  },
  {
    id: 'qwant',
    name: 'Qwant',
    url: 'https://www.qwant.com/?q=%s',
    enabled: false
  },
  {
    id: 'brave',
    name: 'Brave Search',
    url: 'https://search.brave.com/search?q=%s',
    enabled: false
  }
])

export const DEFAULT_SEARCH_ENGINES_SETTING = JSON.stringify(DEFAULT_SEARCH_ENGINES)
export const MAX_CUSTOM_SEARCH_ENGINES = 20

/**
 * @param {unknown} value
 * @returns {value is string}
 */
export function isValidSearchUrlTemplate(value) {
  if (typeof value !== 'string' || !value.includes('%s')) return false

  const protocol = URL.parse(value.replace('%s', 'query'))?.protocol
  return protocol === 'https:' || protocol === 'http:'
}

/**
 * @param {unknown} value
 * @returns {value is { id: string, name: string, url: string, enabled: boolean }}
 */
function isValidCustomEngine(value) {
  if (value == null || typeof value !== 'object') return false

  const engine = /** @type {Record<string, unknown>} */ (value)
  return typeof engine.id === 'string' &&
    engine.id.startsWith('custom-') &&
    typeof engine.name === 'string' &&
    engine.name.trim().length > 0 &&
    engine.name.length <= 50 &&
    isValidSearchUrlTemplate(engine.url) &&
    typeof engine.enabled === 'boolean'
}

/**
 * Keep built-in engine details canonical while preserving enabled states and
 * accepting valid custom engines.
 *
 * @param {unknown} setting
 * @returns {{ id: string, name: string, url: string, enabled: boolean }[]}
 */
export function parseSearchEngines(setting) {
  let entries
  try {
    entries = typeof setting === 'string' ? JSON.parse(setting) : setting
  } catch {
    entries = []
  }

  if (!Array.isArray(entries)) entries = []

  // Only the built-ins' stored states are read back, so an imported list
  // naming far more engines doesn't leave a map of all of them behind
  const builtInIds = new Set(DEFAULT_SEARCH_ENGINES.map(engine => engine.id))
  const storedById = new Map(entries
    .filter(entry => entry != null && typeof entry === 'object' && builtInIds.has(entry.id))
    .map(entry => [entry.id, entry]))

  const builtIns = DEFAULT_SEARCH_ENGINES.map(engine => ({
    ...engine,
    enabled: typeof storedById.get(engine.id)?.enabled === 'boolean'
      ? storedById.get(engine.id).enabled
      : engine.enabled
  }))

  // Settings rows are keyed and edited by id, so a repeated id would make
  // toggling, renaming, or removing one engine hit its namesake too. The
  // first valid engine per id wins, and entries past the cap of distinct
  // engines can't change the result, so they aren't validated at all.
  const seenCustomIds = new Set()
  /** @type {{ id: string, name: string, url: string, enabled: boolean }[]} */
  const custom = []
  for (const engine of entries) {
    if (custom.length >= MAX_CUSTOM_SEARCH_ENGINES) break
    if (!isValidCustomEngine(engine) || seenCustomIds.has(engine.id)) continue
    seenCustomIds.add(engine.id)
    custom.push({
      id: engine.id,
      name: engine.name.trim(),
      url: engine.url,
      enabled: engine.enabled
    })
  }

  return [...builtIns, ...custom]
}

/**
 * Resolve favicons directly from the search provider instead of sharing the
 * custom engine's hostname with a third-party favicon service.
 *
 * @param {string} searchUrl
 * @returns {string}
 */
export function getFaviconUrl(searchUrl) {
  return URL.parse('/favicon.ico', URL.parse(searchUrl.replaceAll('%s', 'query'))?.origin)?.href ?? ''
}

/**
 * @param {string} template
 * @param {string} query
 * @returns {string}
 */
export function buildSearchUrl(template, query) {
  return template.replaceAll('%s', encodeURIComponent(query))
}
