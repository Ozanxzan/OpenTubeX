import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { compileFunction } from 'node:vm'
import { computed, effectScope, ref, shallowRef, watch } from 'vue'
import { hasTooFewViews } from '../../src/renderer/helpers/minimum-views.js'

const source = (await readFile(new URL('../../src/renderer/composables/useHomeYouTubeRecommendations.js', import.meta.url), 'utf8'))
  .replace(/^import[\s\S]*? from ['"][^'"]+['"]\n/gm, '')
  .replace('export function ', 'function ')

const settle = async () => { for (let turn = 0; turn < 20; turn++) await Promise.resolve() }
const video = (videoId, isShort = false) => ({ videoId, isShort })

function createFeed(pages) {
  const requests = []
  const dependencies = {
    computed,
    ref,
    shallowRef,
    watch,
    store: {
      getters: {
        getHideMusicInYouTubeRecommendations: false,
        getActiveChannelsHidden: [],
        getBlurBlockedItemsActive: false,
        getHideSubscribedInYouTubeRecommendations: false,
        getHideLiveStreams: false,
        getHideUpcomingPremieres: false,
        getChannelsHiddenNamesToRemove: new Set(),
        getVideosHiddenIdsToRemove: new Set(),
        getAiSlopBlockedChannels: new Set(),
        getForbiddenTitlesToRemove: [],
        getYouTubeAccount: null,
        getRecommendationMinimumViews: 0
      }
    },
    getYouTubeAccountRecommendations: async (continuation) => {
      requests.push(continuation)
      return pages[continuation ?? '']
    },
    getLocalVideoCategory: async () => 'Gaming',
    isVideoHiddenByPreferences: () => false,
    getSubscribedChannelMatcher: () => ({ ids: new Set(), names: new Set() }),
    isFromSubscribedChannel: () => false,
    isBlurredByBlockLists: () => false,
    withoutWatchedDiscoveryVideos: items => items,
    getYouTubeChannelKey: () => 'account',
    findLiveMusic: async () => new Set(),
    hasTooFewViews
  }
  const useHomeYouTubeRecommendations = compileFunction(
    `${source}\nreturn useHomeYouTubeRecommendations`,
    Object.keys(dependencies)
  )(...Object.values(dependencies))
  const scope = effectScope()
  const feed = scope.run(() => useHomeYouTubeRecommendations(computed(() => true)))
  return { feed, requests, stop: () => scope.stop() }
}

test('pauses automatic loading after pages that add no visible videos, until the button asks again', async () => {
  const { feed, requests, stop } = createFeed({
    '': { videos: [video('visible')], continuation: 'page-2' },
    // Shorts have their own feed, so these pages add nothing the grid shows.
    // Their fresh continuations remount the auto-load wrapper, which would
    // otherwise ask for batch after batch while its sentinel stays in view.
    'page-2': { videos: [video('short-1', true)], continuation: 'page-3' },
    'page-3': { videos: [video('short-2', true)], continuation: 'page-4' },
    'page-4': { videos: [video('short-3', true)], continuation: 'page-5' },
    'page-5': { videos: [video('later')], continuation: null }
  })
  await settle()
  assert.deepEqual(feed.videos.value.map(({ videoId }) => videoId), ['visible'])
  assert.equal(feed.paused.value, false)

  feed.loadMore()
  await settle()
  assert.deepEqual(requests, [null, 'page-2', 'page-3', 'page-4'])
  assert.equal(feed.paused.value, true, 'automatic loading waits for the button')

  feed.loadMore()
  await settle()
  assert.deepEqual(requests, [null, 'page-2', 'page-3', 'page-4', 'page-5'])
  assert.deepEqual(feed.videos.value.map(({ videoId }) => videoId), ['visible', 'later'])
  assert.equal(feed.paused.value, false)
  stop()
})

test('a repeated continuation pauses instead of fetching the same page again', async () => {
  const { feed, requests, stop } = createFeed({
    '': { videos: [video('visible')], continuation: 'same' },
    same: { videos: [video('short', true)], continuation: 'same' }
  })
  await settle()

  feed.loadMore()
  await settle()
  assert.deepEqual(requests, [null, 'same'])
  assert.equal(feed.paused.value, true)
  stop()
})
