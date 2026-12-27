import assert from 'node:assert/strict'
import test from 'node:test'

import { loadLocalApi } from '../helpers/local-api.mjs'

// A trending or hashtag page holds a few dozen entries, like a search page
// or an Invidious page, so an oversized local page is examined only that
// far instead of being parsed, retained, and rendered whole.
const oversized = Array.from({ length: 150 }, (_, index) => ({ id: `video-${index}` }))

const examined = []
const { getLocalTrending, getHashtagVideosLocal } = await loadLocalApi({
  createInnertube: async () => ({
    actions: { execute: async () => ({ videos: oversized }) },
    getPlaylist: async () => ({ items: oversized })
  }),
  getLocalMusicChartPlaylistId: () => 'chart-playlist',
  Mixins: {
    Feed: class {
      constructor (actions, response) {
        this.videos = response.videos
      }
    }
  },
  parseInRequestLanguage: (source, parse) => parse(),
  parseLocalListVideo: video => {
    examined.push(video.id)
    return { videoId: video.id }
  },
  parseLocalPlaylistVideos: items => {
    examined.push(...items.map(item => item.id))
    return items.map(item => ({ videoId: item.id }))
  }
})

test('examines only a page of an oversized local trending response', async () => {
  examined.length = 0
  const videos = await getLocalTrending('US', 'gaming')

  assert.equal(videos.length, 100)
  assert.equal(videos[0].videoId, 'video-0')
  assert.equal(videos[99].videoId, 'video-99')
  assert.equal(examined.length, 100)
})

test('examines only a page of an oversized local music chart', async () => {
  examined.length = 0
  const videos = await getLocalTrending('US', 'music')

  assert.equal(videos.length, 100)
  assert.equal(videos[99].videoId, 'video-99')
  assert.equal(examined.length, 100)
})

test('examines only a page of an oversized local hashtag response', async () => {
  examined.length = 0
  const hashtagFeed = { actions: { execute: async () => ({ videos: oversized }) } }
  const { videos, nextPosition } = await getHashtagVideosLocal(hashtagFeed, 'cats', 36, new Set())

  assert.equal(videos.length, 100)
  assert.equal(videos[99].videoId, 'video-99')
  assert.equal(examined.length, 100)
  // The next page is still requested by position, past the skipped entries
  assert.equal(nextPosition, 72)
})
