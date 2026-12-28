import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

import { nextTick, reactive } from 'vue'

import { mountComponent, setUpComponent } from '../helpers/mount-component.mjs'

const source = readFileSync(new URL('../../src/renderer/views/Trending/Trending.vue', import.meta.url), 'utf8')

for (const outcome of ['resolve', 'reject']) {
  test(`a ${outcome}d request for a region changed while loading is discarded and refetched`, async () => {
    const requests = []
    const commits = []
    const toasts = []
    const region = { value: 'DE' }
    const errorMessages = { value: { gaming: null, music: null, sports: null, podcasts: null } }
    const { getTrendingInfo } = await setUpComponent('src/renderer/views/Trending/Trending.vue', {
      stand: {
        region,
        getSessionStorageItem: () => null,
        setSessionStorageItem() {},
        currentTab: { value: 'gaming' },
        isLoading: { value: { gaming: false, music: false, sports: false, podcasts: false } },
        errorMessages,
        isBackendSupported: { value: true },
        store: { getters: { getTrendingCacheForRegion: () => ({}) }, commit: (name, payload) => commits.push({ name, payload }) },
        getLocalTrending: (requestedRegion, category) => new Promise((resolve, reject) => {
          requests.push({ requestedRegion, category, resolve, reject })
        }),
        nextTick: () => {},
        showApiErrorToast: (...args) => toasts.push(args),
        console: { error: () => {} }
      }
    })

    getTrendingInfo()
    region.value = 'US'
    if (outcome === 'resolve') {
      requests[0].resolve(['stale'])
    } else {
      requests[0].reject(new Error('stale'))
    }
    await new Promise(resolve => setImmediate(resolve))

    assert.deepEqual(commits, [])
    assert.equal(errorMessages.value.gaming, null)
    assert.equal(toasts.length, 0)
    assert.deepEqual(requests.map(({ requestedRegion, category }) => [requestedRegion, category]), [['DE', 'gaming'], ['US', 'gaming']])

    requests[1].resolve(['current'])
    await new Promise(resolve => setImmediate(resolve))
    const { payload } = commits.find(({ name }) => name === 'setTrendingCache')
    assert.deepEqual([payload.value[0], payload.page, payload.region], ['current', 'gaming', 'US'])
  })
}

test('a loaded but empty trending tab shows the empty state, an unloaded one does not', () => {
  const emptyStart = source.indexOf('const showsEmptyTrending')
  const emptyEnd = source.indexOf('\n\n', emptyStart)
  assert.ok(emptyStart >= 0 && emptyEnd > emptyStart, 'Update the harness after changing the trending empty state')

  const trendingCache = { value: { gaming: null, music: [], sports: [{ videoId: 'one' }], podcasts: null } }
  const currentTab = { value: 'gaming' }
  const { showsEmptyTrending } = vm.runInNewContext(
    `${source.slice(emptyStart, emptyEnd)}; ({ showsEmptyTrending })`,
    {
      computed: fn => ({ get value() { return fn() } }),
      trendingCache,
      currentTab
    }
  )

  // Not loaded yet: the panel must not claim the feed is empty.
  assert.equal(showsEmptyTrending.value, false)
  // Loaded with no videos: an empty state instead of a blank panel.
  currentTab.value = 'music'
  assert.equal(showsEmptyTrending.value, true)
  currentTab.value = 'sports'
  assert.equal(showsEmptyTrending.value, false)
})

test('switching to a supported backend loads a trending tab that never loaded', async () => {
  const requests = []
  const commits = []
  const getters = reactive({
    getBackendPreference: 'invidious',
    getBackendFallback: false,
    getRegion: 'US',
    getLastTrendingRefreshTimestamp: {},
    getTrendingCacheForRegion: () => ({ gaming: null, music: null, sports: null, podcasts: null })
  })
  const { unmount } = await mountComponent('src/renderer/views/Trending/Trending.vue', {
    stand: {
      process: { env: { SUPPORTS_LOCAL_API: true } },
      document: { activeElement: {}, body: {}, addEventListener() {} },
      store: { getters, commit: (name, payload) => commits.push({ name, payload }) },
      getSessionStorageItem: () => null,
      setSessionStorageItem() {},
      getLocalTrending: (region, category) => new Promise(resolve => {
        requests.push({ region, category, resolve })
      })
    }
  })

  // Opened on an unsupported backend, the tab has nothing cached or loading.
  assert.deepEqual(requests, [])

  getters.getBackendPreference = 'local'
  await nextTick()

  assert.deepEqual(requests.map(({ region, category }) => [region, category]), [['US', 'gaming']])
  requests[0].resolve(['current'])
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(commits.find(({ name }) => name === 'setTrendingCache')?.payload.value, ['current'])
  unmount()
})
