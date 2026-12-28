import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

import { normalizeServerUrl } from '../../src/apiBackends.js'
import { MAX_PLATFORM_RESPONSE_BYTES, readLimitedText, ResponseTooLargeError } from '../../src/platforms/request.js'
import { createSharedRequest } from '../../src/renderer/helpers/api/sharedRequest.js'
import { selectSponsorBlockFullVideoLabel } from '../../src/renderer/helpers/player/sponsorBlockFullVideo.js'
import { loadModule } from '../helpers/load-module.mjs'

// Answers are parsed inside the vm, so their objects carry that realm's
// prototypes, which deepStrictEqual would reject against local literals
const plain = value => JSON.parse(JSON.stringify(value))

const LABELS = {
  6161: [
    { videoID: 'aa-1', segments: [{ UUID: 'sponsor-1', category: 'sponsor', actionType: 'full', segment: [0, 0], votes: 3, locked: 0, videoDuration: 100 }] },
    { videoID: 'aa-2', segments: [] },
  ],
}

function loadSponsorBlock({ failures = 0, sponsorBlockUrl = 'https://sponsor.test', responses = {}, fetchImpl } = {}) {
  const requests = []
  const digests = []
  const commits = []
  const code = readFileSync(new URL('../../src/renderer/helpers/sponsorblock.js', import.meta.url), 'utf8')
    .replace(/^import[\s\S]*?from '[^']+'\n/gm, '')
    .replace(/^export /gm, '')
  const api = vm.runInNewContext(`${code}\n;({ getSponsorBlockVideoLabel, deArrowData, sponsorBlockSkipSegments, loadDeArrowBranding, deArrowThumbnail, getSponsorBlockContributionStats, submitSponsorBlockSegments, voteOnSponsorBlockSegment })`, {
    store: {
      getters: {
        getSponsorBlockUrl: sponsorBlockUrl,
        getDeArrowThumbnailGeneratorUrl: 'https://thumb.test',
        getSponsorBlockUserId: 'test-user',
        getSponsorBlockGeneratedUserId: '',
      },
      commit: (type, value) => commits.push([type, value]),
      dispatch: async () => {},
    },
    packageDetails: { productName: 'OpenTubeX', version: '0.0.0' },
    normalizeServerUrl,
    createSharedRequest,
    selectSponsorBlockFullVideoLabel,
    MAX_PLATFORM_RESPONSE_BYTES,
    readLimitedText,
    ResponseTooLargeError,
    // Plain-text error answers parse to a page with no title or elements
    DOMParser: class {
      parseFromString() {
        return { title: '', doctype: null, head: { childElementCount: 0 }, body: { childElementCount: 0 } }
      }
    },
    console: { error() {} },
    TextEncoder,
    TextDecoder,
    URLSearchParams,
    crypto: {
      subtle: {
        // The first two characters stand in for the SHA-256 prefix so the test controls collisions.
        async digest(_algorithm, data) {
          const videoId = new TextDecoder().decode(data)
          digests.push(videoId)
          return Uint8Array.from([videoId.charCodeAt(0), videoId.charCodeAt(1)]).buffer
        },
      },
    },
    async fetch(url, init) {
      requests.push(url)
      if (fetchImpl) return fetchImpl(url, init)
      if (failures-- > 0) return new Response('unavailable', { status: 500 })
      const prefix = url.slice(url.lastIndexOf('/') + 1)
      for (const [path, json] of Object.entries(responses)) {
        // The thumbnail answer is only used for its address, which a
        // constructed Response does not carry
        if (url.includes(path)) {
          return url.includes('/api/v1/getThumbnail')
            ? { status: 200, ok: true, url }
            : Response.json(json)
        }
      }
      if (url.includes('/api/videoLabels/')) {
        return LABELS[prefix] ? Response.json(LABELS[prefix]) : new Response(null, { status: 404 })
      }
      return Response.json({ 'aa-1': { titles: [], thumbnails: [] } })
    },
  })
  return { ...api, requests, digests, commits }
}

