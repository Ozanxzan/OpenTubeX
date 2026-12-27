import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { runInNewContext } from 'node:vm'

async function loadServiceWorker({ fetchImpl, cached = new Map(), putImpl = async () => {}, deleteImpl = async () => true, location = 'https://example.test/pwabuilder-sw.js?v=test' }) {
  const listeners = {}
  const cache = {
    match: async key => cached.get(String(key.url ?? key)),
    put: putImpl,
    delete: deleteImpl,
    add: async () => {}
  }
  const source = await readFile(new URL('../../static/pwabuilder-sw.js', import.meta.url), 'utf8')
  runInNewContext(source, {
    console,
    URL,
    Headers,
    Response,
    fetch: fetchImpl,
    caches: {
      open: async () => cache,
      keys: async () => ['pwabuilder-adv-cache-test'],
      delete: async () => true
    },
    self: {
      location: new URL(location),
      addEventListener: (name, listener) => { listeners[name] = listener },
      skipWaiting: async () => {},
      clients: { claim: async () => {} }
    }
  })

  return function dispatchFetch(request) {
    let responded
    const waited = []
    listeners.fetch({
      request: { method: 'GET', mode: 'cors', destination: '', cache: 'default', ...request, headers: new Headers(request.headers) },
      respondWith: promise => { responded = promise },
      waitUntil: promise => { waited.push(promise) }
    })
    return { responded, waited }
  }
}

