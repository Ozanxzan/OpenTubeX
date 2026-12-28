import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

import {
  checkYatteeServer,
  createYatteeAuthorization,
  fillYatteeShortDates,
  fillYatteeVideoAuthors,
  getYatteeStoryboard,
  getYatteeStreamExpiry,
  getYatteeUpstreamUrl,
  isYatteeServerPlayableOnAndroid,
  normalizeYatteeChannel,
  normalizeYatteeComments,
  normalizeYatteePlaylist,
  normalizeYatteeSearchItem,
  normalizeYatteeVideo,
  resolveYatteeUrl
} from '../../src/renderer/helpers/api/yattee.js'
import { boundEntryTextValue, boundInvidiousEntryText, MAX_POST_TEXT_LENGTH, normalizeEntryCounts, normalizeLengthSeconds } from '../../src/renderer/helpers/api/invidious-feed-parsers.js'
import { normalizeServerUrl } from '../../src/apiBackends.js'
import { boundedMediaUrl, limitMediaList, MAX_CHANNEL_TABS, MAX_LATEST_VIDEOS, MAX_PAGE_ENTRIES, MAX_RELATED_CHANNELS, MAX_THUMBNAILS } from '../../src/mediaLimits.js'
import { isRecord } from '../../src/sharedUtils.js'
import { count } from '../../src/platforms/normalize.js'
import { loadModule } from '../helpers/load-module.mjs'

const server = 'https://yattee.example/server'
const upstream = 'https://rr1---sn-test.googlevideo.com/videoplayback?expire=2000000000&itag=140&dur=30.000&xtags=lang%3Den%3Aacont%3Doriginal'

/**
 * @param {string} base the origin the server derived from the request's Host header
 * @param {number} exp
 */
function relayUrl(base, exp = 1900000000) {
  return `${base}/proxy/relay?${new URLSearchParams({ url: upstream, sig: 'signature', exp: String(exp) })}`
}

test('server URLs are normalized without credentials, queries or trailing slashes', () => {
  assert.equal(normalizeServerUrl(' https://user:secret@yattee.example/path/?a=1#x '), 'https://yattee.example/path')
  assert.equal(normalizeServerUrl('http://192.168.1.5:8085///'), 'http://192.168.1.5:8085')
  // A path, a port and an IPv6 host are a server's address, not noise
  assert.equal(normalizeServerUrl('http://[::1]:8080/sponsorblock/'), 'http://[::1]:8080/sponsorblock')
  assert.equal(normalizeServerUrl('https://user:secret@server.example:8443/api/'), 'https://server.example:8443/api')
  for (const invalid of ['', 'yattee.example', 'ftp://yattee.example', 'not a url']) {
    assert.equal(normalizeServerUrl(invalid), '')
  }
})

test('Android only plays streams from HTTPS servers or the device itself', () => {
  for (const url of ['https://yattee.example', 'http://localhost:8085', 'http://127.0.0.1:8085', 'http://yattee.localhost']) {
    assert.equal(isYatteeServerPlayableOnAndroid(url), true, url)
  }
  for (const url of ['http://192.168.1.5:8085', 'http://yattee.example', '']) {
    assert.equal(isYatteeServerPlayableOnAndroid(url), false, url)
  }
})

test('Basic Auth encodes UTF-8 credentials and is omitted without credentials', () => {
  assert.equal(createYatteeAuthorization('user', 'password'), 'Basic dXNlcjpwYXNzd29yZA==')
  assert.equal(createYatteeAuthorization('jürgen', 'pässwort'), `Basic ${Buffer.from('jürgen:pässwort').toString('base64')}`)
  assert.equal(createYatteeAuthorization('', ''), null)
})

test('media URLs resolve against the configured server and keep their signatures', () => {
  assert.equal(resolveYatteeUrl('//yt3.ggpht.com/avatar=s88', server), 'https://yt3.ggpht.com/avatar=s88')
  assert.equal(resolveYatteeUrl('/api/v1/captions/id/content?lang=en&token=abc', server), `${server}/api/v1/captions/id/content?lang=en&token=abc`)
  // Behind a reverse proxy that doesn't forward the Host header or the path prefix
  assert.equal(resolveYatteeUrl(relayUrl('http://127.0.0.1:8085'), server), relayUrl(server))
  assert.equal(
    resolveYatteeUrl('http://yattee.example/api/v1/thumbnails/id/maxres.jpg?token=abc', server),
    `${server}/api/v1/thumbnails/id/maxres.jpg?token=abc`
  )
  assert.equal(
    resolveYatteeUrl('http://localhost:8085/api/v1/channels/UC123/avatar/176.jpg', server),
    `${server}/api/v1/channels/UC123/avatar/176.jpg`
  )
  for (const unchanged of [relayUrl(server), 'https://i.ytimg.com/vi/id/hqdefault.jpg', upstream, '']) {
    assert.equal(resolveYatteeUrl(unchanged, server), unchanged)
  }
})

