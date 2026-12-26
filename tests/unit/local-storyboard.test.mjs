import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import { isUsableStoryboardIntervalMs, isUsableStoryboardSpec, MAX_STORYBOARD_CUES, MAX_STORYBOARD_SPECS, MAX_STORYBOARD_URL_LENGTH } from '../../src/main/ytDlpStoryboard.js'

// utils.js and SabrManifestParser.js pull in the whole renderer, so the
// storyboard functions are lifted out the way other unit tests do it
const utilsSource = await readFile(new URL('../../src/renderer/helpers/utils.js', import.meta.url), 'utf8')
const buildStart = utilsSource.indexOf('export function buildVTTFileLocally(')
const buildEnd = utilsSource.indexOf('\n/**', buildStart)
const timestampStart = utilsSource.indexOf('function secondsToVttTimestamp(')
const timestampEnd = utilsSource.indexOf('\n/**', timestampStart)
const buildVTTFileLocally = vm.runInNewContext(
  utilsSource.slice(timestampStart, timestampEnd) +
  utilsSource.slice(buildStart, buildEnd).replace('export ', '') +
  '\nbuildVTTFileLocally',
  { isUsableStoryboardIntervalMs, isUsableStoryboardSpec }
)
const pickStart = utilsSource.indexOf('export function pickLocalStoryboard(')
const pickEnd = utilsSource.indexOf('\n/**', pickStart)
const pickLocalStoryboard = vm.runInNewContext(
  utilsSource.slice(pickStart, pickEnd).replace('export ', '') + '\npickLocalStoryboard',
  { isUsableStoryboardSpec, MAX_STORYBOARD_CUES, MAX_STORYBOARD_SPECS }
)

const sabrSource = await readFile(new URL('../../src/renderer/helpers/player/SabrManifestParser.js', import.meta.url), 'utf8')
const sabrStart = sabrSource.indexOf('function isUsableSabrStoryboard(')
const sabrCreateStart = sabrSource.indexOf('function createImageStreams(')
const sabrEnd = sabrSource.indexOf('\n/**', sabrCreateStart)
const shaka = {
  media: {
    SegmentReference: class {
      constructor(startTime, endTime, getUris, ...rest) {
        this.startTime = startTime
        this.endTime = endTime
        this.getUris = getUris
        this.tilesLayout = rest[7]
        this.interval = rest[8]
      }
    },
    SegmentIndex: class {
      constructor(references) {
        this.references = references
      }

      release() {}
    }
  }
}
const createImageStreams = vm.runInNewContext(
  sabrSource.slice(sabrStart, sabrEnd) + '\ncreateImageStreams',
  { shaka, isUsableStoryboardIntervalMs, isUsableStoryboardSpec, MAX_STORYBOARD_CUES, MAX_STORYBOARD_SPECS, MAX_STORYBOARD_URL_LENGTH }
)

const cueCount = vtt => (vtt.match(/-->/g) ?? []).length

