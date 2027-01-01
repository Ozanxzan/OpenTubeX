import assert from 'node:assert/strict'
import test from 'node:test'

import bilibili from '../../src/platforms/bilibili.js'
import { findPlatformChannel } from '../../src/platforms/index.js'
import { fakeFetch } from '../helpers/platform-fetch.mjs'

const CHANNEL = { platform: 'bilibili', id: '123456', name: 'Example User', url: 'https://space.bilibili.com/123456', avatar: 'https://i0.hdslb.com/bfs/face/a.jpg@176w_176h_1c.webp' }

/**
 * A BV ID, which uses Base58 without 0, I, O and l.
 * @param {number} index
 */
function bvid(index) {
  return `BV1xx411c${[...String(index).padStart(3, '0')].map(digit => 'ABCDEFGHJK'[Number(digit)]).join('')}`
}

function upload(index, overrides = {}) {
  return {
    goto: 'av',
    param: String(1000 + index),
    bvid: bvid(index),
    title: ` Video ${index} `,
    author: 'Example User',
    cover: `http://i0.hdslb.com/bfs/archive/${index}.jpg`,
    ctime: 1_700_000_000 + index,
    duration: 60 + index,
    play: 10 * index,
    ...overrides
  }
}

function room(overrides = {}) {
  return {
    uid: 123456,
    room_id: 1000,
    live_status: 1,
    live_time: 1_700_000_500,
    title: 'Live now',
    uname: 'Example User',
    face: 'https://i0.hdslb.com/bfs/face/a.jpg',
    cover_from_user: 'https://i0.hdslb.com/bfs/live/cover.jpg?v=1',
    area_v2_name: 'Music',
    ...overrides
  }
}

const ok = data => Response.json({ code: 0, message: 'OK', data })

test('reads mids from channel pages only', () => {
  const { parseChannelUrl } = bilibili
  assert.equal(parseChannelUrl('https://space.bilibili.com/123456'), '123456')
  assert.equal(parseChannelUrl('space.bilibili.com/123456/video?spm_id_from=1'), '123456')
  assert.equal(parseChannelUrl('https://space.bilibili.com/123456/upload/video'), '123456')
  assert.equal(parseChannelUrl('https://m.bilibili.com/space/123456'), '123456')
  assert.equal(parseChannelUrl('https://space.bilibili.com/123456/lists/789?type=season'), null)
  assert.equal(parseChannelUrl('https://space.bilibili.com/123456/other'), null)
  assert.equal(parseChannelUrl('https://space.bilibili.com/0123'), null)
  assert.equal(parseChannelUrl('https://www.bilibili.com/video/BV1xx411c7mD'), null)
  assert.equal(parseChannelUrl('https://m.bilibili.com/video/123456'), null)
  assert.equal(parseChannelUrl('https://space.bilibili.com.example.test/123456'), null)
  assert.deepEqual(findPlatformChannel('https://space.bilibili.com/123456'), { platform: 'bilibili', id: '123456' })
})

test('signs app API requests with the app key, and finds no unknown channels', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_700_000_000_000 })
  const { fetch, requests } = fakeFetch(url => url.searchParams.get('vmid') === '123456'
    ? ok({ card: { mid: '123456', name: 'Example User', face: 'http://i0.hdslb.com/bfs/face/a.jpg', sign: 'About', fans: 42 } })
    : Response.json({ code: -404, message: 'Not found' }))

  assert.deepEqual(await bilibili.getChannel(fetch, '123456'), { ...CHANNEL, description: 'About', followerCount: 42 })
  const { url } = requests[0]
  assert.equal(url.origin + url.pathname, 'https://app.bilibili.com/x/v2/space')
  // The parameters in order, signed with the app's secret, as Bilibili's Android app signs them
  assert.equal(url.search, '?appkey=1d8b6e7d45233436&build=7000000&mobi_app=android&platform=android&ps=20&ts=1700000000&vmid=123456&sign=34a1449d82583465d7403d0bd2ef7873')

  assert.equal(await bilibili.getChannel(fetch, '999'), null)
  assert.equal(await bilibili.getChannel(fetch, '../123456'), null)
  assert.equal(requests.length, 2)
})

