import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

import { normalizeServerUrl } from '../../src/apiBackends.js'
import { selectSponsorBlockFullVideoLabel } from '../../src/renderer/helpers/player/sponsorBlockFullVideo.js'

const LABELS = {
  6161: [
    { videoID: 'aa-1', segments: [{ UUID: 'sponsor-1', category: 'sponsor', actionType: 'full', segment: [0, 0], votes: 3, locked: 0, videoDuration: 100 }] },
    { videoID: 'aa-2', segments: [] },
  ],
}

function loadSponsorBlock({ failures = 0, sponsorBlockUrl = 'https://sponsor.test', responses = {} } = {}) {
  const requests = []
  const digests = []
  const commits = []
  const code = readFileSync(new URL('../../src/renderer/helpers/sponsorblock.js', import.meta.url), 'utf8')
    .replace(/^import[\s\S]*?from '[^']+'\n/gm, '')
    .replace(/^export /gm, '')
  const api = vm.runInNewContext(`${code}\n;({ getSponsorBlockVideoLabel, deArrowData, sponsorBlockSkipSegments, loadDeArrowBranding, deArrowThumbnail })`, {
    store: {
      getters: { getSponsorBlockUrl: sponsorBlockUrl, getDeArrowThumbnailGeneratorUrl: 'https://thumb.test' },
      commit: (type, value) => commits.push([type, value]),
    },
    packageDetails: { productName: 'OpenTubeX', version: '0.0.0' },
    normalizeServerUrl,
    selectSponsorBlockFullVideoLabel,
    console: { error() {} },
    TextEncoder,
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
    async fetch(url) {
      requests.push(url)
      if (failures-- > 0) return { status: 500, ok: false, text: async () => 'unavailable', json: async () => ({ message: 'unavailable' }) }
      const prefix = url.slice(url.lastIndexOf('/') + 1)
      for (const [path, json] of Object.entries(responses)) {
        if (url.includes(path)) return { status: 200, ok: true, url, json: async () => json }
      }
      if (url.includes('/api/videoLabels/')) {
        return LABELS[prefix] ? { status: 200, ok: true, json: async () => LABELS[prefix] } : { status: 404, ok: false }
      }
      return { status: 200, ok: true, json: async () => ({ 'aa-1': { titles: [], thumbnails: [] } }) }
    },
  })
  return { ...api, requests, digests, commits }
}

test('cards sharing a hash prefix share one request and one digest per video, and remounts reuse it', async () => {
  const sponsorBlock = loadSponsorBlock()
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

  assert.deepEqual(await sponsorBlock.deArrowData('aa-1'), { titles: [], thumbnails: [] })
  assert.equal(sponsorBlock.requests.at(-1), 'https://sponsor.test/api/branding/6161')
  assert.deepEqual(sponsorBlock.digests, ['aa-1', 'aa-2'], 'DeArrow must reuse the SponsorBlock digest')

  assert.equal(await sponsorBlock.getSponsorBlockVideoLabel('bb-1'), null)
  assert.equal(sponsorBlock.requests.length, 3)
})

test('a failed prefix request is retried by the next lookup', async () => {
  const sponsorBlock = loadSponsorBlock({ failures: 1 })
  await assert.rejects(sponsorBlock.getSponsorBlockVideoLabel('aa-1'))
  assert.equal((await sponsorBlock.getSponsorBlockVideoLabel('aa-1')).UUID, 'sponsor-1')
  assert.equal(sponsorBlock.requests.length, 2)
})

test('a failed DeArrow request rejects instead of reporting no branding', async () => {
  const sponsorBlock = loadSponsorBlock({ failures: 1 })
  await assert.rejects(sponsorBlock.deArrowData('aa-1'))
  assert.deepEqual(await sponsorBlock.deArrowData('aa-1'), { titles: [], thumbnails: [] })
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
  const segments = await sponsorBlock.sponsorBlockSkipSegments('aa-1', ['sponsor', 'chapter'])
  assert.deepEqual(segments.map(({ segment, description, videoDuration }) => [segment, description, videoDuration]), [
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
  assert.equal(await sponsorBlock.loadDeArrowBranding('aa-1'), true)
  assert.equal(await sponsorBlock.loadDeArrowBranding('aa-2'), true)
  assert.equal(await sponsorBlock.loadDeArrowBranding('aa-3'), true)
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
  await sponsorBlock.deArrowThumbnail('a&time=9', Number.NaN)
  await sponsorBlock.deArrowThumbnail('aa-1', -5)
  await sponsorBlock.deArrowThumbnail('aa-1', 12.5)
  assert.deepEqual(sponsorBlock.requests, [
    'https://thumb.test/api/v1/getThumbnail?videoID=a%26time%3D9',
    'https://thumb.test/api/v1/getThumbnail?videoID=aa-1',
    'https://thumb.test/api/v1/getThumbnail?videoID=aa-1&time=12.5',
  ])
})