test('cards sharing a hash prefix share one request and one digest per video, and remounts reuse it', async () => {
  const sponsorBlock = await loadSponsorBlock()
  const [first, second, duplicate] = await Promise.all([
    sponsorBlock.getSponsorBlockVideoLabel('aa-1'),
    sponsorBlock.getSponsorBlockVideoLabel('aa-2'),
    sponsorBlock.getSponsorBlockVideoLabel('aa-1'),
  ])
  assert.equal(first.UUID, 'sponsor-1')
  assert.equal(second, null)
  assert.equal(duplicate, first)
  assert.deepEqual(sponsorBlock.requests, ['https://sponsor.test/api/videoLabels/6161'])

  assert.equal(await sponsorBlock.getSponsorBlockVideoLabel('aa-2'), null)
  assert.equal(sponsorBlock.requests.length, 1, 'remounted cards must reuse the prefix response')

  assert.deepEqual(plain(await sponsorBlock.deArrowData('aa-1')), { titles: [], thumbnails: [] })
  assert.equal(sponsorBlock.requests.at(-1), 'https://sponsor.test/api/branding/6161')
  assert.deepEqual(sponsorBlock.digests, ['aa-1', 'aa-2'], 'DeArrow must reuse the SponsorBlock digest')

  assert.equal(await sponsorBlock.getSponsorBlockVideoLabel('bb-1'), null)
  assert.equal(sponsorBlock.requests.length, 3)
})

test('a failed prefix request is retried by the next lookup', async () => {
  const sponsorBlock = await loadSponsorBlock({ failures: 1 })
  await assert.rejects(sponsorBlock.getSponsorBlockVideoLabel('aa-1'))
  assert.equal((await sponsorBlock.getSponsorBlockVideoLabel('aa-1')).UUID, 'sponsor-1')
  assert.equal(sponsorBlock.requests.length, 2)
})

test('a failed DeArrow request rejects instead of reporting no branding', async () => {
  const sponsorBlock = await loadSponsorBlock({ failures: 1 })
  await assert.rejects(sponsorBlock.deArrowData('aa-1'))
  assert.deepEqual(plain(await sponsorBlock.deArrowData('aa-1')), { titles: [], thumbnails: [] })
})

test('an empty or unusable saved server address falls back to the default server', async () => {
  for (const sponsorBlockUrl of ['', 'not a url', 'ftp://sponsor.test']) {
    const sponsorBlock = loadSponsorBlock({ sponsorBlockUrl })
    await sponsorBlock.getSponsorBlockVideoLabel('aa-1')
    assert.deepEqual(sponsorBlock.requests, ['https://sponsor.ajay.app/api/videoLabels/6161'], sponsorBlockUrl)
  }
  // A query or credentials in a saved address must not swallow the API path
  const sponsorBlock = loadSponsorBlock({ sponsorBlockUrl: 'https://user:secret@sponsor.test/api/?x=1#y' })
  await sponsorBlock.getSponsorBlockVideoLabel('aa-1')
  assert.deepEqual(sponsorBlock.requests, ['https://sponsor.test/api/videoLabels/6161'])
})

test('one malformed segment from a custom server does not lose the valid segments', async () => {
  const sponsorBlock = loadSponsorBlock({
    responses: {
      '/api/skipSegments/': [
        null,
        { videoID: 'aa-1', segments: 'nope' },
        {
          videoID: 'aa-1',
          segments: [
            null,
            { segment: ['soon', 2], category: 'sponsor' },
            { segment: [5, 10], category: 'sponsor', description: 42, videoDuration: 'bad' },
            { segment: [30, 25], category: 'sponsor' },
            { segment: [-5, 10], category: 'sponsor' },
            { segment: [40, 45], category: { toString: () => 'sponsor' } },
            { segment: [50, 55], category: 'sponsor', actionType: 'chapter' },
            { segment: [20, 25], category: 'chapter', description: 'Intro', videoDuration: 100 },
          ],
        },
      ],
      '/api/videoLabels/': [
        null,
        { videoID: 'aa-1', segments: [null, { UUID: 'sponsor-1', category: 'sponsor', actionType: 'full' }] },
      ],
    },
  })
  const segments = await sponsorBlock.sponsorBlockSkipSegments('aa-1', ['sponsor', 'chapter'], ['skip'], new AbortController().signal)
  assert.deepEqual(plain(segments).map(({ segment, description, videoDuration }) => [segment, description, videoDuration]), [
    [[5, 10], '', 0],
    [[20, 25], 'Intro', 100],
  ])
  assert.equal((await sponsorBlock.getSponsorBlockVideoLabel('aa-1')).UUID, 'sponsor-1')
})

