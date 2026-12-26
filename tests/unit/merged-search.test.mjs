import assert from 'node:assert/strict'
import test from 'node:test'

import { createMergedSearch } from '../../src/platforms/mergedSearch.js'

const item = (platform, id) => ({ kind: 'item', item: { platform, id } })
const settle = async () => { for (let turn = 0; turn < 10; turn++) await Promise.resolve() }

/** Sources whose requests the test answers */
function setup(t, ids, options = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.mock.method(console, 'error', () => {})
  const controller = new AbortController()
  const requests = []
  const states = []
  const search = createMergedSearch({
    sources: ids.map(id => ({
      id,
      search: continuation => new Promise((resolve, reject) => {
        requests.push({ id, continuation, answer: (numbers, next = null) => resolve({ results: numbers.map(number => item(id, number)), continuation: next }), reject })
      })
    })),
    signal: controller.signal,
    ...options,
    onChange: state => states.push(state)
  })
  return {
    controller,
    search,
    states,
    get state() { return states.at(-1) },
    shown: () => states.at(-1).results.map(({ item }) => `${item.platform}${item.id}`),
    request: id => requests.findLast(request => request.id === id),
    requests
  }
}

test('mixes the results of every source once all answered, and pages through the sources that go on', async t => {
  const merged = setup(t, ['a', 'b'])
  merged.search.loadMore()
  merged.request('b').answer([1], null)
  await settle()
  // Shown now, the results of the others would move them
  assert.deepEqual(merged.shown(), [])
  assert.equal(merged.state.loading, true)
  merged.request('a').answer([1, 2, 3], 'next')
  await settle()
  assert.deepEqual(merged.shown(), ['a1', 'b1', 'a2', 'a3'])
  assert.equal(merged.state.loading, false)

  merged.search.loadMore()
  assert.equal(merged.requests.length, 3)
  assert.equal(merged.request('a').continuation, 'next')
  merged.request('a').answer([3, 4])
  await settle()
  assert.deepEqual(merged.shown(), ['a1', 'b1', 'a2', 'a3', 'a4'])
  assert.equal(merged.state.hasMore, false)
})

test('shows results without a slow source, whose own come after them', async t => {
  const merged = setup(t, ['a', 'b', 'c'])
  merged.search.loadMore()
  // A slow connection alone doesn't end the wait for the others
  t.mock.timers.tick(5000)
  merged.request('b').answer([1], 'next')
  await settle()
  assert.deepEqual(merged.shown(), [])
  merged.request('c').answer([1])
  await settle()
  t.mock.timers.tick(5000)
  assert.deepEqual(merged.shown(), ['b1', 'c1'])
  assert.deepEqual([merged.state.loading, merged.state.pending, merged.state.hasMore], [false, ['a'], true])
  merged.request('a').answer([1, 2])
  await settle()
  assert.deepEqual(merged.shown(), ['b1', 'c1', 'a1', 'a2'])
  assert.deepEqual(merged.state.pending, [])
})

test('a source that fails leaves the others alone, and continues where it failed', async t => {
  const merged = setup(t, ['a', 'b'])
  merged.search.loadMore()
  merged.request('a').reject(new Error('down'))
  merged.request('b').answer([1], 'next')
  await settle()
  assert.deepEqual(merged.shown(), ['b1'])
  assert.equal(merged.state.errors.get('a').message, 'down')

  // Automatic loading doesn't repeat it
  merged.search.loadMore()
  assert.deepEqual(merged.requests.map(({ id }) => id), ['a', 'b', 'b'])
  merged.request('b').answer([2])
  await settle()
  merged.search.retry('a')
  // The retry shows as loading, so the list doesn't offer another page meanwhile
  assert.deepEqual([merged.state.loading, merged.state.pending], [true, ['a']])
  assert.equal(merged.request('a').continuation, null)
  merged.request('a').answer([1])
  await settle()
  assert.deepEqual(merged.shown(), ['b1', 'b2', 'a1'])
  assert.equal(merged.state.errors.size, 0)
})

test('an aborted search changes nothing anymore', async t => {
  const merged = setup(t, ['a', 'b'])
  merged.search.loadMore()
  const count = merged.states.length
  merged.controller.abort()
  merged.request('a').answer([1])
  merged.request('b').reject(new Error('aborted'))
  await settle()
  t.mock.timers.tick(5000)
  assert.equal(merged.states.length, count)
})

test('a failure shows before the slower sources answer, whose results still mix', async t => {
  const merged = setup(t, ['a', 'b', 'c'])
  merged.search.loadMore()
  merged.request('a').reject(new Error('down'))
  await settle()
  assert.equal(merged.state.loading, true)
  t.mock.timers.tick(5000)
  assert.deepEqual([merged.state.loading, merged.state.pending, [...merged.state.errors.keys()]], [false, ['b', 'c'], ['a']])
  merged.request('c').answer([1, 2])
  await settle()
  t.mock.timers.tick(100)
  merged.request('b').answer([1, 2])
  await settle()
  assert.deepEqual(merged.shown(), ['b1', 'c1', 'b2', 'c2'])
})

test('loading more keeps the pages that wait to show, and moves on after one that repeats results', async t => {
  const merged = setup(t, ['a', 'b'])
  merged.search.loadMore()
  merged.request('a').answer([1], 'next')
  await settle()
  merged.search.loadMore()
  assert.equal(merged.requests.length, 2)
  merged.request('b').answer([1])
  await settle()
  assert.deepEqual(merged.shown(), ['a1', 'b1'])

  const { progress, results } = merged.state
  merged.search.loadMore()
  merged.request('a').answer([1], 'last')
  await settle()
  assert.equal(merged.state.results, results)
  assert.notEqual(merged.state.progress, progress)
})