test('relay URLs expose the YouTube stream details and the earlier expiry', () => {
  assert.equal(getYatteeUpstreamUrl(relayUrl(server)), upstream)
  assert.equal(getYatteeUpstreamUrl(upstream), upstream)
  assert.deepEqual(getYatteeStreamExpiry(relayUrl(server, 1900000000)), new Date(1900000000 * 1000))
  assert.deepEqual(getYatteeStreamExpiry(relayUrl(server, 2100000000)), new Date(2000000000 * 1000))
  assert.deepEqual(
    getYatteeStreamExpiry('https://manifest.googlevideo.com/api/manifest/hls_variant/expire/1800000000/id/abc/file/index.m3u8'),
    new Date(1800000000 * 1000)
  )
  assert.equal(getYatteeStreamExpiry('https://example.com/video.mp4'), null)
  // A timestamp past the largest Date must not become an Invalid Date,
  // which every expiry comparison reads as "not expired"
  assert.equal(getYatteeStreamExpiry('https://example.com/videoplayback?expire=99999999999999999'), null)
  assert.deepEqual(getYatteeStreamExpiry(relayUrl(server, '99999999999999999')), new Date(2000000000 * 1000))
  // A corrupt query expiry must not hide the usable one in the path
  assert.deepEqual(
    getYatteeStreamExpiry('https://manifest.googlevideo.com/api/manifest/hls_variant/expire/1800000000/id/abc/file/index.m3u8?expire=99999999999999999'),
    new Date(1800000000 * 1000)
  )
})

const video = {
  videoId: 'jNQXAC9IVRw',
  title: 'Me at the zoo',
  author: 'jawed',
  authorId: 'UC4QobU6STFB0P71PMvOGN5A',
  authorThumbnails: [{ url: '//yt3.ggpht.com/avatar=s176', width: 176, height: 176 }],
  description: 'First line\n<b>second</b>',
  descriptionHtml: null,
  lengthSeconds: 19,
  hlsUrl: null,
  dashUrl: null,
  videoThumbnails: [{ quality: 'default', url: 'https://i.ytimg.com/vi/jNQXAC9IVRw/3.jpg' }],
  formatStreams: [
    { itag: '269', type: 'application/vnd.apple.mpegurl', container: 'hls', quality: '144p', url: 'https://manifest.googlevideo.com/api/manifest/hls_variant/expire/1/file/index.m3u8' },
    { itag: '18', type: 'video/mp4; codecs="avc1.42001E, mp4a.40.2"', container: 'mp4', quality: '360p', resolution: '360p', width: 640, height: 360, size: '1234', url: relayUrl('http://127.0.0.1:8085') }
  ],
  adaptiveFormats: [
    { itag: '140', type: 'audio/m4a; codecs="mp4a.40.2"', container: 'm4a', url: relayUrl('http://127.0.0.1:8085') },
    { itag: '137', type: 'video/mp4; codecs="avc1.640028"', container: 'mp4', url: 'https://rr1---sn-test.googlevideo.com/videoplayback?itag=137' }
  ],
  captions: [{ label: 'English', languageCode: 'en', url: 'http://127.0.0.1:8085/api/v1/captions/jNQXAC9IVRw/content?lang=en&token=abc', auto_generated: false }],
  storyboards: [],
  recommendedVideos: [{ videoId: 'other', authorId: '' }],
}

test('proxied videos only keep media that the server relays', () => {
  const normalized = normalizeYatteeVideo(video, server, true)

  assert.deepEqual(normalized.adaptiveFormats.map(format => format.itag), ['140'])
  assert.equal(normalized.adaptiveFormats[0].url, relayUrl(server))
  assert.deepEqual(normalized.formatStreams.map(format => format.itag), ['18'])
  assert.equal(normalized.formatStreams[0].size, '640x360')
  assert.equal(normalized.formatStreams[0].qualityLabel, '360p')
  assert.equal(normalized.hlsUrl, null, 'the unrelayed HLS manifest would connect to YouTube directly')
  assert.deepEqual(normalized.captions, [{
    label: 'English',
    language_code: 'en',
    url: `${server}/api/v1/captions/jNQXAC9IVRw/content?lang=en&token=abc`
  }])
  assert.equal(normalized.authorThumbnails[0].url, 'https://yt3.ggpht.com/avatar=s176')
  assert.equal(normalized.descriptionHtml, 'First line<br>&lt;b&gt;second&lt;/b&gt;')
  assert.equal(normalized.recommendedVideos[0].authorId, null)
  assert.equal(normalized.isListed, true)
})

