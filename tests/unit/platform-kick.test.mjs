import assert from 'node:assert/strict'
import test from 'node:test'

import { findPlatformChannel } from '../../src/platforms/index.js'
import kick, { fetchKickLiveStreams } from '../../src/platforms/kick.js'

const RECORDING = '01234567-89ab-4def-8123-456789abcdef'
const VIDEO = '11234567-89ab-4def-8123-456789abcdef'

function channel(overrides = {}) {
  return {
    id: 1001,
    slug: 'example-user',
    followers_count: '42',
    banner_image: { url: 'https://images.example.test/banner' },
    livestream: null,
    user: { username: 'Example_User', bio: ' About me ', profile_pic: 'https://images.example.test/avatar.webp' },
    ...overrides
  }
}

function video(id, overrides = {}) {
  return {
    id,
    title: ' A broadcast ',
    is_live: false,
    status: 'public',
    start_time: '2026-01-30T12:00:00Z',
    duration: 3600,
    viewer_count: 100,
    thumbnail: { src: 'https://images.example.test/video.jpg' },
    category: { name: 'Chess' },
    ...overrides
  }
}

const STREAM = {
  id: 5001,
  session_title: 'Live now',
  is_live: true,
  start_time: '2026-01-31 12:00:00',
  viewer_count: 7,
  categories: [{ name: 'Chess' }]
}

/**
 * Answers requests by their host and path, and those without an answer like unknown channels.
 * @param {Record<string, unknown>} answers
 */
function fakeFetch(answers) {
  const requests = []
  const fetch = async (url) => {
    const { host, pathname } = new URL(url)
    requests.push(url)
    const answer = answers[host + pathname]
    if (typeof answer === 'function') return answer()
    return answer === undefined ? Response.json({ error: 'Not Found' }, { status: 404 }) : Response.json(answer)
  }
  return { fetch, requests }
}

test('reads the slugs of channel pages only', () => {
  const { parseChannelUrl } = kick
  assert.equal(parseChannelUrl('https://kick.com/Example-User'), 'example-user')
  assert.equal(parseChannelUrl('https://www.kick.com/example-user/videos?sort=date'), 'example-user')
  for (const url of [
    `https://kick.com/example-user/videos/${VIDEO}`,
    'https://kick.com/example-user/clips/clip_01ABC',
    'https://kick.com/example-user?clip=clip_01ABC',
    'https://kick.com/browse',
    'https://kick.com/category/chess',
    'https://kick.com/',
    'https://kick.com/a%2Fb',
    'https://kick.com.example.test/example-user'
  ]) assert.equal(parseChannelUrl(url), null, url)
  assert.deepEqual(findPlatformChannel('https://kick.com/example-user'), { platform: 'kick', id: 'example-user' })
})

test('loads a channel with its live stream first, and leaves out its recording and videos for subscribers', async () => {
  const { fetch } = fakeFetch({
    'kick.com/api/v2/channels/example-user': channel({ livestream: STREAM }),
    'web.kick.com/api/v1/channels/1001/videos': {
      data: [video(RECORDING, { is_live: true }), video(VIDEO), video('21234567-89ab-4def-8123-456789abcdef', { status: 'sub_only' }), video('../x')]
    }
  })
  const { channel: loaded, page } = await kick.getChannelWithPage(fetch, 'example-user', 'videos')
  assert.deepEqual(loaded, {
    platform: 'kick',
    id: 'example-user',
    name: 'Example_User',
    url: 'https://kick.com/example-user',
    avatar: 'https://images.example.test/avatar.webp',
    banner: 'https://images.example.test/banner',
    description: 'About me',
    followerCount: 42
  })
  const items = [
    {
      platform: 'kick',
      id: '5001',
      url: 'https://kick.com/example-user',
      title: 'Live now',
      author: 'Example_User',
      channelId: 'example-user',
      thumbnail: 'https://web.kick.com/api/v1/channels/1001/thumbnail.jpeg?height=720',
      // Kick leaves out that these times are in UTC
      published: Date.UTC(2026, 0, 31, 12),
      viewCount: 7,
      category: 'Chess',
      isLive: true,
      archiveId: RECORDING
    },
    {
      platform: 'kick',
      id: VIDEO,
      url: `https://kick.com/example-user/videos/${VIDEO}`,
      title: 'A broadcast',
      author: 'Example_User',
      channelId: 'example-user',
      thumbnail: 'https://images.example.test/video.jpg',
      published: Date.UTC(2026, 0, 30, 12),
      viewCount: 100,
      category: 'Chess',
      duration: 3600
    }
  ]
  assert.deepEqual(await page, { results: items.map(item => ({ kind: 'item', item })), continuation: null })
  assert.deepEqual(await kick.getLatestItems(fetch, loaded), items)
  assert.equal(await kick.getChannelWithPage(fetch, 'missing', 'videos'), null)
  // So that a renamed channel keeps its items in the feed
  await assert.rejects(kick.getLatestItems(fetch, { ...loaded, id: 'missing' }))
})

