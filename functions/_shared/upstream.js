/**
 * Shared request forwarding for the self-hosted web build's Invidious proxy.
 *
 * The web app built with `OPENTUBEX_SELF_HOSTED=true` treats its own origin as
 * the Invidious server (`store/modules/invidious.js` sets the instance list to
 * `[window.location.origin]` when `SELF_HOSTED_INVIDIOUS` is on), so its API
 * calls land on `/api/v1/*` and its proxied images on `/ggpht/*` of the site
 * that serves it. These functions forward both to a real Invidious server,
 * which keeps the browser on one origin and needs no CORS from the upstream.
 *
 * Configure the upstream with the `INVIDIOUS_UPSTREAM` environment variable
 * (Pages project settings > Environment variables). It falls back to the public
 * instance below, which was healthy when it was picked; set the variable in
 * production so a dead default can be swapped without a redeploy.
 */

const DEFAULT_UPSTREAM = 'https://yt.chocolatemoo53.com'

// Hop-by-hop headers and the ones Cloudflare adds for the incoming request.
// Forwarding them would either confuse the upstream or leak this deployment.
const STRIPPED_REQUEST_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
  'cf-connecting-ip',
  'cf-ipcountry',
  'cf-ray',
  'cf-visitor',
  'cf-worker',
  'cf-ew-via',
  'cdn-loop',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-real-ip',
])

// `fetch` already decoded the body, so the encoding headers no longer describe it.
// `set-cookie` is dropped: the upstream's session cookies are not this origin's.
const STRIPPED_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'content-encoding',
  'content-length',
  'set-cookie',
])

/**
 * @param {string | undefined} value
 * @returns {string} upstream base URL without a trailing slash
 */
function resolveUpstream(value) {
  const candidate = (value ?? '').trim() || DEFAULT_UPSTREAM
  let url
  try {
    url = new URL(candidate)
  } catch {
    throw new Error(`INVIDIOUS_UPSTREAM is not a URL: ${candidate}`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`INVIDIOUS_UPSTREAM must be http(s): ${candidate}`)
  }
  return url.origin + url.pathname.replace(/\/+$/, '')
}

/**
 * @param {Request} request
 * @returns {Headers} CORS headers for the origin that made the request
 */
function corsHeaders(request) {
  return new Headers({
    'Access-Control-Allow-Origin': new URL(request.url).origin,
    'Access-Control-Allow-Credentials': 'true',
    Vary: 'Origin',
  })
}

/**
 * @param {string} message
 * @param {number} status
 * @param {Request} request
 * @returns {Response}
 */
function errorResponse(message, status, request) {
  const headers = corsHeaders(request)
  headers.set('Content-Type', 'application/json; charset=utf-8')
  headers.set('Cache-Control', 'no-store')
  return new Response(JSON.stringify({ error: message }), { status, headers })
}

/**
 * Forwards one request to the upstream and returns its status and body unchanged.
 *
 * @param {Request} request
 * @param {Record<string, string> | undefined} env
 * @param {{ followRedirects?: boolean }} [options] whether the runtime follows the upstream's redirects
 * @returns {Promise<Response>}
 */
export async function forwardToUpstream(request, env, options = {}) {
  if (request.method === 'OPTIONS') {
    const headers = corsHeaders(request)
    headers.set('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS')
    headers.set(
      'Access-Control-Allow-Headers',
      request.headers.get('Access-Control-Request-Headers') ?? 'Authorization, Content-Type'
    )
    headers.set('Access-Control-Max-Age', '86400')
    return new Response(null, { status: 204, headers })
  }

  let upstream
  try {
    upstream = resolveUpstream(env?.INVIDIOUS_UPSTREAM)
  } catch (error) {
    return errorResponse(error.message, 500, request)
  }

  const incomingUrl = new URL(request.url)
  const path = incomingUrl.pathname
  const targetUrl = upstream + path + incomingUrl.search

  const requestHeaders = new Headers()
  for (const [name, value] of request.headers) {
    if (!STRIPPED_REQUEST_HEADERS.has(name.toLowerCase())) {
      requestHeaders.set(name, value)
    }
  }
  // Let the runtime decode the body, so the response can be re-emitted as-is.
  requestHeaders.delete('accept-encoding')

  /** @type {RequestInit} */
  const init = {
    method: request.method,
    headers: requestHeaders,
    redirect: options.followRedirects ? 'follow' : 'manual',
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    // Read the body first: runtimes disagree on whether a stream body needs a
    // `duplex` option, and these bodies are small form posts and JSON.
    init.body = await request.arrayBuffer()
  }

  let upstreamResponse
  try {
    upstreamResponse = await fetch(targetUrl, init)
  } catch (error) {
    return errorResponse(`Invidious upstream unreachable: ${error.message}`, 502, request)
  }

  const responseHeaders = new Headers()
  for (const [name, value] of upstreamResponse.headers) {
    if (!STRIPPED_RESPONSE_HEADERS.has(name.toLowerCase())) {
      responseHeaders.set(name, value)
    }
  }
  for (const [name, value] of corsHeaders(request)) {
    responseHeaders.set(name, value)
  }
  responseHeaders.set('Vary', 'Origin')

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  })
}