test('malformed DeArrow branding never caches a NaN thumbnail time', async () => {
  const sponsorBlock = loadSponsorBlock({
    responses: {
      '/api/branding/': {
        'aa-1': { titles: [], thumbnails: [{ locked: 1, timestamp: 'soon' }], videoDuration: 100, randomTime: 0.5 },
        'aa-2': { titles: [], thumbnails: [], videoDuration: 'bad', randomTime: 2 },
        'aa-3': { titles: [], thumbnails: [{ locked: 1, timestamp: 999 }], videoDuration: 100, randomTime: 0.25 },
      },
    },
  })
  assert.equal(await sponsorBlock.loadDeArrowBranding('aa-1', new AbortController().signal), true)
  assert.equal(await sponsorBlock.loadDeArrowBranding('aa-2', new AbortController().signal), true)
  assert.equal(await sponsorBlock.loadDeArrowBranding('aa-3', new AbortController().signal), true)
  assert.deepEqual(sponsorBlock.commits.map(([, value]) => [value.thumbnailTimestamp, value.videoDuration]), [
    [50, 100],
    [null, null],
    [25, 100],
  ])

  const empty = loadSponsorBlock({ responses: { '/api/branding/': null } })
  assert.equal(await empty.deArrowData('aa-1'), undefined)
})

test('the DeArrow thumbnail request encodes the video ID and drops an invalid time', async () => {
  const sponsorBlock = loadSponsorBlock({ responses: { '/api/v1/getThumbnail': {} } })
  await sponsorBlock.deArrowThumbnail('a&time=9', Number.NaN, new AbortController().signal)
  await sponsorBlock.deArrowThumbnail('aa-1', -5, new AbortController().signal)
  await sponsorBlock.deArrowThumbnail('aa-1', 12.5, new AbortController().signal)
  assert.deepEqual(sponsorBlock.requests, [
    'https://thumb.test/api/v1/getThumbnail?videoID=a%26time%3D9',
    'https://thumb.test/api/v1/getThumbnail?videoID=aa-1',
    'https://thumb.test/api/v1/getThumbnail?videoID=aa-1&time=12.5',
  ])
})

// A chunked answer well past the cap, counting how much of it was pulled
function giantAnswer({ status = 200, contentLength = false } = {}) {
  const chunkBytes = 64 * 1024
  const total = MAX_PLATFORM_RESPONSE_BYTES + 4 * 1024 * 1024
  let pulled = 0
  let sent = 0
  const stream = new ReadableStream({
    pull(controller) {
      if (sent >= total) {
        controller.close()
        return
      }
      const bytes = new TextEncoder().encode('x'.repeat(Math.min(chunkBytes, total - sent)))
      sent += bytes.byteLength
      pulled += bytes.byteLength
      controller.enqueue(bytes)
    },
  })
  const headers = contentLength ? { 'content-length': String(total) } : {}
  return {
    response: new Response(stream, { status, statusText: status === 500 ? 'Internal Server Error' : '', headers }),
    pulled: () => pulled,
    total,
  }
}

