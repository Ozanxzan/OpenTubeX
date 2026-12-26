import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { compileFunction } from 'node:vm'
import { classifyRequestFailure } from '../../src/renderer/helpers/api/requestDiagnostics.js'
import { MAX_PLATFORM_RESPONSE_BYTES, readLimitedText } from '../../src/platforms/request.js'
import { MAX_CAPTION_TRACKS, MAX_MEDIA_FORMATS } from '../../src/mediaLimits.js'
import { extractAssignedJsonObject, extractCallJsonObject } from '../../src/renderer/helpers/assigned-json.js'

const source = await readFile(new URL('../../src/renderer/helpers/api/local.js', import.meta.url), 'utf8')

function extract(name) {
  const start = source.search(new RegExp(`^(?:export )?(?:async )?function ${name}\\(`, 'm'))
  return source.slice(start, source.indexOf('\n}\n', start) + 2).replace(/^export /, '')
}

const HTML_PAGE = '<script>ytcfg.set({"INNERTUBE_CONTEXT":{}});window.ytAtN({"challenge":"c"});var ytInitialData = {"contents":{"twoColumnWatchNextResults":{"results":{"results":{"contents":[{"videoPrimaryInfoRenderer":{}}]}}}}};</script>'

/**
 * Following YouTube's rate limit redirect loops between the captcha and the
 * exemption page, which Chromium reports as a generic fetch error.
 * @param {Record<string, boolean>} redirectedPages
 * @param {string} htmlPage
 * @param {Record<string, string>} postIds the posts that YouTube resolves these video IDs to
 */
function loader(redirectedPages, htmlPage = HTML_PAGE, postIds = {}) {
  const storage = new Map()
  const requests = []
  const fetchFunc = async (url, init) => {
    requests.push({ url, redirect: init.redirect })
    if (!redirectedPages[url]) return new Response(htmlPage)
    if (init.redirect !== 'manual') throw new TypeError('Failed to fetch')
    return { type: 'opaqueredirect', status: 0, ok: false, url: '' }
  }
  const dependencies = {
    process: { env: { IS_ELECTRON: true } },
    getSessionStorageItem: key => storage.get(key) ?? null,
    setSessionStorageItem: (key, value) => storage.set(key, value),
    parseLooseJSON: JSON.parse,
    buildSessionFromYtConfig: () => ({}),
    getLocalContentLanguage: () => 'en',
    WATCH_PAGE_RETRY_DELAY_MS: 10 * 60_000,
    WATCH_NEXT_REFUSAL_MEMORY_MS: 10 * 60_000,
    WATCH_NEXT_REFUSED_KEY: 'watchNextRefused',
    classifyRequestFailure,
    MAX_PLATFORM_RESPONSE_BYTES,
    readLimitedText,
    MAX_CAPTION_TRACKS,
    MAX_MEDIA_FORMATS,
    getLocalPostIdOfVideoId: async videoId => postIds[videoId] ?? null,
    extractAssignedJsonObject,
    extractCallJsonObject,
    console: { warn() {}, error() {} },
  }
  const functions = ['extractPlayerId', 'limitRawPlayerResponse', 'getHTMLPage', 'createPostIdError', 'getWatchHTMLWatchPage', 'retryRefusedWatchNext', 'getWatchPageNextResponse', 'loadWatchNext']
  const { getWatchHTMLWatchPage, loadWatchNext } = compileFunction(
    `${functions.map(extract).join('\n')}\nreturn { getWatchHTMLWatchPage, loadWatchNext }`,
    Object.keys(dependencies)
  )(...Object.values(dependencies))
  return {
    load: videoId => getWatchHTMLWatchPage(videoId, fetchFunc),
    loadWatchNext: (videoId, requestNext) => loadWatchNext(videoId, () => {
      requests.push({ url: '/next' })
      return requestNext()
    }, fetchFunc, 'en'),
    requests,
    storage
  }
}

const WATCH_URL = 'https://www.youtube.com/watch?v=testVideo01&bpctr=9999999999&has_verified=1&hl=en'
const HOME_URL = 'https://www.youtube.com/?hl=en'

test('a redirected home page is reported as an IP block instead of a fetch error', async () => {
  const { load, requests, storage } = loader({ [HOME_URL]: true })
  storage.set('playerHtmlHomepageFallback', String(Date.now()))

  await assert.rejects(load('testVideo01'), error => error.isIpBlock === true)
  assert.deepEqual(requests, [{ url: HOME_URL, redirect: 'manual' }])
})

test('a redirected watch page falls back to the home page and reports its redirect as an IP block', async () => {
  const { load, requests, storage } = loader({ [WATCH_URL]: true, [HOME_URL]: true })

  const before = Date.now()
  await assert.rejects(load('testVideo01'), error => error.isIpBlock === true)
  assert.ok(Number(storage.get('playerHtmlHomepageFallback')) >= before)
  assert.deepEqual(requests.map(request => request.url), [WATCH_URL, HOME_URL])
})

test('the redirected watch page of a post reports the post instead of an IP block', async () => {
  const { load, loadWatchNext, requests, storage } = loader({ [WATCH_URL]: true }, HTML_PAGE, { testVideo01: 'UgkxTestPost' })

  await assert.rejects(load('testVideo01'), error => error.postId === 'UgkxTestPost' && !error.isIpBlock)
  assert.deepEqual(requests.map(request => request.url), [WATCH_URL])

  // A post can also play as a video, whose refused /next then reads the watch page
  let attempts = 0
  await loadWatchNext('testVideo01', () => ++attempts === 1 ? refused() : Promise.resolve({ data: {} }))
  assert.equal(storage.get('playerHtmlHomepageFallback'), undefined, 'Later videos keep loading the watch page')
})

