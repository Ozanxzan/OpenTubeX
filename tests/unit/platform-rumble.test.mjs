import assert from 'node:assert/strict'
import test from 'node:test'

import { isBrowserCheckResponse, PlatformBrowserCheckError } from '../../src/platforms/browserCheck.js'
import rumble, { text as rumbleText } from '../../src/platforms/rumble.js'

const CDN = 'https://cdn.rumble.cloud'

/** @param {Record<string, unknown>} overrides */
function listedVideo(overrides) {
  return {
    object_type: 'video',
    url: 'https://rumble.com/v1abc11-example-video.html',
    relative_url: '/v1abc11-example-video.html',
    by: { type: 'channel', url: 'https://rumble.com/c/ExampleChannel', relative_url: '/c/ExampleChannel', name: 'Example Channel' },
    title: 'Example video',
    duration: 486,
    thumb: `${CDN}/video.jpg`,
    upload_date: '2026-11-12T00:30:00+00:00',
    live: false,
    live_datetime: null,
    livestream_status: null,
    watching_now: null,
    views: 2997,
    ...overrides
  }
}

/** @param {unknown[]} items */
function grid(items) {
  return `<rum-videos-grid>\n    <script type="application/json">\n        ${JSON.stringify({ items, analytics: {} })}\n    </script>\n</rum-videos-grid>`
}

// Trimmed from a channel's main page, which lists live streams first
const CHANNEL_PAGE = `<!DOCTYPE html><html><head><title>Example Channel</title>
<link rel=canonical href=https://rumble.com/c/ExampleChannel><link rel=next href="https://rumble.com/c/ExampleChannel?page=2">
<style>.channel-header--backsplash-img{width:100%}</style></head><body>
<h3 class="main-menu-heading"><span class="main-menu-item-label">Featured Channels</span></h3>
<div class="channel-header--container"><div class="channel-header--backsplash"><img class="channel-header--backsplash-img"
  src="${CDN}/banner.jpeg" alt="" width="1430" height="291" aria-hidden="true"
></div><div class="channel-header--content"><div class="channel-header--content-inner"><div class="constrained"><div
  class="channel-header--thumb"><img
    class="channel-header--img"
    src="${CDN}/avatar.jpeg"
    alt="Example Channel"
  ></div><div class="channel-header--title"><div class="flex items-center mb-1"><h1>Example &amp; Friends</h1><svg class="channel-header--verified verification-badge-icon" role=img><title>Verified</title><path d="M0 0"/></svg></div><span class="text-fjord"><span>1.2K Followers</span></span></div><div
  class="flex items-center shrink-0" hx-get="/-htmx/channel/update-action-buttons"><button class="btn-grey btn btn-medium">Join</button></div></div></div></div></div>
<section class="channel-listing__container border-box padded-content constrained">
${grid([
  listedVideo({ url: 'https://rumble.com/v1live1-example-radio.html?e9s=src_v1_ucp_a', title: 'Example radio', duration: 0, upload_date: '2022-08-26T13:09:59+00:00', live: true, livestream_status: 2, watching_now: 40, views: 23494073 }),
  listedVideo({ url: 'https://rumble.com/v1next1-example-premiere.html', title: 'Example premiere', duration: 0, live_datetime: '2099-01-01T18:00:00+00:00', livestream_status: 1, views: 0 }),
  listedVideo({}),
  { object_type: 'ad', url: 'https://ads.example.test/' }
])}
<rum-videos-grid><script type="application/json">{"items":[</script></rum-videos-grid>
${grid([
  listedVideo({ url: 'https://rumble.com/v1past1--example-broadcast.html', title: 'Example broadcast', duration: 7930, upload_date: '2026-11-11T03:39:32+00:00', livestream_status: 0, views: 4932 }),
  listedVideo({ url: 'https://rumble.com/v1repo1-example-repost.html', title: 'Example repost', upload_date: '2026-11-10T10:00:00+00:00', by: { url: 'https://rumble.com/user/OtherUser', name: 'Other User' } }),
  listedVideo({ url: 'https://evil.example.test/v1abc22-example.html', relative_url: null, title: 'Elsewhere' }),
  listedVideo({ url: 'javascript:alert(1)', relative_url: '/v1abc33-relative.html', title: 'Relative', thumb: 'http://cdn.example.test/insecure.jpg' })
])}
<a href="/c/ExampleChannel?page=2&amp;e9s=src_v1_ucp">2</a><a href="/c/ExampleChannel?page=17">17</a>
</section></body></html>`

