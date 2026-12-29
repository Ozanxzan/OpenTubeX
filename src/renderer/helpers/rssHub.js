// @ts-check
import { appFetchAllowingHttp } from './appFetch.js'
import { MAX_PLATFORM_RESPONSE_BYTES, readLimitedText } from '../../platforms/request.js'

/**
 * The RSSHub documentation keeps its public instance list in this component.
 * There is no machine-readable list, so its entries are read from the source.
 */
const INSTANCE_LIST_URL = 'https://raw.githubusercontent.com/RSSNext/rsshub-docs/main/.vitepress/theme/components/InstanceList.vue'
const FETCH_TIMEOUT_MS = 30_000

/**
 * @typedef {{ url: string, location: string }} RssHubInstance
 * @typedef {string | { description?: string, options?: { value: string | number, label?: string | number }[], default?: string | number }} RssHubParameterInfo
 * @typedef {{
 *   name?: string,
 *   example?: string,
 *   parameters?: Record<string, RssHubParameterInfo>,
 *   features?: { requireConfig?: boolean | { optional?: boolean }[] }
 * }} RssHubApiRoute
 * @typedef {{ name?: string, url?: string, routes?: Record<string, RssHubApiRoute> }} RssHubApiNamespace
 * @typedef {{
 *   name: string,
 *   description: string,
 *   options: { value: string, label: string }[],
 *   default: string,
 *   optional: boolean,
 *   allowsSlashes: boolean,
 *   example: string
 * }} RssHubParameter
 * @typedef {{ path: string, name: string, parameters: RssHubParameter[], requiresConfig: boolean }} RssHubRoute
 * @typedef {{ id: string, name: string, url: string, routes: RssHubRoute[] }} RssHubService
 */

/**
 * @param {string} url
 */
async function fetchText(url) {
  const response = await appFetchAllowingHttp(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  })
  if (!response.ok) {
    try { await response.body?.cancel() } catch { /* Already gone */ }
    throw new Error(`${url} returned HTTP ${response.status}`)
  }
  // An instance anyone can run must not exhaust memory with its namespace list
  return await readLimitedText(response, MAX_PLATFORM_RESPONSE_BYTES)
}

/**
 * @param {string} source the InstanceList.vue component
 * @returns {RssHubInstance[]}
 */