test('the home page fallback loads the challenge when only the watch page is redirected', async () => {
  const { load } = loader({ [WATCH_URL]: true })

  const result = await load('testVideo01')
  assert.deepEqual(result.initialAttestationData, { challenge: 'c' })
})

test('the watch page gets another try once the home page fallback expires', async () => {
  const { load, requests, storage } = loader({})
  storage.set('playerHtmlHomepageFallback', String(Date.now() - 10 * 60_000))

  await load('testVideo01')
  assert.deepEqual(requests.map(request => request.url), [WATCH_URL])
})

const refused = () => Promise.reject(new Error('Request to /next failed with status code 403'))

test('embedded responses survive a closing brace and semicolon inside their strings', async () => {
  const page = '<script>ytcfg.set({"INNERTUBE_CONTEXT":{}});window.ytAtN({"challenge":"c"});' +
    `var ytInitialPlayerResponse = ${JSON.stringify({ videoDetails: { title: 'code }; inside' } })};` +
    `window["ytInitialData"] = ${JSON.stringify({ contents: { note: 'also }; here' } })};</script>`
  const { load } = loader({}, page)

  const result = await load('testVideo01')
  assert.equal(result.playerResponse.videoDetails.title, 'code }; inside')
  assert.equal(result.nextResponse.contents.note, 'also }; here')
})

test('a refused /next reads the watch page, which later loads use right away for a while', async () => {
  const { loadWatchNext, requests, storage } = loader({})

  const first = await loadWatchNext('testVideo01', refused)
  assert.deepEqual(first.data.contents.twoColumnWatchNextResults.results.results.contents, [{ videoPrimaryInfoRenderer: {} }])
  assert.deepEqual(requests.map(request => request.url), ['/next', WATCH_URL])

  // Waiting for another refusal would hold up the metadata for seconds
  requests.length = 0
  await loadWatchNext('testVideo01', () => assert.fail('Unexpected /next request'))
  assert.deepEqual(requests.map(request => request.url), [WATCH_URL])

  storage.set('watchNextRefused', String(Date.now() - 10 * 60_000))
  requests.length = 0
  await loadWatchNext('testVideo01', async () => ({ data: {} }))
  assert.deepEqual(requests.map(request => request.url), ['/next'])
})

test('a refused /next is requested again while the watch page redirects to the captcha', async () => {
  const { loadWatchNext, requests, storage } = loader({ [WATCH_URL]: true })
  let attempts = 0

  const result = await loadWatchNext('testVideo01', () => ++attempts === 1 ? refused() : Promise.resolve({ data: { retried: true } }))
  assert.deepEqual(result.data, { retried: true })
  assert.deepEqual(requests.map(request => request.url), ['/next', WATCH_URL, '/next'])
  assert.ok(Number(storage.get('playerHtmlHomepageFallback')) > 0, 'The captcha keeps later loads off the watch page')
})

test('a watch page without the video\'s metadata does not replace a refused /next', async () => {
  const { loadWatchNext, requests } = loader({}, HTML_PAGE.replace(/var ytInitialData = .*?;</, 'var ytInitialData = {"contents":{"twoColumnWatchNextResults":{"results":{}}}};<'))
  let attempts = 0

  const result = await loadWatchNext('testVideo01', () => ++attempts === 1 ? refused() : Promise.resolve({ data: { retried: true } }))
  assert.deepEqual(result.data, { retried: true })
  assert.deepEqual(requests.map(request => request.url), ['/next', WATCH_URL, '/next'])
})

test('while later videos skip /next, a captcha leaves /next three attempts, and each refusal restarts the wait', async () => {
  const { loadWatchNext, requests, storage } = loader({ [WATCH_URL]: true })
  const firstRefusal = Date.now() - 9 * 60_000
  storage.set('watchNextRefused', String(firstRefusal))
  let attempts = 0

  const result = await loadWatchNext('testVideo01', () => ++attempts < 3 ? refused() : Promise.resolve({ data: { retried: true } }))
  assert.deepEqual(result.data, { retried: true })
  assert.deepEqual(requests.map(request => request.url), [WATCH_URL, '/next', '/next', '/next'])
  assert.ok(Number(storage.get('watchNextRefused')) > firstRefusal)
})

test('config and challenge strings containing call terminators do not truncate them', async () => {
  const page = '<script>' +
    `ytcfg.set(${JSON.stringify({ INNERTUBE_CONTEXT: {}, note: 'code }); inside' })});` +
    `window.ytAtN(${JSON.stringify({ challenge: 'x }) y' })});` +
    'var ytInitialData = {"contents":{}};</script>'
  const { load } = loader({}, page)

  const result = await load('testVideo01')
  assert.equal(result.ytConfig.note, 'code }); inside')
  assert.deepEqual(result.initialAttestationData, { challenge: 'x }) y' })
})

test('reads the player ID from the page script without rescanning an unclosed page', () => {
  const extractPlayerId = compileFunction(`${extract('extractPlayerId')}\nreturn extractPlayerId`)()
  assert.equal(
    extractPlayerId('<script src="https://www.youtube.com/s/player/abc123/player_ias.vflset/en_US/base.js"></script>'),
    'abc123'
  )
  // The last src the greedy tag scan reaches wins, as the pattern's
  // backtracking settled, and no closing `>` is needed at all
  assert.equal(
    extractPlayerId('<script src="x/player/first/a/base.js" src="x/player/second/a/base.js"'),
    'second'
  )
  assert.equal(extractPlayerId('<script src="x'.repeat(100_000)), undefined)
  assert.equal(extractPlayerId('<script '.repeat(100_000)), undefined)
})
