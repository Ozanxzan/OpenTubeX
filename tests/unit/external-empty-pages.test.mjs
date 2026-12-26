import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { ref, shallowRef, watch } from 'vue'

import { appendPlatformResults, platformResultKey } from '../../src/platforms/results.js'
import { hasMoreInvidiousPlaylistPages, mergeInvidiousPlaylistVideos } from '../../src/renderer/helpers/api/invidious-playlists.js'
import { runRetryablePlaylistRequest } from '../../src/renderer/helpers/playlist-pagination.js'

// ExternalPlaylist, ExternalCategory, TwitchPage and Hashtag page
// automatically like PlatformSearchResults and ExternalChannel: a page that adds nothing but
// keeps a continuation must not be followed without end. After five empty
// pages in a row, or a continuation repeated exactly, the wrapper pauses
// (the template binds emptyPages >= MAX_EMPTY_PAGES) and the next call is
// the button, which starts the count again.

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
      platformResultKey,
      shownResultKeys: new Set(),
      getPlatformFetch: () => null,
      platform: { value: { id: 'twitch', getPlaylist: async () => ({ page: { results: pages.shift(), continuation: `next-${pages.length}` } }) } },
    }
  )
})

test('ExternalPlaylist pauses automatic loading after pages of repeats', async () => {
  // A playlist can hold the same item twice, so repeats still show, but a
  // page of nothing but repeats adds nothing new: fresh continuations
  // handing it back must pause like empty pages instead of paging without end
  const pages = [[item('1')], [item('1')], [item('1')], [item('1')], [item('1')], [item('2')], [item('2'), item('3')]]
  const context = {
    loadingMore: ref(false),
    continuation: ref('next'),
    loadGeneration: 0,
    loadController: null,
    playlistId: ref('playlist'),
    results: shallowRef([item('1')]),
    pageError: ref(false),
    emptyPages: ref(0),
    MAX_EMPTY_PAGES: 5,
    console,
    platformResultKey,
    shownResultKeys: new Set([platformResultKey(item('1'))]),
    getPlatformFetch: () => null,
    platform: { value: { id: 'twitch', getPlaylist: async () => ({ page: { results: pages.shift(), continuation: `next-${pages.length}` } }) } },
  }
  vm.runInNewContext(
    loadMoreOf('../../src/renderer/views/ExternalPlaylist/ExternalPlaylist.vue', 'async function loadMore() {'),
    context
  )

  for (let page = 0; page < 5; page++) await context.loadMore()
  assert.equal(context.emptyPages.value, 5, 'five pages of repeats pause automatic loading')
  assert.equal(context.results.value.length, 6, 'the repeats a playlist holds still show')

  // The button asks again: the count restarts, and this page adds an item.
  await context.loadMore()
  assert.equal(context.emptyPages.value, 0, 'a page that adds something resumes automatic loading')

  // A page mixing a repeat with a new item counts as adding, and both show.
  await context.loadMore()
  assert.equal(context.emptyPages.value, 0, 'a page with one new item among repeats keeps loading')
  assert.equal(context.results.value.length, 9)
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
    platformResultKey,
    shownResultKeys: new Set(),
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

/**
 * The load-more code of a view whose loader is not called loadMore, sliced
 * up to a marker after it.
 * @param {string} path
 * @param {string} start
 * @param {string} end
 */
function loaderOf(path, start, end) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
  assert.match(source, /emptyPages >= MAX_EMPTY_PAGES|\(page\.emptyPages \?\? 0\) >= MAX_EMPTY_PAGES/, `${path} pauses automatic loading after empty pages`)
  const from = source.indexOf(start)
  const to = source.indexOf(end, from)
  assert.ok(from !== -1 && to !== -1, `${start} is in ${path}`)
  return source.slice(from, to)
}

test('PlatformSearchResults pauses instead of spinning on a repeated continuation', async () => {
  const pages = [[], [item('1')]]
  const context = {
    generation: 0,
    loadController: null,
    loading: ref(false),
    error: shallowRef(null),
    results: shallowRef([]),
    continuation: ref('next'),
    emptyPages: ref(0),
    MAX_EMPTY_PAGES: 5,
    searchOptions: ref({}),
    AbortController,
    console,
    appendPlatformResults,
    getPlatformFetch: () => null,
    useAutoLoadRevision: () => 0,
    props: {
      platform: { id: 'twitch', search: async () => ({ results: pages.shift(), continuation: 'next' }) },
      query: 'query',
      type: 'videos',
    },
  }
  vm.runInNewContext(
    loaderOf('../../src/renderer/components/PlatformSearchResults/PlatformSearchResults.vue', 'async function search(more) {', '\nwatch(searchKey'),
    context
  )

  await context.search(true)
  assert.equal(context.emptyPages.value, 5, 'a repeated continuation pauses automatic loading at once')

  // The button asks again and gets the item, then pauses again rather than
  // asking for the same page without end.
  context.loadMore()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(context.results.value.length, 1)
  assert.equal(context.emptyPages.value, 5)
})

test('ExternalChannel pauses instead of spinning on a repeated continuation', async () => {
  const pages = [[], [item('1')]]
  const context = {
    loadGeneration: 0,
    loadController: null,
    channel: shallowRef({ id: 'channel' }),
    currentTab: ref('videos'),
    page: shallowRef({ continuation: 'next' }),
    pages: { videos: { results: [], continuation: 'next', loading: false, error: false, cause: null, loaded: true, emptyPages: 0 } },
    console,
    appendPlatformResults,
    getPlatformFetch: () => null,
    channelKey: { platform: 'twitch', id: 'channel' },
    channelLoad: {},
    rememberChannel: (platform, id, channel, pages) => { context.remembered = pages },
    shallowReactive: value => value,
    useAutoLoadRevision: () => 0,
    platform: { value: { id: 'twitch', getChannelPage: async () => ({ results: pages.shift(), continuation: 'next' }) } },
  }
  vm.runInNewContext(
    loaderOf('../../src/renderer/views/ExternalChannel/ExternalChannel.vue', 'function rememberLoadedPages() {', '\n/**\n * @param {string} tab\n */\nfunction changeTab'),
    context
  )

  await context.loadPage('videos', true)
  assert.equal(context.pages.videos.emptyPages, 5, 'a repeated continuation pauses automatic loading at once')

  // The button asks again and gets the item, then pauses again rather than
  // asking for the same page without end.
  context.loadMore()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(context.pages.videos.results.length, 1)
  assert.equal(context.pages.videos.emptyPages, 5)
  // Coming back to the channel keeps the pause instead of asking again.
  assert.equal(context.remembered.videos.emptyPages, 5)
  assert.equal(context.remembered.videos.continuation, 'next')
})

test('Hashtag pauses automatic loading after empty or repeated pages', async () => {
  // YouTube can return hashtag Shorts pages with only a continuation, and a
  // page of repeats adds nothing new either: the sentinel stays in view, so
  // automatic loading must pause instead of asking without end.
  const pages = [[], [{ videoId: '1' }], [], [{ videoId: '1' }], [], [{ videoId: '2' }]]
  const shorts = shallowRef([{ videoId: '1' }])
  let switchDuringFetch = false
  const context = {
    isLoadingMore: ref(false),
    nextPageFailed: ref(false),
    emptyPages: ref(0),
    MAX_EMPTY_PAGES: 5,
    currentTab: ref('shorts'),
    requestGeneration: 0,
    apiUsed: ref('local'),
    videos: shallowRef([]),
    shorts,
    hasMoreResults: ref(true),
    shownIds: { videos: null, shorts: null },
    process: { env: {} },
    getLocalHashtagShortsMore: async () => {
      shorts.value = shorts.value.concat(pages.shift())
      if (switchDuringFetch) {
        switchDuringFetch = false
        context.currentTab.value = 'videos'
      }
    },
    getLocalHashtagMore: async () => {},
    getInvidiousHashtag: async () => {},
    pageNumber: ref(1),
  }
  vm.runInNewContext(
    loaderOf('../../src/renderer/views/Hashtag/Hashtag.vue', 'async function handleFetchMore() {', '\n</script>'),
    context
  )

  for (let page = 0; page < 5; page++) await context.handleFetchMore()
  assert.equal(context.emptyPages.value, 5, 'five pages adding nothing new pause automatic loading')

  // The button asks again: the count restarts, and this page adds an item.
  await context.handleFetchMore()
  assert.equal(context.emptyPages.value, 0, 'a page that adds something resumes automatic loading')
  assert.equal(shorts.value.length, 4, 'repeats still show')

  // A page that lands after switching tabs still joins its tab's list, so a
  // later page repeating only it counts as empty instead of looking new.
  pages.push([{ videoId: '3' }], [{ videoId: '3' }])
  switchDuringFetch = true
  await context.handleFetchMore()
  context.currentTab.value = 'shorts'
  context.emptyPages.value = 0
  await context.handleFetchMore()
  assert.equal(context.emptyPages.value, 1, 'repeats of a page added while switched away count as empty')
  assert.equal(shorts.value.length, 6, 'those repeats still show')
})

test('Playlist pauses automatic loading after empty or repeated pages', async () => {
  // A local continuation page with no items never raises the fetched count
  // the fill loop is bounded by, and a page of repeats or hidden videos
  // leaves the sentinel in view: both must pause like Hashtag instead of
  // asking without end. The stub ends the continuation after 20 pages so a
  // regression fails instead of hanging.
  const localPages = [
    ...Array.from({ length: 20 }, () => ({ items: [], has_continuation: true })),
  ]
  let localRequests = 0
  const hiddenIds = new Set()
  const context = {
    isLoadingMore: ref(false),
    emptyPages: ref(0),
    MAX_EMPTY_PAGES: 5,
    shownPlaylistItemIds: null,
    process: { env: { SUPPORTS_LOCAL_API: true } },
    infoSource: ref('local'),
    continuationData: shallowRef({}),
    playlistRequestGeneration: 0,
    playlistId: ref('playlist'),
    playlistItems: shallowRef([{ videoId: '1' }]),
    fetchedLocalPlaylistItemCount: 1,
    videoCount: ref(1000),
    nextPageError: ref(''),
    nextInvidiousPlaylistPage: ref(null),
    firstVideoId: ref('1'),
    userPlaylistVisibleLimit: ref(100),
    shownVideoCount: ref(1),
    nextTick: async () => {},
    t: key => key,
    console,
    runRetryablePlaylistRequest,
    mergeInvidiousPlaylistVideos,
    hasMoreInvidiousPlaylistPages,
    parseListedLocalPlaylistPage: result => result.items,
    filterAvailablePlaylistItems: items => items.filter(video => !hiddenIds.has(video.videoId)),
    indexListedLocalPlaylistPage: () => {},
    savePlaylistToChannelIndex: () => {},
    getLocalPlaylistContinuation: async () => {
      localRequests++
      return localRequests > 20
        ? { items: [], has_continuation: false }
        : localPages.shift()
    },
    invidiousGetPlaylistInfo: async () => { throw new Error('unexpected Invidious page') },
  }
  vm.runInNewContext(
    loaderOf('../../src/renderer/views/Playlist/Playlist.vue', 'async function getNextPage() {', '\n// YouTube orders Liked videos'),
    context
  )

  await context.getNextPage()
  assert.equal(localRequests, 5, 'five empty local pages pause instead of filling without end')
  assert.equal(context.emptyPages.value, 5)

  // The button asks again: the count restarts, and new videos resume loading.
  localPages.length = 0
  localPages.push(
    { items: [{ videoId: '2' }], has_continuation: true },
    { items: [{ videoId: '3' }], has_continuation: false },
  )
  await context.getNextPage()
  assert.equal(context.emptyPages.value, 0, 'a page that adds something resumes automatic loading')
  assert.deepEqual(context.playlistItems.value.map(video => video.videoId), ['1', '2', '3'])

  // Pages of repeats still show, but five in a row pause like empty ones.
  context.continuationData.value = {}
  localPages.push(...Array.from({ length: 20 }, () => ({ items: [{ videoId: '1' }], has_continuation: true })))
  const requestsBeforeRepeats = localRequests
  await context.getNextPage()
  assert.equal(localRequests - requestsBeforeRepeats, 5, 'five repeated local pages pause')
  assert.equal(context.emptyPages.value, 5)
  assert.equal(context.playlistItems.value.length, 8, 'the repeats a playlist holds still show')

  // Pages of new videos the preferences hide add nothing shown either.
  for (let page = 0; page < 20; page++) {
    hiddenIds.add(`hidden-${page}`)
    localPages.push({ items: [{ videoId: `hidden-${page}` }], has_continuation: true })
  }
  const requestsBeforeHidden = localRequests
  await context.getNextPage()
  assert.equal(localRequests - requestsBeforeHidden, 5, 'five hidden local pages pause')
  assert.equal(context.emptyPages.value, 5)
  assert.equal(context.playlistItems.value.length, 13, 'the hidden videos still load')
})

test('Playlist pauses Invidious loading after duplicate pages', async () => {
  // Invidious pages overlap and are deduplicated on merge, so a page of
  // duplicates adds nothing and leaves the sentinel in view.
  let invidiousRequests = 0
  const hiddenIds = new Set()
  const context = {
    isLoadingMore: ref(false),
    emptyPages: ref(0),
    MAX_EMPTY_PAGES: 5,
    shownPlaylistItemIds: null,
    process: { env: { SUPPORTS_LOCAL_API: true } },
    infoSource: ref('invidious'),
    continuationData: shallowRef(null),
    playlistRequestGeneration: 0,
    playlistId: ref('playlist'),
    playlistItems: shallowRef([{ videoId: '1', index: 0 }]),
    fetchedLocalPlaylistItemCount: 1,
    videoCount: ref(100000),
    nextPageError: ref(''),
    nextInvidiousPlaylistPage: ref(2),
    firstVideoId: ref('1'),
    userPlaylistVisibleLimit: ref(100),
    shownVideoCount: ref(1),
    nextTick: async () => {},
    t: key => key,
    console,
    runRetryablePlaylistRequest,
    mergeInvidiousPlaylistVideos,
    hasMoreInvidiousPlaylistPages,
    parseListedLocalPlaylistPage: result => result.items,
    filterAvailablePlaylistItems: items => items.filter(video => !hiddenIds.has(video.videoId)),
    indexListedLocalPlaylistPage: () => {},
    savePlaylistToChannelIndex: () => {},
    getLocalPlaylistContinuation: async () => { throw new Error('unexpected local page') },
    invidiousGetPlaylistInfo: async () => {
      invidiousRequests++
      if (invidiousRequests <= 5) return { videos: [{ videoId: '1', index: 0 }], pageVideoCount: 1 }
      if (invidiousRequests === 6) return { videos: [{ videoId: '2', index: 1 }], pageVideoCount: 1 }
      const videoId = `hidden-${invidiousRequests}`
      hiddenIds.add(videoId)
      return { videos: [{ videoId, index: invidiousRequests }], pageVideoCount: 1 }
    },
  }
  vm.runInNewContext(
    loaderOf('../../src/renderer/views/Playlist/Playlist.vue', 'async function getNextPage() {', '\n// YouTube orders Liked videos'),
    context
  )

  for (let page = 0; page < 5; page++) await context.getNextPage()
  assert.equal(context.emptyPages.value, 5, 'five duplicate Invidious pages pause automatic loading')
  assert.equal(context.playlistItems.value.length, 1)

  // The button asks again: the count restarts, and this page adds a video.
  await context.getNextPage()
  assert.equal(context.emptyPages.value, 0, 'a page that adds something resumes automatic loading')
  assert.equal(context.playlistItems.value.length, 2)

  // Pages adding only videos the preferences hide pause the same way.
  for (let page = 0; page < 5; page++) await context.getNextPage()
  assert.equal(context.emptyPages.value, 5, 'five hidden Invidious pages pause automatic loading')
  assert.equal(context.playlistItems.value.length, 7, 'the hidden videos still load')
})

test('Playlist preload does not restart the empty-page pause it waited on', async () => {
  // Preloading while an automatic load runs waits for it. If that load is
  // the fifth empty page, preload must pause too: calling getNextPage
  // would restart the count as if the button had asked again.
  let getNextPageCalls = 0
  let toasts = 0
  const context = {
    playlistPreloadAvailable: ref(true),
    playlistPreloadPending: ref(false),
    playlistPreloadComplete: ref(false),
    emptyPages: ref(4),
    MAX_EMPTY_PAGES: 5,
    playlistRequestGeneration: 0,
    playlistPreloadRun: null,
    store: {},
    t: key => key,
    watch,
    isUserPlaylistRequested: ref(false),
    moreVideoDataAvailable: ref(true),
    nextPageError: ref(''),
    isLoadingMore: ref(true),
    startProgressBarOperation: () => ({ update() {}, finish() {} }),
    showTabToast: () => { toasts++ },
    getNextPage: async () => {
      getNextPageCalls++
      context.moreVideoDataAvailable.value = false
    },
    console,
  }
  vm.runInNewContext(
    loaderOf('../../src/renderer/views/Playlist/Playlist.vue', 'async function preloadPlaylist() {', '\nfunction releasePlaylistPreloadUi'),
    context
  )

  const preload = context.preloadPlaylist()
  context.emptyPages.value = 5
  context.isLoadingMore.value = false
  await preload
  assert.equal(getNextPageCalls, 0, 'preload pauses instead of restarting the count')
  assert.equal(toasts, 1, 'the unfinished preload is reported')
})