test('repeats requests that risk control rejects, and fails them instead of finding nothing', async () => {
  const space = ok({ card: { mid: '123456', name: 'Example User' } })
  const answers = [Response.json({ code: -352, message: 'Risk control' }), new Response('<!DOCTYPE html>', { status: 412 }), space]
  const { fetch, requests } = fakeFetch(() => answers.shift() ?? Response.json({ code: -352, message: 'Risk control' }))
  assert.equal((await bilibili.getChannel(fetch, '123456')).name, 'Example User')
  assert.equal(requests.length, 3)
  await assert.rejects(bilibili.getChannel(fetch, '123456'), /risk control/)
  assert.equal(requests.length, 6)

  // A rejected answer whose body cannot be cancelled is still repeated
  const uncancellable = [
    { status: 412, ok: false, headers: new Headers(), body: { cancel: async () => { throw new Error('cancel unsupported') } } },
    ok({ card: { mid: '123456', name: 'Example User' } })
  ]
  const retry = fakeFetch(() => uncancellable.shift())
  assert.equal((await bilibili.getChannel(retry.fetch, '123456')).name, 'Example User')
  assert.equal(retry.requests.length, 2)
})

test('lists the live stream before the uploads, and continues after the last upload', async () => {
  const { fetch, requests } = fakeFetch((url) => {
    if (url.hostname === 'api.live.bilibili.com') return ok({ 123456: room() })
    if (url.pathname === '/x/v2/space') {
      return ok({
        card: { mid: '123456', name: 'Example User', face: 'https://i0.hdslb.com/bfs/face/a.jpg' },
        archive: {
          count: 30,
          // Paid courses aren't videos that yt-dlp plays
          item: [upload(0), upload(1, { title: 'Paid', goto: 'cheese', bvid: '' }), upload(2, { title: '<em class="keyword">A</em> &amp; B' })]
        }
      })
    }
    return ok({ item: [upload(3)], has_next: false })
  })

  const { channel, page } = await bilibili.getChannelWithPage(fetch, '123456', 'videos')
  const { results, continuation } = await page
  assert.deepEqual(channel, CHANNEL)
  assert.deepEqual(results.map(({ item }) => item.id), ['live1000_1700000500000', bvid(0), bvid(2)])
  assert.deepEqual(results[0].item, {
    platform: 'bilibili',
    id: 'live1000_1700000500000',
    url: 'https://live.bilibili.com/1000',
    title: 'Live now',
    author: 'Example User',
    channelId: '123456',
    authorAvatar: 'https://i0.hdslb.com/bfs/face/a.jpg@176w_176h_1c.webp',
    thumbnail: 'https://i0.hdslb.com/bfs/live/cover.jpg@480w_270h_1c.webp?v=1',
    published: 1_700_000_500_000,
    category: 'Music',
    isLive: true
  })
  assert.deepEqual(results[1].item, {
    platform: 'bilibili',
    id: bvid(0),
    url: `https://www.bilibili.com/video/${bvid(0)}`,
    title: 'Video 0',
    author: 'Example User',
    channelId: '123456',
    authorAvatar: CHANNEL.avatar,
    thumbnail: 'https://i0.hdslb.com/bfs/archive/0.jpg@480w_270h_1c.webp',
    published: 1_700_000_000_000,
    duration: 60,
    viewCount: 0
  })
  assert.equal(results[2].item.title, 'A & B')
  assert.equal(continuation, '1002')

  const next = await bilibili.getChannelPage(fetch, channel, 'videos', continuation)
  assert.equal(requests.at(-1).url.searchParams.get('aid'), '1002')
  assert.deepEqual(next.results.map(({ item }) => item.id), [bvid(3)])
  assert.equal(next.continuation, null)
})