test('SponsorBlock and DeArrow answers past the size cap fail like a failed request', async () => {
  // Chunked, with no declared length: reading stops at the cap instead of
  // buffering and parsing the whole answer
  const chunked = giantAnswer()
  const segments = loadSponsorBlock({ fetchImpl: async () => chunked.response })
  await assert.rejects(segments.sponsorBlockSkipSegments('aa-1', ['sponsor'], ['skip'], new AbortController().signal), /too large/)
  assert.ok(chunked.pulled() <= MAX_PLATFORM_RESPONSE_BYTES + 2 * 64 * 1024, `pulled ${chunked.pulled()}`)
  assert.ok(chunked.pulled() < chunked.total)

  // A declared length past the cap is refused before the body is read, and
  // the failure is not cached: the next lookup asks again and succeeds
  const declaredLabel = giantAnswer({ contentLength: true })
  const labelAnswers = [declaredLabel.response, Response.json(LABELS[6161])]
  const labels = loadSponsorBlock({ fetchImpl: async () => labelAnswers.shift() })
  await assert.rejects(labels.getSponsorBlockVideoLabel('aa-1'), /too large/)
  assert.ok(declaredLabel.pulled() <= 64 * 1024, `pulled ${declaredLabel.pulled()}`)
  assert.equal((await labels.getSponsorBlockVideoLabel('aa-1')).UUID, 'sponsor-1')
  assert.equal(labels.requests.length, 2)

  const brandingAnswers = [
    giantAnswer({ contentLength: true }).response,
    Response.json({ 'aa-1': { titles: [], thumbnails: [] } }),
  ]
  const branding = loadSponsorBlock({ fetchImpl: async () => brandingAnswers.shift() })
  assert.equal(await branding.loadDeArrowBranding('aa-1', new AbortController().signal), false, 'an oversized answer must not cache as no branding')
  assert.equal(branding.commits.length, 0)
  assert.equal(await branding.loadDeArrowBranding('aa-1', new AbortController().signal), true)

  // The remaining JSON answers in the same file are capped too
  for (const [call, status] of [
    [sponsorBlock => sponsorBlock.getSponsorBlockContributionStats(new AbortController().signal), 200],
    [sponsorBlock => sponsorBlock.submitSponsorBlockSegments('aa-1', 100, []), 200],
    // The thumbnail error answer is read as JSON, unlike the others above
    [sponsorBlock => sponsorBlock.deArrowThumbnail('aa-1', 1, new AbortController().signal), 500],
  ]) {
    const giant = giantAnswer({ status, contentLength: true })
    const sponsorBlock = loadSponsorBlock({ fetchImpl: async () => giant.response })
    await assert.rejects(call(sponsorBlock), /too large/)
    assert.ok(giant.pulled() <= 64 * 1024, `pulled ${giant.pulled()}`)
  }
})

test('an oversized error answer still fails by its status line', async () => {
  const chunked = giantAnswer({ status: 500 })
  const segments = loadSponsorBlock({ fetchImpl: async () => chunked.response })
  await assert.rejects(segments.sponsorBlockSkipSegments('aa-1', ['sponsor'], ['skip'], new AbortController().signal), /HTTP 500 Internal Server Error/)
  assert.ok(chunked.pulled() <= MAX_PLATFORM_RESPONSE_BYTES + 2 * 64 * 1024, `pulled ${chunked.pulled()}`)

  // Submission and voting keep the status in the error name their UI reads
  for (const [call, name] of [
    [sponsorBlock => sponsorBlock.submitSponsorBlockSegments('aa-1', 100, []), 'SponsorBlockSubmitError:500'],
    [sponsorBlock => sponsorBlock.voteOnSponsorBlockSegment('aa-1', 'uuid-1', 1), 'SponsorBlockVoteError:500'],
  ]) {
    const sponsorBlock = loadSponsorBlock({
      fetchImpl: async () => giantAnswer({ status: 500, contentLength: true }).response,
    })
    await assert.rejects(call(sponsorBlock), error => error.name === name && error.message === 'HTTP 500 Internal Server Error')
  }
})

test('an answer just under the size cap is still read whole', async () => {
  const head = '[{"videoID":"aa-1","segments":[{"segment":[5,10],"category":"sponsor"}]},"'
  const tail = '"]'
  const body = head + 'x'.repeat(MAX_PLATFORM_RESPONSE_BYTES - 1 - head.length - tail.length) + tail
  assert.equal(body.length, MAX_PLATFORM_RESPONSE_BYTES - 1)
  const sponsorBlock = loadSponsorBlock({ fetchImpl: async () => new Response(body) })
  const segments = await sponsorBlock.sponsorBlockSkipSegments('aa-1', ['sponsor'], ['skip'], new AbortController().signal)
  assert.deepEqual(plain(segments).map(segment => segment.segment), [[5, 10]])
})

test('answers whose body is not read are cancelled', async () => {
  let cancelled = 0
  const unread = (status, url) => ({
    status,
    ok: status < 300,
    url,
    body: { cancel: async () => { cancelled++ } },
  })
  const sponsorBlock = loadSponsorBlock({
    fetchImpl: async url => url.includes('/api/v1/getThumbnail') || url.includes('voteOnSponsorTime')
      ? unread(200, url)
      : unread(404, url),
  })
  assert.equal((await sponsorBlock.sponsorBlockSkipSegments('aa-1', ['sponsor'], ['skip'], new AbortController().signal)).length, 0)
  assert.equal(await sponsorBlock.deArrowThumbnail('aa-1', 1, new AbortController().signal), 'https://thumb.test/api/v1/getThumbnail?videoID=aa-1&time=1')
  await sponsorBlock.voteOnSponsorBlockSegment('aa-1', 'uuid-1', 1)
  assert.equal(cancelled, 3)
})