test('plain-text descriptions are escaped and their links are linked', () => {
  const description = 'Visit https://example.com/a?b=1&c=2\n<b>not bold</b> 00:05'
  const expected = 'Visit <a href="https://example.com/a?b=1&c=2" target="_blank" rel="noopener noreferrer">example.com/a?b=1&amp;c=2</a><br>&lt;b&gt;not bold&lt;/b&gt; 00:05'

  // yt-dlp extractions repeat the plain text as `descriptionHtml`
  assert.equal(normalizeYatteeVideo({ ...video, description, descriptionHtml: description }, server, true).descriptionHtml, expected)
  assert.equal(normalizeYatteeVideo({ ...video, description, descriptionHtml: null }, server, true).descriptionHtml, expected)

  // Servers backed by Invidious return its HTML
  const html = 'Visit <a href="https://example.com/">https://example.com/</a>'
  assert.equal(normalizeYatteeVideo({ ...video, description: 'Visit https://example.com/', descriptionHtml: html }, server, true).descriptionHtml, html)
})

test('direct videos keep YouTube URLs and use the HLS manifest for live streams', () => {
  const normalized = normalizeYatteeVideo({ ...video, liveNow: true }, server, false)

  assert.deepEqual(normalized.adaptiveFormats.map(format => format.itag), ['140', '137'])
  assert.deepEqual(normalized.formatStreams.map(format => format.itag), ['18'])
  assert.equal(normalized.hlsUrl, video.formatStreams[0].url)
})

test('storyboards use the largest sheet up to 90 pixels high', () => {
  const storyboard = getYatteeStoryboard([
    { templateUrl: 'https://i.ytimg.com/sb/id/storyboard3_L0/default.jpg', width: 48, height: 27, count: 100, interval: 0, storyboardWidth: 10, storyboardHeight: 10 },
    { templateUrl: 'https://i.ytimg.com/sb/id/storyboard3_L1/M$M.jpg?sigh=rs$abc', width: 80, height: 45, count: 200, interval: 4938, storyboardWidth: 10, storyboardHeight: 10 },
    { templateUrl: 'https://i.ytimg.com/sb/id/storyboard3_L2/M$M.jpg?sigh=rs$abc', width: 160, height: 90, count: 200, interval: 4938, storyboardWidth: 5, storyboardHeight: 5 },
    { templateUrl: 'https://i.ytimg.com/sb/id/storyboard3_L3/M$M.jpg?sigh=rs$abc', width: 320, height: 180, count: 200, interval: 4938, storyboardWidth: 3, storyboardHeight: 3 }
  ], 988)

  assert.deepEqual(storyboard, {
    template_url: 'https://i.ytimg.com/sb/id/storyboard3_L2/M$M.jpg?sigh=rs$abc',
    thumbnail_width: 160,
    thumbnail_height: 90,
    thumbnail_count: 200,
    // The server's interval is the length divided by the count, not YouTube's
    interval: 5000,
    columns: 5,
    rows: 5
  })
  assert.equal(getYatteeStoryboard([], 988), null)

  // The coarsest level alone is still a storyboard: one default.jpg
  // sheet with no $M placeholder and no interval
  assert.deepEqual(getYatteeStoryboard([
    { templateUrl: 'https://i.ytimg.com/sb/id/storyboard3_L0/default.jpg', width: 48, height: 27, count: 100, interval: 0, storyboardWidth: 10, storyboardHeight: 10 }
  ]), {
    template_url: 'https://i.ytimg.com/sb/id/storyboard3_L0/default.jpg',
    thumbnail_width: 48,
    thumbnail_height: 27,
    thumbnail_count: 100,
    interval: 0,
    columns: 10,
    rows: 10
  })
})

test('storyboards skip sheets with degenerate or excessive dimensions', () => {
  const sheet = { templateUrl: 'https://i.ytimg.com/sb/id/storyboard3_L1/M$M.jpg', width: 80, height: 45, count: 200, interval: 4938, storyboardWidth: 10, storyboardHeight: 10 }
  for (const invalid of [
    { storyboardWidth: 0 },
    { storyboardHeight: -1 },
    { storyboardWidth: 1.5 },
    { width: 0 },
    { height: Number.NaN },
    { count: Infinity },
    { count: 1e9 },
    { storyboardWidth: 1e6, storyboardHeight: 1e6, count: 1 },
    { count: 150_000, storyboardWidth: 1, storyboardHeight: 1 },
    { count: 1, storyboardWidth: 300, storyboardHeight: 300 },
    { width: 4097 },
    { interval: 1e12 },
    { interval: 3_600_001 },
    { interval: 0.5 },
    { interval: -5 },
    { interval: Number.NaN },
    { interval: '4938' },
    { templateUrl: 'https://i.ytimg.com/sb/id/M$M?y=1' },
    // A template without a sheet placeholder cannot serve several sheets
    { templateUrl: 'https://i.ytimg.com/sb/id/default.jpg' },
    { templateUrl: 'https://i.ytimg.com/sb/id/M$M.jpg\nevil' },
    // Every cue repeats the sheet URL
    { templateUrl: `https://i.ytimg.com/sb/${'a'.repeat(20_000)}/M$M.jpg`, count: 50_000 },
  ]) {
    assert.equal(getYatteeStoryboard([{ ...sheet, ...invalid }], 988), null, JSON.stringify(invalid))
  }
})

