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

// Request bodies are buffered so a redirect can replay them. The API posts
// the app makes (comments, subscriptions) are far below this; without a cap
// one public request could buffer the platform's whole body limit in memory.
const MAX_REQUEST_BODY_BYTES = 16 * 1024 * 1024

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
  // Every `cf-*` header is dropped by prefix below, not listed here: the set
  // Cloudflare adds grows (visitor IP, country, city, ASN, ...), and a name
  // missing from a list would forward the visitor's location upstream.
  'cdn-loop',
  // Every `x-forwarded-*` header is dropped by prefix below, not listed
  // here: the trio an intermediate proxy sets (-for/-host/-proto) is not
  // the whole family (-port, -server, ... carry the same visitor details),
  // and `forwarded` is its standard-named twin.
  'forwarded',
  // The other names an intermediate proxy puts the visitor's address in;
  // a client can also send them itself, and the upstream must not trust
  // or learn either.
  'x-real-ip',
  'true-client-ip',
  'x-client-ip',
])

// `fetch` already decoded the body, so the encoding headers no longer describe it.
// Every `cf-*` header is dropped by prefix where responses are copied below:
// they describe the upstream's Cloudflare deployment, not this one.
// `set-cookie` is dropped: the upstream's session cookies are not this origin's.
// `clear-site-data` and `service-worker-allowed` act on the origin of the
// response URL, which is this site, not the upstream or a redirect target:
// forwarded, one image or manifest response could wipe the app's stored
// data (localStorage, IndexedDB, service worker) or widen a worker's scope.
// The same goes for `strict-transport-security`, which would pin this host
// (and, with includeSubDomains, everything under it) to HTTPS on the
// upstream's terms, and the reporting headers, which would send this
// origin's network error reports, page URLs included, to an endpoint the
// upstream picks. `alt-svc` likewise names an alternative service for this
// host, not the upstream's, so it could steer later connections elsewhere.
// `content-security-policy-report-only` is dropped for the reporting reason;
// the enforcing policy is replaced below, since an upstream
// `frame-ancestors *` would override this site's X-Frame-Options.
// `refresh` would navigate a document opened on this origin, such as a
// download or thumbnail link, to a URL the upstream or a redirect target
// picks, and the authenticate challenges would make the browser prompt for
// credentials in this site's name. The app sends its own Authorization
// header, so it never needs the upstream's challenge, and the answer to a
// proxy challenge is stripped on the way up anyway.
const STRIPPED_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'content-encoding',
  'content-length',
  'set-cookie',
  'clear-site-data',
  'service-worker-allowed',
  'strict-transport-security',
  'report-to',
  'reporting-endpoints',
  'nel',
  'alt-svc',
  'content-security-policy-report-only',
  'refresh',
  'www-authenticate',
  'proxy-authenticate',
])

/**
 * @param {string | undefined} value
 * @returns {string} upstream base URL without a trailing slash
 */