test('lists the uploads when the live rooms fail to load', async () => {
  const { fetch } = fakeFetch(url => url.hostname === 'api.live.bilibili.com'
    ? new Response('', { status: 412 })
    : ok({ item: [upload(0)], has_next: true }))
  assert.deepEqual((await bilibili.getLatestItems(fetch, CHANNEL)).map(item => item.id), [bvid(0)])
})

test('loads the feed of many channels with one request for their live rooms', async () => {
  const other = { ...CHANNEL, id: '654321', name: 'Old name', avatar: undefined }
  const failing = { ...CHANNEL, id: '111' }
  const { fetch, requests } = fakeFetch((url) => {
    if (url.hostname === 'api.live.bilibili.com') {
      return ok({ 123456: room(), 654321: room({ uid: 654321, room_id: 2000, live_status: 0, uname: 'New name' }) })
    }
    const vmid = url.searchParams.get('vmid')
    if (vmid === '111') return new Response('', { status: 412 })
    return ok({ item: [upload(vmid === '123456' ? 0 : 1)], has_next: true })
  })

  const feed = await bilibili.getFeed(fetch, [CHANNEL, other, failing])
  const liveRequests = requests.filter(({ url }) => url.hostname === 'api.live.bilibili.com')
  assert.equal(liveRequests.length, 1)
  assert.deepEqual(liveRequests[0].url.searchParams.getAll('uids[]'), ['123456', '654321', '111'])
  assert.deepEqual(feed.items.map(item => item.id).sort(), [bvid(0), bvid(1), 'live1000_1700000500000'].sort())
  assert.deepEqual([...feed.failed.keys()], ['111'])
  assert.deepEqual(feed.channels.map(channel => [channel.id, channel.name]).sort(), [['123456', 'Example User'], ['654321', 'New name']])
})

test('fails the feed\'s channels whose live rooms didn\'t load, so that they keep their live streams', async () => {
  const { fetch, requests } = fakeFetch(url => url.hostname === 'api.live.bilibili.com'
    ? new Response('', { status: 412 })
    : ok({ item: [upload(0)], has_next: true }))
  const feed = await bilibili.getFeed(fetch, [CHANNEL])
  assert.deepEqual({ ...feed, failed: [...feed.failed.keys()] }, { channels: [], items: [], clips: [], failed: ['123456'] })
  // Answers without a list of rooms fail them too
  const notFound = fakeFetch(url => url.hostname === 'api.live.bilibili.com'
    ? Response.json({ code: -404, message: 'Not found' })
    : ok({ item: [upload(0)], has_next: true }))
  assert.deepEqual([...(await bilibili.getFeed(notFound.fetch, [CHANNEL])).failed.keys()], ['123456'])
  // Their uploads aren't requested either
  assert.ok(requests.every(({ url }) => url.hostname === 'api.live.bilibili.com'))
})

test('searches videos and channels in the app\'s search', async () => {
  const { fetch, requests } = fakeFetch(url => url.pathname === '/x/v2/search/type'
    ? ok({
        pages: 1,
        items: [{ goto: 'author', param: '123456', title: 'Example User', cover: 'https://i0.hdslb.com/bfs/face/a.jpg', sign: 'About', fans: 5 }]
      })
    : ok({
        item: [
          { goto: 'author_new', param: '123456', title: 'Example User' },
          { goto: 'av', param: '1000', share: { video: { bvid: bvid(0) } }, title: 'A <em class="keyword">match</em>', cover: '//i0.hdslb.com/bfs/archive/0.jpg', author: 'Example User', mid: 123456, face: 'https://i0.hdslb.com/bfs/face/a.jpg', ptime: 1_700_000_000, duration: '1:02:03', play: 7 },
          { goto: 'live', param: '1000', title: 'Live room' }
        ]
      }))

  const videos = await bilibili.search(fetch, ' match ', 'videos', null)
  assert.equal(requests[0].url.searchParams.get('keyword'), 'match')
  assert.deepEqual(videos.results.map(({ item }) => [item.id, item.title, item.duration, item.channelId, item.thumbnail]), [
    [bvid(0), 'A match', 3723, '123456', 'https://i0.hdslb.com/bfs/archive/0.jpg@480w_270h_1c.webp']
  ])
  // A short page is the last one, so no empty page is requested after it
  assert.equal(videos.continuation, null)

  const channels = await bilibili.search(fetch, 'example', 'channels', null)
  assert.equal(requests[1].url.searchParams.get('type'), '2')
  assert.deepEqual(channels, { results: [{ kind: 'channel', channel: { ...CHANNEL, description: 'About', followerCount: 5 } }], continuation: null })
})