test('a body that cannot be cancelled still fails an oversized answer by size or status', async () => {
  // Declared past the cap, with a cancel that rejects, as a runtime without
  // working body cancellation answers: the error still names its status
  const declared = loadSponsorBlock({
    fetchImpl: async () => ({
      status: 500,
      ok: false,
      statusText: 'Internal Server Error',
      headers: new Headers({ 'content-length': String(MAX_PLATFORM_RESPONSE_BYTES + 1) }),
      body: { cancel: async () => { throw new Error('cancel unsupported') } },
    }),
  })
  await assert.rejects(declared.sponsorBlockSkipSegments('aa-1', ['sponsor'], ['skip'], new AbortController().signal), /HTTP 500 Internal Server Error/)

  // Chunked past the cap, where cancelling the reader rejects instead
  const stream = new ReadableStream({
    pull(controller) { controller.enqueue(new TextEncoder().encode('x'.repeat(64 * 1024))) },
    cancel() { throw new Error('cancel unsupported') },
  })
  const chunked = loadSponsorBlock({ fetchImpl: async () => new Response(stream) })
  await assert.rejects(chunked.sponsorBlockSkipSegments('aa-1', ['sponsor'], ['skip'], new AbortController().signal), /too large/)
})

test('an oversized segment list is capped before it reaches the seek bar', async () => {
  // A video carries dozens of segments; each kept one becomes a seek-bar
  // marker element, so a custom server answering with hundreds of thousands
  // of minimal segments under the size cap would freeze the player.
  const sponsorBlock = loadSponsorBlock({
    responses: {
      '/api/skipSegments/': [{
        videoID: 'aa-1',
        segments: Array.from({ length: 5000 }, (_, i) => ({
          segment: [i, i + 1],
          category: 'sponsor',
          UUID: i === 0 ? 'u'.repeat(5000) : `uuid-${i}`,
          description: i === 1 ? 'd'.repeat(5000) : '',
        })),
      }],
    },
  })
  const segments = await sponsorBlock.sponsorBlockSkipSegments('aa-1', ['sponsor'], ['skip'], new AbortController().signal)
  assert.equal(segments.length, 1000)
  assert.deepEqual(plain(segments.at(-1).segment), [999, 1000])
  assert.equal(segments[0].UUID, '')
  assert.equal(segments[1].description.length, 500)
  assert.equal(segments[2].UUID, 'uuid-2')
})

test('a lookup waiting for an unreachable server ends once no card needs it, and later cards start a new one', async t => {
  const signals = []
  let unreachable = false
  const connectionEvents = new EventTarget()
  const { getSponsorBlockVideoLabel } = await loadModule('src/renderer/helpers/sponsorblock.js', {
    store: { getters: { getSponsorBlockUrl: 'https://sponsor.test' } },
    getWaitingOrigins: () => unreachable ? ['https://sponsor.test'] : [],
    connectionEvents,
    fetch(_url, { signal }) {
      signals.push(signal)
      return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
    },
  })
  // Each lookup hashes the video ID first
  const started = count => t.waitFor(() => assert.equal(signals.length, count), { interval: 5, timeout: 10_000 })
  const healthy = new AbortController()
  const abandoned = assert.rejects(getSponsorBlockVideoLabel('bb-1', healthy.signal), { name: 'AbortError' })
  await started(1)
  healthy.abort()
  await abandoned
  const [abandonedSignal] = signals.splice(0)
  assert.equal(abandonedSignal.aborted, false, 'a reachable server still answers for the cache')

  unreachable = true
  connectionEvents.dispatchEvent(new Event('waiting'))
  assert.equal(abandonedSignal.aborted, true, 'no card is left when its server turns out to be unreachable')

  const cards = [new AbortController(), new AbortController()]
  const lookups = cards.map(card => assert.rejects(getSponsorBlockVideoLabel('aa-1', card.signal), { name: 'AbortError' }))
  await started(1)

  cards[0].abort()
  await lookups[0]
  assert.deepEqual(signals.map(signal => signal.aborted), [false], 'the other card still needs the label')

  cards[1].abort()
  // A card that replaces the last one at once must not get its aborted request
  getSponsorBlockVideoLabel('aa-1', new AbortController().signal)
  await lookups[1]
  await started(2)
  assert.deepEqual(signals.map(signal => signal.aborted), [true, false])
})