test('storyboards skip an unusable sheet for the next one and derive a missing interval', () => {
  const sheet = { templateUrl: 'https://i.ytimg.com/sb/id/M$M.jpg', width: 160, height: 90, count: 200, interval: 4938, storyboardWidth: 5, storyboardHeight: 5 }
  const smaller = { ...sheet, width: 80, height: 45, interval: undefined }

  const storyboard = getYatteeStoryboard([{ ...sheet, interval: 1e12 }, smaller])
  assert.equal(storyboard.thumbnail_height, 45)
  assert.equal(storyboard.interval, 0)
  assert.equal(getYatteeStoryboard(null), null)
  assert.equal(getYatteeStoryboard([null, 'sheet']), null)
})

test('storyboard lists and template addresses stay bounded', () => {
  const sheet = { templateUrl: 'https://i.ytimg.com/sb/id/M$M.jpg', width: 160, height: 90, count: 200, interval: 4938, storyboardWidth: 5, storyboardHeight: 5 }
  // Four real levels are far inside the list bound; neither normalizing
  // nor picking sweeps a longer list whole
  assert.equal(normalizeYatteeVideo({ storyboards: Array(20).fill(sheet) }, server, false).storyboards.length, 16)
  assert.equal(getYatteeStoryboard([...Array(16).fill(null), sheet]), null)
  assert.equal(getYatteeStoryboard([...Array(15).fill(null), sheet]).thumbnail_height, 90)

  const template = length => `https://x.test/${'a'.repeat(length - 'https://x.test/'.length - '/M$M.jpg'.length)}/M$M.jpg`
  assert.equal(getYatteeStoryboard([{ ...sheet, templateUrl: template(2048) }]).template_url.length, 2048)
  assert.equal(getYatteeStoryboard([{ ...sheet, templateUrl: template(2049) }]), null)
  assert.equal(normalizeYatteeVideo({ storyboards: [{ ...sheet, templateUrl: template(2049) }] }, server, false)
    .storyboards[0].templateUrl, '')
})

test('channel search results move the handle and subscriber count into place', () => {
  const channel = {
    type: 'channel',
    authorId: 'UCXuqSBlHAE6Xw-yeJA0Tunw',
    author: 'Linus Tech Tips',
    subCount: null,
    subCountText: '@LinusTechTips',
    videoCount: 16900000
  }

  assert.deepEqual(normalizeYatteeSearchItem(channel), {
    ...channel,
    channelHandle: '@LinusTechTips',
    subCount: 16900000,
    videoCount: null
  })
  const videoItem = { type: 'video', videoId: 'id' }
  assert.equal(normalizeYatteeSearchItem(videoItem), videoItem)
})

test('channel avatars and banners point at the configured server', () => {
  const channel = normalizeYatteeChannel({
    authorId: 'UC123',
    author: 'Channel',
    authorThumbnails: [{ url: 'http://127.0.0.1:8085/api/v1/channels/UC123/avatar/176.jpg', width: 176, height: 176 }],
    authorBanners: [{ url: '//yt3.googleusercontent.com/banner', width: 1060, height: 175 }]
  }, 'https://yattee.example')

  assert.equal(channel.authorThumbnails[0].url, 'https://yattee.example/api/v1/channels/UC123/avatar/176.jpg')
  assert.equal(channel.authorBanners[0].url, 'https://yt3.googleusercontent.com/banner')
})

test('comments get publication timestamps and hearts', () => {
  const before = Date.now() / 1000
  const response = normalizeYatteeComments({
    comments: [
      { content: 'a <b>', publishedText: '6 years ago', published: null, isHearted: true },
      { content: 'b', contentHtml: 'b', publishedText: 'unknown', published: 1700000000 },
      // The server repeats the plain text as `contentHtml`
      { content: '1 < 2 <i>x</i>', contentHtml: '1 < 2 <i>x</i>', publishedText: 'unknown', published: 1700000000 },
      { content: 'kept', contentHtml: '<b>kept</b>', publishedText: 'unknown', published: 1700000000 }
    ]
  })

  const [first, second, third, fourth] = response.comments
  assert.ok(first.published < before - 5 * 365 * 24 * 60 * 60)
  assert.deepEqual(first.creatorHeart, {})
  assert.equal(first.contentHtml, 'a &lt;b&gt;')
  assert.equal(second.published, 1700000000)
  assert.equal(second.creatorHeart, undefined)
  assert.equal(third.contentHtml, '1 &lt; 2 &lt;i&gt;x&lt;/i&gt;')
  assert.equal(fourth.contentHtml, '<b>kept</b>')
})