// Trimmed from a video search page, with unquoted attributes as Rumble sends them
const VIDEO_SEARCH_PAGE = `<html><head><link rel=canonical href="https://rumble.com/search/video?q=example">
<link rel=next href="https://rumble.com/search/video?page=2&q=example"></head><body><ol>
<li class="video-listing-entry"><article class="video-item "><a class="video-item--a" href="/v1srch1-example-video.html?e9s=src_v1_s%2Csrc_v1_s_o&amp;sci=00000000-0000-0000-0000-000000000000" data-event-data=abc><div class="video-item--img-wrapper"><img
  class="video-item--img"
  src="${CDN}/search.jpg"
  alt="Example &amp; video"
></div><span class="video-item--duration" data-value="1:09:51"></span></a><div class="video-item--info"><time class="video-item--meta video-item--time" datetime=2026-11-10T22:34:42-04:00 title="November 10, 2026">1 day ago</time><h3 class=video-item--title>Example &amp; video &#39;one&#39; &#x2014; part &#8470;2 & more</h3><address class=video-item--by><a rel=author class="video-item--by-a video-item--by-a--u2pj5g" href="/user/ExampleUser?e9s=src_v1_cmd"><div class=ellipsis-1>Example User<svg class="video-item--by-verified verification-badge-icon" role=img><title>Verified</title><path d="M0 0"/></svg></div></a></address><footer class="video-item--footer"><div class="video-counters"><div class="video-counters--item video-item--views"><svg class=video-counters--icon><path d="M0 0"/></svg>1.32K</div><div class="video-counters--item video-item--comments"><svg class=video-counters--icon><path d="M0 0"/></svg>1</div></div></footer></div></article></li>
<li class="video-listing-entry"><article class="video-item "><a class="video-item--a" href="/v1srch2-example-live.html?e9s=src_v1_s"><div class="video-item--img-wrapper video-item--img-wrapper--live"><img class="video-item--img" src="${CDN}/live.jpg" alt="Example live"><span class="video-item--watching">21 watching</span></div><span class="video-item--live" data-value="LIVE"></span></a><div class="video-item--info"><time class="video-item--meta video-item--time" datetime=2026-11-11T22:40:50-04:00>9 hours ago</time><h3 class=video-item--title>Example live</h3><address class=video-item--by><a rel=author class="video-item--by-a video-item--by-a--c735965" href="/c/ExampleChannel?e9s=src_v1_cmd"><div class=ellipsis-1>Example Channel</div></a></address><footer class="video-item--footer"><div class="video-counters--item video-item--views"><svg></svg>267</div></footer></div></article></li>
<li class="video-listing-entry"><article class="video-item "><div class="video-item--info"><h3 class=video-item--title>Removed video</h3></div></article></li>
</ol></body></html>`

// Trimmed from a channel search page, which shows avatars as background images,
// some of them on other sites
const CHANNEL_SEARCH_PAGE = `<html><head><style>.user-image--img--id-0 {
\tbackground-image: url(${CDN}/channel-avatar.jpeg);
}
.user-image--img--id-1 {
\tbackground-image: url(https://social.example.test/picture?type=small);
}</style></head><body>
<article class="flex items-center justify-between space-x-4">
  <a href="/c/ExampleChannel?e9s=src_v1_cmd%2Csrc_v1_s&sci=00000000" class="flex-none hover:no-underline">
    <i class='user-image user-image--img user-image--img--id-0 user-image--72 user-image--no-border' data-js=user-image></i></a>
  <a href="/c/ExampleChannel?e9s=src_v1_cmd" class="flex flex-grow flex-col min-w-0 hover:no-underline">
    <h3 class="flex items-center space-x-1 font-semibold text-sm">
      <span class="block truncate">Example O&#39;Channel</span>
      <span><svg class="w-3 h-3 verification-badge-icon" role=img><title>Verified</title><path d="M0 0"/></svg></span>
    </h3>
    <span class="text-sm text-fjord dark:text-bone">
      1,308,083&nbsp;
      Follower\t\t\t\t</span>
    <p class="mt-2 text-sm text-fjord">
      Example description.

Second line</p>
  </a>
  <div class="flex-none"><button>Follow</button></div>
</article>
<article class="flex items-center justify-between space-x-4">
  <a href="/user/example_user.2?e9s=src_v1_cmd" class="flex-none"><i class='user-image user-image--img user-image--img--id-1 user-image--72' data-js=user-image></i></a>
  <a href="/user/example_user.2?e9s=src_v1_cmd" class="flex flex-grow flex-col"><h3 class="flex"><span class="block truncate">example_user.2</span></h3>
    <span class="text-sm">15&nbsp; Follower </span></a>
</article>
<article class="flex items-center justify-between space-x-4">
  <a href="/category/example-news" class="flex-none"><i class='user-image user-image--letter'></i></a>
  <a href="/category/example-news"><h3><span class="block truncate">Example News</span></h3><span>20,330&nbsp; Follower</span></a>
</article>
<a class="leading-none px-2" href="/search/channel?page=2&q=example">2</a>
</body></html>`