test('lists a stream that ended between the requests only as its recording', async () => {
  const { fetch } = fakeFetch({
    'kick.com/api/v2/channels/example-user': channel({ livestream: STREAM }),
    'web.kick.com/api/v1/channels/1001/videos': { data: [video(RECORDING, { start_time: '2026-01-31T12:00:00Z' }), video(VIDEO)] }
  })
  const items = await kick.getLatestItems(fetch, { platform: 'kick', id: 'example-user', name: 'Example_User' })
  assert.deepEqual(items.map(({ id, isLive }) => [id, isLive]), [[RECORDING, undefined], [VIDEO, undefined]])
})

test('continues clips with the number of the channel', async () => {
  const clip = id => ({ id, title: 'A clip', thumbnail_url: 'https://images.example.test/clip.webp', created_at: '2026-01-30T12:00:00Z', duration: 30, views_count: 9 })
  const { fetch, requests } = fakeFetch({
    'kick.com/api/v2/channels/example-user': channel(),
    'web.kick.com/api/v1/channels/1001/clips': () => Response.json({ data: { clips: [clip('clip_01ABC')], cursor: requests.length < 3 ? 'eyJ2IjoxfQ==' : null } })
  })
  const { channel: loaded, page } = await kick.getChannelWithPage(fetch, 'example-user', 'clips')
  const { results, continuation } = await page
  assert.equal(results[0].item.url, 'https://kick.com/example-user/clips/clip_01ABC')
  assert.equal(results[0].item.viewCount, 9)
  const next = await kick.getChannelPage(fetch, loaded, 'clips', continuation)
  assert.equal(next.continuation, null)
  assert.equal(new URL(requests.at(-1)).searchParams.get('cursor'), 'eyJ2IjoxfQ==')
  assert.equal(requests.length, 3)
})

test('finds channels, and does not send searches that Kick rejects', async () => {
  const { fetch, requests } = fakeFetch({
    'kick.com/api/search': {
      channels: [
        { slug: 'example-user', followers_count: 42, user: { username: 'Example_User', profilePic: 'https://images.example.test/avatar.webp' } },
        { slug: 'banned', is_banned: true, user: { username: 'Banned' } }
      ]
    }
  })
  const { results, continuation } = await kick.search(fetch, ' example & user ', 'channels', null)
  assert.deepEqual(results.map(({ kind, channel }) => [kind, channel.id, channel.avatar, channel.followerCount]),
    [['channel', 'example-user', 'https://images.example.test/avatar.webp', 42]])
  assert.equal(continuation, null)
  assert.equal(new URL(requests[0]).searchParams.get('searched_word'), 'example & user')
  assert.deepEqual((await kick.search(fetch, 'ab', 'channels', null)).results, [])
  assert.equal(requests.length, 1)
})

test('stays below the rate limit of Kick in the background, and waits it out once', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.UTC(2030, 0, 1) })
  /** Lets every request that needs no timer finish */
  const settle = async () => { for (let i = 0; i < 200; i++) await new Promise(resolve => setImmediate(resolve)) }
  let limited = false
  let requests = 0
  const fetch = async () => {
    requests++
    return limited ? new Response('', { status: 429 }) : Response.json({ data: null })
  }
  const channels = Array.from({ length: 20 }, (_, index) => ({ id: `user${index}`, name: `User ${index}` }))
  const checking = fetchKickLiveStreams(fetch, channels)
  await settle()
  // Leaves room for the feed, which the desktop app loads in another process
  assert.equal(requests, 12)
  t.mock.timers.tick(10_000)
  await settle()
  assert.equal(requests, 20)
  assert.deepEqual(await checking, { live: [], failed: [] })

  // Another app on the connection used up the limit. The pages the user opens don't wait
  t.mock.timers.tick(10_000)
  limited = true
  await assert.rejects(kick.getChannel(fetch, 'example-user'), /429/)
  // and the background does, until Kick answers again
  requests = 0
  const waiting = fetchKickLiveStreams(fetch, channels.slice(0, 1))
  await settle()
  assert.equal(requests, 0)
  t.mock.timers.tick(60_000)
  await settle()
  assert.equal(requests, 1)
  limited = false
  t.mock.timers.tick(60_000)
  assert.deepEqual(await waiting, { live: [], failed: [] })

  // While Kick keeps rejecting requests, the others fail without waiting
  t.mock.timers.tick(10_000)
  limited = true
  requests = 0
  const failing = assert.rejects(fetchKickLiveStreams(fetch, channels.slice(0, 8)), /429/)
  await settle()
  t.mock.timers.tick(60_000)
  await settle()
  await failing
  assert.ok(requests <= 12, `${requests} requests`)
})