test('connection checks report actionable failures', async () => {
  const respond = (status, body) => ({
    fetch: async (url, options) => {
      assert.equal(url, `${server}/info`)
      assert.equal(options.cache, 'no-store')
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
    }
  })

  assert.deepEqual(await checkYatteeServer('', null), { ok: false, error: 'invalid-url' })
  assert.deepEqual(await checkYatteeServer(server, null, { fetch: async () => { throw new TypeError('Failed to fetch') } }), { ok: false, error: 'unreachable' })

  // A server that drops packets never answers, so the test has to give up on its own
  const silent = (_url, { signal }) => new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(signal.reason)))
  const pending = new Promise(resolve => setTimeout(() => resolve('still testing'), 1000))
  assert.deepEqual(await Promise.race([checkYatteeServer(server, null, { fetch: silent, timeout: 10 }), pending]), { ok: false, error: 'unreachable' })

  // A slow media check is not a CORS problem
  const reachable = async () => Response.json({ name: 'Yattee Server', version: '1.0.9' })
  assert.deepEqual(await checkYatteeServer(server, null, { fetch: reachable, mediaFetch: silent, timeout: 10 }), { ok: false, error: 'unreachable' })
  assert.deepEqual(await checkYatteeServer(server, null, respond(200, { name: 'yattee-server' })), { ok: false, error: 'credentials-required' })
  assert.deepEqual(await checkYatteeServer(server, 'Basic x', respond(401, { detail: 'Invalid credentials' })), { ok: false, error: 'invalid-credentials', status: 401 })
  assert.deepEqual(await checkYatteeServer(server, 'Basic x', respond(429, { detail: 'Too many' })), { ok: false, error: 'rate-limited', status: 429 })
  assert.deepEqual(await checkYatteeServer(server, null, respond(404, '<html></html>')), { ok: false, error: 'not-yattee', status: 404 })
  assert.deepEqual(await checkYatteeServer(server, null, respond(200, { software: { name: 'invidious' } })), { ok: false, error: 'not-yattee' })
  assert.deepEqual(await checkYatteeServer(server, null, respond(502, 'Bad Gateway')), { ok: false, error: 'server-error', status: 502 })
  // An endless /info answer is refused under the same cap as the API answers
  const oversized = { fetch: async () => new Response('{}', { headers: { 'content-length': String(16 * 1024 * 1024 + 1) } }) }
  assert.deepEqual(await checkYatteeServer(server, null, oversized), { ok: false, error: 'not-yattee' })

  let authorization
  const info = async (url, options) => {
    authorization = options.headers?.Authorization
    return Response.json({ name: 'Yattee Server', version: '1.0.9-fa6b55f835003d1d75dd2700960a1ddae03d100c' })
  }
  assert.deepEqual(await checkYatteeServer(server, 'Basic dXNlcjpwYXNzd29yZA==', { fetch: info }), { ok: true, version: '1.0.9' })
  assert.equal(authorization, 'Basic dXNlcjpwYXNzd29yZA==')
  // An absurd version is not shown in Settings
  const absurdVersion = async () => Response.json({ name: 'Yattee Server', version: '9'.repeat(100000) })
  assert.deepEqual(await checkYatteeServer(server, null, { fetch: absurdVersion }), { ok: true, version: null })

  // On mobile, the API goes through native HTTP while the player needs CORS headers
  const mediaRequests = []
  const allowed = async url => { mediaRequests.push(url); return new Response('{"status":"ok"}') }
  assert.deepEqual(await checkYatteeServer(server, null, { fetch: info, mediaFetch: allowed }), { ok: true, version: '1.0.9' })
  assert.deepEqual(mediaRequests, [`${server}/health`])
  const blocked = async () => { throw new TypeError('Failed to fetch') }
  assert.deepEqual(await checkYatteeServer(server, null, { fetch: info, mediaFetch: blocked }), { ok: false, error: 'cors' })
  // In the web app, the API requests need them too
  assert.deepEqual(await checkYatteeServer(server, null, { fetch: blocked, probeFetch: async () => Response.error() }), { ok: false, error: 'cors' })
  assert.deepEqual(await checkYatteeServer(server, null, { fetch: blocked, probeFetch: blocked }), { ok: false, error: 'unreachable' })
  assert.deepEqual(
    await checkYatteeServer('http://192.168.1.5:8085', null, { fetch: info, mediaFetch: allowed, requireHttps: true }),
    { ok: false, error: 'https-required' }
  )
})

