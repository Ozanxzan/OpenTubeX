import assert from 'node:assert/strict'
import test from 'node:test'

import { loadModule } from '../helpers/load-module.mjs'

const loadInvidious = (stand, options) => loadModule('src/renderer/helpers/api/invidious.js', stand, options)

let sendNativeRequest
const modules = { 'src/renderer/helpers/api/capacitor-http.js': { capacitorHttpFetch: (...request) => sendNativeRequest(...request) } }

async function fixture({ env = {}, authorization = null, serverUrl = '', getters = { getApiServerUrl: serverUrl, getApiServerAuthorization: authorization }, permission = async () => {}, request = async () => 'response', yattee = false, nativeRequest } = {}) {
  sendNativeRequest = nativeRequest
  getters.getBackendPreference = yattee ? 'yattee' : 'invidious'
  const { invidiousFetch } = await loadInvidious({
    process: { env },
    store: { getters },
    ensureAndroidLocalNetworkAccess: permission,
    fetch: request,
  }, { modules, reuse: true })
  return invidiousFetch
}

test('mobile Yattee and iOS Invidious requests use native HTTP instead of the WebView', async () => {
  // Yattee servers reject CORS preflights, and WebKit's fetch can fail before it sends an Invidious request
  for (const [env, yattee] of [
    [{ IS_CAPACITOR: true, IS_ANDROID: true, IS_NATIVE: true }, true],
    [{ IS_CAPACITOR: true, IS_IOS: true, IS_NATIVE: true }, true],
    [{ IS_CAPACITOR: true, IS_IOS: true, IS_NATIVE: true }, false]
  ]) {
    const calls = []
    const signal = new AbortController().signal
    const fetch = await fixture({
      env,
      yattee,
      serverUrl: 'http://192.168.1.2:8085',
      authorization: 'Basic secret',
      permission: async () => { throw new Error('the native client checks LAN access per redirect') },
      request: async () => { throw new Error('the WebView must not be used') },
      nativeRequest: async (url, init) => { calls.push({ url, init }); return 'native response' }
    })
    assert.equal(await fetch('http://192.168.1.2:8085/api/v1/videos/id', signal), 'native response')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, 'http://192.168.1.2:8085/api/v1/videos/id')
    assert.equal(calls[0].init.signal, signal)
    assert.equal(calls[0].init.allowHttp, true)
    assert.equal(calls[0].init.headers.Authorization, 'Basic secret')
  }
})

test('authenticated Invidious API requests bypass the browser cache and preserve cancellation', async () => {
  for (const authorization of ['test-account', null]) {
    let requestedOptions
    const signal = new AbortController().signal
    const fetch = await fixture({ authorization, serverUrl: 'https://instance.example', request: async (_url, options) => { requestedOptions = options; return 'response' } })
    assert.equal(await fetch('https://instance.example/api/v1/account', signal), 'response')
    assert.equal(requestedOptions.signal, signal)
    assert.equal(requestedOptions.headers?.Authorization ?? null, authorization)
    assert.equal(requestedOptions.cache, authorization ? 'no-store' : undefined)
  }
})

test('Invidious requests send only the credentials of the server they go to', async () => {
  // After a switch to Yattee, a request that was built for the Invidious instance keeps its own credentials
  const getters = {
    getApiServerUrl: 'https://yattee.example/base',
    getApiServerAuthorization: 'Basic yattee',
    getCurrentInvidiousInstanceUrl: 'https://invidious.example',
    getCurrentInvidiousInstanceAuthorization: 'Basic invidious',
  }
  const sent = []
  const fetch = await fixture({ getters, request: async (url, options) => { sent.push([url, options.headers?.Authorization ?? null]); return 'response' } })
  await fetch('https://yattee.example/base/api/v1/videos/id')
  await fetch('https://invidious.example/feed/channel/UC')
  await fetch('https://yattee.example/based/api/v1/videos/id')
  await fetch('https://other.example/feed/channel/UC')
  assert.deepEqual(sent, [
    ['https://yattee.example/base/api/v1/videos/id', 'Basic yattee'],
    ['https://invidious.example/feed/channel/UC', 'Basic invidious'],
    ['https://yattee.example/based/api/v1/videos/id', null],
    ['https://other.example/feed/channel/UC', null],
  ])
})

test('Android Invidious waits for LAN consent before its WebView request', async () => {
  let allow
  let fetched = false
  const permission = new Promise(resolve => { allow = resolve })
  const fetch = await fixture({
    env: { IS_CAPACITOR: true, IS_ANDROID: true, IS_NATIVE: true },
    permission: async ({ url }) => { assert.equal(url, 'http://192.168.1.2/api/v1/stats'); await permission },
    request: async () => { fetched = true; return 'response' },
  })
  const pending = fetch('http://192.168.1.2/api/v1/stats')
  await new Promise(resolve => setImmediate(resolve))
  try { assert.equal(fetched, false) } finally { allow() }
  assert.equal(await pending, 'response')
})