test('the service worker answers an offline navigation with a non-redirected cached page', async () => {
  // Cloudflare Pages redirects /index.html to /, so the precached page is a
  // redirected response, which browsers refuse for navigations.
  const cachedPage = new Response('<html>app</html>', {
    headers: { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip', 'Content-Length': '999' }
  })
  Object.defineProperty(cachedPage, 'redirected', { value: true })
  const dispatchFetch = await loadServiceWorker({
    fetchImpl: async () => { throw new Error('offline') },
    cached: new Map([['index.html', cachedPage]])
  })

  const { responded } = dispatchFetch({
    url: 'https://example.test/',
    mode: 'navigate',
    destination: 'document'
  })

  const response = await responded
  assert.equal(response.redirected, false)
  // The copied body is decoded, so it must not claim the wire encoding/length.
  assert.equal(response.headers.get('content-encoding'), null)
  assert.equal(response.headers.get('content-length'), null)
  assert.equal(await response.text(), '<html>app</html>')
})

test('the service worker revalidates fixed-name files before serving them', async () => {
  // _headers marks these private, no-cache so a returning visitor gets the
  // current build's registration and icons; serving the cached copy first
  // would delay a changed register script by a whole visit.
  for (const name of ['register-service-worker.js', 'icon.svg', 'favicon.ico', '404.html', 'static/manifest.json']) {
    const url = `https://example.test/${name}`
    const dispatchFetch = await loadServiceWorker({
      fetchImpl: async () => new Response('new'),
      cached: new Map([[url, new Response('old')]])
    })

    const { responded } = dispatchFetch({ url, destination: 'script' })
    assert.equal(await (await responded).text(), 'new', name)
  }

  // A server error while it restarts still answers from the cache, as
  // navigations already did, instead of breaking registration or icons.
  const url = 'https://example.test/register-service-worker.js'
  const dispatchFetch = await loadServiceWorker({
    fetchImpl: async () => new Response('bad gateway', { status: 502 }),
    cached: new Map([[url, new Response('old')]])
  })
  const { responded } = dispatchFetch({ url, destination: 'script' })
  assert.equal(await (await responded).text(), 'old')
})

test('failed background cache updates do not reject the fetch event', async () => {
  const asset = 'https://example.test/web.0123abcd.js'

  // Offline, a cached asset is served while its revalidation fails.
  const offline = await loadServiceWorker({
    fetchImpl: async () => { throw new Error('offline') },
    cached: new Map([[asset, new Response('cached')]])
  })
  const served = offline({ url: asset, destination: 'script' })
  assert.equal(await (await served.responded).text(), 'cached')
  await Promise.all(served.waited)

  // A response the Cache API refuses to store (206, Vary: *, a full quota)
  // still reaches the page, and storing it must not reject either.
  const unstoreable = await loadServiceWorker({
    fetchImpl: async () => new Response('fresh'),
    putImpl: async () => { throw new TypeError('partial response') }
  })
  const fetched = unstoreable({ url: asset, destination: 'script' })
  assert.equal(await (await fetched.responded).text(), 'fresh')
  await Promise.all(fetched.waited)
})

test('the service worker leaves authorized and no-store responses alone', async () => {
  // A Yattee instance or sync server reverse-proxied onto this origin
  // outside /api answers authorized GETs; cache-first would serve stale
  // private data and keep it cached after the credentials change.
  const url = 'https://example.test/yattee/api/v1/subscriptions'
  const dispatchFetch = await loadServiceWorker({
    fetchImpl: async () => new Response('fresh'),
    cached: new Map([[url, new Response('stale private')]])
  })
  const authorized = dispatchFetch({ url, headers: { Authorization: 'Basic secret' } })
  assert.equal(authorized.responded, undefined)

  // A no-store response is served but never stored, while an ordinary
  // cacheable response still is.
  const stored = []
  const noStore = await loadServiceWorker({
    fetchImpl: async () => new Response('fresh', { headers: { 'Cache-Control': 'private, no-store' } }),
    putImpl: async request => { stored.push(request.url) }
  })
  const asset = 'https://example.test/web.0123abcd.js'
  const served = noStore({ url: asset, destination: 'script' })
  assert.equal(await (await served.responded).text(), 'fresh')
  await Promise.all(served.waited)
  assert.deepEqual(stored, [])

  // A copy stored before the server marked the file no-store is dropped,
  // or cache-first would keep serving it on every visit.
  const stale = new Map([[asset, new Response('stale')]])
  const dropped = []
  const evicting = await loadServiceWorker({
    fetchImpl: async () => new Response('fresh', { headers: { 'Cache-Control': 'no-store' } }),
    cached: stale,
    deleteImpl: async request => { dropped.push(request.url); return stale.delete(request.url) }
  })
  const first = evicting({ url: asset, destination: 'script' })
  assert.equal(await (await first.responded).text(), 'stale')
  await Promise.all(first.waited)
  assert.deepEqual(dropped, [asset])
  const second = evicting({ url: asset, destination: 'script' })
  assert.equal(await (await second.responded).text(), 'fresh')
  await Promise.all(second.waited)

  const cacheable = await loadServiceWorker({
    fetchImpl: async () => new Response('fresh', { headers: { 'Cache-Control': 'private, no-cache' } }),
    putImpl: async request => { stored.push(request.url) }
  })
  const kept = cacheable({ url: asset, destination: 'script' })
  assert.equal(await (await kept.responded).text(), 'fresh')
  await Promise.all(kept.waited)
  assert.deepEqual(stored, [asset])
})

test('the service worker leaves range requests to the server', async () => {
  // Media seeking and stream probes ask for a byte range. Answering from
  // the cache hands back the whole file instead of the range, a 206 cannot
  // be stored at all, and a server that ignores the range would have its
  // full stream stored under the stream's URL.
  const asset = 'https://example.test/web.0123abcd.js'
  const dispatchFetch = await loadServiceWorker({
    fetchImpl: async () => new Response('fresh'),
    cached: new Map([[asset, new Response('cached')]])
  })
  const ranged = dispatchFetch({ url: asset, destination: 'video', headers: { Range: 'bytes=100-199' } })
  assert.equal(ranged.responded, undefined)

  // The same file without a range still comes from the cache.
  const plain = dispatchFetch({ url: asset, destination: 'script' })
  assert.equal(await (await plain.responded).text(), 'cached')
  await Promise.all(plain.waited)
})

test('the service worker skips the proxied paths under a subpath deployment', async () => {
  // Deployed under /yt/, the worker lives at /yt/pwabuilder-sw.js and the
  // proxied Invidious paths move with it. Anchoring the exclusion at the
  // origin root let /yt/api answers, expiring stream URLs included, into
  // the cache-first cache.
  const asset = 'https://example.test/yt/web.0123abcd.js'
  const dispatchFetch = await loadServiceWorker({
    fetchImpl: async () => new Response('fresh'),
    cached: new Map([[asset, new Response('cached')]]),
    location: 'https://example.test/yt/pwabuilder-sw.js?v=test'
  })
  for (const path of ['api/v1/search', 'companion/latest_version', 'vi/abc/default.jpg', 'ggpht/ytc/abc', 'sb/abc', 'videoplayback?expire=1', 'latest_version?id=abc']) {
    const proxied = dispatchFetch({ url: `https://example.test/yt/${path}` })
    assert.equal(proxied.responded, undefined, path)
  }

  // The app's own files under the subpath are still cached, and a file
  // whose name merely starts with a proxied name is not skipped.
  const served = dispatchFetch({ url: asset, destination: 'script' })
  assert.equal(await (await served.responded).text(), 'cached')
  await Promise.all(served.waited)
  const named = dispatchFetch({ url: 'https://example.test/yt/apiary.0123abcd.js', destination: 'script' })
  assert.equal(await (await named.responded).text(), 'fresh')
  await Promise.all(named.waited)

  // A root deployment keeps skipping the same paths at the root.
  const rootFetch = await loadServiceWorker({ fetchImpl: async () => new Response('fresh') })
  assert.equal(rootFetch({ url: 'https://example.test/api/v1/search' }).responded, undefined)
})

async function loadUpstream() {
  const source = await readFile(new URL('../../functions/_shared/upstream.js', import.meta.url), 'utf8')
  return import(`data:text/javascript,${encodeURIComponent(source)}`)
}

test('the Invidious proxy drops credentials when a redirect crosses origins', async () => {
  const calls = []
  const { forwardToUpstream } = await loadUpstream()
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    calls.push({ url, headers: new Headers(init.headers) })
    if (calls.length === 1) {
      return new Response(null, {
        status: 302,
        headers: { Location: 'https://companion.example/stream' }
      })
    }
    return new Response('stream', { status: 200 })
  }
  try {
    const request = new Request('https://example.test/api/manifest/dash/id/abc', {
      headers: {
        Authorization: 'Bearer secret',
        Cookie: 'session=secret'
      }
    })
    const response = await forwardToUpstream(
      request,
      { INVIDIOUS_UPSTREAM: 'https://upstream.example' },
      { followRedirects: true }
    )
    assert.equal(response.status, 200)
  } finally {
    globalThis.fetch = originalFetch
  }

  assert.equal(calls[0].headers.get('Authorization'), 'Bearer secret')
  assert.equal(calls[1].headers.get('Authorization'), null)
  assert.equal(calls[1].headers.get('Cookie'), null)
})

