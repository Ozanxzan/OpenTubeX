import assert from 'node:assert/strict'
import test from 'node:test'

import { loadModule } from '../helpers/load-module.mjs'

async function getVideoInformation (response) {
  const { invidiousGetVideoInformation } = await loadModule('src/renderer/helpers/api/invidious.js', {
    store: { getters: {} },
    invidiousAPICall: async () => structuredClone(response),
  })
  return invidiousGetVideoInformation('jNQXAC9IVRw')
}

test('a missing YouTube microformat does not mark Invidious videos as age restricted', async () => {
  const video = await getVideoInformation({ isFamilyFriendly: false, genre: '', allowedRegions: [] })
  assert.equal(video.isFamilyFriendly, null)
})

test('Invidious family-friendly flags backed by a microformat are kept', async () => {
  for (const isFamilyFriendly of [true, false]) {
    const video = await getVideoInformation({ isFamilyFriendly, genre: 'Film & Animation', allowedRegions: ['US'] })
    assert.equal(video.isFamilyFriendly, isFamilyFriendly)
  }
})

test('a video response in another shape is an error, so the other backend can answer', async () => {
  await assert.rejects(getVideoInformation(null))
  await assert.rejects(getVideoInformation('not a video'))
})

test('video fields in another shape read as empty', async () => {
  const video = await getVideoInformation({ title: 42, authorThumbnails: {}, recommendedVideos: [null, { videoId: 'a' }] })
  assert.equal(video.title, '')
  assert.deepEqual(video.authorThumbnails, [])
  assert.deepEqual(video.recommendedVideos.map(recommended => recommended.videoId), ['a'])
})