test('ends a source that hands back the continuation it was asked with', async t => {
  const merged = setup(t, ['a'])
  merged.search.loadMore()
  merged.request('a').answer([1], 'next')
  await settle()
  assert.equal(merged.state.hasMore, true)

  merged.search.loadMore()
  assert.equal(merged.request('a').continuation, 'next')
  merged.request('a').answer([1], 'next')
  await settle()
  assert.equal(merged.state.hasMore, false)
  assert.deepEqual(merged.shown(), ['a1'])
})

test('pauses automatic loading after pages that only repeat results', async t => {
  const merged = setup(t, ['a'])
  merged.search.loadMore()
  merged.request('a').answer([1], 'page-2')
  await settle()
  // Each page hands back the same result with a fresh continuation, so
  // neither the repeated-continuation nor the empty-page check alone
  // would stop automatic loading.
  for (let page = 2; page <= 6; page++) {
    merged.search.loadMore()
    merged.request('a').answer([1], `page-${page + 1}`)
    await settle()
  }
  assert.deepEqual([merged.state.hasMore, merged.state.paused], [true, true])
  assert.deepEqual(merged.shown(), ['a1'])

  merged.search.loadMore()
  assert.equal(merged.request('a').continuation, 'page-7')
  merged.request('a').answer([2])
  await settle()
  assert.deepEqual([merged.shown(), merged.state.hasMore, merged.state.paused], [['a1', 'a2'], false, false])
})

test('pauses automatic loading after empty pages, and the button pages on', async t => {
  const merged = setup(t, ['a'])
  for (let page = 1; page <= 5; page++) {
    merged.search.loadMore()
    merged.request('a').answer([], `page-${page + 1}`)
    await settle()
  }
  assert.deepEqual([merged.state.hasMore, merged.state.paused], [true, true])

  merged.search.loadMore()
  assert.equal(merged.request('a').continuation, 'page-6')
  merged.request('a').answer([1])
  await settle()
  assert.deepEqual([merged.shown(), merged.state.hasMore, merged.state.paused], [['a1'], false, false])
})

test('a page with a malformed result fails like a request, and its retry asks for it again', async t => {
  t.mock.method(console, 'error', () => {})
  const requests = []
  const states = []
  let attempt = 0
  const search = createMergedSearch({
    sources: [{
      id: 'a',
      search: async continuation => {
        requests.push(continuation)
        attempt++
        // A new result first, then one without the data its kind names:
        // judging the page by the first alone would let showing it throw
        // past the error handling, leaving the search loading for good.
        return attempt === 1
          ? { results: [item('a', 1), { kind: 'youtube' }], continuation: 'next' }
          : { results: [item('a', 1)], continuation: null }
      }
    }],
    signal: new AbortController().signal,
    onChange: state => states.push(state)
  })
  search.loadMore()
  await settle()
  assert.deepEqual([states.at(-1).loading, states.at(-1).pending, [...states.at(-1).errors.keys()]], [false, [], ['a']])
  assert.deepEqual(states.at(-1).results, [])

  search.retry('a')
  await settle()
  assert.deepEqual(requests, [null, null])
  assert.deepEqual(states.at(-1).results.map(({ item }) => item.id), [1])
  assert.equal(states.at(-1).errors.size, 0)
})

test('a caller failing to judge a later result fails the page, and its retry asks for it again', async t => {
  t.mock.method(console, 'error', () => {})
  const requests = []
  const states = []
  let attempt = 0
  const search = createMergedSearch({
    sources: [{
      id: 'a',
      search: async continuation => {
        requests.push(continuation)
        attempt++
        return attempt === 1
          ? { results: [item('a', 1), item('a', 2)], continuation: 'next' }
          : { results: [item('a', 1)], continuation: null }
      }
    }],
    signal: new AbortController().signal,
    // Judging stops at the first shown result would never reach the one
    // that fails, accepting the page and moving past it for good.
    isResultShown: result => {
      if (result.item.id === 2) throw new Error('cannot judge')
      return true
    },
    onChange: state => states.push(state)
  })
  search.loadMore()
  await settle()
  assert.deepEqual([states.at(-1).loading, [...states.at(-1).errors.keys()]], [false, ['a']])
  assert.deepEqual(states.at(-1).results, [])

  search.retry('a')
  await settle()
  assert.deepEqual(requests, [null, null])
  assert.deepEqual(states.at(-1).results.map(({ item }) => item.id), [1])
  assert.equal(states.at(-1).errors.size, 0)
})

test('pauses automatic loading after pages whose results are all hidden, and the button pages on', async t => {
  // The caller hides results, such as watched or low-view YouTube videos,
  // so a page can add results without showing any of them.
  const merged = setup(t, ['a'], { isResultShown: result => result.item.id > 100 })
  for (let page = 1; page <= 5; page++) {
    merged.search.loadMore()
    merged.request('a').answer([page], `page-${page + 1}`)
    await settle()
  }
  assert.deepEqual([merged.state.hasMore, merged.state.paused], [true, true])

  merged.search.loadMore()
  assert.equal(merged.request('a').continuation, 'page-6')
  merged.request('a').answer([101])
  await settle()
  assert.deepEqual([merged.state.hasMore, merged.state.paused], [false, false])
})