export function parseRssHubInstanceList(source) {
  const instances = []
  for (const [entry] of source.matchAll(/\{[^{}]*\burl:\s*'[^']+'[^{}]*\}/g)) {
    const url = normalizeRssHubInstance(entry.match(/\burl:\s*'([^']+)'/)?.[1] ?? '')
    if (url && !instances.some(instance => instance.url === url)) {
      instances.push({ url, location: entry.match(/\blocation:\s*'([^']*)'/)?.[1] ?? '' })
    }
  }
  return instances
}

/** @type {Promise<RssHubInstance[]> | null} */
let instanceListRequest = null

/**
 * The public instances, loaded once per session.
 */
export function fetchRssHubInstances() {
  instanceListRequest ??= fetchText(INSTANCE_LIST_URL)
    .then(parseRssHubInstanceList)
    .catch(error => {
      instanceListRequest = null
      throw error
    })
  return instanceListRequest
}

/**
 * Accepts a bare host as well as a full address. Instances can live below a
 * path, so only a trailing slash, query and fragment are dropped.
 * @param {string} value
 * @returns {string | null}
 */
export function normalizeRssHubInstance(value) {
  const text = value.trim()
  if (text === '') return null
  const url = URL.parse(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`)
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return null
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`
}

/**
 * @param {string} path
 * @param {RssHubApiRoute} route
 * @param {string} namespace
 * @returns {RssHubParameter[]}
 */
function routeParameters(path, route, namespace) {
  const segments = path.split('/').filter(Boolean)
  // The example shows a value for each parameter that it reaches
  const exampleSegments = (typeof route.example === 'string' ? route.example : '').split('?')[0].split('/').filter(Boolean)
  const exampleAligns = exampleSegments[0] === namespace && !segments.some(segment => /\{.*\}/.test(segment))

  return segments.flatMap((segment, index) => {
    const match = segment.match(/^:(\w+)(\{.*\})?(\?)?$/)
    if (!match) return []
    const [, name, pattern = '', optional] = match
    const info = typeof route.parameters === 'object' && route.parameters !== null ? route.parameters[name] : undefined
    const details = typeof info === 'object' && info !== null ? info : { description: info }
    let example = exampleAligns ? exampleSegments[index + 1] ?? '' : ''
    try {
      example = decodeURIComponent(example)
    } catch { }
    return [{
      name,
      description: typeof details.description === 'string' ? details.description.trim() : '',
      // Its authors also write numbers. Anything else from an instance is dropped.
      options: Array.isArray(details.options)
        ? details.options.flatMap(option => {
            const value = typeof option?.value === 'string' || typeof option?.value === 'number' ? String(option.value) : null
            if (value === null) return []
            const label = typeof option.label === 'string' || typeof option.label === 'number' ? String(option.label) : value
            return [{ value, label }]
          })
        : [],
      default: typeof details.default === 'string' || typeof details.default === 'number' ? String(details.default) : '',
      optional: optional === '?',
      allowsSlashes: pattern.includes('.'),
      example
    }]
  })
}

/**
 * @param {RssHubApiRoute} route
 */
function routeRequiresConfig(route) {
  const requireConfig = route.features?.requireConfig
  return Array.isArray(requireConfig) ? requireConfig.some(config => !config?.optional) : requireConfig === true
}

/**
 * Turns the response of an instance's /api/namespace endpoint into a sorted
 * service list. Routes with several paths are listed once for each path.
 * @param {Record<string, RssHubApiNamespace>} namespaces
 * @returns {RssHubService[]}
 */
export function parseRssHubNamespaces(namespaces) {
  // localeCompare() with options would set up a new collator for every comparison
  const collator = new Intl.Collator(undefined, { sensitivity: 'base' })
  if (typeof namespaces !== 'object' || namespaces === null || Array.isArray(namespaces)) return []
  return Object.entries(namespaces)
    .map(([id, namespace]) => {
      const routes = typeof namespace === 'object' && namespace !== null && typeof namespace.routes === 'object' && namespace.routes !== null && !Array.isArray(namespace.routes)
        ? namespace.routes
        : {}
      const entries = Object.entries(routes).filter(([, route]) => typeof route === 'object' && route !== null)
      /** @type {Map<string, number>} */
      const nameCounts = new Map()
      for (const [path, route] of entries) {
        const name = typeof route.name === 'string' && route.name ? route.name : path
        nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1)
      }
      return {
        id,
        name: typeof namespace?.name === 'string' && namespace.name ? namespace.name : id,
        url: typeof namespace?.url === 'string' ? namespace.url : '',
        routes: entries.map(([path, route]) => {
          const name = typeof route.name === 'string' && route.name ? route.name : path
          return {
            path,
            name: (nameCounts.get(name) ?? 0) > 1 ? `${name} (${path})` : name,
            parameters: routeParameters(path, route, id),
            requiresConfig: routeRequiresConfig(route)
          }
        })
      }
    })
    .filter(service => service.routes.length > 0)
    .sort((a, b) => collator.compare(a.name, b.name))
}

/** @type {Map<string, Promise<RssHubService[]>>} */
const serviceRequests = new Map()

/**
 * The services that an instance supports, loaded once per instance and session.
 * @param {string} instance a normalized instance address
 */
export function fetchRssHubServices(instance) {
  let request = serviceRequests.get(instance)
  if (!request) {
    request = fetchText(`${instance}/api/namespace`)
      .then(text => parseRssHubNamespaces(JSON.parse(text)))
      .catch(error => {
        serviceRequests.delete(instance)
        throw error
      })
    serviceRequests.set(instance, request)
  }
  return request
}

/**
 * Builds the feed address for a route. Optional parameters can only be left
 * out at the end of the path, so an empty one before a filled one takes its
 * default value. Trailing defaults are left out, matching the shortest address
 * of the feed.
 * @param {string} instance a normalized instance address
 * @param {string} namespace
 * @param {RssHubRoute} route
 * @param {Record<string, string>} values
 * @returns {{ url: string | null, missing: string[] }}
 */
export function buildRssHubFeedUrl(instance, namespace, route, values) {
  const value = (/** @type {string} */ name) => values[name]?.trim() ?? ''
  const parameters = new Map(route.parameters.map(parameter => [parameter.name, parameter]))
  const segments = route.path.split('/').filter(Boolean)
  const lastFilled = segments.findLastIndex(segment => {
    const name = segment.match(/^:(\w+)/)?.[1]
    const parameter = name === undefined ? undefined : parameters.get(name)
    return !parameter?.optional || ![parameter.default, ''].includes(value(parameter.name))
  })

  /** @type {string[]} */
  const missing = []
  const path = segments.slice(0, lastFilled + 1).map(segment => {
    const name = segment.match(/^:(\w+)/)?.[1]
    const parameter = name === undefined ? undefined : parameters.get(name)
    if (!parameter) return segment
    const text = value(parameter.name) || (parameter.optional ? parameter.default : '')
    if (text === '') missing.push(parameter.name)
    return parameter.allowsSlashes
      ? text.split('/').map(encodeURIComponent).join('/')
      : encodeURIComponent(text)
  })

  return {
    url: missing.length === 0 ? `${instance}/${[namespace, ...path].join('/')}` : null,
    missing
  }
}
