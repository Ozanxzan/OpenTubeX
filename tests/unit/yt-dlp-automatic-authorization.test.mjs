import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

import { AUTOMATIC_NUMBER_LIMITS, automaticNumber } from '../../src/ytDlpArguments.js'
import { dateTimestamp } from '../../src/platforms/normalize.js'
import { isVideoId } from '../../src/sharedUtils.js'

const source = readFileSync(new URL('../../src/main/ytDlpAutomaticDownloads.js', import.meta.url), 'utf8')
const start = source.indexOf('function automaticTitleTerms(')
assert.ok(start !== -1, 'authorizeAutomaticDownload should be found in ytDlpAutomaticDownloads.js')

const channelId = 'UCabcdefghijklmnopqrstuv'
const videoId = 'abcdefghijk'

function authorize (templateOptions, rule = {}) {
  const settingValues = {
    ytDlpAutomaticDownloadRules: JSON.stringify({ [channelId]: { template: 'template:Custom', maxDurationSeconds: 600, ...rule } }),
    ytDlpDownloadTemplates: JSON.stringify([{ name: 'Custom', options: templateOptions }])
  }
  const context = vm.createContext({
    AUTOMATIC_NUMBER_LIMITS,
    automaticNumber,
    isVideoId,
    CHANNEL_ID_REGEX: /^UC[\w-]{22}$/,
    AUTOMATIC_TITLE_TERM_LIMIT: 20,
    AUTOMATIC_TITLE_TERM_LENGTH_LIMIT: 100,
    BUILT_IN_AUTOMATIC_TEMPLATE_OPTIONS: new Map(),
    readSetting: async key => settingValues[key],
    structuredClone
  })
  vm.runInContext(`${source.slice(start).replaceAll('export async function', 'async function')}\nglobalThis.authorizeAutomaticDownload = authorizeAutomaticDownload`, context)
  return context.authorizeAutomaticDownload({
    videoId,
    channelId,
    template: 'template:Custom',
    automaticMediaType: 'video'
  }, true)
}

async function discover (feed) {
  const discoveryStart = source.indexOf('async function getAutomaticDiscoveryVideoIds(')
  const discoveryEnd = source.indexOf('\n/**\n * Verifies a candidate', discoveryStart)
  assert.ok(discoveryStart !== -1 && discoveryEnd !== -1, 'getAutomaticDiscoveryVideoIds should be found in ytDlpAutomaticDownloads.js')
  const context = vm.createContext({
    process: { env: { OPENTUBEX_E2E_USER_DATA_DIR: 'userData' } },
    readFile: async () => feed,
    join: (...parts) => parts.join('/'),
    app: { getPath: () => 'userData' },
    AUTOMATIC_DISCOVERY_E2E_FIXTURE: 'automatic-download-discovery.xml',
    AUTOMATIC_DISCOVERY_CACHE_TTL_MS: 60_000,
    automaticDiscoveryCache: new Map(),
    dateTimestamp,
    isVideoId
  })
  vm.runInContext(`${source.slice(discoveryStart, discoveryEnd)}\nglobalThis.getAutomaticDiscoveryVideoIds = getAutomaticDiscoveryVideoIds`, context)
  return context.getAutomaticDiscoveryVideoIds(channelId)
}

function feedEntry (id, published) {
  return `<entry><yt:channelId>${channelId}</yt:channelId><yt:videoId>${id}</yt:videoId><published>${published}</published></entry>`
}

test('discovery rejects an impossible published date instead of rolling it past the rule start', async () => {
  const videos = await discover([
    feedEntry('leapday0000', '2024-02-29T10:00:00+00:00'),
    feedEntry('impossible0', '2026-02-31T10:00:00+00:00'),
    feedEntry('notleap0000', '2026-02-29T10:00:00+00:00'),
    feedEntry('garbage0000', 'not a date'),
    // No published tag at all: also left out, so the yt-dlp fallback decides
    `<entry><yt:channelId>${channelId}</yt:channelId><yt:videoId>missing0000</yt:videoId></entry>`
  ].join(''))
  assert.equal(videos.get('leapday0000'), Date.UTC(2024, 1, 29, 10))
  assert.equal(videos.has('impossible0'), false)
  assert.equal(videos.has('notleap0000'), false)
  assert.equal(videos.has('garbage0000'), false)
  assert.equal(videos.has('missing0000'), false)
})

test('custom template options keep their download format settings', async () => {
  const payload = await authorize({ mode: 'audio', audioFormat: 'mp3', customArgs: '--no-mtime' })
  assert.equal(payload.mode, 'audio')
  assert.equal(payload.audioFormat, 'mp3')
  assert.equal(payload.customArgs, '--no-mtime')
})

test('custom template options cannot replace the authorized video or rule constraints', async () => {
  const payload = await authorize({
    mode: 'video',
    videoId: 'zzzzzzzzzzz',
    channelId: 'UCzzzzzzzzzzzzzzzzzzzzzz',
    videoIds: ['zzzzzzzzzzz'],
    isPlaylist: true,
    playlistId: 'PLzzzzzzzzzzzzzzzz',
    maxDurationSeconds: null,
    titleExcludes: [],
    automatic: false
  }, { titleExcludes: 'Trailer' })
  assert.equal(payload.videoId, videoId)
  assert.equal(payload.channelId, channelId)
  assert.equal(payload.videoIds, undefined)
  assert.equal(payload.isPlaylist, undefined)
  assert.equal(payload.playlistId, undefined)
  assert.equal(payload.maxDurationSeconds, 600)
  assert.deepEqual([...payload.titleExcludes], ['Trailer'])
  assert.equal(payload.automatic, true)
})