test('channel tab videos get the channel name from the channel page or the subscriptions', async () => {
  const tabVideos = () => ({ videos: [{ videoId: 'a', author: '', authorId: '', lengthSeconds: 'x'.repeat(1000) }] })
  const { getInvidiousChannelShorts, invidiousGetChannelInfo } = await loadModule('src/renderer/helpers/api/invidious.js', {
    store: { getters: { getBackendPreference: 'yattee', getSubscribedChannelsById: new Map([['UCsubscribed', { id: 'UCsubscribed', name: 'Subscribed channel' }]]) } },
    getInvidiousChannelTab: async () => tabVideos(),
    invidiousAPICall: async () => ({ authorId: 'UCvisited', author: 'Visited channel' }),
    getCurrentInstanceUrl: () => 'https://yattee.example',
  })

  const shorts = await getInvidiousChannelShorts('UCsubscribed')
  assert.equal(shorts.videos[0].author, 'Subscribed channel')
  // A length in another shape is no length, as in the subscription feed
  assert.equal(shorts.videos[0].lengthSeconds, '')

  await invidiousGetChannelInfo('@visited')
  assert.equal((await getInvidiousChannelShorts('UCvisited')).videos[0].author, 'Visited channel')
})

test('Invidious video information lengths are seconds, not text saved to history whole', () => {
  const source = readFileSync(new URL('../../src/renderer/helpers/api/invidious.js', import.meta.url), 'utf8')
  const from = source.indexOf('function finishVideoInformation(')
  const to = source.indexOf('\n/**', from)
  assert.ok(from >= 0 && to > from, 'Update the extracted range around finishVideoInformation')
  const list = value => Array.isArray(value) ? value : []
  const { finishVideoInformation } = vm.runInNewContext(
    `${source.slice(from, to)}\n;({ finishVideoInformation })`,
    {
      boundInvidiousEntryText,
      boundEntryTextValue,
      MAX_POST_TEXT_LENGTH,
      normalizeLengthSeconds,
      normalizeEntryCounts,
      mediaList: list,
      objectList: list,
      boundEntryThumbnails: () => {},
      MAX_RECOMMENDED_VIDEOS: 1,
      boundedMediaUrl: value => value ?? null,
      limitMediaList: list,
      boundedText: value => value,
      MAX_MEDIA_FORMATS: 1,
      MAX_CAPTION_TRACKS: 1,
      MAX_THUMBNAILS: 1,
      MAX_VIDEO_KEYWORDS: 1,
      MAX_ALLOWED_REGIONS: 1,
      MAX_MUSIC_TRACKS: 1,
      MAX_STORYBOARD_SPECS: 1,
      MAX_STORYBOARD_URL_LENGTH: 1,
      MAX_TITLE_LENGTH: 1,
      MAX_DISPLAY_NAME_LENGTH: 1,
      normalizeInvidiousRecommendedVideos: () => {},
      classifyInvidiousMusicMediaType: () => null,
    }
  )

  assert.equal(finishVideoInformation({ title: 'a', lengthSeconds: 'x'.repeat(1000) }).lengthSeconds, '')
  assert.equal(finishVideoInformation({ title: 'a', lengthSeconds: '61.9' }).lengthSeconds, 61)
  assert.equal('lengthSeconds' in finishVideoInformation({ title: 'a' }), false)
  const counted = finishVideoInformation({ title: 'a', viewCount: 1e100, likeCount: 1.5, subCount: -1 })
  assert.deepEqual([counted.viewCount, counted.likeCount, counted.subCount], [undefined, 1, null])
})

test('Invidious channel counts that are not finite numbers become null', async () => {
  const source = readFileSync(new URL('../../src/renderer/helpers/api/invidious.js', import.meta.url), 'utf8')
  const extract = (start, end) => {
    const from = source.indexOf(start)
    const to = source.indexOf(end, from)
    assert.ok(from >= 0 && to > from, `Update the extracted range around ${start}`)
    return source.slice(from, to).replaceAll('export ', '')
  }
  let response
  const { invidiousGetChannelInfo } = vm.runInNewContext(
    `${extract('function isYatteeBackend()', '\n/**\n * @param {string} feature')}
    ${extract('export async function invidiousGetChannelInfo(', '\n/**\n * @param {string} tab')}
    ;({ invidiousGetChannelInfo })`,
    {
      store: { getters: { getBackendPreference: 'invidious' } },
      invidiousAPICall: async () => response,
      normalizeYatteeChannel,
      boundedMediaUrl,
      limitMediaList,
      MAX_CHANNEL_TABS,
      MAX_LATEST_VIDEOS,
      MAX_PAGE_ENTRIES,
      MAX_RELATED_CHANNELS,
      MAX_THUMBNAILS,
      isRecord,
      boundEntryTextValue,
      boundInvidiousEntryText,
      count,
      MAX_POST_TEXT_LENGTH,
      getCurrentInstanceUrl: () => 'https://invidious.example',
    }
  )

  for (const broken of ['abc', '1234', Infinity, NaN, null, undefined, {}, -1, 1e100]) {
    response = { authorId: 'UCx', totalViews: broken, subCount: broken, joined: broken }
    const channel = await invidiousGetChannelInfo('UCx')
    assert.equal(channel.totalViews, null, String(broken))
    assert.equal(channel.subCount, null, String(broken))
    // 0 is the unknown-joined value the About tab hides; NaN would be saved
    // to the channel index and Infinity would show an empty Joined row.
    assert.equal(channel.joined, 0, String(broken))
  }
  for (const broken of [-1, 0, 8.64e12 + 1]) {
    response = { authorId: 'UCx', joined: broken }
    assert.equal((await invidiousGetChannelInfo('UCx')).joined, 0, String(broken))
  }
  response = { authorId: 'UCx', totalViews: 123456, subCount: 0, joined: 1_700_000_000 }
  const channel = await invidiousGetChannelInfo('UCx')
  assert.equal(channel.totalViews, 123456)
  assert.equal(channel.subCount, 0)
  assert.equal(channel.joined, 1_700_000_000)
})