test('lists a channel\'s collections and series, and pages through a collection', async () => {
  const archives = Array.from({ length: 60 }, (_, index) => ({
    bvid: bvid(index),
    title: `Video ${index}`,
    cover: 'https://i0.hdslb.com/bfs/archive/0.jpg',
    duration: 10,
    pubtime: 1_700_000_000,
    upper: { mid: 123456, name: 'Example User' },
    cnt_info: { play: 1 }
  }))
  const { fetch, requests } = fakeFetch(url => url.pathname === '/x/polymer/web-space/seasons_series_list'
    ? ok({
        items_lists: {
          page: { page_num: 1, page_size: 20, total: 2 },
          seasons_list: [{ meta: { season_id: 11, name: 'Collection', cover: 'https://i0.hdslb.com/bfs/archive/s.jpg', total: 60 } }],
          series_list: [{ meta: { series_id: 22, name: 'Series', total: 3 }, archives: [{ pic: 'http://i0.hdslb.com/bfs/archive/r.jpg' }] }]
        }
      })
    : ok({ info: { title: 'Collection', cover: 'https://i0.hdslb.com/bfs/archive/s.jpg', media_count: 60, upper: { mid: 123456, name: 'Example User' } }, medias: archives }))

  const lists = await bilibili.getChannelPage(fetch, CHANNEL, 'playlists', null)
  assert.deepEqual(lists.results.map(({ playlist }) => [playlist.id, playlist.title, playlist.thumbnail, playlist.itemCount]), [
    ['season:11', 'Collection', 'https://i0.hdslb.com/bfs/archive/s.jpg@480w_270h_1c.webp', 60],
    ['series:22', 'Series', 'https://i0.hdslb.com/bfs/archive/r.jpg@480w_270h_1c.webp', 3]
  ])
  assert.equal(lists.continuation, null)

  const first = await bilibili.getPlaylist(fetch, 'season:11', null)
  assert.equal(requests.at(-1).url.searchParams.get('season_id'), '11')
  assert.equal(first.playlist.title, 'Collection')
  assert.equal(first.playlist.channelId, '123456')
  assert.equal(first.page.continuation, '2')
  const requestCount = requests.length
  const second = await bilibili.getPlaylist(fetch, 'season:11', '2')
  // Later pages reuse the collection that the first page loaded
  assert.equal(requests.length, requestCount)
  assert.equal(second.page.continuation, null)
  assert.deepEqual([...first.page.results, ...second.page.results].map(({ item }) => item.id), archives.map(archive => archive.bvid))
  assert.deepEqual(await bilibili.getPlaylist(fetch, 'other:11', null), { playlist: null, page: { results: [], continuation: null } })
})

