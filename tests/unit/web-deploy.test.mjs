import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

test('the service worker answers an offline navigation with a non-redirected cached page', async () => {
  const listeners = {}
  // Cloudflare Pages redirects /index.html to /, so the precached page is a
  // redirected response, which browsers refuse for navigations.
  const cachedPage = new Response('<html>app</html>', {
    headers: { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip', 'Content-Length': '999' }
  })
  Object.defineProperty(cachedPage, 'redirected', { value: true })
  const cache = {
    match: async key => (String(key).endsWith('index.html') ? cachedPage : undefined),
    put: async () => {},
    add: async () => {}
  }
  const source = await readFile(new URL('../../static/pwabuilder-sw.js', import.meta.url), 'utf8')
  runInNewContext(source, {
    console,
    URL,
    Headers,
    Response,
    fetch: async () => { throw new Error('offline') },
    caches: {
      open: async () => cache,
      keys: async () => ['pwabuilder-adv-cache-test'],
      delete: async () => true
    },
    self: {
      location: new URL('https://example.test/pwabuilder-sw.js?v=test'),
      addEventListener: (name, listener) => { listeners[name] = listener },
      skipWaiting: async () => {},
      clients: { claim: async () => {} }
    }
  })

  let responded
  listeners.fetch({
    request: {
      method: 'GET',
      url: 'https://example.test/',
      mode: 'navigate',
      destination: 'document',
      cache: 'default'
    },
    respondWith: promise => { responded = promise },
    waitUntil: () => {}
  })

  const response = await responded
  assert.equal(response.redirected, false)
  // The copied body is decoded, so it must not claim the wire encoding/length.
  assert.equal(response.headers.get('content-encoding'), null)
  assert.equal(response.headers.get('content-length'), null)
  assert.equal(await response.text(), '<html>app</html>')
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
})

test('the web build ships a top-level 404 page so missing assets are not the app page', async () => {
  // Without public/404.html, Cloudflare Pages answers unmatched paths with
  // index.html and status 200, which the asset Cache-Control rules then cache
  // as if it were the missing chunk or static file (proven live 2026-12-26).
  // The router uses hash history, so no app route needs that fallback.
  const page = await readFile(new URL('../../public/404.html', import.meta.url), 'utf8')
  assert.match(page, /404/)
})