test('the Invidious proxy does not echo a misconfigured upstream back to the client', async () => {
  const { forwardToUpstream } = await loadUpstream()
  const response = await forwardToUpstream(
    new Request('https://example.test/api/v1/search'),
    { INVIDIOUS_UPSTREAM: 'not-a-url-with-a-secret' }
  )
  assert.equal(response.status, 500)
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff')
  assert.ok(!(await response.text()).includes('not-a-url-with-a-secret'))
})

test('the Invidious proxy restores credentials when a redirect returns to the upstream', async () => {
  const calls = []
  const { forwardToUpstream } = await loadUpstream()
  const originalFetch = globalThis.fetch
  const locations = ['https://companion.example/stream', 'https://upstream.example/api/v1/videos/abc']
  globalThis.fetch = async (url, init) => {
    calls.push({ url, headers: new Headers(init.headers) })
    const location = locations[calls.length - 1]
    return location
      ? new Response(null, { status: 302, headers: { Location: location } })
      : new Response('ok', { status: 200 })
  }
  try {
    const request = new Request('https://example.test/api/manifest/dash/id/abc', {
      headers: { Authorization: 'Bearer secret', Cookie: 'session=secret' }
    })
    const response = await forwardToUpstream(
      request,
      { INVIDIOUS_UPSTREAM: 'https://upstream.example' },
      { followRedirects: true }
    )
    assert.equal(response.status, 200)
  } finally {
    globalThis.fetch = originalFetch
  }

  assert.equal(calls[1].headers.get('Authorization'), null)
  assert.equal(calls[2].headers.get('Authorization'), 'Bearer secret')
  assert.equal(calls[2].headers.get('Cookie'), 'session=secret')
})