test('names the channel of a series, which the series doesn\'t name', async () => {
  const { fetch } = fakeFetch((url) => {
    if (url.pathname === '/x/series/series') {
      return url.searchParams.get('series_id') === '22'
        ? ok({ meta: { series_id: 22, mid: 123456, name: 'Series', total: 21 } })
        : Response.json({ code: 147002, message: 'Gone' })
    }
    if (url.pathname === '/x/web-interface/card') return ok({ card: { name: 'Example User', face: 'https://i0.hdslb.com/bfs/face/a.jpg' } })
    return ok({ page: { num: 1, size: 20, total: 21 }, archives: [{ bvid: bvid(0), title: 'Video', pic: 'https://i0.hdslb.com/bfs/archive/0.jpg', pubdate: 1_700_000_000, duration: 5, stat: { view: 3 } }] })
  })

  const { playlist, page } = await bilibili.getPlaylist(fetch, 'series:22', null)
  assert.deepEqual(playlist, {
    platform: 'bilibili',
    id: 'series:22',
    url: 'https://space.bilibili.com/123456/lists/22?type=series',
    title: 'Series',
    author: 'Example User',
    channelId: '123456',
    authorAvatar: CHANNEL.avatar,
    thumbnail: 'https://i0.hdslb.com/bfs/archive/0.jpg@480w_270h_1c.webp',
    itemCount: 21
  })
  assert.deepEqual(page.results.map(({ item }) => [item.id, item.author, item.viewCount]), [[bvid(0), 'Example User', 3]])
  assert.equal(page.continuation, '2')
  assert.equal((await bilibili.getPlaylist(fetch, 'series:23', null)).playlist, null)
})

test('looks up live rooms of many channels with bounded concurrency', async () => {
  let inFlight = 0
  let maxInFlight = 0
  let liveRequests = 0
  const fetch = async (url) => {
    if (new URL(url).hostname === 'api.live.bilibili.com') {
      liveRequests++
      inFlight++
      maxInFlight = Math.max(maxInFlight, inFlight)
      await new Promise(resolve => setTimeout(resolve, 5))
      inFlight--
      return ok({})
    }
    return ok({ item: [], has_next: false })
  }
  const channels = Array.from({ length: 500 }, (_, index) => ({ ...CHANNEL, id: String(100000 + index) }))
  const feed = await bilibili.getFeed(fetch, channels)
  assert.equal(liveRequests, 10)
  assert.ok(maxInFlight <= 4, `live requests in flight: ${maxInFlight}`)
  assert.deepEqual(feed.failed, new Map())
})

test('stops starting live room batches when the feed is aborted', async () => {
  let liveRequests = 0
  const fetch = (url, init) => {
    if (new URL(url).hostname !== 'api.live.bilibili.com') return Promise.resolve(ok({ item: [], has_next: false }))
    liveRequests++
    // Hangs until the request's signal aborts it, like a real fetch
    return new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true })
    })
  }
  const channels = Array.from({ length: 500 }, (_, index) => ({ ...CHANNEL, id: String(200000 + index) }))
  const controller = new AbortController()
  const feed = bilibili.getFeed(fetch, channels, controller.signal)
  // The first batches are in flight; the rest have not started
  await new Promise(resolve => setTimeout(resolve, 10))
  controller.abort()
  await assert.rejects(feed, { name: 'AbortError' })
  assert.equal(liveRequests, 4)
})

test('caps a channel description at what its page can show', async () => {
  const load = sign => bilibili.getChannel(
    fakeFetch(() => ok({ card: { mid: '123456', name: 'Example User', sign } })).fetch, '123456')
  assert.equal((await load('x'.repeat(2000))).description, 'x'.repeat(2000))
  assert.equal((await load('x'.repeat(100_000))).description, 'x'.repeat(2000))
  for (const sign of ['   ', {}, 42]) assert.equal('description' in await load(sign), false)
  // Channel search carries the same description
  const { fetch } = fakeFetch(() => ok({
    pages: 1,
    items: [{ goto: 'author', param: '123456', title: 'Example User', sign: 'x'.repeat(100_000) }]
  }))
  const found = await bilibili.search(fetch, 'example', 'channels', null)
  assert.equal(found.results[0].channel.description, 'x'.repeat(2000))
})

