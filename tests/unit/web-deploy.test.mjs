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