test('the Invidious proxy does not follow redirects to other schemes or plain http', async () => {
  // A redirect target is upstream-chosen, and this proxy re-emits what it
  // fetches on the app's own origin: following one to a data: URL would
  // serve attacker HTML as a page here, and following an https upstream
  // down to http would replay the request body in clear text.
  const { forwardToUpstream } = await loadUpstream()
  const originalFetch = globalThis.fetch
  const calls = []
  try {
    for (const location of ['data:text/html,<script>alert(1)</script>', 'http://companion.example/stream']) {
      calls.length = 0
      globalThis.fetch = async url => {
        calls.push(url)
        return calls.length === 1
          ? new Response(null, { status: 302, headers: { Location: location } })
          : new Response('<script>alert(1)</script>', { status: 200, headers: { 'Content-Type': 'text/html' } })
      }
      const response = await forwardToUpstream(
        new Request('https://example.test/ggpht/ytc/abc'),
        { INVIDIOUS_UPSTREAM: 'https://upstream.example' },
        { followRedirects: true }
      )
      assert.equal(response.status, 502, location)
      assert.deepEqual(calls, ['https://upstream.example/ggpht/ytc/abc'], location)
      assert.ok(!(await response.text()).includes('<script>'), location)
    }

    // An http upstream (a local instance) may still redirect up to https.
    calls.length = 0
    globalThis.fetch = async url => {
      calls.push(url)
      return calls.length === 1
        ? new Response(null, { status: 302, headers: { Location: 'https://companion.example/stream' } })
        : new Response('ok', { status: 200 })
    }
    const upgraded = await forwardToUpstream(
      new Request('https://example.test/ggpht/ytc/abc'),
      { INVIDIOUS_UPSTREAM: 'http://upstream.example' },
      { followRedirects: true }
    )
    assert.equal(upgraded.status, 200)
    assert.deepEqual(calls, ['http://upstream.example/ggpht/ytc/abc', 'https://companion.example/stream'])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('the Invidious proxy keeps the upstream Vary alongside Origin', async () => {
  const { forwardToUpstream } = await loadUpstream()
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response('ok', {
    status: 200,
    headers: { Vary: 'Accept, Accept-Encoding', 'Cache-Control': 'public, max-age=3600' }
  })
  try {
    const response = await forwardToUpstream(
      new Request('https://example.test/vi/abc/default.jpg'),
      { INVIDIOUS_UPSTREAM: 'https://upstream.example' },
      { followRedirects: true }
    )
    const vary = response.headers.get('Vary').split(',').map(value => value.trim().toLowerCase())
    assert.deepEqual(vary.sort(), ['accept', 'accept-encoding', 'origin'])

    // A wildcard anywhere in the list stands alone, and no upstream Vary
    // still leaves the CORS Vary: Origin in place.
    for (const [upstreamVary, expected] of [['Accept, *', '*'], [null, 'Origin']]) {
      globalThis.fetch = async () => new Response('ok', {
        status: 200,
        headers: upstreamVary === null ? {} : { Vary: upstreamVary }
      })
      const next = await forwardToUpstream(
        new Request('https://example.test/vi/abc/default.jpg'),
        { INVIDIOUS_UPSTREAM: 'https://upstream.example' },
        { followRedirects: true }
      )
      assert.equal(next.headers.get('Vary'), expected)
    }
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('the Invidious proxy does not forward headers that act on this origin', async () => {
  // Clear-Site-Data and Service-Worker-Allowed apply to the origin of the
  // response URL. The proxy re-emits upstream and redirect-target responses
  // on the app's own origin, so forwarding either would let an image or
  // manifest response wipe the app's stored data or widen a worker's scope.
  // Strict-Transport-Security would pin this host and its subdomains to
  // HTTPS on the upstream's terms, the reporting headers would send this
  // origin's network error reports to an upstream endpoint, and Alt-Svc
  // would name an alternative service for this host.
  const { forwardToUpstream } = await loadUpstream()
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response('img', {
    status: 200,
    headers: {
      'Clear-Site-Data': '"*"',
      'Service-Worker-Allowed': '/',
      'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
      'Report-To': '{"group":"default","max_age":31536000,"endpoints":[{"url":"https://upstream.example/report"}]}',
      'Reporting-Endpoints': 'default="https://upstream.example/report"',
      NEL: '{"report_to":"default","max_age":31536000}',
      'Alt-Svc': 'h3=":443"; ma=86400',
      'Set-Cookie': 'session=upstream',
      // Refresh navigates a document opened on this origin (a download or
      // thumbnail link) to a URL the upstream or a redirect target picks,
      // and the authenticate challenges make the browser prompt for
      // credentials in this site's name. The app sends its own
      // Authorization header, so it never needs the upstream's challenge,
      // and Proxy-Authorization is stripped on the way up anyway.
      Refresh: '0; url=https://upstream.example/elsewhere',
      'WWW-Authenticate': 'Basic realm="upstream"',
      'Proxy-Authenticate': 'Basic realm="upstream"',
      // The document headers public/_headers sets on static assets do not
      // reach function responses, so the proxy sets its own instead of
      // passing the upstream's: without nosniff an avatar or thumbnail
      // whose bytes look like HTML can be sniffed into a page on this
      // origin, and the rest would frame, refer, and grant permissions
      // on the upstream's terms.
      'X-Content-Type-Options': 'sniff',
      'Referrer-Policy': 'unsafe-url',
      'X-Frame-Options': 'SAMEORIGIN',
      // frame-ancestors wins over X-Frame-Options, so an upstream policy
      // allowing framing must not survive either, and its report-only
      // twin would report to an upstream endpoint.
      'Content-Security-Policy': 'frame-ancestors *',
      'Content-Security-Policy-Report-Only': "default-src 'none'; report-uri https://upstream.example/report",
      'Permissions-Policy': 'camera=*',
      'Content-Type': 'image/jpeg'
    }
  })
  try {
    const response = await forwardToUpstream(
      new Request('https://example.test/vi/abc/default.jpg'),
      { INVIDIOUS_UPSTREAM: 'https://upstream.example' },
      { followRedirects: true }
    )
    assert.equal(response.headers.get('Clear-Site-Data'), null)
    assert.equal(response.headers.get('Service-Worker-Allowed'), null)
    assert.equal(response.headers.get('Strict-Transport-Security'), null)
    assert.equal(response.headers.get('Report-To'), null)
    assert.equal(response.headers.get('Reporting-Endpoints'), null)
    assert.equal(response.headers.get('NEL'), null)
    assert.equal(response.headers.get('Alt-Svc'), null)
    assert.equal(response.headers.get('Set-Cookie'), null)
    assert.equal(response.headers.get('Refresh'), null)
    assert.equal(response.headers.get('WWW-Authenticate'), null)
    assert.equal(response.headers.get('Proxy-Authenticate'), null)
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff')
    assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer')
    assert.equal(response.headers.get('X-Frame-Options'), 'DENY')
    assert.equal(response.headers.get('Content-Security-Policy'), "frame-ancestors 'none'")
    assert.equal(response.headers.get('Content-Security-Policy-Report-Only'), null)
    assert.equal(response.headers.get('Permissions-Policy'), 'camera=(self), microphone=(), geolocation=(), payment=()')
    assert.equal(response.headers.get('Content-Type'), 'image/jpeg')
  } finally {
    globalThis.fetch = originalFetch
  }

  // The Docker host proxies the same upstreams, so it drops them too.
  const caddyfile = await readFile(new URL('../../docker/Caddyfile', import.meta.url), 'utf8')
  assert.equal(caddyfile.match(/header_down -Clear-Site-Data/g)?.length, 3)
  assert.equal(caddyfile.match(/header_down -Service-Worker-Allowed/g)?.length, 3)
  assert.equal(caddyfile.match(/header_down -Strict-Transport-Security/g)?.length, 3)
  assert.equal(caddyfile.match(/header_down -Report-To/g)?.length, 3)
  assert.equal(caddyfile.match(/header_down -Reporting-Endpoints/g)?.length, 3)
  assert.equal(caddyfile.match(/header_down -NEL/g)?.length, 3)
  assert.equal(caddyfile.match(/header_down -Alt-Svc/g)?.length, 3)
  // The upstream's session cookies are not this origin's either: the
  // Cloudflare proxy drops Set-Cookie, so the Docker proxies do too, or
  // an Invidious or Google response sets cookies on the app's origin.
  assert.equal(caddyfile.match(/header_down -Set-Cookie/g)?.length, 3)
  assert.equal(caddyfile.match(/header_down -Refresh/g)?.length, 3)
  assert.equal(caddyfile.match(/header_down -Www-Authenticate/g)?.length, 3)
  assert.equal(caddyfile.match(/header_down -Proxy-Authenticate/g)?.length, 3)
  // The Docker proxies set the same document headers the Cloudflare proxy
  // does, and the generated self-hosted.js carries them like a static file.
  assert.equal(caddyfile.match(/header_down X-Content-Type-Options nosniff/g)?.length, 3)
  assert.equal(caddyfile.match(/header_down Referrer-Policy no-referrer/g)?.length, 3)
  assert.equal(caddyfile.match(/header_down X-Frame-Options DENY/g)?.length, 3)
  assert.equal(caddyfile.match(/header_down Content-Security-Policy "frame-ancestors 'none'"/g)?.length, 3)
  assert.equal(caddyfile.match(/header_down -Content-Security-Policy-Report-Only/g)?.length, 3)
  assert.equal(caddyfile.match(/header_down Permissions-Policy "camera=\(self\), microphone=\(\), geolocation=\(\), payment=\(\)"/g)?.length, 3)
  const selfHosted = caddyfile.match(/handle \/self-hosted\.js \{([^}]*)\}/)[1]
  assert.match(selfHosted, /header X-Content-Type-Options nosniff/)
  assert.match(selfHosted, /header Referrer-Policy no-referrer/)
  assert.match(selfHosted, /header X-Frame-Options DENY/)
  assert.match(selfHosted, /header Content-Security-Policy "frame-ancestors 'none'"/)
  assert.match(selfHosted, /header Permissions-Policy "camera=\(self\), microphone=\(\), geolocation=\(\), payment=\(\)"/)
})

test('Cloudflare Pages and the Docker Caddyfile cache the build the same way', async () => {
  // Hashed files may be cached forever, but the fixed names that point at
  // the current build must revalidate on both hosts, or a returning
  // visitor keeps the old build and its service worker.
  const headers = await readFile(new URL('../../public/_headers', import.meta.url), 'utf8')
  const caddyfile = await readFile(new URL('../../docker/Caddyfile', import.meta.url), 'utf8')

  for (const fixedName of ['pwabuilder-sw.js', 'register-service-worker.js', 'index.html', '404.html', 'icon.svg', 'favicon.ico']) {
    assert.match(headers, new RegExp(`/${fixedName.replace('.', '\\.')}\\n(?:  ! Cache-Control\\n)?  Cache-Control: private, no-cache`))
    assert.match(caddyfile, new RegExp(`header /${fixedName.replace('.', '\\.')} Cache-Control no-cache`))
  }
  assert.match(headers, /Cache-Control: public, max-age=31536000, immutable/)
  assert.match(caddyfile, /header @hashed Cache-Control "public, max-age=31536000, immutable"/)
  // Entry and wasm files are named by their hash alone, with no dot before it.
  assert.match(caddyfile, /@hashed path_regexp \(\^\|\[\/\.\]\)\[0-9a-f\]\{8,\}/)
  // The root path serves index.html without matching its name.
  assert.match(caddyfile, /header \/ Cache-Control no-cache/)
  // The manifest revalidates like the icon it names, on both hosts.
  assert.match(headers, /\/static\/manifest\.json\n {2}! Cache-Control\n {2}Cache-Control: private, no-cache/)
  assert.match(caddyfile, /header \/static\/manifest\.json Cache-Control no-cache/)
  // License files carry their chunk's hash, so they cache forever too.
  assert.match(headers, /\/\*\.LICENSE\.txt\n {2}Cache-Control: public, max-age=31536000, immutable/)
  assert.match(caddyfile, /LICENSE\\\.txt/)
  // The document headers match too, or the Docker host leaks referrers
  // and leaves camera, microphone, geolocation, and payment to defaults
  // the Cloudflare host already restricts.
  for (const [name, value] of [
    ['Referrer-Policy', 'no-referrer'],
    ['X-Frame-Options', 'DENY'],
    ['Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()']
  ]) {
    assert.ok(headers.includes(`${name}: ${value}`), name)
    assert.ok(caddyfile.includes(`header ${name} `) && caddyfile.includes(value), name)
  }
})

test('the web build ships a top-level 404 page so missing assets are not the app page', async () => {
  // Without public/404.html, Cloudflare Pages answers unmatched paths with
  // index.html and status 200, which the asset Cache-Control rules then cache
  // as if it were the missing chunk or static file (proven live 2026-12-26).
  // The router uses hash history, so no app route needs that fallback.
  const page = await readFile(new URL('../../public/404.html', import.meta.url), 'utf8')
  assert.match(page, /404/)
})

test('the Invidious proxy refuses request bodies too large to buffer', async () => {
  // Bodies are buffered so redirects can replay them, and this proxy is
  // public: one oversized post must not be held in memory or forwarded.
  const { forwardToUpstream } = await loadUpstream()
  const originalFetch = globalThis.fetch
  let forwarded = false
  globalThis.fetch = async () => {
    forwarded = true
    return new Response('ok', { status: 200 })
  }
  try {
    // A declared length over the cap is refused before reading.
    const declared = await forwardToUpstream(
      new Request('https://example.test/api/v1/comments', {
        method: 'POST',
        headers: { 'Content-Length': String(16 * 1024 * 1024 + 1) },
        body: 'x'
      }),
      { INVIDIOUS_UPSTREAM: 'https://upstream.example' }
    )
    assert.equal(declared.status, 413)

    // A chunked body with no declared length is counted while reading.
    const chunked = await forwardToUpstream(
      new Request('https://example.test/api/v1/comments', {
        method: 'POST',
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(16 * 1024 * 1024))
            controller.enqueue(new Uint8Array(1))
            controller.close()
          }
        }),
        duplex: 'half'
      }),
      { INVIDIOUS_UPSTREAM: 'https://upstream.example' }
    )
    assert.equal(chunked.status, 413)
    assert.equal(forwarded, false)

    // An ordinary post still goes through with its body intact.
    const normal = await forwardToUpstream(
      new Request('https://example.test/api/v1/comments', { method: 'POST', body: 'hello' }),
      { INVIDIOUS_UPSTREAM: 'https://upstream.example' }
    )
    assert.equal(normal.status, 200)
    assert.equal(forwarded, true)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('the Invidious proxy drops every Cloudflare header, not only the listed ones', async () => {
  // Cloudflare adds more cf-* headers than the old list named (city, ASN,
  // coordinates); forwarding any of them tells the upstream where the
  // visitor is, which the stripped list exists to prevent.
  const { forwardToUpstream } = await loadUpstream()
  const originalFetch = globalThis.fetch
  let forwarded
  globalThis.fetch = async (url, init) => {
    forwarded = new Headers(init.headers)
    return new Response('ok', {
      status: 200,
      headers: {
        // The upstream's own Cloudflare headers describe its deployment,
        // not this one, so they do not reach the client either.
        'CF-Ray': 'upstream-ray',
        'CF-Cache-Status': 'HIT',
        'X-CF-Foo': 'kept',
        'Content-Type': 'application/json'
      }
    })
  }
  try {
    const response = await forwardToUpstream(
      new Request('https://example.test/api/v1/search', {
        headers: {
          'CF-Connecting-IP': '203.0.113.7',
          'CF-IPCity': 'Penang',
          'CF-IPASN': '12345',
          'CF-Ray': 'abc123',
          // Only the cf- prefix goes: a header that merely contains it is
          // the client's own and the upstream may rely on it.
          'X-CF-Foo': 'kept',
          Accept: 'application/json'
        }
      }),
      { INVIDIOUS_UPSTREAM: 'https://upstream.example' }
    )
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cf-ray'), null)
    assert.equal(response.headers.get('cf-cache-status'), null)
    assert.equal(response.headers.get('x-cf-foo'), 'kept')
    assert.equal(response.headers.get('content-type'), 'application/json')
  } finally {
    globalThis.fetch = originalFetch
  }

  assert.equal(forwarded.get('cf-connecting-ip'), null)
  assert.equal(forwarded.get('cf-ipcity'), null)
  assert.equal(forwarded.get('cf-ipasn'), null)
  assert.equal(forwarded.get('cf-ray'), null)
  assert.equal(forwarded.get('x-cf-foo'), 'kept')
  assert.equal(forwarded.get('accept'), 'application/json')

  // The Docker host proxies the same upstreams, so its Caddyfile drops
  // cf-* both ways too: header_up on the two proxies that forward client
  // headers (ggpht already drops every request header), header_down on
  // all three. Caddy matches the delete prefix case-insensitively and
  // only at the start, so X-CF-Foo above stays.
  const caddyfile = await readFile(new URL('../../docker/Caddyfile', import.meta.url), 'utf8')
  assert.equal(caddyfile.match(/header_up -Cf-\*/g)?.length, 2)
  assert.equal(caddyfile.match(/header_up -\*/g)?.length, 1)
  assert.equal(caddyfile.match(/header_down -Cf-\*/g)?.length, 3)
  assert.equal(caddyfile.match(/header_down -Clear-Site-Data/g)?.length, 3)
  assert.equal(caddyfile.match(/header_down -Service-Worker-Allowed/g)?.length, 3)
})

test('the Invidious proxy drops the Forwarded header and every X-Forwarded variant', async () => {
  // The stripped list names x-forwarded-for/-host/-proto, but a client or an
  // intermediate proxy can carry the same visitor address in the standard
  // Forwarded header or another X-Forwarded-* variant, and the upstream
  // would trust or learn it all the same.
  const { forwardToUpstream } = await loadUpstream()
  const originalFetch = globalThis.fetch
  let forwarded
  globalThis.fetch = async (url, init) => {
    forwarded = new Headers(init.headers)
    return new Response('ok', { status: 200 })
  }
  try {
    const response = await forwardToUpstream(
      new Request('https://example.test/api/v1/search', {
        headers: {
          Forwarded: 'for=203.0.113.7;host=example.test;proto=https',
          'X-Forwarded-Port': '443',
          'X-Forwarded-Server': 'example.test',
          'True-Client-IP': '203.0.113.7',
          'X-Client-IP': '203.0.113.7',
          // Only the forwarded names go: a header that merely contains the
          // word is the client's own and the upstream may rely on it.
          'X-Not-Forwarded': 'kept',
          Accept: 'application/json'
        }
      }),
      { INVIDIOUS_UPSTREAM: 'https://upstream.example' }
    )
    assert.equal(response.status, 200)
  } finally {
    globalThis.fetch = originalFetch
  }

  assert.equal(forwarded.get('forwarded'), null)
  assert.equal(forwarded.get('x-forwarded-port'), null)
  assert.equal(forwarded.get('x-forwarded-server'), null)
  assert.equal(forwarded.get('true-client-ip'), null)
  assert.equal(forwarded.get('x-client-ip'), null)
  assert.equal(forwarded.get('x-not-forwarded'), 'kept')
  assert.equal(forwarded.get('accept'), 'application/json')

  // The Docker host proxies the same upstreams, and Caddy passes incoming
  // headers through apart from the X-Forwarded-* trio it sets itself, so a
  // client's Forwarded would reach Invidious and the companion spoofed.
  // The ggpht proxy already drops every request header.
  const caddyfile = await readFile(new URL('../../docker/Caddyfile', import.meta.url), 'utf8')
  for (const name of ['Forwarded', 'X-Forwarded-Port', 'X-Forwarded-Server', 'X-Real-IP', 'True-Client-IP', 'X-Client-IP']) {
    assert.equal(caddyfile.match(new RegExp(`header_up -${name}\\n`, 'g'))?.length, 2, name)
  }
})

test('the download relay path is forwarded to the upstream on Cloudflare Pages', async () => {
  // Web downloads ask the instance for /latest_version, and a self-hosted
  // build's instance is its own origin. Docker's Caddyfile passes the path
  // to Invidious; on Cloudflare Pages only a function does, or the
  // download menu's links answer with the 404 page.
  const { onRequest } = await import('../../functions/latest_version.js')
  const originalFetch = globalThis.fetch
  const forwardedUrls = []
  globalThis.fetch = async url => {
    forwardedUrls.push(url)
    return new Response('file', {
      status: 200,
      headers: { 'Content-Disposition': 'attachment; filename="video.mp4"' }
    })
  }
  try {
    const response = await onRequest({
      request: new Request('https://example.test/latest_version?id=abc&itag=22&local=true&title=video.mp4'),
      env: { INVIDIOUS_UPSTREAM: 'https://upstream.example' }
    })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-disposition'), 'attachment; filename="video.mp4"')

    // A redirect to the companion or the stream host is the browser's to
    // follow, filename included, as in the Caddyfile; following it here
    // would stream the file through the function instead.
    globalThis.fetch = async url => {
      forwardedUrls.push(url)
      return new Response(null, {
        status: 302,
        headers: { Location: 'https://companion.example/latest_version?id=abc&itag=22' }
      })
    }
    const redirect = await onRequest({
      request: new Request('https://example.test/latest_version?id=abc&itag=22'),
      env: { INVIDIOUS_UPSTREAM: 'https://upstream.example' }
    })
    assert.equal(redirect.status, 302)
    assert.equal(redirect.headers.get('location'), 'https://companion.example/latest_version?id=abc&itag=22')
  } finally {
    globalThis.fetch = originalFetch
  }
  assert.deepEqual(forwardedUrls, [
    'https://upstream.example/latest_version?id=abc&itag=22&local=true&title=video.mp4',
    'https://upstream.example/latest_version?id=abc&itag=22'
  ])
})

test('the renderer may not read main-process-only files from the bundle', async () => {
  // injectAllowedPaths lists what app:// may serve the renderer. The main
  // process's worker bundles and native helpers were added after that list
  // learned to exclude main.js, so the renderer could read all of them.
  const dist = await mkdtemp(join(tmpdir(), 'opentubex-dist-'))
  try {
    const mainOnly = [
      'preload.js',
      'botGuardScript.js',
      'subscriptionBackgroundWorker.js',
      'sqliteNodeWorker.js',
      'backupArchiveWorker.js',
      'backupArchiveWorker.js.LICENSE.txt',
      'main.123.js',
      'opentubex-cast',
      'opentubex-cast.exe',
      'windows_share.node',
      'macos_native.node',
      'fontlist'
    ]
    for (const name of mainOnly) await writeFile(join(dist, name), '')
    const pluginDir = join(dist, 'ytDlpPlugins/opentubex/yt_dlp_plugins/postprocessor')
    await mkdir(pluginDir, { recursive: true })
    await writeFile(join(pluginDir, 'plugin.py'), '')
    // The web, Capacitor, and tvOS builds share dist when built first.
    for (const build of ['web', 'capacitor', 'tvos', 'tvos-testing']) {
      await mkdir(join(dist, build), { recursive: true })
      await writeFile(join(dist, build, 'index.html'), '')
    }
    // A sibling whose name only starts with an excluded directory's name
    // is still part of this build.
    await mkdir(join(dist, 'web-foo'), { recursive: true })
    await writeFile(join(dist, 'web-foo/keep.js'), '')
    // What the renderer does load over app:// stays readable, youtubei.js
    // included: the page runs it as a script.
    for (const name of ['index.html', 'renderer.js', 'youtubei.js']) await writeFile(join(dist, name), '')
    await writeFile(join(dist, 'main.js'), 'const allowed = __FREETUBE_ALLOWED_PATHS__')

    const script = fileURLToPath(new URL('../../_scripts/build/injectAllowedPaths.mjs', import.meta.url))
    await promisify(execFile)(process.execPath, [script, dist])

    const injected = await readFile(join(dist, 'main.js'), 'utf8')
    const allowed = JSON.parse(injected.slice(injected.indexOf('[')))
    assert.deepEqual(allowed.sort(), ['/index.html', '/renderer.js', '/web-foo/keep.js', '/youtubei.js'])
  } finally {
    await rm(dist, { recursive: true, force: true })
  }
})

test('the Electron package leaves the other builds out', async () => {
  // The web, Capacitor, and tvOS builds share dist with the Electron
  // build, and injectAllowedPaths keeps the renderer from reading them.
  // Packaging dist/**/* without excluding them shipped their bundles
  // inside the desktop package whenever they had been built first in the
  // same checkout.
  const { default: config } = await import('../../_scripts/build/ebuilder.config.mjs')
  const included = config.files.indexOf('dist/**/*')
  assert.ok(included !== -1)
  for (const build of ['web', 'capacitor', 'tvos', 'tvos-testing']) {
    assert.ok(config.files.indexOf(`!dist/${build}{,/**/*}`) > included, build)
  }
})

test('the favicon link stays inside a subpath deployment', async () => {
  // The service worker and the static-data URLs already work under a
  // subpath; an absolute /favicon.ico asked the origin root for another
  // app's icon, or the 404 page, instead of this build's.
  const template = await readFile(new URL('../../src/index.ejs', import.meta.url), 'utf8')
  const href = template.match(/<link rel="icon"[^>]*href="([^"]*favicon\.ico)"/)[1]
  assert.equal(new URL(href, 'https://example.test/yt/').pathname, '/yt/favicon.ico')
  assert.equal(new URL(href, 'https://example.test/').pathname, '/favicon.ico')
})