test('keeps only the page of uploads, search results, playlists and series videos that was asked for', async () => {
  const videoId = index => `BV1${[...String(index).padStart(9, '0')].map(digit => 'ABCDEFGHJK'[Number(digit)]).join('')}`
  const many = Array.from({ length: 5000 }, (_, index) => index)

  // A page of uploads asked for 20, however many the answer names; the next
  // page starts after this page's last upload, not the answer's
  const uploads = fakeFetch(() => ok({
    item: many.map(index => upload(index, { bvid: videoId(index) })),
    has_next: true
  }))
  const uploadPage = await bilibili.getChannelPage(uploads.fetch, CHANNEL, 'videos', '999')
  assert.equal(uploads.requests[0].url.searchParams.get('ps'), '20')
  assert.deepEqual(uploadPage.results.map(({ item }) => item.id), many.slice(0, 20).map(videoId))
  assert.equal(uploadPage.continuation, '1019')

  const search = fakeFetch(url => url.pathname === '/x/v2/search/type'
    ? ok({ pages: 250, items: many.map(index => ({ goto: 'author', param: String(1000 + index), title: `User ${index}` })) })
    : ok({
        item: many.map(index => ({
          goto: 'av',
          share: { video: { bvid: videoId(index) } },
          title: `Video ${index}`,
          author: 'Example User',
          mid: 123456,
          ptime: 1_700_000_000,
          duration: 60,
          play: 1
        }))
      }))
  const videos = await bilibili.search(search.fetch, 'video', 'videos', null)
  assert.deepEqual(videos.results.map(({ item }) => item.id), many.slice(0, 20).map(videoId))
  assert.equal(videos.continuation, '2')
  const channels = await bilibili.search(search.fetch, 'user', 'channels', null)
  assert.deepEqual(channels.results.map(({ channel }) => channel.id), many.slice(0, 20).map(index => String(1000 + index)))
  assert.equal(channels.continuation, '2')

  // Collections and series share the page of 20 that was asked for
  const lists = fakeFetch(() => ok({
    items_lists: {
      page: { page_num: 1, page_size: 20, total: 10000 },
      seasons_list: many.map(index => ({ meta: { season_id: index + 1, name: `Collection ${index}`, total: 1 } })),
      series_list: many.map(index => ({ meta: { series_id: index + 1, name: `Series ${index}`, total: 1 }, archives: [] }))
    }
  }))
  const playlists = await bilibili.getChannelPage(lists.fetch, CHANNEL, 'playlists', null)
  assert.deepEqual(playlists.results.map(({ playlist }) => playlist.id), many.slice(0, 20).map(index => `season:${index + 1}`))
  assert.equal(playlists.continuation, '2')

  const series = fakeFetch((url) => {
    if (url.pathname === '/x/series/series') return ok({ meta: { series_id: 22, mid: 123456, name: 'Series', total: 5000 } })
    if (url.pathname === '/x/web-interface/card') return ok({ card: { name: 'Example User' } })
    return ok({
      page: { num: 1, size: 20, total: 5000 },
      archives: many.map(index => ({ bvid: videoId(index), title: `Video ${index}`, pubdate: 1_700_000_000, duration: 5, stat: { view: 1 } }))
    })
  })
  const seriesPage = await bilibili.getPlaylist(series.fetch, 'series:22', null)
  assert.deepEqual(seriesPage.page.results.map(({ item }) => item.id), many.slice(0, 20).map(videoId))
  assert.equal(seriesPage.page.continuation, '2')
})