function htmlFetch(pages) {
  const requests = []
  const fetcher = async (url, init) => {
    requests.push({ url, init })
    const html = pages[url]
    return html === undefined ? new Response('Not found', { status: 404 }) : new Response(html, { headers: { 'Content-Type': 'text/html' } })
  }
  return { fetcher, requests }
}

test('reads channel IDs from channel addresses only', () => {
  assert.equal(rumble.parseChannelUrl('https://rumble.com/c/ExampleChannel'), 'c/ExampleChannel')
  assert.equal(rumble.parseChannelUrl('https://www.rumble.com/c/ExampleChannel/videos?e9s=src_v1_cmd'), 'c/ExampleChannel')
  assert.equal(rumble.parseChannelUrl('https://rumble.com/c/c-6675109/livestreams'), 'c/c-6675109')
  assert.equal(rumble.parseChannelUrl(' https://rumble.com/user/Example_User.2 '), 'user/Example_User.2')
  assert.equal(rumble.parseChannelUrl('https://rumble.com/v1abc11-example-video.html'), null)
  assert.equal(rumble.parseChannelUrl('https://rumble.com/category/example-news'), null)
  assert.equal(rumble.parseChannelUrl('https://rumble.com/c/'), null)
  assert.equal(rumble.parseChannelUrl('https://rumble.com/c/Example%20Channel'), null)
  assert.equal(rumble.parseChannelUrl('https://rumble.com.example.test/c/ExampleChannel'), null)
  assert.equal(rumble.parseChannelUrl('https://user:pass@rumble.com/c/ExampleChannel'), null)
  assert.equal(rumble.parseChannelUrl('https://rumble.com:8443/c/ExampleChannel'), null)
  assert.equal(rumble.parseChannelUrl('ftp://rumble.com/c/ExampleChannel'), null)
  assert.equal(rumble.parseChannelUrl('not a channel'), null)
})

test('reads the channel header, with the canonical case of its ID', async () => {
  const { fetcher, requests } = htmlFetch({ 'https://rumble.com/c/examplechannel': CHANNEL_PAGE })

  assert.deepEqual(await rumble.getChannel(fetcher, 'c/examplechannel'), {
    platform: 'rumble',
    id: 'c/ExampleChannel',
    name: 'Example & Friends',
    url: 'https://rumble.com/c/ExampleChannel',
    avatar: `${CDN}/avatar.jpeg`,
    banner: `${CDN}/banner.jpeg`,
    followerCount: 1200
  })
  assert.equal(requests[0].init.credentials, 'include')
  assert.ok(requests[0].init.signal instanceof AbortSignal)

  // Channels without a banner or picture, with larger counts
  const plain = '<div class="channel-header--container"><div class="channel-header--content"><div class="channel-header--letter">E</div><h1>Example</h1><span><span>3.4M Followers</span></span></div></div>'
  assert.deepEqual(await rumble.getChannel(htmlFetch({ 'https://rumble.com/user/Example': plain }).fetcher, 'user/Example'), {
    platform: 'rumble', id: 'user/Example', name: 'Example', url: 'https://rumble.com/user/Example', followerCount: 3_400_000
  })

  assert.equal(await rumble.getChannel(fetcher, 'c/Missing'), null)
  assert.equal(await rumble.getChannel(fetcher, '../search'), null)
  assert.equal(requests.length, 2)

  // The channel page also has its first videos
  const { channel, page } = await rumble.getChannelWithPage(fetcher, 'c/examplechannel', 'videos')
  assert.deepEqual(channel, await rumble.getChannel(fetcher, 'c/examplechannel'))
  const { results, continuation } = await page
  assert.equal(continuation, '2')
  assert.deepEqual(results.map(result => [result.item.id, result.item.channelId]).slice(0, 2), [['v1live1', 'c/ExampleChannel'], ['v1next1', 'c/ExampleChannel']])
  assert.equal(results.length, 6)
  assert.equal(await rumble.getChannelWithPage(fetcher, 'c/Missing', 'videos'), null)
  assert.equal(requests.length, 5)
  await assert.rejects(rumble.getChannel(async () => new Response('', { status: 503 }), 'c/ExampleChannel'), /HTTP 503/)
})