test('caps a channel description at what its page can show', async () => {
  const load = bio => kick.getChannel(fakeFetch({
    'kick.com/api/v2/channels/example-user': channel({ user: { username: 'Example_User', bio } })
  }).fetch, 'example-user')
  assert.equal((await load('x'.repeat(2000))).description, 'x'.repeat(2000))
  assert.equal((await load('x'.repeat(100_000))).description, 'x'.repeat(2000))
  for (const bio of ['   ', {}, 42]) assert.equal('description' in await load(bio), false)
})

test('waits out a rate limit whose answer cannot be cancelled', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.UTC(2031, 0, 1) })
  const settle = async () => { for (let i = 0; i < 200; i++) await new Promise(resolve => setImmediate(resolve)) }
  let requests = 0
  const fetch = async () => ++requests === 1
    ? { status: 429, ok: false, headers: new Headers(), body: { cancel: async () => { throw new Error('cancel unsupported') } } }
    : Response.json({ data: null })
  const waiting = fetchKickLiveStreams(fetch, [{ id: 'user0', name: 'User 0' }])
  await settle()
  assert.equal(requests, 1)
  t.mock.timers.tick(60_000)
  assert.deepEqual(await waiting, { live: [], failed: [] })
  assert.equal(requests, 2)
})

test('keeps only the search results, latest videos and clips Kick sends at once', async () => {
  const many = Array.from({ length: 5000 }, (_, index) => index)

  // Search sends its best 20 channels at once, with no next page, however
  // many the answer names
  const search = fakeFetch({
    'kick.com/api/search': { channels: many.map(index => ({ slug: `user${index}`, user: { username: `User${index}` } })) }
  })
  const found = await kick.search(search.fetch, 'user', 'channels', null)
  assert.deepEqual(found.results.map(({ channel }) => channel.id), many.slice(0, 20).map(index => `user${index}`))
  assert.equal(found.continuation, null)

  // A channel's videos are its latest 30 at once, also with no next page
  const videoId = index => `${String(index).padStart(8, '0')}-89ab-4def-8123-456789abcdef`
  const { fetch } = fakeFetch({
    'kick.com/api/v2/channels/example-user': channel(),
    'web.kick.com/api/v1/channels/1001/videos': { data: many.map(index => video(videoId(index))) }
  })
  const { channel: loaded, page } = await kick.getChannelWithPage(fetch, 'example-user', 'videos')
  const videos = await page
  assert.deepEqual(videos.results.map(({ item }) => item.id), many.slice(0, 30).map(videoId))
  assert.equal(videos.continuation, null)
  // The same list through the channel page, without the feed's rate limit,
  // whose clock the rate limit test above moved to 2031
  const again = await kick.getChannelPage(fetch, loaded, 'videos', null)
  assert.deepEqual(again.results.map(({ item }) => item.id), many.slice(0, 30).map(videoId))

  // Clips come 20 to a page, with a cursor for the next one: a response
  // naming far more must not mount them all, and keeps its cursor
  const clipId = index => `clip_${index}`
  const clipsFetch = fakeFetch({
    'kick.com/api/v2/channels/example-user': channel(),
    'web.kick.com/api/v1/channels/1001/clips': {
      data: {
        clips: many.map(index => ({ id: clipId(index), title: 'A clip', created_at: '2026-01-30T12:00:00Z', duration: 30, views_count: 9 })),
        cursor: 'eyJ2IjoxfQ=='
      }
    }
  })
  const clips = await (await kick.getChannelWithPage(clipsFetch.fetch, 'example-user', 'clips')).page
  assert.deepEqual(clips.results.map(({ item }) => item.id), many.slice(0, 20).map(clipId))
  assert.equal(clips.continuation, '1001:eyJ2IjoxfQ==')
})
