import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

const source = await readFile(new URL('../../src/renderer/helpers/api/local.js', import.meta.url), 'utf8')
const start = source.indexOf('export const MAX_EMPTY_CONTINUATION_PAGES')
const end = source.indexOf('export async function getLocalChannelCommunity(', start)
const code = `${source.slice(start, end).replace(/^export /gm, '')}\nglobalThis.MAX_EMPTY_CONTINUATION_PAGES = MAX_EMPTY_CONTINUATION_PAGES`

function loadLiveStreams(overrides) {
  const context = vm.createContext({
    console: { error() {} },
    createSubscriptionInnertube: async () => ({
      session: { lang: 'en' },
      actions: { execute: async () => ({}) }
    }),
    offloadsSubscriptionFeedParsing: true,
    executeLocalBrowseRaw: async () => ({ rawText: '{}' }),
    processForegroundSubscriptionResponse: async () => ({
      videos: [], continuation: 'same', channelId: 'UCtest', name: 'Test', thumbnailUrl: null, handle: null
    }),
    Utils: { ChannelError: class extends Error {} },
    YT: {},
    parseLocalChannelHeader: () => ({ id: 'UCtest', name: 'Test', thumbnailUrl: null, handle: null }),
    parseInRequestLanguage: (_response, parse) => parse(),
    parseLocalChannelVideos: videos => videos,
    ...overrides
  })
  vm.runInContext(code, context)
  return context
}

test('offloaded live feed stops after empty continuation pages instead of requesting without end', async () => {
  let requests = 0
  const context = loadLiveStreams({
    executeLocalBrowseRaw: async () => {
      requests++
      return { rawText: '{}' }
    }
  })

  const result = await context.getLocalChannelLiveStreams('UCtest')

  assert.deepEqual(structuredClone(result.videos), [])
  assert.equal(requests, 1 + context.MAX_EMPTY_CONTINUATION_PAGES)
})

test('offloaded live feed still finds videos after a few empty pages', async () => {
  const pages = [
    { videos: [], continuation: 'a', channelId: 'UCtest', name: 'Test', thumbnailUrl: null, handle: null },
    { videos: [], continuation: 'b' },
    { videos: [{ videoId: 'live' }], continuation: 'c' }
  ]
  const context = loadLiveStreams({
    processForegroundSubscriptionResponse: async () => pages.shift()
  })

  const result = await context.getLocalChannelLiveStreams('UCtest')

  assert.deepEqual(structuredClone(result.videos), [{ videoId: 'live' }])
})

function liveTab(videos, next) {
  return {
    current_tab: { endpoint: { metadata: { url: 'https://www.youtube.com/@test/streams' } } },
    videos,
    has_continuation: next !== null,
    getContinuation: async () => next()
  }
}

test('direct live feed stops after empty continuation pages instead of requesting without end', async () => {
  let continuations = 0
  const empty = () => liveTab([], () => {
    continuations++
    return empty()
  })
  const context = loadLiveStreams({
    offloadsSubscriptionFeedParsing: false,
    YT: { Channel: class { constructor() { return empty() } } }
  })

  const result = await context.getLocalChannelLiveStreams('UCtest')

  assert.deepEqual(structuredClone(result.videos), [])
  assert.equal(continuations, context.MAX_EMPTY_CONTINUATION_PAGES)
})

test('direct live feed still finds videos after a few empty pages', async () => {
  const first = liveTab([], () => liveTab([], () => liveTab([{ videoId: 'live' }], null)))
  const context = loadLiveStreams({
    offloadsSubscriptionFeedParsing: false,
    YT: { Channel: class { constructor() { return first } } }
  })

  const result = await context.getLocalChannelLiveStreams('UCtest')

  assert.deepEqual(structuredClone(result.videos), [{ videoId: 'live' }])
})

test('channel live and community tabs follow the same empty-page limit', async () => {
  const channel = await readFile(new URL('../../src/renderer/views/Channel/Channel.vue', import.meta.url), 'utf8')

  assert.equal(channel.match(/emptyPages < MAX_EMPTY_CONTINUATION_PAGES/g)?.length, 3)
  assert.doesNotMatch(channel, /while \((?:videos|posts)\.length === 0 && \w+\.has_continuation\)/)
  // The continuation stays for a manual Fetch more, but automatic loading
  // must pause: the button is on screen with an empty list, so it would
  // otherwise fetch empty pages without end, one capped batch at a time.
  assert.match(channel, /videos\.length === 0 && liveTab\.has_continuation && currentTab\.value === 'live'\) \{\s+autoLoadPaused\.value = true/)
  assert.match(channel, /posts\.length === 0 && communityTab\.has_continuation && currentTab\.value === 'community'\) \{\s+autoLoadPaused\.value = true/)
  assert.match(channel, /listLengthAfter === listLengthBefore && !isNullOrEmpty\(tabContinuation\(tab\)\)/)
})
