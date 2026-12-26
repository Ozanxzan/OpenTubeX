import assert from 'node:assert/strict'
import test from 'node:test'

import {
  loadLegacyChannelThumbnailCache,
  loadLegacyVideoAvatarCache
} from '../../src/renderer/helpers/channelThumbnailStorage.js'

function useLocalStorage(entries = {}) {
  const values = new Map(Object.entries(entries))
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  }
  return values
}

test('loads valid legacy avatar caches and ignores malformed data', () => {
  useLocalStorage({
    channelThumbnailCache: JSON.stringify({ UC123: 'https://example.com/channel.jpg' }),
    videoAvatarCache: '{broken'
  })

  assert.deepEqual(loadLegacyChannelThumbnailCache(), {
    UC123: 'https://example.com/channel.jpg'
  })
  assert.deepEqual(loadLegacyVideoAvatarCache(), {})
})

test('keeps only the newest valid legacy thumbnails, up to the cache limit', () => {
  const saved = {}
  for (let index = 0; index < 205; index++) {
    saved[`UC${index}`] = `https://example.com/${index}.jpg`
  }
  saved.broken = { url: 'https://example.com/broken.jpg' }
  saved.empty = ''
  // JSON.parse makes this an own key; it must not become the cache prototype.
  const channelCache = `${JSON.stringify(saved).slice(0, -1)},"__proto__":"https://example.com/proto.jpg"}`

  useLocalStorage({
    channelThumbnailCache: channelCache,
    videoAvatarCache: JSON.stringify(['https://example.com/video.jpg'])
  })

  const loaded = loadLegacyChannelThumbnailCache()
  assert.equal(Object.keys(loaded).length, 200)
  assert.equal(loaded.UC4, undefined)
  assert.equal(loaded.UC5, 'https://example.com/5.jpg')
  assert.equal(loaded.UC204, 'https://example.com/204.jpg')
  assert.equal(Object.hasOwn(loaded, '__proto__'), false)
  assert.deepEqual(loadLegacyVideoAvatarCache(), {})
})