test('lists the videos of a channel page, with live streams first in the feed', async () => {
  const lastPage = CHANNEL_PAGE.replace(/<link rel=next[^>]*>/, '').replace(/<a href="\/c\/ExampleChannel\?page=[^>]*>\d+<\/a>/g, '')
  const { fetcher, requests } = htmlFetch({
    'https://rumble.com/c/ExampleChannel': CHANNEL_PAGE,
    'https://rumble.com/c/ExampleChannel?page=2': lastPage
  })
  const channel = { platform: 'rumble', id: 'c/ExampleChannel', name: 'Example Channel', url: 'https://rumble.com/c/ExampleChannel' }

  const page = await rumble.getChannelPage(fetcher, channel, 'videos', null)
  assert.equal(page.continuation, '2')
  const items = page.results.map(result => result.item)
  assert.deepEqual(items.map(item => [item.url, item.title, item.channelId, item.author]), [
    ['https://rumble.com/v1live1-example-radio.html', 'Example radio', 'c/ExampleChannel', 'Example Channel'],
    ['https://rumble.com/v1next1-example-premiere.html', 'Example premiere', 'c/ExampleChannel', 'Example Channel'],
    ['https://rumble.com/v1abc11-example-video.html', 'Example video', 'c/ExampleChannel', 'Example Channel'],
    ['https://rumble.com/v1past1--example-broadcast.html', 'Example broadcast', 'c/ExampleChannel', 'Example Channel'],
    ['https://rumble.com/v1repo1-example-repost.html', 'Example repost', 'user/OtherUser', 'Other User'],
    ['https://rumble.com/v1abc33-relative.html', 'Relative', 'c/ExampleChannel', 'Example Channel']
  ])
  assert.ok(page.results.every(result => result.kind === 'item' && result.item.platform === 'rumble'))
  assert.deepEqual(items[0], {
    platform: 'rumble',
    id: 'v1live1',
    url: 'https://rumble.com/v1live1-example-radio.html',
    title: 'Example radio',
    author: 'Example Channel',
    channelId: 'c/ExampleChannel',
    thumbnail: `${CDN}/video.jpg`,
    published: Date.parse('2022-08-26T13:09:59+00:00'),
    viewCount: 40,
    isLive: true
  })
  assert.equal(items[1].isUpcoming, true)
  assert.equal(items[1].published, Date.parse('2099-01-01T18:00:00+00:00'))
  assert.equal(items[1].duration, undefined)
  assert.equal(items[2].duration, 486)
  assert.equal(items[2].viewCount, 2997)
  assert.equal(items[2].published, Date.parse('2026-11-12T00:30:00+00:00'))
  assert.equal(items[3].isLive, undefined)
  assert.equal(items[5].thumbnail, '')

  const next = await rumble.getChannelPage(fetcher, channel, 'videos', page.continuation)
  assert.equal(next.continuation, null)
  // Pages after the last one are missing
  assert.deepEqual(await rumble.getChannelPage(fetcher, channel, 'videos', '3'), { results: [], continuation: null })
  assert.deepEqual(requests.map(request => request.url), [
    'https://rumble.com/c/ExampleChannel',
    'https://rumble.com/c/ExampleChannel?page=2',
    'https://rumble.com/c/ExampleChannel?page=3'
  ])
  assert.deepEqual(await rumble.getChannelPage(fetcher, channel, 'playlists', null), { results: [], continuation: null })
  assert.deepEqual(await rumble.getChannelPage(fetcher, channel, 'videos', 'invalid'), { results: [], continuation: null })
  assert.equal(requests.length, 3)

  const latest = await rumble.getLatestItems(fetcher, channel)
  assert.deepEqual(latest.map(item => item.id), ['v1live1', 'v1next1', 'v1abc11', 'v1abc33', 'v1past1', 'v1repo1'])

  // A channel without videos has none, in each language Rumble has, but a
  // page without a listing it can read fails, so the feed keeps the channel's
  // earlier items
  const other = htmlFetch({
    'https://rumble.com/c/EmptyChannel': '<main><section class="channel-listing__container border-box">\n\t\t\tKeine Videos gefunden\t\t</section></main>',
    'https://rumble.com/c/LoadingChannel': '<main><section class="channel-listing__container">Loading videos...</section></main>',
    'https://rumble.com/c/ChangedChannel': '<main><section class="channel-listing__container"><div class="videos-grid"><a href="/v1abc11-example.html">Video</a></div></section></main>'
  })
  assert.deepEqual(await rumble.getChannelPage(other.fetcher, { ...channel, id: 'c/EmptyChannel' }, 'videos', null), { results: [], continuation: null })
  for (const id of ['c/ChangedChannel', 'c/LoadingChannel']) {
    await assert.rejects(rumble.getLatestItems(other.fetcher, { ...channel, id }), /no videos it can read/)
  }
})

test('searches videos', async () => {
  const { fetcher, requests } = htmlFetch({ 'https://rumble.com/search/video?q=example+query': VIDEO_SEARCH_PAGE })

  const page = await rumble.search(fetcher, ' example query ', 'videos', null)
  assert.equal(requests[0].init.credentials, 'include')
  assert.equal(page.continuation, '2')
  assert.deepEqual(page.results, [
    {
      kind: 'item',
      item: {
        platform: 'rumble',
        id: 'v1srch1',
        url: 'https://rumble.com/v1srch1-example-video.html',
        title: 'Example & video \'one\' — part №2 & more',
        author: 'Example User',
        channelId: 'user/ExampleUser',
        thumbnail: `${CDN}/search.jpg`,
        published: Date.parse('2026-11-10T22:34:42-04:00'),
        duration: 4191,
        viewCount: 1320
      }
    },
    {
      kind: 'item',
      item: {
        platform: 'rumble',
        id: 'v1srch2',
        url: 'https://rumble.com/v1srch2-example-live.html',
        title: 'Example live',
        author: 'Example Channel',
        channelId: 'c/ExampleChannel',
        thumbnail: `${CDN}/live.jpg`,
        published: Date.parse('2026-11-11T22:40:50-04:00'),
        viewCount: 21,
        isLive: true
      }
    }
  ])

  await rumble.search(fetcher, 'example', 'videos', '2')
  assert.equal(requests[1].url, 'https://rumble.com/search/video?q=example&page=2')
  assert.deepEqual(await rumble.search(fetcher, '  ', 'videos', null), { results: [], continuation: null })
  assert.deepEqual(await rumble.search(fetcher, 'example', 'playlists', null), { results: [], continuation: null })
  assert.equal(requests.length, 2)
})

test('searches channels', async () => {
  const { fetcher } = htmlFetch({ 'https://rumble.com/search/channel?q=example': CHANNEL_SEARCH_PAGE })

  const page = await rumble.search(fetcher, 'example', 'channels', null)
  assert.equal(page.continuation, '2')
  assert.deepEqual(page.results, [
    {
      kind: 'channel',
      channel: {
        platform: 'rumble',
        id: 'c/ExampleChannel',
        name: 'Example O\'Channel',
        url: 'https://rumble.com/c/ExampleChannel',
        avatar: `${CDN}/channel-avatar.jpeg`,
        description: 'Example description. Second line',
        followerCount: 1_308_083
      }
    },
    {
      kind: 'channel',
      channel: {
        platform: 'rumble',
        id: 'user/example_user.2',
        name: 'example_user.2',
        url: 'https://rumble.com/user/example_user.2',
        followerCount: 15
      }
    }
  ])
})

test('reads follower counts without rescanning a long run of digits and commas', async () => {
  // A description of nothing but "1," before the count: matching the count
  // with a pattern that retries from every digit of the run rescans the
  // rest of it each time, which froze parsing for minutes at this size
  const counts = ['1,234 Followers', '.5 followers', ',,12 followers', '1 234 followers', '1k2 followers', 'them followers', '1.2K Followers']
  const articles = counts.map((count, index) => `<article><a href="/c/Channel${index}"><h3>Channel ${index}</h3>${index === 0 ? `<p>${'1,'.repeat(50_000)}</p>` : ''}<span>${count}</span></a></article>`)
  const { fetcher } = htmlFetch({ 'https://rumble.com/search/channel?q=example': `<html><body>${articles.join('')}</body></html>` })

  const page = await rumble.search(fetcher, 'example', 'channels', null)
  assert.deepEqual(page.results.map(({ channel }) => channel.followerCount), [1234, 5, 12, 234, 2, undefined, 1200])
})

test('reports when Cloudflare wants a browser to pass its check', async () => {
  const url = 'https://rumble.com/search/video?q=example'
  const fetcher = async () => new Response('Just a moment...', { status: 403, headers: { 'Content-Type': 'text/html', 'cf-mitigated': 'challenge' } })
  await assert.rejects(rumble.search(fetcher, 'example', 'videos', null), (error) => {
    assert.ok(error instanceof PlatformBrowserCheckError)
    assert.equal(error.platform, 'rumble')
    assert.equal(error.url, url)
    return true
  })
})

test('finds challenge pages without their header by the start of the page, and reads no more of other errors', async () => {
  const html = { 'Content-Type': 'text/html' }
  const challenge = `<!DOCTYPE html><html><head><title>Just a moment...</title><script>window._cf_chl_opt = {}</script></head><body>${'x'.repeat(200_000)}</body></html>`
  assert.equal(await isBrowserCheckResponse(new Response(challenge, { status: 403, headers: html })), true)
  let chunks = 0
  const endless = new ReadableStream({ pull: controller => { chunks++; controller.enqueue(new TextEncoder().encode('<p>Server error</p>'.repeat(1000))) } })
  assert.equal(await isBrowserCheckResponse(new Response(endless, { status: 500, headers: html })), false)
  assert.ok(chunks < 10, `read ${chunks} chunks`)
})

test('reads no channel from the bare channel prefixes, and ignores unknown search filters', async () => {
  assert.equal(rumble.parseChannelUrl('https://rumble.com/c'), null)
  assert.equal(rumble.parseChannelUrl('https://rumble.com/user'), null)

  const { fetcher, requests } = htmlFetch({ 'https://rumble.com/search/video?q=example': VIDEO_SEARCH_PAGE })
  await rumble.search(fetcher, 'example', 'videos', null, undefined, { sort: 'constructor', time: '__proto__', duration: 'toString' })
  assert.equal(requests[0].url, 'https://rumble.com/search/video?q=example')
})

test('reads attributes whole, so a title holding attribute text changes nothing', async () => {
  const page = '<article class="video-item"><a href="/v1abc11-example.html">' +
    `<img class="video-item--img" alt="look src=${CDN}/fake.jpg class=video-item--live here" src="${CDN}/real.jpg"></a>` +
    '<h3 class="video-item--title">Example class=video-item--live</h3></article>'
  const { fetcher } = htmlFetch({ 'https://rumble.com/search/video?q=example': page })
  const { results } = await rumble.search(fetcher, 'example', 'videos', null)
  assert.equal(results[0].item.thumbnail, `${CDN}/real.jpg`)
  assert.equal(results[0].item.isLive, undefined)
})

test('reads at most a page of results, however many a page lists', async () => {
  const videos = Array.from({ length: 5000 }, (_, index) =>
    `<article class="video-item"><a href="/v${index}x-example.html"></a></article>`).join('')
  const { fetcher } = htmlFetch({
    'https://rumble.com/search/video?q=example': `${videos}<a href="/search/video?page=2&q=example">2</a>`
  })
  const page = await rumble.search(fetcher, 'example', 'videos', null)
  assert.equal(page.results.length, 100)
  assert.equal(page.results[0].item.id, 'v0x')
  assert.equal(page.results[99].item.id, 'v99x')
  // Capping the results does not lose the next page
  assert.equal(page.continuation, '2')

  // Repeats and removed videos stop being read too, so a page of them
  // cannot keep the parser busy before the first real result
  const repeats = '<article class="video-item"><a href="/v0x-example.html"></a></article>'.repeat(5000) + videos
  const repeated = htmlFetch({ 'https://rumble.com/search/video?q=example': repeats })
  assert.equal((await rumble.search(repeated.fetcher, 'example', 'videos', null)).results.length, 1)

  const channel = { platform: 'rumble', id: 'c/ExampleChannel', name: 'Example Channel', url: 'https://rumble.com/c/ExampleChannel' }
  const listed = Array.from({ length: 5000 }, (_, index) =>
    listedVideo({ url: `https://rumble.com/v${index}x-example.html` }))
  const gridPage = htmlFetch({
    'https://rumble.com/c/ExampleChannel': `${grid(listed)}<a href="/c/ExampleChannel?page=2">2</a>`
  })
  const channelPage = await rumble.getChannelPage(gridPage.fetcher, channel, 'videos', null)
  assert.equal(channelPage.results.length, 100)
  assert.equal(channelPage.results[99].item.id, 'v99x')
  assert.equal(channelPage.continuation, '2')

  // Channel avatars are still found behind style rules for other channels
  const junkRules = Array.from({ length: 5000 }, (_, index) =>
    `.user-image--img--id-junk${index} { background-image: url(${CDN}/junk.jpg) }`).join('')
  const channels = Array.from({ length: 5000 }, (_, index) =>
    `<article><a href="/c/Channel${index}"><i class="user-image--img--id-${index}"></i></a><h3>Channel ${index}</h3></article>`).join('')
  const channelSearch = htmlFetch({
    'https://rumble.com/search/channel?q=example':
      `<style>${junkRules}.user-image--img--id-99 { background-image: url(${CDN}/last.jpg) }</style>${channels}`
  })
  const found = await rumble.search(channelSearch.fetcher, 'example', 'channels', null)
  assert.equal(found.results.length, 100)
  assert.equal(found.results[99].channel.id, 'c/Channel99')
  assert.equal(found.results[99].channel.avatar, `${CDN}/last.jpg`)

  // A later avatar rule for the same channel wins, even when the first
  // rule points at a site the app shouldn't contact
  const overridden = htmlFetch({
    'https://rumble.com/search/channel?q=example':
      '<style>.user-image--img--id-0 { background-image: url(https://social.example.test/picture.jpg) }' +
      `.user-image--img--id-0 { background-image: url(${CDN}/real.jpg) }</style>` +
      '<article><a href="/c/ExampleChannel"><i class="user-image--img--id-0"></i></a><h3>Example</h3></article>'
  })
  const [only] = (await rumble.search(overridden.fetcher, 'example', 'channels', null)).results
  assert.equal(only.channel.avatar, `${CDN}/real.jpg`)
})

test('caps a channel description at what its page can show', async () => {
  const load = async description => {
    const page = `<article><a href="/c/ExampleChannel">x</a><h3>Example</h3><p>${description}</p></article>`
    const { fetcher } = htmlFetch({ 'https://rumble.com/search/channel?q=example': page })
    return (await rumble.search(fetcher, 'example', 'channels', null)).results[0].channel
  }
  assert.equal((await load('x'.repeat(2000))).description, 'x'.repeat(2000))
  assert.equal((await load('x'.repeat(100_000))).description, 'x'.repeat(2000))
  assert.equal('description' in await load('   '), false)
})

test('reads fragment text without svg, script or style blocks', () => {
  const cases = [
    // Paired blocks, including an icon title and attributes holding `>`
    ['Example <svg><title>Verified</title></svg>Channel', 'Example Channel'],
    ['a<script>alert(1)</script>b<style>.x {}</style>c', 'abc'],
    ['<script data-x=">">alert</script>keep', 'keep'],
    ['<svg data-x=">"><title>Verified</title></svg>Name', 'Name'],
    // Letter case doesn't matter, and a closing tag only closes its own name
    ['<ScRiPt>alert</sCrIpT>keep', 'keep'],
    ['<style>shown</script>hidden</style>keep', 'keep'],
    ['<script>shown</style>more', 'shown more'],
    // Nested blocks: the leftmost opening tag claims the earliest closing
    // tag of its name, whatever is nested or crossed inside
    ['<script><script>inner</script>after</script>keep', 'after keep'],
    ['<script>a<style>b</style>c</script>keep', 'keep'],
    ['<style><script></style>after</script>keep', 'after keep'],
    // Unclosed blocks and closing tags without an opening tag stay as tags,
    // and a closed block inside an unclosed one still goes
    ['before<script>alert', 'before alert'],
    ['before</script>after', 'before after'],
    ['<script>before<style>hidden</style>after', 'beforeafter'],
    // What counts as an opening or closing tag
    ['<scriptx>shown</script>keep', 'shown keep'],
    ['<script->hidden</script>keep', 'keep'],
    ['<script/>hidden</script>keep', 'keep'],
    ['<script>hidden</script \t>keep', 'keep'],
    ['<script>hidden</script/>keep', 'hidden keep'],
    // Removing a block can join the parts of another block, opening or
    // closing, and the joined text decides whether a kept `<name` counts
    ['<scr<script>hidden</script>ipt>alert</script>keep', 'keep'],
    ['<script>alert</scr<style>hidden</style>ipt>keep', 'keep'],
    ['<script<style>hidden</style>x>shown</scr<style>hidden</style>ipt>keep', 'shown keep'],
    // A lone `<` without a `>` is text
    ['a < b', 'a < b'],
    ['a <b c', 'a <b c']
  ]
  for (const [fragment, expected] of cases) {
    assert.equal(rumbleText(fragment), expected, fragment)
  }

  // Joining many levels deep still removes every level
  let deep = '<script>hidden</script>'
  for (let level = 0; level < 10; level++) deep = `<scr${deep}ipt>alert</script>`
  assert.equal(rumbleText(`${deep}keep`), 'keep')

  // A block inside an outer block stays claimed by the outer one even when
  // joining takes several rounds to form both: removing the inner style
  // first would join `x` onto `<script` and lose the outer block
  for (const levels of [3, 4, 10]) {
    let delayed = '<style>hidden</style>'
    for (let level = 0; level < levels; level++) delayed = `<sty${delayed}le>hidden</style>`
    assert.equal(rumbleText(`<script<sty${delayed}le></style>x>shown</scr${delayed}ipt>keep`), 'keep')
  }
})

test('reads large fragments of unclosed blocks without rescanning', () => {
  // Each fragment made the old block pattern rescan the rest of the
  // fragment for every opening tag, taking seconds at these sizes
  const fragments = [
    '<script>abcdefghij'.repeat(60_000) + 'keep',
    '<script>abcdefghij</style>'.repeat(40_000) + 'keep',
    '<script abcdefghij'.repeat(60_000)
  ]
  let deep = '<script>hidden</script>'
  for (let level = 0; level < 10_000; level++) deep = `<scr${deep}ipt>alert</script>`
  fragments.push(`${deep}keep`)
  // The same joining delayed by another block's name, whose closing tag
  // only forms once the inner blocks are gone
  let delayed = '<style>hidden</style>'
  for (let level = 0; level < 10_000; level++) delayed = `<sty${delayed}le>hidden</style>`
  fragments.push(`<script<sty${delayed}le></style>x>shown</scr${delayed}ipt>keep`)

  const results = fragments.map(fragment => rumbleText(fragment))
  assert.ok(results[0].endsWith('keep'))
  assert.ok(results[1].endsWith('keep'))
  assert.ok(results[2].startsWith('<script abcdefghij'))
  assert.equal(results[3], 'keep')
  assert.equal(results[4], 'keep')
})

test('reads pages with many unclosed tags without rescanning', async () => {
  // Each page made a tag pattern rescan the rest of the page for every
  // opening tag, taking seconds at these sizes
  const unclosed = '<a '.repeat(60_000)
  const search = async (page, type) => {
    const { fetcher } = htmlFetch({ [`https://rumble.com/search/${type === 'videos' ? 'video' : 'channel'}?q=example`]: page })
    return rumble.search(fetcher, 'example', type, null)
  }
  assert.deepEqual(await search(`<article class="video-item">${unclosed}</article>`, 'videos'),
    { results: [], continuation: null })
  assert.deepEqual(await search(unclosed, 'channels'), { results: [], continuation: null })
  assert.deepEqual(await search('<article class="video-item">'.repeat(60_000), 'videos'),
    { results: [], continuation: null })

  // A link after unclosed starts is still read, as part of the first tag
  const linked = await search(
    `<article class="video-item">${unclosed}<a href="/v1abc11-example.html">` +
    '<h3 class="video-item--title">Example</h3></article>', 'videos')
  assert.equal(linked.results[0].item.id, 'v1abc11')
  assert.equal(linked.results[0].item.title, 'Example')

  const channel = { platform: 'rumble', id: 'c/ExampleChannel', name: 'Example Channel', url: 'https://rumble.com/c/ExampleChannel' }
  for (const page of ['<rum-videos-grid '.repeat(60_000), '<rum-videos-grid><script>'.repeat(20_000)]) {
    const { fetcher } = htmlFetch({ 'https://rumble.com/c/ExampleChannel': page })
    await assert.rejects(rumble.getChannelPage(fetcher, channel, 'videos', null), /no videos it can read/)
  }
  const { fetcher } = htmlFetch({ 'https://rumble.com/c/ExampleChannel': '<link <div <h1 '.repeat(20_000) })
  assert.equal((await rumble.getChannel(fetcher, 'c/ExampleChannel')).name, 'ExampleChannel')
})

test('does not read a Kelvin sign as the k of a link tag', async () => {
  // Lowercasing a tag name whole turns U+212A into k, but the pattern this
  // replaced folded ASCII only, so this is not a canonical link
  const page = '<lin\u212a rel=canonical href=https://rumble.com/c/EXAMPLECHANNEL>'
  const { fetcher } = htmlFetch({ 'https://rumble.com/c/ExampleChannel': page })
  assert.equal((await rumble.getChannel(fetcher, 'c/ExampleChannel')).id, 'c/ExampleChannel')
})