test('Android Invidious never fetches a LAN instance after permission denial', async () => {
  let fetched = false
  const fetch = await fixture({
    env: { IS_CAPACITOR: true, IS_ANDROID: true, IS_NATIVE: true },
    permission: async () => { throw Object.assign(new Error('Permission denied'), { code: 'LOCAL_ACCESS_DENIED' }) },
    request: async () => { fetched = true },
  })
  await assert.rejects(fetch('http://192.168.1.2/api/v1/stats'), { code: 'LOCAL_ACCESS_DENIED' })
  assert.equal(fetched, false)
})

test('pending consent keeps the request URL and its original credentials together', async () => {
  const { promise: permission, resolve: allow } = Promise.withResolvers()
  const getters = { getApiServerUrl: 'https://first.example', getApiServerAuthorization: 'first-account' }
  const url = new URL('https://first.example/api/v1/stats')
  const fetch = await fixture({
    env: { IS_CAPACITOR: true, IS_ANDROID: true, IS_NATIVE: true },
    getters,
    permission: () => permission,
    request: async (requestUrl, options) => {
      assert.equal(requestUrl, 'https://first.example/api/v1/stats')
      assert.equal(options.headers.Authorization, 'first-account')
    }
  })
  const pending = fetch(url)
  getters.getApiServerAuthorization = 'second-account'
  url.hostname = 'second.example'
  allow()
  await pending
})

test('cancelling Invidious preflight rejects before shared consent settles', { timeout: 5000 }, async () => {
  let allow
  let fetched = false
  const permission = new Promise(resolve => { allow = resolve })
  const controller = new AbortController()
  const fetch = await fixture({
    env: { IS_CAPACITOR: true, IS_ANDROID: true, IS_NATIVE: true },
    permission: () => permission,
    request: async () => { fetched = true },
  })
  const pending = fetch('http://192.168.1.2/api/v1/stats', controller.signal)
  await new Promise(resolve => setImmediate(resolve))
  controller.abort()
  try { await assert.rejects(pending, { name: 'AbortError' }) } finally { allow() }
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(fetched, false)
})

test('proxied video URLs keep the path of an instance served under one', async () => {
  for (const instance of ['https://video.example', 'https://video.example/proxy']) {
    const { getProxyUrl } = await loadInvidious({ store: { getters: { getApiServerUrl: instance } } })
    assert.equal(getProxyUrl('https://rr1.googlevideo.com/videoplayback?id=1'), `${instance}/videoplayback?id=1&host=rr1.googlevideo.com`)
    // URLs the instance returns already go through it
    assert.equal(getProxyUrl(`${instance}/videoplayback?id=1&host=rr1.googlevideo.com`), `${instance}/videoplayback?id=1&host=rr1.googlevideo.com`)
  }
})

