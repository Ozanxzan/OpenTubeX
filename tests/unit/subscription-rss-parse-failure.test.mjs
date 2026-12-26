import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

import { parseSubscriptionRss } from '../../src/renderer/helpers/api/feed-rss.js'

const subscriptions = await readFile(new URL('../../src/renderer/helpers/subscriptions.js', import.meta.url), 'utf8')

function loadParser(env) {
  const context = vm.createContext({
    process: { env },
    window: { ftElectron: { subscriptionAutoRefresh: { processFeed: async () => { throw new Error('native parser unavailable') } } } },
    parseSubscriptionRss,
    enrichSubscriptionRssEntries: async entries => entries,
  })
  const start = subscriptions.indexOf('export async function parseYouTubeRSSFeed(')
  const end = subscriptions.indexOf('\n/**', start)
  vm.runInContext(subscriptions.slice(start, end).replace('export ', ''), context)
  return context.parseYouTubeRSSFeed
}

const feed = '<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015"><author><name>Channel</name></author>' +
  '<entry><yt:videoId>video</yt:videoId><title>Video</title><published>2026-10-09T10:00:00Z</published></entry></feed>'

for (const env of [{ IS_ELECTRON: true }, {}]) {
  test(`a successful 200 body that is not a feed is reported as a failure (${JSON.stringify(env)})`, async () => {
    const parseYouTubeRSSFeed = loadParser(env)
    assert.equal((await parseYouTubeRSSFeed(feed, 'UCtest')).videos.length, 1)

    // An interstitial, consent or challenge page must not look like a channel
    // without videos, or the refresh would overwrite the cached feed with nothing.
    await assert.rejects(parseYouTubeRSSFeed('<!DOCTYPE html><html><body>Please verify</body></html>', 'UCtest'))
    await assert.rejects(parseYouTubeRSSFeed('', 'UCtest'))
  })
}

test('one entry with a broken publication date does not fail the whole channel feed', () => {
  const entry = (videoId, published) => `<entry><yt:videoId>${videoId}</yt:videoId><title>${videoId}</title>` +
    (published === null ? '' : `<published>${published}</published>`) + '</entry>'
  const mixed = '<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015"><author><name>Channel</name></author>' +
    entry('good', '2026-10-09T10:00:00Z') +
    entry('garbage', 'not a date') +
    // Date.parse rolls both of these into 3 March
    entry('impossible', '2026-02-31T10:00:00Z') +
    entry('impossible-named', '31 Feb 2026 10:00:00 GMT') +
    entry('undated', null) +
    // A pretty-printed feed pads the date with white space
    entry('padded', '\n  2026-10-08T10:00:00Z\n') +
    entry('leap', '2024-02-29T10:00:00Z') + '</feed>'
  assert.deepEqual(
    parseSubscriptionRss(mixed, 'UCtest').videos.map(video => [video.videoId, video.published]),
    [['good', Date.parse('2026-10-09T10:00:00Z')], ['padded', Date.parse('2026-10-08T10:00:00Z')], ['leap', Date.parse('2024-02-29T10:00:00Z')]]
  )

  // A feed whose entries are all broken must not look like an empty channel,
  // or the refresh would overwrite the cached feed with nothing.
  const allBroken = '<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015"><author><name>Channel</name></author>' +
    entry('garbage', 'not a date') + entry('impossible', '2026-02-31T10:00:00Z') + '</feed>'
  assert.throws(() => parseSubscriptionRss(allBroken, 'UCtest'), /Invalid subscription RSS feed/)
})

test('negative RSS view counts are unknown, not a count', () => {
  const withViews = '<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">' +
    '<author><name>Channel</name></author><entry><yt:videoId>video</yt:videoId><title>Video</title>' +
    '<published>2026-10-09T10:00:00Z</published><media:group><media:community>' +
    '<media:statistics views="-5"/></media:community></media:group></entry></feed>'
  assert.equal(parseSubscriptionRss(withViews, 'UCtest').videos[0].viewCount, null)
})

test('an oversized subscription feed is capped to the entries a channel feed carries', () => {
  // YouTube's channel feed lists the latest uploads, about fifteen; an
  // instance answering with tens of thousands would otherwise be cached
  // whole and swept entry by entry, premiere lookups included.
  const entry = i => `<entry><yt:videoId>video${i}</yt:videoId><title>Video ${i}</title>` +
    '<published>2026-10-09T10:00:00Z</published></entry>'
  const feed = '<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015"><author><name>Channel</name></author>' +
    Array.from({ length: 500 }, (_, i) => entry(i)).join('') + '</feed>'
  const { videos } = parseSubscriptionRss(feed, 'UCtest')
  assert.equal(videos.length, 100)
  assert.equal(videos.at(-1).videoId, 'video99')
})

test('absurd RSS titles, channel names, and video IDs do not reach the feed cache whole', () => {
  const feed = '<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015">' +
    `<author><name>${'n'.repeat(5000)}</name></author>` +
    `<entry><yt:videoId>${'v'.repeat(5000)}</yt:videoId><title>Skipped</title>` +
    '<published>2026-10-09T10:00:00Z</published></entry>' +
    `<entry><yt:videoId>video</yt:videoId><title>${'t'.repeat(5000)}</title>` +
    '<published>2026-10-09T10:00:00Z</published></entry></feed>'
  const { name, videos } = parseSubscriptionRss(feed, 'UCtest')
  assert.equal(name.length, 200)
  assert.deepEqual(videos.map(video => [video.videoId, video.title.length, video.author.length]), [['video', 500, 200]])
})