test('Shorts dates come from earlier refreshes and lookups of new Shorts only', async () => {
  const lookups = []
  const getVideo = async videoId => { lookups.push(videoId); return { published: 1_700_000_000 } }
  const shorts = [{ videoId: 'new' }, { videoId: 'known' }, { videoId: 'undated' }]

  // Without an earlier refresh, every Short would need a lookup that makes the server extract the video
  assert.deepEqual(await fillYatteeShortDates(shorts, undefined, getVideo), shorts)
  assert.deepEqual(lookups, [])

  const cached = [{ videoId: 'known', published: 1_600_000_000_000 }, { videoId: 'undated' }]
  assert.deepEqual(await fillYatteeShortDates(shorts, cached, getVideo), [
    { videoId: 'new', published: 1_700_000_000_000, isPublishedExact: true },
    { videoId: 'known', published: 1_600_000_000_000, isPublishedExact: true },
    { videoId: 'undated' }
  ])
  assert.deepEqual(lookups, ['new'])

  // Failed lookups are retried on the next refresh
  const failing = async () => { throw new Error('offline') }
  const unresolved = { videoId: 'new', isYatteePublicationDateMissing: true }
  assert.deepEqual(await fillYatteeShortDates([{ videoId: 'new' }], cached, failing), [unresolved])
  // Multiplying a missing date would date the Short to 1970
  assert.deepEqual(await fillYatteeShortDates([{ videoId: 'new' }], cached, async () => ({ published: null })), [unresolved])

  lookups.length = 0
  assert.deepEqual(await fillYatteeShortDates([{ videoId: 'new' }], [unresolved], getVideo), [{ videoId: 'new', published: 1_700_000_000_000, isPublishedExact: true }])
  assert.deepEqual(lookups, ['new'])

  // A date past the Date range or before the epoch is no date: it must not
  // be cached as exact, and a poisoned cache entry is looked up again
  for (const broken of [1e15, -1_700_000_000]) {
    assert.deepEqual(
      await fillYatteeShortDates([{ videoId: 'new' }], cached, async () => ({ published: broken })),
      [unresolved],
      String(broken)
    )
  }
  lookups.length = 0
  assert.deepEqual(
    await fillYatteeShortDates([{ videoId: 'new', published: -5 }], [{ videoId: 'new', published: 1e18 }], getVideo),
    [{ videoId: 'new', published: 1_700_000_000_000, isPublishedExact: true }]
  )
  assert.deepEqual(lookups, ['new'])
  assert.deepEqual(await fillYatteeShortDates([{ videoId: 'new', published: 1e18 }], undefined, getVideo), [{ videoId: 'new' }])

  // The flags follow the date: a stripped date is not exact, a filled date
  // is not missing (or the next refresh would look it up all over again),
  // and a cached entry whose date is simply absent stays unlooked-up
  assert.deepEqual(
    await fillYatteeShortDates([{ videoId: 'new', published: 1e18, isPublishedExact: true }], undefined, getVideo),
    [{ videoId: 'new' }]
  )
  assert.deepEqual(
    await fillYatteeShortDates([{ videoId: 'known', isYatteePublicationDateMissing: true }], cached, getVideo),
    [{ videoId: 'known', published: 1_600_000_000_000, isPublishedExact: true }]
  )
  lookups.length = 0
  assert.deepEqual(
    await fillYatteeShortDates([{ videoId: 'new', published: -5 }], [{ videoId: 'new', published: undefined }], getVideo),
    [{ videoId: 'new' }]
  )
  assert.deepEqual(lookups, [])
})