test('leaves absurd image addresses out and keeps the unscaled image at the cap', async () => {
  const search = cover => fakeFetch(() => ok({
    item: [{ goto: 'av', share: { video: { bvid: 'BV1xx411c7mD' } }, title: 'Video', author: 'Example User', mid: 123456, ptime: 1_700_000_000, duration: 60, play: 1, cover }]
  })).fetch
  const thumbnail = async cover => (await bilibili.search(search(cover), 'video', 'videos', null)).results[0].item.thumbnail

  assert.equal(await thumbnail(`https://i0.hdslb.com/bfs/archive/${'a'.repeat(100_000)}.jpg`), '')
  // At the cap the size suffix would push the address past it, so the
  // unscaled image it names is kept instead of no image
  const atCap = `https://i0.hdslb.com/bfs/archive/${'a'.repeat(2048 - 'https://i0.hdslb.com/bfs/archive/'.length - '.jpg'.length)}.jpg`
  assert.equal(atCap.length, 2048)
  assert.equal(await thumbnail(atCap), atCap)
  // A suffix landing exactly on the cap is still applied
  const fits = `https://i0.hdslb.com/bfs/archive/${'a'.repeat(2048 - 'https://i0.hdslb.com/bfs/archive/'.length - '.jpg'.length - '@480w_270h_1c.webp'.length)}.jpg`
  assert.equal(await thumbnail(fits), `${fits}@480w_270h_1c.webp`)
})

test('keeps only the first 10000 videos of a collection it caches', async () => {
  // A collection comes whole and stays in a cache of four for its later
  // pages, so an answer naming far more videos than a collection holds
  // must not keep them all
  const videoId = index => `BV1${[...String(index).padStart(9, '0')].map(digit => 'ABCDEFGHJK'[Number(digit)]).join('')}`
  const medias = Array.from({ length: 10_001 }, (_, index) => ({ bvid: videoId(index), title: `Video ${index}` }))
  const { fetch } = fakeFetch(() => ok({
    info: { title: 'Collection', media_count: 10_001, upper: { mid: 123456, name: 'Example User' } },
    medias
  }))

  const first = await bilibili.getPlaylist(fetch, 'season:99', null)
  assert.equal(first.page.results[0].item.id, videoId(0))
  assert.equal(first.page.continuation, '2')
  const last = await bilibili.getPlaylist(fetch, 'season:99', '200')
  assert.equal(last.page.results.length, 50)
  assert.equal(last.page.results.at(-1).item.id, videoId(9999))
  assert.equal(last.page.continuation, null)

  // Entries without a usable video id don't spend the allowance either,
  // so a run of them at the front can't hide every showable video
  const broken = fakeFetch(() => ok({
    info: { title: 'Collection', media_count: 10_001, upper: { mid: 123456, name: 'Example User' } },
    medias: [
      ...Array.from({ length: 10_000 }, () => ({ bvid: 'bad', title: 'Broken' })),
      { bvid: videoId(10_000), title: 'Tail' }
    ]
  }))
  const tail = await bilibili.getPlaylist(broken.fetch, 'season:100', null)
  assert.deepEqual(tail.page.results.map(result => result.item.id), [videoId(10_000)])
  assert.equal(tail.page.continuation, null)
})

test('does not send continuations it did not make', async () => {
  const { fetch, requests } = fakeFetch(() => ok({ item: [upload(1)] }))
  for (const continuation of ['NaN', '2.5', '-1', '0', '1e3', ' 2', '1000000']) {
    assert.deepEqual(await bilibili.search(fetch, 'news', 'videos', continuation),
      { results: [], continuation: null }, continuation)
    assert.deepEqual(await bilibili.getChannelPage(fetch, CHANNEL, 'playlists', continuation),
      { results: [], continuation: null }, continuation)
    assert.deepEqual(await bilibili.getPlaylist(fetch, 'season:99', continuation),
      { playlist: null, page: { results: [], continuation: null } }, continuation)
  }
  // The uploads continuation is the last upload's ID, not any text
  assert.deepEqual(await bilibili.getChannelPage(fetch, CHANNEL, 'videos', 'not-an-id'),
    { results: [], continuation: null })
  assert.equal(requests.length, 0)
})
