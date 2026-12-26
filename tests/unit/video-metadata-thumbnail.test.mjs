import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import test from 'node:test'

import { importWithStubs, sourceUrl } from '../helpers/module-stubs.mjs'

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

const [{ fetchVideoMetadataThumbnailHop, setupVideoMetadataCacheIpc }] = await importWithStubs(
  [sourceUrl('src/main/videoMetadataCache.js')],
  {
    electron: {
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
      }
    },
    'node:https': {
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
    [sourceUrl('src/datastores/index.js')]: {
      settings: {},
      videoMetadataCache: {
        findAsync: () => ({ sort: async () => [] }),
        findOneAsync: async () => null,
        insertAsync: async document => { state.inserted.push(document); return document },
        updateAsync: async () => {}
      }
    },
    [sourceUrl('src/datastores/sqliteNode.js')]: { desktopDatastorePaths: () => [] },
    [sourceUrl('src/main/ipc.js')]: {
      handleTrusted: (channel, handler) => state.handlers.set(channel, handler),
      sendToAppWindows: () => {}
    }
  },
  { electron: ['app', 'BrowserWindow', 'ipcMain'] }
)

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

test('proxied thumbnail requests go through the proxy instead of a pinned direct connection', async () => {
  state.proxy = 'PROXY proxy.test:8080'
  state.resolutions = [['93.184.216.34']]

  const response = await fetchVideoMetadataThumbnailHop(new URL('https://thumbnails.test/hq.jpg'), null, new AbortController().signal)

  assert.equal(await response.text(), 'proxied')
  assert.deepEqual(state.netFetches, ['https://thumbnails.test/hq.jpg'])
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
