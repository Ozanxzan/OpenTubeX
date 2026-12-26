import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

import { usesInvidiousApi } from '../../src/apiBackends.js'
import { parseRssUpcomingInfo } from '../../src/renderer/helpers/api/feed-rss.js'
import { MAX_PLATFORM_RESPONSE_BYTES, readLimitedText } from '../../src/platforms/request.js'

const source = await readFile(new URL('../../src/renderer/helpers/subscriptions.js', import.meta.url), 'utf8')
const start = source.indexOf('async function fetchRssVideoUpcomingInfoUncached(')
const end = source.indexOf('\n}\n', start) + 2
assert.ok(start >= 0 && end > start, 'Update the harness after changing the premiere lookup')

function lookUp(backend, { supportsLocalApi = true, invidiousVideo = null, watchResponse = null } = {}) {
  const requests = []
  const fetchUpcomingInfo = vm.runInNewContext(`${source.slice(start, end)}; fetchRssVideoUpcomingInfoUncached`, {
    AbortSignal,
    Date,
    RSS_ENRICHMENT_TIMEOUT_MS: 1000,
    process: { env: { SUPPORTS_LOCAL_API: supportsLocalApi } },
    store: { getters: { getBackendPreference: backend, getApiServerUrl: 'https://invidious.example' } },
    // The imported helper reads the outer Node process.env, not this
    // context's SUPPORTS_LOCAL_API above; pass the same support explicitly
    usesInvidiousApi: value => usesInvidiousApi(value, supportsLocalApi),
    parseRssUpcomingInfo,
    readInvidiousJson: response => response.json(),
    invidiousFetch: async url => {
      requests.push(url)
      return { ok: true, json: async () => invidiousVideo }
    },
    MAX_PLATFORM_RESPONSE_BYTES,
    readLimitedText,
    localApiFetch: async url => {
      requests.push(url)
      return watchResponse ?? { ok: true, text: async () => '"isUpcoming":true,"scheduledStartTime":"1800000000"' }
    },
  })
  return { requests, info: fetchUpcomingInfo('abc') }
}

test('RSS premiere checks stay on the selected Invidious-compatible server', async () => {
  for (const [backend, supportsLocalApi] of [['invidious', true], ['yattee', true], ['local', false]]) {
    const upcoming = lookUp(backend, { supportsLocalApi, invidiousVideo: { videoId: 'abc', isUpcoming: true, premiereTimestamp: 1_800_000_000 } })
    assert.deepEqual({ ...await upcoming.info }, { isUpcoming: true, premiereDate: new Date(1_800_000_000_000) })
    assert.deepEqual(upcoming.requests, ['https://invidious.example/api/v1/videos/abc'])

    const published = lookUp(backend, { supportsLocalApi, invidiousVideo: { videoId: 'abc', isUpcoming: false } })
    assert.deepEqual({ ...await published.info }, { isUpcoming: false })

    const failed = lookUp(backend, { supportsLocalApi, invidiousVideo: { error: 'Video unavailable' } })
    assert.deepEqual({ ...await failed.info }, { isUpcoming: false, failed: true })
  }
})

test('RSS premiere checks use the YouTube watch page with the local API', async () => {
  const { requests, info } = lookUp('local')
  assert.equal((await info).isUpcoming, true)
  assert.deepEqual(requests, ['https://www.youtube.com/watch?v=abc'])
})

test('an out-of-range premiere start is no date, not an invalid one', () => {
  const info = parseRssUpcomingInfo('"isUpcoming":true,"scheduledStartTime":"99999999999999999999"')
  assert.equal(info.isUpcoming, true)
  assert.equal(info.premiereDate, undefined)
  assert.equal(parseRssUpcomingInfo('"isUpcoming":true,"scheduledStartTime":"0"').premiereDate, undefined)
})

test('an endless watch page fails the lookup at the cap, so the next refresh retries', async () => {
  let pulled = 0
  const chunk = new Uint8Array(1024 * 1024).fill(97)
  const body = new ReadableStream({
    pull(controller) {
      pulled += chunk.byteLength
      if (pulled > 64 * 1024 * 1024) controller.close()
      else controller.enqueue(chunk)
    }
  })
  const { info } = lookUp('local', { watchResponse: new Response(body, { headers: { 'content-type': 'text/html' } }) })
  assert.deepEqual({ ...await info }, { isUpcoming: false, failed: true })
  assert.ok(pulled <= MAX_PLATFORM_RESPONSE_BYTES + 2 * 1024 * 1024, `pulled ${pulled} bytes`)
})