function resolveUpstream(value) {
  const candidate = (value ?? '').trim() || DEFAULT_UPSTREAM
  const url = URL.parse(candidate)
  if (!url) {
    // The value is server configuration, so keep it out of client responses
    throw new Error('INVIDIOUS_UPSTREAM is not a URL')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('INVIDIOUS_UPSTREAM must be http(s)')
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
    // The document headers public/_headers sets on static assets, which
    // Pages does not apply to function responses. Set here, they also
    // replace the upstream's own: without nosniff an avatar or thumbnail
    // whose bytes look like HTML can be sniffed into a page on this
    // origin, and the rest would frame, refer, and grant permissions on
    // the upstream's terms instead of this site's.
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    // As on the Docker host's static files: frame-ancestors wins over
    // X-Frame-Options where both are present, so the upstream's policy
    // must not be the one that decides who may frame this response.
    'Content-Security-Policy': "frame-ancestors 'none'",
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=()',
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
    const lowerName = name.toLowerCase()
    if (!STRIPPED_REQUEST_HEADERS.has(lowerName) && !lowerName.startsWith('cf-') && !lowerName.startsWith('x-forwarded-')) {
      requestHeaders.set(name, value)
    }
  }
  // Let the runtime decode the body, so the response can be re-emitted as-is.
  requestHeaders.delete('accept-encoding')

  // The Invidious instance redirects manifest and image requests to its
  // companion host, and that host rejects non-browser User-Agents with 403.
  // The runtime's fetch does not carry the incoming User-Agent across that
  // redirect, so set an explicit browser User-Agent and follow redirects by
  // hand, re-applying it on every hop.
  const incomingUA = request.headers.get('user-agent') ?? ''
  requestHeaders.set(
    'User-Agent',
    /Mozilla\/\d/.test(incomingUA)
      ? incomingUA
      : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  )

  // Read the body first: runtimes disagree on whether a stream body needs a
  // `duplex` option, and these bodies are small form posts and JSON. Count
  // while reading, since a declared length can lie or be absent (chunked).
  let body
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    if (Number(request.headers.get('content-length')) > MAX_REQUEST_BODY_BYTES) {
      return errorResponse('Request body too large', 413, request)
    }
    const chunks = []
    let total = 0
    if (request.body) {
      for await (const chunk of request.body) {
        total += chunk.byteLength
        if (total > MAX_REQUEST_BODY_BYTES) {
          return errorResponse('Request body too large', 413, request)
        }
        chunks.push(chunk)
      }
    }
    body = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) {
      body.set(chunk, offset)
      offset += chunk.byteLength
    }
  }
  let method = request.method
  let target = targetUrl
  // The instance's credentials, kept so a redirect chain that leaves the
  // upstream origin and comes back to it can carry them again
  const upstreamOrigin = new URL(targetUrl).origin
  const credentials = ['Authorization', 'Cookie'].map(name => [name, requestHeaders.get(name)])
  let upstreamResponse
  try {
    for (let hop = 0; hop <= 5; hop++) {
      /** @type {RequestInit} */
      const init = {
        method,
        headers: requestHeaders,
        redirect: 'manual',
      }
      if (body !== undefined) {
        init.body = body
      }
      upstreamResponse = await fetch(target, init)
      const location = upstreamResponse.headers.get('location')
      const redirectStatuses = [301, 302, 303, 307, 308]
      if (!options.followRedirects || !redirectStatuses.includes(upstreamResponse.status) || !location) {
        break
      }
      const nextTarget = new URL(location, target)
      // The target is upstream-chosen and its answer is re-emitted on this
      // origin, so only web URLs are followed: a data: redirect would be
      // served as a page here, and an https hop down to http would replay
      // the request body in clear text. The location itself stays out of
      // the error, as it can carry signed parameters.
      if ((nextTarget.protocol !== 'https:' && nextTarget.protocol !== 'http:') ||
        (target.startsWith('https:') && nextTarget.protocol === 'http:')) {
        return errorResponse('Invidious upstream redirected to an unsupported URL', 502, request)
      }
      // Like a browser, never carry credentials to a different origin, such
      // as the instance's companion host; they return with the upstream origin
      for (const [name, value] of credentials) {
        if (value !== null && nextTarget.origin === upstreamOrigin) {
          requestHeaders.set(name, value)
        } else {
          requestHeaders.delete(name)
        }
      }
      target = nextTarget.toString()
      if (upstreamResponse.status === 303 || ((upstreamResponse.status === 301 || upstreamResponse.status === 302) && method === 'POST')) {
        method = 'GET'
        body = undefined
        requestHeaders.delete('Content-Type')
      }
    }
  } catch (error) {
    return errorResponse(`Invidious upstream unreachable: ${error.message}`, 502, request)
  }

  const responseHeaders = new Headers()
  for (const [name, value] of upstreamResponse.headers) {
    const lowerName = name.toLowerCase()
    if (!STRIPPED_RESPONSE_HEADERS.has(lowerName) && !lowerName.startsWith('cf-')) {
      responseHeaders.set(name, value)
    }
  }
  // Keep the upstream's Vary: it names the request headers its response was
  // chosen by (Accept, Accept-Encoding, ...), and dropping it lets a cache
  // serve that variant to requests it was not meant for.
  const upstreamVary = responseHeaders.get('Vary')
  for (const [name, value] of corsHeaders(request)) {
    responseHeaders.set(name, value)
  }
  if (upstreamVary) {
    const values = upstreamVary.split(',').map(value => value.trim().toLowerCase())
    if (values.includes('*')) {
      // A wildcard anywhere in the list means never reuse this response;
      // it is only valid on its own.
      responseHeaders.set('Vary', '*')
    } else if (!values.includes('origin')) {
      responseHeaders.set('Vary', `${upstreamVary}, Origin`)
    }
  }

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  })
}
