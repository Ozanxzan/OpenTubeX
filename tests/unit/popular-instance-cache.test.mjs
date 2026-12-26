import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const source = readFileSync(new URL('../../src/renderer/views/Popular/Popular.vue', import.meta.url), 'utf8')
const start = source.indexOf('async function fetchPopularInfo()')
const end = source.indexOf('useFeedRefreshShortcut', start)
assert.ok(start >= 0 && end > start, 'Update the harness after changing the popular loader boundaries')

for (const outcome of ['resolve', 'reject']) {
  test(`a ${outcome}d popular request for an instance changed while loading is discarded and refetched`, async () => {
    const requests = []
    const commits = []
    const toasts = []
    const apiServerUrl = { value: 'https://one.example' }
    const shownResults = { value: [] }
    const { fetchPopularInfo } = vm.runInNewContext(`${source.slice(start, end)}; ({ fetchPopularInfo })`, {
      apiServerUrl,
      isLoading: { value: false },
      hasLoaded: { value: false },
      loadFailed: { value: false },
      shownResults,
      popularCache: { value: null },
      store: {
        getters: { getBackendPreference: 'invidious' },
        commit: (name, payload) => commits.push({ name, payload })
      },
      getInvidiousPopularFeed: () => new Promise((resolve, reject) => {
        requests.push({ resolve, reject })
      }),
      getInvidiousApiErrorMessage: () => 'error',
      showApiErrorToast: (...args) => toasts.push(args),
      watch: () => {}
    })

    const loading = fetchPopularInfo()
    apiServerUrl.value = 'https://two.example'
    if (outcome === 'resolve') {
      requests[0].resolve([{ videoId: 'stale' }])
    } else {
      requests[0].reject(new Error('stale'))
    }
    await loading
    await new Promise(resolve => setImmediate(resolve))

    assert.deepEqual(commits, [])
    assert.deepEqual(shownResults.value, [])
    assert.equal(toasts.length, 0)
    assert.equal(requests.length, 2, 'the new instance is fetched instead')

    requests[1].resolve([{ videoId: 'current' }])
    await new Promise(resolve => setImmediate(resolve))
    const { payload } = commits.find(({ name }) => name === 'setPopularCache')
    assert.deepEqual([payload.value[0].videoId, payload.instance], ['current', 'https://two.example'])
  })
}

test('the popular cache only answers for the instance that filled it', () => {
  const utilsSource = readFileSync(new URL('../../src/renderer/store/modules/utils.js', import.meta.url), 'utf8')
  const getterStart = utilsSource.indexOf('  getPopularCacheForInstance')
  const getterEnd = utilsSource.indexOf('  getTrendingCacheForRegion', getterStart)
  const mutationStart = utilsSource.indexOf('  setPopularCache (')
  const mutationEnd = utilsSource.indexOf('  setTrendingCache (', mutationStart)
  assert.ok(getterStart >= 0 && getterEnd > getterStart && mutationStart >= 0 && mutationEnd > mutationStart,
    'Update the harness after changing the popular cache boundaries')

  const { getPopularCacheForInstance, setPopularCache } = vm.runInNewContext(`({
    ${utilsSource.slice(getterStart, getterEnd)}
    ${utilsSource.slice(mutationStart, mutationEnd)}
  })`)
  const state = { popularCache: null, popularCacheInstance: null }
  setPopularCache(state, { value: ['one'], instance: 'https://one.example' })

  assert.deepEqual(getPopularCacheForInstance(state)('https://one.example'), ['one'])
  assert.equal(getPopularCacheForInstance(state)('https://two.example'), null)
})