test('responses in another shape normalize instead of crashing', async () => {
  const video = normalizeYatteeVideo({
    description: 42,
    keywords: {},
    authorThumbnails: [null, { url: '/avatar.jpg' }],
    recommendedVideos: [null],
    formatStreams: {},
    adaptiveFormats: [null],
    captions: 'none',
    storyboards: [null]
  }, server, false)
  assert.equal(video.description, '')
  assert.deepEqual(video.keywords, [])
  assert.deepEqual(video.authorThumbnails, [{ url: `${server}/avatar.jpg` }])
  assert.deepEqual(video.recommendedVideos, [])
  assert.deepEqual(video.formatStreams, [])
  assert.deepEqual(video.adaptiveFormats, [])
  assert.deepEqual(video.captions, [])
  assert.deepEqual(video.storyboards, [])
  assert.deepEqual(normalizeYatteeVideo(null, server, false).formatStreams, [])

  const channel = normalizeYatteeChannel({ authorThumbnails: {}, latestVideos: 'none', relatedChannels: [null] }, server)
  assert.deepEqual(channel.authorThumbnails, [])
  assert.deepEqual(channel.latestVideos, [])
  assert.deepEqual(channel.relatedChannels, [])
  assert.deepEqual(normalizeYatteeChannel(null, server).authorThumbnails, [])

  const playlist = normalizeYatteePlaylist({ videos: [null, { videoId: 'a' }], authorThumbnails: {}, viewCount: 1e100 }, server)
  assert.equal(playlist.viewCount, -1)
  assert.equal(normalizeYatteePlaylist({ viewCount: 12.9 }, server).viewCount, 12)
  assert.deepEqual(playlist.videos, [{ index: 0, videoId: 'a' }])
  assert.deepEqual(playlist.authorThumbnails, [])
  assert.deepEqual(normalizeYatteePlaylist(null).videos, [])

  assert.deepEqual(normalizeYatteeComments({ comments: [null, { content: 42, published: 1 }] }).comments.map(comment => comment.contentHtml), [''])
  assert.equal(normalizeYatteeComments(null), null)
  assert.deepEqual(normalizeYatteeSearchItem({ type: 'channel', subCountText: 42 }), { type: 'channel', subCountText: 42 })
  assert.deepEqual(await fillYatteeShortDates([null, { videoId: 'a', published: 1 }], [null], async () => ({})), [{ videoId: 'a', published: 1 }])
})

test('oversized Yattee lists examine only a legitimate page or playlist', async () => {
  const HUGE = 100_000
  const entries = Array.from({ length: HUGE }, (_, index) => ({ videoId: `v${index}`, content: 'x', published: 1 }))

  const video = normalizeYatteeVideo({ keywords: Array.from({ length: HUGE }, () => 'tag') }, server, false)
  assert.equal(video.keywords.length, 100)

  const channel = normalizeYatteeChannel({
    latestVideos: entries,
    relatedChannels: entries,
    tags: Array.from({ length: HUGE }, () => 'tag'),
    allowedRegions: Array.from({ length: HUGE }, () => 'US')
  }, server)
  assert.equal(channel.latestVideos.length, 100)
  assert.equal(channel.relatedChannels.length, 100)
  assert.equal(channel.tags.length, 100)
  assert.equal(channel.allowedRegions.length, 256)

  // A channel's uploads list runs past the 5000 videos a user playlist
  // holds and stays whole; a longer list is examined to the bound
  const uploads = normalizeYatteePlaylist({ videos: entries.slice(0, 6001) }, server)
  assert.equal(uploads.videos.length, 6001)
  assert.equal(uploads.videos.at(-1).index, 6000)
  assert.equal(normalizeYatteePlaylist({ videos: entries }, server).videos.length, 50_000)

  // One playlist video's thumbnails are bounded per entry, and the
  // examined entries are capped, so a dropped first one is not replaced
  const thumbnail = { url: 'https://example.com/t.jpg', width: 120, height: 90 }
  const bigUrl = `https://example.com/${'a'.repeat(8192)}`
  const playlist = normalizeYatteePlaylist({
    videos: [{
      videoId: 'a',
      videoThumbnails: [{ url: bigUrl }, ...Array.from({ length: HUGE }, () => thumbnail)],
      authorThumbnails: Array.from({ length: HUGE }, () => thumbnail)
    }, { videoId: 'b', videoThumbnails: [{ url: '/thumb.jpg' }] }, { videoId: 'c' }]
  }, server)
  assert.equal(playlist.videos[0].videoThumbnails.length, MAX_THUMBNAILS - 1)
  assert.equal(playlist.videos[0].authorThumbnails.length, MAX_THUMBNAILS)
  assert.deepEqual(playlist.videos[1].videoThumbnails, [{ url: `${server}/thumb.jpg` }])
  assert.equal('videoThumbnails' in playlist.videos[2], false)

  // The continuation is left as sent, so the next comment page still loads
  const comments = normalizeYatteeComments({ comments: entries.map(entry => ({ ...entry })), continuation: 'next-page' })
  assert.equal(comments.comments.length, 100)
  assert.equal(comments.continuation, 'next-page')

  assert.equal(fillYatteeVideoAuthors(entries.map(entry => ({ ...entry })), 'UCchannel').length, 100)
  const shorts = await fillYatteeShortDates(entries, entries, async () => ({ published: 1 }))
  assert.equal(shorts.length, 100)
})