test('a real YouTube storyboard spec builds its whole track', () => {
  // Largest real tiles and grid, a thumbnail every two seconds, and a
  // video over five hours long
  const vtt = buildVTTFileLocally({
    template_url: 'https://i.ytimg.com/sb/id/storyboard3_L3/M$M.jpg?sigh=rs$abc',
    thumbnail_width: 320,
    thumbnail_height: 180,
    thumbnail_count: 10_000,
    interval: 2000,
    columns: 10,
    rows: 10
  }, 20_000)

  assert.equal(cueCount(vtt), 10_000)
  assert.match(vtt, /^WEBVTT\n\n00:00:00\.000 --> 00:00:02\.000\nhttps:\/\/i\.ytimg\.com\/sb\/id\/storyboard3_L3\/M0\.jpg\?sigh=rs\$abc#xywh=0,0,320,180\n/)
  assert.match(vtt, /05:33:18\.000 --> 05:33:20\.000\nhttps:\/\/i\.ytimg\.com\/sb\/id\/storyboard3_L3\/M99\.jpg\?sigh=rs\$abc#xywh=2880,1620,320,180\n\n$/)
})

test('storyboard bounds still allow the largest usable track', () => {
  const base = {
    template_url: 'https://x.test/M$M.jpg',
    thumbnail_width: 160,
    thumbnail_height: 90,
    thumbnail_count: 2,
    interval: 3_600_000,
    columns: 1,
    rows: 1
  }
  // An hour between thumbnails lands on the hour, not in the seconds field
  assert.match(buildVTTFileLocally(base, 7200), /00:00:00\.000 --> 01:00:00\.000/)
  assert.match(buildVTTFileLocally({ ...base, interval: 1 }, 1), /00:00:00\.000 --> 00:00:00\.001/)
  assert.equal(cueCount(buildVTTFileLocally({ ...base, thumbnail_count: 50_000, interval: 5000 }, 250_000)), 50_000)
})

test('absurd storyboard specs build an empty track instead of a giant or malformed one', () => {
  const base = {
    template_url: 'https://i.ytimg.com/sb/id/M$M.jpg',
    thumbnail_width: 160,
    thumbnail_height: 90,
    thumbnail_count: 200,
    interval: 5000,
    columns: 5,
    rows: 5
  }
  for (const invalid of [
    null,
    { ...base, thumbnail_count: 50_001, columns: 1, rows: 1 },
    { ...base, thumbnail_count: 2_000_000, columns: 1, rows: 1 },
    // The padded last sheet counts towards the cue cap
    { ...base, thumbnail_count: 50_000, columns: 1, rows: 49_999 },
    { ...base, thumbnail_count: 1, columns: 300, rows: 300 },
    { ...base, thumbnail_count: 0 },
    { ...base, thumbnail_count: -5 },
    { ...base, thumbnail_count: 2.5 },
    { ...base, thumbnail_count: '200' },
    { ...base, rows: 2.5 },
    { ...base, columns: -1 },
    { ...base, columns: '5' },
    { ...base, thumbnail_width: 4097 },
    { ...base, thumbnail_width: '160' },
    { ...base, thumbnail_height: Number.NaN },
    { ...base, interval: 0.5 },
    { ...base, interval: 3_600_001 },
    { ...base, interval: 1e12 },
    { ...base, interval: -5 },
    { ...base, interval: Number.NaN },
    { ...base, interval: Infinity },
    { ...base, interval: '5000' },
    { ...base, template_url: 42 },
    { ...base, template_url: 'https://x.test/M$M?y=1' },
    // A template without a sheet placeholder cannot serve several sheets
    { ...base, template_url: 'https://x.test/default.jpg' },
    { ...base, template_url: 'https://x.test/M$M.jpg\n\n00:00:00.000 --> 99:00:00.000\nevil' },
    { ...base, template_url: 'https://x.test/M$M.jpg-->evil' },
    // Every cue repeats the template URL
    { ...base, template_url: `https://x.test/${'a'.repeat(400)}/M$M.jpg`, thumbnail_count: 50_000, columns: 1, rows: 1 }
  ]) {
    assert.equal(cueCount(buildVTTFileLocally(invalid, 1000)), 0, JSON.stringify(invalid))
  }
})

test('a storyboard without an interval spreads over a usable video length only', () => {
  const base = {
    template_url: 'https://i.ytimg.com/sb/id/M$M.jpg',
    thumbnail_width: 160,
    thumbnail_height: 90,
    thumbnail_count: 200,
    interval: 0,
    columns: 5,
    rows: 5
  }
  assert.match(buildVTTFileLocally(base, 1000), /00:00:00\.000 --> 00:00:05\.000/)
  for (const length of [Number.NaN, Infinity, -1, 0, '1000', 0.1, 1e9]) {
    assert.equal(buildVTTFileLocally(base, length), 'WEBVTT\n\n', String(length))
  }

  // The coarsest real YouTube level: one default.jpg sheet, no $M
  // placeholder and no interval, spread over the video length
  const coarsest = buildVTTFileLocally({
    template_url: 'https://i.ytimg.com/sb/id/storyboard3_L0/default.jpg?sigh=rs%24xyz',
    thumbnail_width: 48,
    thumbnail_height: 27,
    thumbnail_count: 100,
    interval: 0,
    columns: 10,
    rows: 10
  }, 1000)
  assert.equal(cueCount(coarsest), 100)
  assert.match(coarsest, /^WEBVTT\n\n00:00:00\.000 --> 00:00:10\.000\nhttps:\/\/i\.ytimg\.com\/sb\/id\/storyboard3_L0\/default\.jpg\?sigh=rs%24xyz#xywh=0,0,48,27\n/)
  assert.match(coarsest, /00:16:30\.000 --> 00:16:40\.000\nhttps:\/\/i\.ytimg\.com\/sb\/id\/storyboard3_L0\/default\.jpg\?sigh=rs%24xyz#xywh=432,243,48,27\n\n$/)
})

const sabrBase = {
  templateUrl: 'https://i.ytimg.com/sb/id/M$M.jpg',
  mimeType: 'image/webp',
  columns: 5,
  rows: 5,
  thumbnailCount: 200,
  thumbnailWidth: 160,
  thumbnailHeight: 90,
  storyboardCount: 8,
  interval: 5
}

async function imageStream(storyboard, duration = 1000) {
  const streams = createImageStreams([storyboard], { getDuration: () => duration }, 1)
  if (streams.length === 0) return null
  await streams[0].createSegmentIndex()
  return streams[0]
}

test('a real SABR storyboard becomes an image stream over the whole video', async () => {
  const stream = await imageStream(sabrBase)
  assert.equal(stream.tilesLayout, '5x5')
  assert.equal(stream.width, 800)
  assert.equal(stream.height, 450)
  const references = stream.segmentIndex.references
  assert.equal(references.length, 8)
  assert.deepEqual([references[0].startTime, references[0].endTime], [0, 125])
  assert.deepEqual([references.at(-1).startTime, references.at(-1).endTime], [875, 1000])
  assert.equal(references.at(-1).getUris()[0], 'https://i.ytimg.com/sb/id/M7.jpg')
  assert.equal(references[0].tilesLayout, '5x5')
  assert.equal(references[0].interval, 5)

  // The largest real grid and count, and an hour between thumbnails
  const largest = await imageStream(
    { ...sabrBase, columns: 10, rows: 10, thumbnailCount: 50_000, storyboardCount: 500, interval: 2 },
    100_000
  )
  assert.equal(largest.segmentIndex.references.length, 500)
  const hourly = await imageStream(
    { ...sabrBase, columns: 1, rows: 1, thumbnailCount: 2, storyboardCount: 2, interval: 3600 },
    7200
  )
  assert.deepEqual(Array.from(hourly.segmentIndex.references, reference => reference.endTime), [3600, 7200])
})

test('absurd SABR storyboard specs become no image stream', async () => {
  for (const invalid of [
    { ...sabrBase, storyboardCount: 200_000 },
    { ...sabrBase, storyboardCount: 50_001, columns: 1, rows: 1 },
    // The sheets together hold more thumbnails than the cue cap
    { ...sabrBase, storyboardCount: 2001, thumbnailCount: 50_000 },
    { ...sabrBase, columns: 300, rows: 300 },
    { ...sabrBase, storyboardCount: 2.5 },
    { ...sabrBase, storyboardCount: '8' },
    { ...sabrBase, thumbnailCount: 201 },
    { ...sabrBase, thumbnailCount: 50_001 },
    { ...sabrBase, rows: 2.5 },
    { ...sabrBase, columns: -5 },
    { ...sabrBase, thumbnailWidth: 4097 },
    { ...sabrBase, thumbnailHeight: Number.NaN },
    { ...sabrBase, interval: 3601 },
    { ...sabrBase, interval: 0.0005 },
    { ...sabrBase, interval: -5 },
    { ...sabrBase, interval: Number.NaN },
    { ...sabrBase, interval: '5' },
    { ...sabrBase, templateUrl: 42 },
    { ...sabrBase, templateUrl: 'https://x.test/sheet.jpg' },
    // A template without a sheet placeholder cannot serve several sheets
    { ...sabrBase, templateUrl: 'https://x.test/default.jpg', storyboardCount: 2, thumbnailCount: 50 },
    { ...sabrBase, templateUrl: 'https://x.test/M$M.jpg\nevil' },
    { ...sabrBase, mimeType: '' },
    { ...sabrBase, mimeType: null }
  ]) {
    assert.equal(await imageStream(invalid), null, JSON.stringify(invalid))
  }
})

test('SABR storyboard references stay inside the video and derive a usable interval', async () => {
  // Sheets past the end would end before they start
  const beyond = await imageStream({ ...sabrBase, storyboardCount: 100 }, 60)
  assert.deepEqual(
    Array.from(beyond.segmentIndex.references, reference => [reference.startTime, reference.endTime]),
    [[0, 60]]
  )

  // The coarsest real YouTube level: one default.jpg sheet, no $M
  // placeholder and no interval, spread over the video
  const coarsest = await imageStream({
    templateUrl: 'https://i.ytimg.com/sb/id/storyboard3_L0/default.jpg?sigh=rs%24xyz',
    mimeType: 'image/webp',
    columns: 10,
    rows: 10,
    thumbnailCount: 100,
    thumbnailWidth: 48,
    thumbnailHeight: 27,
    storyboardCount: 1,
    interval: 0
  }, 1000)
  assert.equal(coarsest.tilesLayout, '10x10')
  assert.deepEqual(
    Array.from(coarsest.segmentIndex.references, reference => [reference.startTime, reference.endTime, reference.getUris()[0]]),
    [[0, 1000, 'https://i.ytimg.com/sb/id/storyboard3_L0/default.jpg?sigh=rs%24xyz']]
  )

  const derived = await imageStream({ ...sabrBase, interval: 0 }, 1000)
  assert.equal(derived.segmentIndex.references[0].endTime, 125)
  assert.equal(derived.segmentIndex.references[0].interval, 5)
  for (const duration of [Number.NaN, Infinity, 0, -1, 0.1, 1e9]) {
    const stream = await imageStream({ ...sabrBase, interval: 0 }, duration)
    assert.equal(stream.segmentIndex.references.length, 0, String(duration))
  }

  // An explicit interval still gives finite references when the duration
  // is not known yet
  const unknown = await imageStream(sabrBase, Number.NaN)
  assert.deepEqual(
    [unknown.segmentIndex.references.at(-1).startTime, unknown.segmentIndex.references.at(-1).endTime],
    [875, 1000]
  )
})

test('Watch picks the largest usable storyboard board, falling back past an absurd one', async () => {
  const small = {
    template_url: 'https://i.ytimg.com/sb/id/storyboard3_L1/M$M.jpg',
    thumbnail_width: 160,
    thumbnail_height: 90,
    thumbnail_count: 200,
    interval: 5000,
    columns: 5,
    rows: 5,
    storyboard_count: 8
  }
  const large = {
    ...small,
    template_url: 'https://i.ytimg.com/sb/id/storyboard3_L3/M$M.jpg',
    thumbnail_width: 320,
    thumbnail_height: 180
  }
  // The normal choice is unchanged: the largest usable board wins
  assert.equal(pickLocalStoryboard([small, large]), large)
  assert.equal(pickLocalStoryboard([small]), small)

  // An absurd largest board no longer hides the usable smaller one,
  // whichever bound it breaks, including the sheet count only the
  // SABR path trusts and a template that cannot name its sheets
  for (const absurd of [
    { ...large, thumbnail_count: 2_000_000, storyboard_count: 80_000 },
    { ...large, thumbnail_width: 4097 },
    { ...large, interval: 1e12 },
    { ...large, storyboard_count: 80_000 },
    { ...large, storyboard_count: 2 },
    { ...large, template_url: 'https://i.ytimg.com/sb/id/storyboard3_L3/default.jpg' },
    { ...large, template_url: 'https://i.ytimg.com/sb/id/storyboard3_L3/M$M' },
    null,
    'board'
  ]) {
    assert.equal(pickLocalStoryboard([small, absurd]), small, JSON.stringify(absurd))
  }
  assert.equal(pickLocalStoryboard([{ ...large, thumbnail_count: 2_000_000 }]), undefined)
  assert.equal(pickLocalStoryboard([]), undefined)
  assert.equal(pickLocalStoryboard(null), undefined)

  // The fallback board feeds both preview paths Watch builds from it
  const picked = pickLocalStoryboard([small, { ...large, thumbnail_count: 2_000_000, storyboard_count: 80_000 }])
  assert.equal(cueCount(buildVTTFileLocally(picked, 1000)), 200)
  const stream = await imageStream({
    templateUrl: picked.template_url,
    mimeType: 'image/webp',
    columns: picked.columns,
    rows: picked.rows,
    thumbnailCount: picked.thumbnail_count,
    thumbnailWidth: picked.thumbnail_width,
    thumbnailHeight: picked.thumbnail_height,
    storyboardCount: picked.storyboard_count,
    interval: picked.interval / 1000
  })
  assert.equal(stream.segmentIndex.references.length, 8)

  // Narrow viewports keep their 90px cap, absurd board or not
  assert.equal(pickLocalStoryboard([small, large], 90), small)
  assert.equal(pickLocalStoryboard([large], 90), undefined)
  assert.equal(pickLocalStoryboard([small, { ...small, thumbnail_count: 2_000_000 }], 90), small)

  // The coarsest level alone, one default.jpg sheet and no interval,
  // is still picked, and still wins over an absurd larger board
  const coarsest = {
    template_url: 'https://i.ytimg.com/sb/id/storyboard3_L0/default.jpg?sigh=rs%24xyz',
    thumbnail_width: 48,
    thumbnail_height: 27,
    thumbnail_count: 100,
    interval: 0,
    columns: 10,
    rows: 10,
    storyboard_count: 1
  }
  assert.equal(pickLocalStoryboard([coarsest]), coarsest)
  assert.equal(pickLocalStoryboard([coarsest, { ...large, thumbnail_count: 2_000_000 }]), coarsest)
  assert.equal(cueCount(buildVTTFileLocally(pickLocalStoryboard([coarsest]), 1000)), 100)
})

test('storyboard spec lists and template addresses stay bounded', async () => {
  const board = {
    template_url: 'https://i.ytimg.com/sb/id/M$M.jpg',
    thumbnail_width: 160,
    thumbnail_height: 90,
    thumbnail_count: 200,
    interval: 5000,
    columns: 5,
    rows: 5,
    storyboard_count: 8
  }
  // Four real levels are far inside the list bound; a board past it is
  // not swept for, however usable it claims to be
  const boards = Array.from({ length: MAX_STORYBOARD_SPECS + 4 }, () => ({ ...board }))
  assert.equal(pickLocalStoryboard(boards), boards[MAX_STORYBOARD_SPECS - 1])
  assert.equal(pickLocalStoryboard([...Array(MAX_STORYBOARD_SPECS).fill(null), board]), undefined)

  const streams = createImageStreams(
    Array.from({ length: MAX_STORYBOARD_SPECS + 4 }, () => ({ ...sabrBase })),
    { getDuration: () => 1000 },
    1
  )
  assert.equal(streams.length, MAX_STORYBOARD_SPECS)

  // A template address at the bound still builds; past it, no path
  // repeats it into cues or segment references
  const template = length => `https://x.test/${'a'.repeat(length - 'https://x.test/'.length - '/M$M.jpg'.length)}/M$M.jpg`
  assert.equal(template(MAX_STORYBOARD_URL_LENGTH).length, MAX_STORYBOARD_URL_LENGTH)
  assert.match(buildVTTFileLocally({ ...board, template_url: template(MAX_STORYBOARD_URL_LENGTH) }, 1000), /#xywh=/)
  assert.equal(cueCount(buildVTTFileLocally({ ...board, template_url: template(MAX_STORYBOARD_URL_LENGTH + 1) }, 1000)), 0)
  assert.equal(pickLocalStoryboard([{ ...board, template_url: template(MAX_STORYBOARD_URL_LENGTH + 1) }]), undefined)
  assert.equal(await imageStream({ ...sabrBase, templateUrl: template(MAX_STORYBOARD_URL_LENGTH + 1) }), null)
  assert.notEqual(await imageStream({ ...sabrBase, templateUrl: template(MAX_STORYBOARD_URL_LENGTH) }), null)
})