test('Invidious API IDs stay one path segment', async () => {
  const { encodeInvidiousApiId } = await loadInvidious()
  assert.equal(encodeInvidiousApiId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ')
  assert.equal(encodeInvidiousApiId('@some.handle'), '%40some.handle')
  assert.equal(encodeInvidiousApiId('foo#bar?x=1'), 'foo%23bar%3Fx%3D1')
  assert.equal(encodeInvidiousApiId('../account'), '..%2Faccount')
  assert.equal(encodeInvidiousApiId('..'), '..%2F')
  assert.equal(new URL(`https://instance.example/api/v1/videos/${encodeInvidiousApiId('..')}`).pathname, '/api/v1/videos/..%2F')
})

test('Invidious search parameters drop values no instance knows', async () => {
  const { getInvidiousSearchParams } = await loadInvidious()
  assert.deepEqual(
    { ...getInvidiousSearchParams('cats', 2, { prioritize: 'popularity', time: 'week', duration: 'over_twenty_mins', type: 'video', features: ['hd', 'live'] }) },
    { q: 'cats', page: 2, sort: 'views', date: 'week', duration: 'long', type: 'video', features: 'hd,live' }
  )
  // Settings from an address or the history, including sorts older versions offered
  assert.deepEqual(
    { ...getInvidiousSearchParams('cats', 1, { prioritize: 'date', time: 'banana', duration: 'banana', type: 'banana', features: ['hd', 'banana'] }) },
    { q: 'cats', page: 1, sort: 'date', date: '', duration: '', type: 'all', features: 'hd' }
  )
  // Names every object carries are no sort or duration either
  assert.deepEqual(
    { ...getInvidiousSearchParams('cats', 1, { prioritize: 'constructor', duration: 'toString' }) },
    { q: 'cats', page: 1, sort: 'relevance', date: '', duration: '', type: 'all', features: '' }
  )
  assert.equal(new URLSearchParams(getInvidiousSearchParams('cats', 1, {})).has('duration'), true)
  assert.equal(new URLSearchParams(getInvidiousSearchParams('cats', 1, {})).get('duration'), '')
})

test('Invidious JSON answers are read under a size cap', async () => {
  const { MAX_PLATFORM_RESPONSE_BYTES, readLimitedBytes, readLimitedText } = await import('../../src/platforms/request.js')
  const { readInvidiousJson } = await loadInvidious()

  assert.deepEqual({ ...await readInvidiousJson(new Response('{"title":"cats"}')) }, { title: 'cats' })
  // A body that is not JSON keeps failing as a SyntaxError, as response.json() did
  await assert.rejects(readInvidiousJson(new Response('<html>bot check</html>')), error => error.name === 'SyntaxError')
  // An instance declaring an endless answer is refused before the body is read
  const oversized = new Response('{}', {
    headers: { 'content-length': String(MAX_PLATFORM_RESPONSE_BYTES + 1) }
  })
  await assert.rejects(readInvidiousJson(oversized), /too large/)
  // Capacitor's rawText answers have no body stream, only the whole text:
  // they are read, not mistaken for an empty answer, and still capped by bytes
  const rawText = text => ({ headers: new Headers(), text: async () => text })
  assert.equal(await readLimitedText(rawText('<feed>cats</feed>'), 64), '<feed>cats</feed>')
  await assert.rejects(readLimitedText(rawText('ééé'), 4), /too large/)
  // Feeds decoded by their caller are capped as bytes, stream or not
  assert.deepEqual([...await readLimitedBytes(new Response('cats'), 4)], [...new TextEncoder().encode('cats')])
  await assert.rejects(readLimitedBytes(new Response('cats!'), 4), /too large/)
  assert.deepEqual([...await readLimitedBytes(rawText('cats'), 4)], [...new TextEncoder().encode('cats')])
  await assert.rejects(readLimitedBytes(rawText('cats!'), 4), /too large/)
  // Cancelling an oversized answer is best effort: a runtime that cannot
  // cancel the body must not replace the size failure with its own error,
  // whether the size was declared or only turned out while reading
  const uncancellable = { cancel: async () => { throw new Error('cancel unsupported') } }
  await assert.rejects(readLimitedBytes(
    { headers: new Headers({ 'content-length': '5' }), body: uncancellable }, 4), /too large/)
  const chunked = new ReadableStream({
    pull(controller) { controller.enqueue(new TextEncoder().encode('cats!')) },
    cancel() { throw new Error('cancel unsupported') }
  })
  await assert.rejects(readLimitedBytes(new Response(chunked), 4), /too large/)
})

test('Invidious continuations in another shape or past the bound end paging', async () => {
  let response
  const api = await loadInvidious({
    store: { getters: { getBackendPreference: 'invidious', getApiServerUrl: 'https://instance.example' } },
    invidiousAPICall: async () => structuredClone(response)
  })

  for (const continuation of [{}, [], 42, '', 'x'.repeat(8193)]) {
    response = { videos: [], continuation }
    assert.equal((await api.getInvidiousChannelVideos('UC123', undefined, null, { enrichPublicationDates: false })).continuation, null)

    response = { comments: [], continuation }
    assert.equal((await api.invidiousGetCommunityPosts('UC123')).continuation, null)
    assert.equal((await api.invidiousGetComments({ id: 'video' })).response.continuation, null)
    assert.equal((await api.invidiousGetCommentReplies({ id: 'video', replyToken: 'token' })).continuation, null)
    assert.equal((await api.getInvidiousCommunityPostCommentReplies({ postId: 'post', replyToken: 'token', authorId: 'UC123' })).continuation, null)
    assert.equal((await api.getInvidiousCommunityPostComments({ postId: 'post', authorId: 'UC123' })).response.continuation, null)

    response = { comments: [{ commentId: 'comment', contentHtml: '', replies: { replyCount: 1, continuation } }] }
    const [comment] = (await api.invidiousGetComments({ id: 'video' })).commentData
    assert.equal(comment.hasReplyToken, false)
    assert.equal(comment.replyToken, '')
  }

  for (const continuation of ['next-page', 'x'.repeat(8192)]) {
    response = { videos: [], continuation }
    assert.equal((await api.getInvidiousChannelVideos('UC123', undefined, null, { enrichPublicationDates: false })).continuation, continuation)
    response = { comments: [{ commentId: 'comment', contentHtml: '', replies: { replyCount: 1, continuation } }], continuation }
    const comments = await api.invidiousGetComments({ id: 'video' })
    assert.equal(comments.response.continuation, continuation)
    assert.equal(comments.commentData[0].replyToken, continuation)
  }
})
