import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { ref, shallowRef } from 'vue'

import { appendPlatformResults } from '../../src/platforms/results.js'

// ExternalPlaylist, ExternalCategory and TwitchPage page automatically like
// PlatformSearchResults: a page that adds nothing but keeps a continuation
// must not be followed without end. After five empty pages in a row the
// wrapper pauses (the template binds emptyPages >= MAX_EMPTY_PAGES) and the
// next call is the button, which starts the count again.

function loadMoreOf(path, start) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
  assert.match(source, /:paused="\w+ \|\| emptyPages >= MAX_EMPTY_PAGES"/, `${path} pauses automatic loading after empty pages`)
  const from = source.indexOf(start)
  const to = source.indexOf('\nonBeforeUnmount', from)
  assert.ok(from !== -1 && to !== -1, `${start} is in ${path}`)
  return source.slice(from, to)
}

function item(id) {
  return { kind: 'item', item: { platform: 'twitch', id } }
}

/**
 * Runs a view's load-more function against pages that add nothing, then one
 * that adds an item, checking the empty-page count the template pauses on.
 * @param {string} code the load-more function sliced from the view
 * @param {string} name its name
 * @param {object} context its stubs, with `pages` the results each call returns
 */
async function emptyPagesPause(code, name, context) {
  context.emptyPages = ref(0)
  context.MAX_EMPTY_PAGES = 5
  context.console = console
  vm.runInNewContext(code, context)
  const loadMore = context[name]

  for (let page = 0; page < 5; page++) await loadMore()
  assert.equal(context.emptyPages.value, 5, 'five empty pages pause automatic loading')

  // The button asks again: the count restarts, and this page adds an item.
  await loadMore()
  assert.equal(context.emptyPages.value, 0, 'a page that adds something resumes automatic loading')
}

test('ExternalPlaylist pauses automatic loading after empty pages', async () => {
  const pages = [[], [], [], [], [], [item('1')]]
  await emptyPagesPause(
    loadMoreOf('../../src/renderer/views/ExternalPlaylist/ExternalPlaylist.vue', 'async function loadMore() {'),
    'loadMore',
    {
      loadingMore: ref(false),
      continuation: ref('next'),
      loadGeneration: 0,
      loadController: null,
      playlistId: ref('playlist'),
      results: shallowRef([]),
      pageError: ref(false),
      getPlatformFetch: () => null,
      platform: { value: { id: 'twitch', getPlaylist: async () => ({ page: { results: pages.shift(), continuation: `next-${pages.length}` } }) } },
    }
  )
})

test('ExternalCategory pauses automatic loading after empty pages', async () => {
  const pages = [[], [], [], [], [], [{ platform: 'twitch', id: '1' }]]
  await emptyPagesPause(
    loadMoreOf('../../src/renderer/views/ExternalCategory/ExternalCategory.vue', 'async function loadMore() {'),
    'loadMore',
    {
      moreLoading: ref(false),
      continuation: ref('next'),
      loadGeneration: 0,
      loadController: null,
      categoryId: ref('category'),
      currentTab: ref('live'),
      filters: ref({}),
      results: shallowRef([]),
      moreError: ref(false),
      appendPlatformResults,
      itemResults: items => items.map(item => ({ kind: 'item', item })),
      getPlatformFetch: () => null,
      platform: { value: { id: 'twitch', getCategory: async () => ({ items: pages.shift(), continuation: `next-${pages.length}` }) } },
    }
  )
})

test('TwitchPage pauses automatic loading after empty pages', async () => {
  const pages = [[], [], [], [], [], [{ platform: 'twitch', id: '1' }]]
  await emptyPagesPause(
    loadMoreOf('../../src/renderer/views/TwitchPage/TwitchPage.vue', 'async function loadMoreStreams() {'),
    'loadMoreStreams',
    {
      moreLoading: ref(false),
      browseContinuation: ref('next'),
      browseGeneration: 0,
      browseController: null,
      filters: ref({}),
      browseResults: shallowRef([]),
      moreError: ref(false),
      appendPlatformResults,
      itemResults: items => items.map(item => ({ kind: 'item', item })),
      getPlatformFetch: () => null,
      twitch: { id: 'twitch', getLiveStreams: async () => ({ items: pages.shift(), continuation: `next-${pages.length}` }) },
    }
  )
})

test('ExternalPlaylist pauses instead of spinning on a repeated continuation', async () => {
  const pages = [[], [item('1')]]
  const context = {
    loadingMore: ref(false),
    continuation: ref('next'),
    loadGeneration: 0,
    loadController: null,
    playlistId: ref('playlist'),
    results: shallowRef([]),
    pageError: ref(false),
    emptyPages: ref(0),
    MAX_EMPTY_PAGES: 5,
    console,
    getPlatformFetch: () => null,
    platform: { value: { id: 'twitch', getPlaylist: async () => ({ page: { results: pages.shift(), continuation: 'next' } }) } },
  }
  vm.runInNewContext(
    loadMoreOf('../../src/renderer/views/ExternalPlaylist/ExternalPlaylist.vue', 'async function loadMore() {'),
    context
  )

  await context.loadMore()
  assert.equal(context.emptyPages.value, 5, 'a repeated continuation pauses automatic loading at once')

  // The button asks again and gets the item, then pauses again rather than
  // asking for the same page without end.
  await context.loadMore()
  assert.equal(context.results.value.length, 1)
  assert.equal(context.emptyPages.value, 5)
})
