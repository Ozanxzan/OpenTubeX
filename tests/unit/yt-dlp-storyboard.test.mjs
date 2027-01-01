import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

import { buildYtDlpStoryboardVtt, MAX_STORYBOARD_URL_LENGTH } from '../../src/main/ytDlpStoryboard.js'
import { getExternalStreamRequests, parseYtDlpPlaybackInfo, toReusableStreamRequests } from '../../src/ytDlpMetadata.js'

test('uses an external site storyboard without replacing the selected media metadata', () => {
  const media = { title: 'Twitch VOD', duration: 10, formats: [{ protocol: 'm3u8_native' }], storyboard: { protocol: 'm3u8_native' } }
  const storyboard = {
    protocol: 'mhtml',
    width: 160,
    height: 90,
    fps: 0.5,
    rows: 2,
    columns: 2,
    fragments: [{ url: 'https://example.com/storyboard.jpg', duration: 8 }]
  }
  const info = parseYtDlpPlaybackInfo(`${JSON.stringify(media)}\n${JSON.stringify({ ...media, storyboard })}\n`)

  assert.equal(info.title, media.title)
  assert.deepEqual(info.formats, media.formats)
  assert.match(buildYtDlpStoryboardVtt([info.storyboard], info.duration), /storyboard\.jpg#xywh=0,0,160,90/)
})

test('keeps external playback metadata when no storyboard is available', () => {
  const info = { title: 'Video', formats: [{ protocol: 'https' }], storyboard: { protocol: 'https' } }
  assert.deepEqual(parseYtDlpPlaybackInfo(`${JSON.stringify(info)}\n`), info)
})

test('uses the media itself as its format when the extractor lists no formats', () => {
  const singleFormat = { format_id: 'mp3', url: 'https://example.com/episode.mp3', protocol: 'https', ext: 'mp3', vcodec: null, acodec: 'mp3' }

  const single = parseYtDlpPlaybackInfo(`${JSON.stringify({ title: 'Episode', formats: [], single_format: singleFormat })}\n`)
  assert.deepEqual(single, { title: 'Episode', formats: [singleFormat] })

  // A merged selection has no URL of its own, and listed formats take precedence.
  const merged = { format_id: '1+2', url: null, protocol: 'https+https' }
  assert.deepEqual(parseYtDlpPlaybackInfo(`${JSON.stringify({ title: 'Video', formats: [], single_format: merged })}\n`).formats, [])
  const listed = [{ format_id: '1', url: 'https://example.com/1.mp4' }]
  assert.deepEqual(parseYtDlpPlaybackInfo(`${JSON.stringify({ title: 'Video', formats: listed, single_format: singleFormat })}\n`).formats, listed)
})

test('rejects partial playback metadata after a yt-dlp request timeout', () => {
  const partial = { title: 'Video', formats: [{ protocol: 'https', height: 360 }] }
  const stderr = 'WARNING: [youtube] abc123: Unable to download web client API page: The read operation timed out'

  assert.deepEqual(parseYtDlpPlaybackInfo(`${JSON.stringify(partial)}\n`, stderr), { ...partial, incomplete: true })
  assert.deepEqual(parseYtDlpPlaybackInfo(`${JSON.stringify(partial)}\n`, ''), partial)
})

test('accepts metadata after a yt-dlp timeout that was retried successfully', () => {
  const complete = { title: 'Video', formats: [{ protocol: 'https', height: 1080 }] }
  const stderr = 'WARNING: [youtube] abc123: The read operation timed out. Retrying (1/3)...'

  assert.deepEqual(parseYtDlpPlaybackInfo(`${JSON.stringify(complete)}\n`, stderr), complete)
})

test('keeps the extractor reason for missing formats', () => {
  const media = { title: 'Post', formats: [] }
  const stderr = [
    'WARNING: [Instagram] abc123: No CSRF token set by Instagram API',
    'WARNING: [Instagram] There is no video in this post',
    'WARNING: No video formats found!',
    'WARNING: Requested format is not available'
  ].join('\n')

  assert.deepEqual(parseYtDlpPlaybackInfo(`${JSON.stringify(media)}\n`, stderr), { ...media, noFormatsReason: '[Instagram] There is no video in this post' })
  assert.equal(parseYtDlpPlaybackInfo(`${JSON.stringify(media)}\n`, 'WARNING: This video is DRM protected').noFormatsReason, 'This video is DRM protected')
  assert.equal(parseYtDlpPlaybackInfo(`${JSON.stringify(media)}\n`, 'WARNING: No video formats found!').noFormatsReason, undefined)
  // YouTube's bot check can leave the storyboards.
  assert.equal(parseYtDlpPlaybackInfo(`${JSON.stringify(media)}\n`, 'WARNING: [youtube] Sign in to confirm you’re not a bot.\nWARNING: Only images are available for download. use --list-formats to see them').noFormatsReason, '[youtube] Sign in to confirm you’re not a bot.')
})

test('builds seekbar thumbnails from the highest-resolution yt-dlp storyboard', () => {
  const formats = [
    {
      protocol: 'mhtml',
      format_note: 'storyboard',
      width: 48,
      height: 27,
      fps: 0.5,
      rows: 2,
      columns: 2,
      fragments: [{ url: 'https://i.ytimg.com/low.jpg', duration: 8 }]
    },
    {
      protocol: 'mhtml',
      format_note: 'storyboard',
      width: 160,
      height: 90,
      fps: 0.5,
      rows: 2,
      columns: 2,
      fragments: [
        { url: 'https://i.ytimg.com/high-0.jpg', duration: 8 },
        { url: 'https://i.ytimg.com/high-1.jpg', duration: 2 }
      ]
    }
  ]

  const vtt = buildYtDlpStoryboardVtt(formats, 10)

  assert.match(vtt, /^WEBVTT/)
  assert.match(vtt, /00:00:00\.000 --> 00:00:02\.000\nhttps:\/\/i\.ytimg\.com\/high-0\.jpg#xywh=0,0,160,90/)
  assert.match(vtt, /00:00:08\.000 --> 00:00:10\.000\nhttps:\/\/i\.ytimg\.com\/high-1\.jpg#xywh=0,0,160,90/)
  assert.doesNotMatch(vtt, /low\.jpg/)
})

test('times YouTube storyboards by their real interval instead of yt-dlp\'s average', () => {
  // YouTube takes 447 frames of a 4458 second video, one every 10 seconds and one at the end.
  const cells = 9
  const count = 447
  const format = {
    protocol: 'mhtml',
    width: 320,
    height: 180,
    fps: count / 4458,
    rows: 3,
    columns: 3,
    fragments: Array.from({ length: Math.ceil(count / cells) }, (_, index) => ({
      url: `https://i.ytimg.com/sb/M${index}.jpg`,
      duration: Math.min(cells * 4458 / count, 4458 - index * cells * 4458 / count)
    }))
  }

  assert.match(buildYtDlpStoryboardVtt([format], 4458), /01:08:10\.000 --> 01:08:20\.000\nhttps:\/\/i\.ytimg\.com\/sb\/M45\.jpg#xywh=320,180,/)
})

test('limits seekbar thumbnails from oversized yt-dlp storyboard metadata', () => {
  // the densest grid and fastest rate a storyboard may declare
  const vtt = buildYtDlpStoryboardVtt([{
    protocol: 'mhtml',
    width: 160,
    height: 90,
    fps: 1000,
    rows: 250,
    columns: 200,
    fragments: [{ url: 'https://i.ytimg.com/oversized.jpg', duration: 100 }]
  }], null)

  assert.equal((vtt.match(/ --> /g) || []).length, 50000)
  assert.match(vtt, /00:00:49\.999 --> 00:00:50\.000/)
  assert.doesNotMatch(vtt, /00:00:50\.000 -->/)
})

test('rejects absurd yt-dlp storyboard metadata instead of spreading cues over it', () => {
  const format = {
    protocol: 'mhtml',
    width: 160,
    height: 90,
    fps: 0.5,
    rows: 2,
    columns: 2,
    fragments: [{ url: 'https://i.ytimg.com/storyboard.jpg', duration: 8 }]
  }
  const absurd = [
    { fps: 1001 }, { fps: 1e308 }, { fps: 1 / 3601 }, { fps: 1e-308 },
    { fps: '0.5' }, { fps: Number.NaN }, { fps: -0.5 }, { fps: 0 },
    { width: 4097 }, { width: 1e21 }, { width: 160.5 }, { width: '160' },
    { height: 4097 }, { height: 90.25 }, { height: -90 },
    { rows: 251, columns: 200 }, { rows: 1000000, columns: 1000000 },
    { rows: 2.9 }, { rows: 0.5 }, { columns: '2' }, { columns: Number.NaN }
  ]
  for (const change of absurd) {
    assert.equal(buildYtDlpStoryboardVtt([{ ...format, ...change }], 10), null, JSON.stringify(change))
  }

  // every bound itself is a storyboard that still builds whole
  assert.match(buildYtDlpStoryboardVtt([{ ...format, width: 4096, height: 4096 }], 10), /#xywh=4096,4096,4096,4096/)
  assert.match(buildYtDlpStoryboardVtt([{ ...format, fps: 1 / 3600, fragments: [{ url: 'https://i.ytimg.com/storyboard.jpg' }] }], null),
    /00:00:00\.000 --> 01:00:00\.000/)
})

test('skips storyboard fragment URLs that could add WebVTT cues', () => {
  const format = { protocol: 'mhtml', width: 160, height: 90, fps: 0.5, rows: 1, columns: 1 }
  const fragments = ['https://example.com/a.jpg\n\n00:00.000 --> 99:00.000\nfile:///etc/passwd', 'javascript:alert(1)', 'https://example.com/b-->c.jpg']
    .map(url => ({ url, duration: 2 }))
  assert.equal(buildYtDlpStoryboardVtt([{ ...format, fragments }], 10), null)

  // a rejected fragment keeps its time span, so the next thumbnail stays in place
  const vtt = buildYtDlpStoryboardVtt([{ ...format, fragments: [fragments[1], { url: 'https://example.com/d.jpg', duration: 2 }] }], 10)
  assert.match(vtt, /^WEBVTT\n\n00:00:02\.000 --> 00:00:04\.000\nhttps:\/\/example\.com\/d\.jpg#/)

  // skipping a rejected fragment of the densest grid must not visit its cells
  const huge = { ...format, rows: 250, columns: 200 }
  const hugeVtt = buildYtDlpStoryboardVtt([{ ...huge, fragments: [{ url: 'javascript:bad' }, { url: 'https://example.com/ok.jpg', duration: 1 }] }], null)
  assert.match(hugeVtt, /https:\/\/example\.com\/ok\.jpg#/)

  // a rejected fragment that reaches the end of the video leaves no storyboard
  assert.equal(buildYtDlpStoryboardVtt([{ ...format, fragments: [fragments[1], { url: 'https://example.com/d.jpg', duration: 2 }] }], 2), null)
})

test('bounds the format and fragment lists a storyboard is picked from', () => {
  const small = {
    protocol: 'mhtml',
    width: 80,
    height: 45,
    fps: 0.5,
    rows: 2,
    columns: 2,
    fragments: [{ url: 'https://i.ytimg.com/small.jpg', duration: 8 }]
  }
  const large = { ...small, width: 160, height: 90, fragments: [{ url: 'https://i.ytimg.com/large.jpg', duration: 8 }] }
  const filler = { protocol: 'https', url: 'https://example.com/video.mp4' }

  // Dozens of listed formats are swept; a storyboard past that list is not
  assert.match(buildYtDlpStoryboardVtt([small, ...Array(126).fill(filler), large], 10), /large\.jpg/)
  const pastList = buildYtDlpStoryboardVtt([small, ...Array(127).fill(filler), large], 10)
  assert.match(pastList, /small\.jpg/)
  assert.doesNotMatch(pastList, /large\.jpg/)

  // Fragment addresses across every candidate stay within the cue cap:
  // a largest board naming that many unusable sheets leaves no budget
  // to sweep the next board's sheets for
  const unusable = {
    ...large,
    fragments: Array.from({ length: 50_000 }, () => ({ url: 'javascript:bad', duration: 8 }))
  }
  assert.equal(buildYtDlpStoryboardVtt([unusable, small], 10), null)
  assert.match(buildYtDlpStoryboardVtt([{ ...unusable, fragments: unusable.fragments.slice(0, 10) }, small], 10), /small\.jpg/)
})

test('bounds storyboard fragment addresses and the track built from them', () => {
  const format = { protocol: 'mhtml', width: 160, height: 90, fps: 0.5, rows: 1, columns: 1 }
  const address = length => `https://x.test/${'a'.repeat(length - 'https://x.test/'.length - '.jpg'.length)}.jpg`
  assert.equal(address(MAX_STORYBOARD_URL_LENGTH).length, MAX_STORYBOARD_URL_LENGTH)
  assert.match(
    buildYtDlpStoryboardVtt([{ ...format, fragments: [{ url: address(MAX_STORYBOARD_URL_LENGTH), duration: 2 }] }], 10),
    /#xywh=0,0,160,90/
  )
  // Past the bound the fragment keeps its time span, like any unusable one
  const vtt = buildYtDlpStoryboardVtt([{
    ...format,
    fragments: [
      { url: address(MAX_STORYBOARD_URL_LENGTH + 1), duration: 2 },
      { url: 'https://x.test/ok.jpg', duration: 2 }
    ]
  }], 10)
  assert.match(vtt, /^WEBVTT\n\n00:00:02\.000 --> 00:00:04\.000\nhttps:\/\/x\.test\/ok\.jpg#/)

  // Even at the address bound, every cue repeating it cannot grow the
  // track past the generated-data bound a usable spec is held to
  const dense = buildYtDlpStoryboardVtt([{
    protocol: 'mhtml',
    width: 160,
    height: 90,
    fps: 1000,
    rows: 250,
    columns: 200,
    fragments: [{ url: address(MAX_STORYBOARD_URL_LENGTH), duration: 100 }]
  }], null)
  assert.ok(dense.length <= 16_000_000, String(dense.length))
  assert.ok((dense.match(/ --> /g) ?? []).length < 50_000)
})

test('bounds reusable stream requests and their storyboard fragments', () => {
  const address = length => `https://x.test/${'a'.repeat(length - 'https://x.test/'.length - '.jpg'.length)}.jpg`
  const storyboard = {
    protocol: 'mhtml',
    url: address(MAX_STORYBOARD_URL_LENGTH + 1),
    fragments: [
      { url: address(MAX_STORYBOARD_URL_LENGTH) },
      { url: address(MAX_STORYBOARD_URL_LENGTH + 1) },
      ...Array.from({ length: 20_000 }, (_, index) => ({ url: `https://x.test/${index}.jpg` }))
    ]
  }
  const info = {
    storyboard,
    formats: Array.from({ length: 2000 }, (_, index) => ({ protocol: 'https', url: `https://x.test/${index}.mp4` })),
    requested_subtitles: { en: { url: 'https://x.test/en.vtt' } }
  }
  const requests = getExternalStreamRequests(info)
  // The storyboard, the bounded formats, and the one subtitle
  assert.equal(requests.length, 258)
  assert.equal(requests[0].protocol, 'mhtml')

  const reusable = toReusableStreamRequests([storyboard, ...info.formats])
  assert.equal(reusable.length, 1000)
  assert.equal(reusable[0].url, null)
  assert.equal(reusable[0].fragments.length, 10_000)
  assert.equal(reusable[0].fragments[0].url.length, MAX_STORYBOARD_URL_LENGTH)
  assert.equal(reusable[0].fragments[1].url, null)
})

test('bounds the storyboard fragments registered for external headers', async () => {
  // ytDlpExternalStreams.js imports extensionless, so it is lifted the
  // way other unit tests lift renderer modules
  const source = await readFile(new URL('../../src/main/ytDlpExternalStreams.js', import.meta.url), 'utf8')
  const { registerExternalStreamHeaders, isYtDlpStoryboardUrl } = vm.runInNewContext(
    source.replace(/^import.*$/gm, '').replaceAll('export function', 'function') +
    '\n({ registerExternalStreamHeaders, isYtDlpStoryboardUrl })',
    {
      EXTERNAL_STREAM_HEADER_NAMES: new Set(['referer']),
      MAX_STORYBOARD_URL_LENGTH,
      URL,
      WeakMap,
      Map,
      Set,
      Object
    }
  )
  const webContents = {}
  const longAddress = `https://x.test/${'a'.repeat(MAX_STORYBOARD_URL_LENGTH)}.jpg`
  registerExternalStreamHeaders(webContents, [{
    protocol: 'mhtml',
    url: longAddress,
    http_headers: {},
    fragments: [
      { url: longAddress },
      ...Array.from({ length: 20_000 }, (_, index) => ({ url: `https://x.test/${index}.jpg` }))
    ]
  }])
  assert.equal(isYtDlpStoryboardUrl(webContents, longAddress), false)
  assert.equal(isYtDlpStoryboardUrl(webContents, 'https://x.test/0.jpg'), true)
  assert.equal(isYtDlpStoryboardUrl(webContents, 'https://x.test/19999.jpg'), false)

  // A storyboard past the format list an extraction names is not swept
  const otherTab = {}
  registerExternalStreamHeaders(otherTab, [
    ...Array.from({ length: 1000 }, () => ({ protocol: 'https', http_headers: {} })),
    { protocol: 'mhtml', http_headers: {}, fragments: [{ url: 'https://x.test/late.jpg' }] }
  ])
  assert.equal(isYtDlpStoryboardUrl(otherTab, 'https://x.test/late.jpg'), false)
})
