import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import test from 'node:test'

import { loadModule } from '../helpers/load-module.mjs'

const state = {
  proxy: 'DIRECT',
  /** @type {string[][]} */
  resolutions: [],
  /** @type {object[]} */
  connections: [],
  /** @type {string[]} */
  netFetches: [],
  /** @type {((url: string) => Promise<object>) | null} */
  netFetch: null,
  handlers: new Map(),
  inserted: []
}

const { fetchVideoMetadataThumbnailHop, setupVideoMetadataCacheIpc } = await loadModule('src/main/videoMetadataCache.js', {
  net: {
    fetch: async url => {
      state.netFetches.push(url)
      return state.netFetch
        ? state.netFetch(url)
        : new Response('proxied', { headers: { 'content-type': 'image/png' } })
    }
  },
  session: {
    defaultSession: {
      resolveProxy: async () => state.proxy,
      // Each lookup returns the next answer, so a second one would rebind.
      resolveHost: async () => ({ endpoints: state.resolutions.shift().map(address => ({ address })) }),
      getUserAgent: () => 'OpenTubeX test'
    }
  },
  https: {
    request(options) {
      options.lookup(options.hostname, { all: true }, (error, addresses) => {
        state.connections.push({ hostname: options.hostname, error, addresses })
      })
      const request = new EventEmitter()
      request.setHeader = () => {}
      request.end = () => queueMicrotask(() => {
        const incoming = Readable.from([Buffer.from('direct')])
        incoming.statusCode = 200
        incoming.headers = { 'content-type': 'image/png' }
        request.emit('response', incoming)
      })
      request.destroy = () => {}
      return request
    }
  },
  readSetting: async () => undefined,
  handleTrusted: (channel, handler) => state.handlers.set(channel, handler),
  sendToAppWindows: () => {},
  videoMetadataCache: {
    findAsync: () => ({ sort: async () => [] }),
    findOneAsync: async () => null,
    insertAsync: async document => { state.inserted.push(document); return document },
    updateAsync: async () => {}
  },
})

test.beforeEach(() => {
  state.proxy = 'DIRECT'
  state.resolutions = []
  state.connections = []
  state.netFetches = []
  state.netFetch = null
  state.inserted = []
})

test('direct thumbnail requests connect to the validated address instead of resolving again', async () => {
  state.resolutions = [['93.184.216.34'], ['127.0.0.1']]

  const response = await fetchVideoMetadataThumbnailHop(new URL('https://thumbnails.test/hq.jpg'), null, new AbortController().signal)

  assert.equal(await response.text(), 'direct')
  assert.deepEqual(state.connections, [{ hostname: 'thumbnails.test', error: null, addresses: [{ address: '93.184.216.34', family: 4 }] }])
  assert.deepEqual(state.resolutions, [['127.0.0.1']])
  assert.deepEqual(state.netFetches, [])
})

test('direct thumbnail requests refuse hosts that resolve to private addresses', async () => {
  state.resolutions = [['192.168.1.1']]

  assert.equal(await fetchVideoMetadataThumbnailHop(new URL('https://thumbnails.test/hq.jpg'), null, new AbortController().signal), null)
  assert.deepEqual(state.connections, [])
  assert.deepEqual(state.netFetches, [])
})

test('proxied thumbnail requests are not looked up locally and cannot name a private address', async () => {
  state.proxy = 'PROXY proxy.test:8080'
  const { signal } = new AbortController()

  // No answer is prepared, so a local lookup would throw
  const response = await fetchVideoMetadataThumbnailHop(new URL('https://thumbnails.test/hq.jpg'), null, signal)
  assert.equal(await response.text(), 'proxied')
  for (const url of ['http://192.168.1.1/a.png', 'http://[::1]/a.png', 'http://[::ffff:10.0.0.1]/a.png', 'http://localhost/a.png',
    'http://nas/a.png', 'http://nas.local/a.png', 'http://nas.home.arpa./a.png']) {
    assert.equal(await fetchVideoMetadataThumbnailHop(new URL(url), null, signal), null, url)
  }
  // The server the user configured keeps its thumbnails
  await fetchVideoMetadataThumbnailHop(new URL('http://nas.local/hq.jpg'), 'http://nas.local', signal)
  assert.deepEqual(state.netFetches, ['https://thumbnails.test/hq.jpg', 'http://nas.local/hq.jpg'])
  assert.deepEqual(state.connections, [])
})

test('thumbnail requests that can bypass a failed proxy keep the address check and use the proxy', async () => {
  state.proxy = 'PROXY proxy.test:8080; DIRECT'
  state.resolutions = [['192.168.1.1'], ['93.184.216.34']]
  const request = () => fetchVideoMetadataThumbnailHop(new URL('https://thumbnails.test/hq.jpg'), null, new AbortController().signal)

  assert.equal(await request(), null)
  assert.deepEqual(state.netFetches, [])
  assert.equal(await (await request()).text(), 'proxied')
  assert.deepEqual(state.connections, [])
})

test('a proxied thumbnail redirect is followed when its body cannot be cancelled', async () => {
  state.proxy = 'PROXY proxy.test:8080'
  state.resolutions = [['93.184.216.34'], ['93.184.216.34']]
  state.netFetch = async url => url === 'https://thumbnails.test/hq.jpg'
    ? {
        status: 302,
        ok: false,
        headers: new Headers({ location: 'https://thumbnails.test/final.jpg' }),
        body: { cancel: async () => { throw new Error('cancel unsupported') } }
      }
    : new Response(Uint8Array.from([137, 80, 78, 71]), { headers: { 'content-type': 'image/png' } })
  setupVideoMetadataCacheIpc({ getConfiguredApiServerUrl: async () => undefined })
  const update = state.handlers.get('video-metadata-cache-update')

  await update(null, {
    videoId: 'dQw4w9WgXcQ',
    title: 'Title',
    thumbnailUrl: 'https://thumbnails.test/hq.jpg'
  })

  assert.deepEqual(state.netFetches, ['https://thumbnails.test/hq.jpg', 'https://thumbnails.test/final.jpg'])
  assert.equal(state.inserted[0].thumbnail, 'data:image/png;base64,iVBORw==')
})
