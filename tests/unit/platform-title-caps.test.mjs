import assert from 'node:assert/strict'
import test from 'node:test'

import bilibili from '../../src/platforms/bilibili.js'
import dailymotion from '../../src/platforms/dailymotion.js'
import kick from '../../src/platforms/kick.js'
import mediaccc from '../../src/platforms/mediaccc.js'
import odysee from '../../src/platforms/odysee.js'
import peertube from '../../src/platforms/peertube.js'
import rumble from '../../src/platforms/rumble.js'
import soundcloud, { resetSoundCloudClientId } from '../../src/platforms/soundcloud.js'
import { fetchTwitchStreamInfo, parseTwitchClip, parseTwitchUser, parseTwitchVideo } from '../../src/twitchFollows.js'
import { fakeFetch } from '../helpers/platform-fetch.mjs'

// Titles render in cards and headers and names beside them, so an absurd
// one within the response limit is cut at the parser, like channel
// descriptions and display names already are. A title at the cap and a
// name at its cap are real lengths and stay whole; non-strings fall back
// as they did before.
const HUGE = 'x'.repeat(100_000)
const TITLE = 'x'.repeat(500)
const NAME = 'x'.repeat(200)

test('bilibili caps video, live, playlist and channel titles and names', async () => {
  const ok = data => Response.json({ code: 0, data })
  const video = (bvid, title, author) => ({
    goto: 'av', share: { video: { bvid } }, title, author, mid: 123456, ptime: 1_700_000_000, duration: 60, play: 1
  })
  const { fetch } = fakeFetch(url => {
    if (url.pathname === '/x/v2/search') {
      return ok({ item: [video('BV1xx411c7mD', HUGE, HUGE), video('BV1xx411c7mE', TITLE, NAME), video('BV1xx411c7mF', {}, 42)] })
    }
    if (url.pathname === '/x/v2/search/type') {
      return ok({ pages: 1, items: [{ goto: 'author', param: '123456', title: HUGE }] })
    }
    if (url.pathname === '/x/polymer/web-space/seasons_series_list') {
      return ok({
        items_lists: {
          page: { total: 3 },
          seasons_list: [
            { meta: { season_id: 11, title: HUGE, total: 1 } },
            { meta: { season_id: 12, title: TITLE, total: 1 } },
            { meta: { season_id: 13, title: {}, name: 'Series', total: 1 } }
          ],
          series_list: []
        }
      })
    }
    if (url.pathname === '/x/space/fav/season/list') {
      return ok({
        info: { title: HUGE, media_count: 1, upper: { mid: 123456, name: HUGE } },
        medias: [{ bvid: 'BV1xx411c7mD', title: HUGE, pubtime: 1_700_000_000, upper: { mid: 123456, name: HUGE } }]
      })
    }
    return ok({ card: { mid: '123456', name: HUGE } })
  })
  const channel = { platform: 'bilibili', id: '123456', name: 'Example User', url: 'https://space.bilibili.com/123456' }

  const videos = await bilibili.search(fetch, 'match', 'videos', null)
  assert.deepEqual(videos.results.map(({ item }) => [item.title, item.author]),
    [[TITLE, NAME], [TITLE, NAME], ['', '']])
  const channels = await bilibili.search(fetch, 'example', 'channels', null)
  assert.equal(channels.results[0].channel.name, NAME)
  assert.equal((await bilibili.getChannel(fetch, '123456')).name, NAME)
  const lists = await bilibili.getChannelPage(fetch, channel, 'playlists', null)
  assert.deepEqual(lists.results.map(({ playlist }) => playlist.title), [TITLE, TITLE, 'Series'])
  const season = await bilibili.getPlaylist(fetch, 'season:11', null)
  assert.deepEqual([season.playlist.title, season.playlist.author], [TITLE, NAME])
  assert.deepEqual(season.page.results.map(({ item }) => [item.title, item.author]), [[TITLE, NAME]])
})

test('dailymotion caps video and playlist titles and channel names', async () => {
  const user = screenname => ({ id: 'xuser1', username: 'example-user', screenname, status: 'active' })
  const video = (id, title, screenname) => ({
    id,
    title,
    owner: 'xuser1',
    'owner.screenname': screenname,
    'owner.username': HUGE,
    created_time: 1_700_000_000,
    duration: 60,
    mode: 'vod',
    published: true
  })
  const { fetch } = fakeFetch(url => {
    if (url.pathname === '/videos') {
      return Response.json({ list: [video('xvideo1', HUGE, HUGE), video('xvideo2', TITLE, NAME), video('xvideo3', {}, {})], has_more: false })
    }
    if (url.pathname === '/playlist/xlist1') {
      return Response.json({ id: 'xlist1', name: HUGE, owner: 'xuser1', 'owner.screenname': HUGE, videos_total: 0 })
    }
    if (url.pathname === '/playlist/xlist1/videos') return Response.json({ list: [], has_more: false })
    return Response.json(user(HUGE))
  })

  assert.equal((await dailymotion.getChannel(fetch, 'example-user')).name, NAME)
  const videos = await dailymotion.search(fetch, 'news', 'videos', null)
  // A non-string screenname falls back to the username, itself capped
  assert.deepEqual(videos.results.map(({ item }) => [item.title, item.author]),
    [[TITLE, NAME], [TITLE, NAME], [NAME, NAME]])
  const { playlist } = await dailymotion.getPlaylist(fetch, 'xlist1', null)
  assert.deepEqual([playlist.title, playlist.author], [TITLE, NAME])
})

test('kick caps stream, video and clip titles, channel names and categories', async () => {
  const answers = {
    'kick.com/api/v2/channels/example-user': {
      id: 1001,
      slug: 'example-user',
      user: { username: HUGE },
      livestream: { id: 5001, session_title: HUGE, is_live: true, start_time: '2026-01-31 12:00:00', categories: [{ name: HUGE }] }
    },
    'web.kick.com/api/v1/channels/1001/videos': {
      data: [
        { id: '11234567-89ab-4def-8123-456789abcdef', title: TITLE, status: 'public', start_time: '2026-01-30T12:00:00Z', category: { name: NAME } },
        { id: '21234567-89ab-4def-8123-456789abcdef', title: {}, status: 'public', start_time: '2026-01-30T12:00:00Z', category: { name: 42 } }
      ]
    },
    'web.kick.com/api/v1/channels/1001/clips': {
      data: { clips: [{ id: 'clip_01ABC', title: HUGE, created_at: '2026-01-30T12:00:00Z', category: { name: HUGE } }], cursor: null }
    }
  }
  const fetch = async url => {
    const { host, pathname } = new URL(url)
    return Response.json(answers[host + pathname])
  }

  const { channel, page } = await kick.getChannelWithPage(fetch, 'example-user', 'videos')
  assert.equal(channel.name, NAME)
  const items = (await page).results.map(({ item }) => item)
  assert.deepEqual(items.map(item => [item.title, item.author, item.category]),
    [[TITLE, NAME, NAME], [TITLE, NAME, NAME], [NAME, NAME, undefined]])
  const clips = await kick.getChannelPage(fetch, channel, 'clips', null)
  assert.deepEqual(clips.results.map(({ item }) => [item.title, item.category]), [[TITLE, NAME]])
})

test('media.ccc caps talk titles and conference names', async () => {
  const event = (guid, title, conferenceTitle) => ({
    guid,
    title,
    conference_title: conferenceTitle,
    frontend_link: `https://media.ccc.de/v/${guid}`,
    conference_url: 'https://api.media.ccc.de/public/conferences/exc24',
    release_date: '2024-05-01T00:00:00.000+02:00',
    length: 60
  })
  const { fetch } = fakeFetch(url => url.pathname.endsWith('/exc24')
    ? Response.json({ acronym: 'exc24', title: HUGE, events: [event('guid-1', HUGE, HUGE)] })
    : Response.json(
        { events: [event('guid-2', TITLE, NAME), event('guid-3', {}, {})] },
        { headers: { total: '2', 'per-page': '2' } }))

  const { channel, page } = await mediaccc.getChannelWithPage(fetch, 'exc24', 'videos')
  assert.equal(channel.name, NAME)
  assert.deepEqual((await page).results.map(({ item }) => [item.title, item.author]), [[TITLE, NAME]])
  const search = await mediaccc.search(fetch, 'talk', 'videos', null)
  assert.deepEqual(search.results.map(({ item }) => [item.title, item.author]), [[TITLE, NAME], ['', '']])
})

test('odysee caps stream and playlist titles and channel names', async () => {
  const channelId = 'a'.repeat(40)
  const playlistId = 'c'.repeat(40)
  const channelClaim = title => ({
    value_type: 'channel',
    claim_id: channelId,
    name: '@Creator',
    canonical_url: 'lbry://@Creator#a',
    value: { title }
  })
  const stream = (id, title, name) => ({
    value_type: 'stream',
    claim_id: id,
    name,
    canonical_url: 'lbry://@Creator#a/video#b',
    timestamp: 1_700_000_100,
    signing_channel: channelClaim(HUGE),
    value: { title, stream_type: 'video', source: {}, release_time: '1700000000', video: { duration: 60 } }
  })
  const claims = [
    stream('1'.repeat(40), HUGE, 'video'),
    stream('2'.repeat(40), TITLE, 'video'),
    // A claim name is not the ID, so its title fallback is capped too
    stream('3'.repeat(40), {}, HUGE),
    {
      value_type: 'collection',
      claim_id: playlistId,
      name: HUGE,
      signing_channel: channelClaim({}),
      value: { title: HUGE, claims: [] }
    }
  ]
  const fetch = async (url, init) => {
    const body = JSON.parse(init.body)
    const ids = body.params.claim_ids ?? []
    const items = ids.includes(channelId)
      ? [channelClaim(HUGE)]
      : body.params.claim_type?.includes('stream')
        ? claims.filter(claim => claim.value_type === 'stream')
        : claims.filter(claim => ids.includes(claim.claim_id))
    return Response.json({ jsonrpc: '2.0', result: { items, total_pages: 1 } })
  }
  const channel = { platform: 'odysee', id: channelId, name: 'Creator', url: 'https://odysee.com/@Creator:a' }

  assert.equal((await odysee.getChannel(fetch, channelId)).name, NAME)
  const videos = await odysee.getChannelPage(fetch, channel, 'videos', null)
  // The channel page lists streams only, so the collection is left out
  assert.deepEqual(videos.results.map(({ item }) => [item.title, item.author]),
    [[TITLE, NAME], [TITLE, NAME], [TITLE, NAME]])
  const { playlist } = await odysee.getPlaylist(fetch, playlistId, null)
  assert.deepEqual([playlist.title, playlist.author], [TITLE, 'Creator'])
})

test('peertube caps video and playlist titles', async () => {
  const uuid = '11111111-2222-4333-8444-555555555555'
  const video = name => ({
    uuid,
    url: `https://video.example.org/videos/watch/${uuid}`,
    name,
    privacy: { id: 1 },
    publishedAt: '2026-03-02T10:00:00Z',
    channel: { name: 'my_channel', host: 'video.example.org', displayName: 'My Channel' }
  })
  const routes = {
    'https://sepiasearch.org/api/v1/search/videos': { total: 3, data: [video(HUGE), video(TITLE), video({})] },
    'https://sepiasearch.org/api/v1/search/video-playlists': {
      total: 2,
      data: [HUGE, TITLE].map(displayName => ({
        uuid,
        url: `https://video.example.org/videos/watch/playlist/${uuid}`,
        displayName,
        privacy: { id: 1 },
        ownerAccount: { name: 'me', host: 'video.example.org', displayName: 'Me' }
      }))
    }
  }
  const fetch = async url => {
    const { origin, pathname } = new URL(url)
    return Response.json(routes[origin + pathname])
  }

  const videos = await peertube.search(fetch, 'movie', 'videos', null)
  assert.deepEqual(videos.results.map(({ item }) => item.title), [TITLE, TITLE, 'My Channel'])
  const playlists = await peertube.search(fetch, 'movie', 'playlists', null)
  assert.deepEqual(playlists.results.map(({ playlist }) => playlist.title), [TITLE, TITLE])
})

test('rumble caps video titles and channel names in JSON and HTML', async () => {
  const listed = (id, title, by) => ({
    object_type: 'video',
    url: `https://rumble.com/${id}-video.html`,
    title,
    by: { url: 'https://rumble.com/user/OtherUser', name: by },
    upload_date: '2026-11-12T00:30:00+00:00',
    duration: 60,
    views: 1
  })
  const grid = `<rum-videos-grid><script type="application/json">${JSON.stringify({
    items: [listed('v1abc11', HUGE, HUGE), listed('v1abc22', TITLE, NAME), listed('v1abc33', {}, 42)]
  })}</script></rum-videos-grid>`
  const channelPage = `<div class="channel-header--container"><h1>${HUGE}</h1></div><section>${grid}</section>`
  const searchPage = `<article class="video-item"><a href="/v1srch1-video.html"><img class="video-item--img" alt="${HUGE}"></a>` +
    `<h3 class="video-item--title">${HUGE}</h3><a class="video-item--by-a" href="/user/ExampleUser">${HUGE}</a></article>`
  const channelSearch = `<article><a href="/c/ExampleChannel"><h3>${HUGE}</h3></a></article>`
  const pages = {
    'https://rumble.com/c/ExampleChannel': channelPage,
    'https://rumble.com/search/video?q=example': searchPage,
    'https://rumble.com/search/channel?q=example': channelSearch
  }
  const fetch = async url => new Response(pages[url] ?? 'Not found', { status: pages[url] ? 200 : 404 })

  const { channel, page } = await rumble.getChannelWithPage(fetch, 'c/ExampleChannel', 'videos')
  assert.equal(channel.name, NAME)
  assert.deepEqual((await page).results.map(({ item }) => [item.title, item.author]),
    [[TITLE, NAME], [TITLE, NAME], ['v1abc33', '']])
  const videos = await rumble.search(fetch, 'example', 'videos', null)
  assert.deepEqual(videos.results.map(({ item }) => [item.title, item.author]), [[TITLE, NAME]])
  const channels = await rumble.search(fetch, 'example', 'channels', null)
  assert.equal(channels.results[0].channel.name, NAME)
})

test('soundcloud caps track and playlist titles and channel names', async (t) => {
  t.after(() => resetSoundCloudClientId())
  resetSoundCloudClientId()
  const user = username => ({ kind: 'user', id: 183, username, permalink: HUGE, permalink_url: 'https://soundcloud.com/artist' })
  const track = (id, title, username) => ({
    kind: 'track',
    id,
    title,
    permalink_url: `https://soundcloud.com/artist/track-${id}`,
    duration: 60_000,
    display_date: '2026-01-02T10:00:00Z',
    user: { id: 183, username }
  })
  const routes = {
    '/search/tracks': { collection: [track(1, HUGE, HUGE), track(2, TITLE, NAME), track(3, {}, {})], next_href: null },
    '/search/users': { collection: [user(HUGE)], next_href: null },
    '/search/playlists': {
      collection: [{
        kind: 'playlist',
        id: 9,
        title: HUGE,
        permalink: HUGE,
        permalink_url: 'https://soundcloud.com/artist/sets/set',
        user: { id: 183, username: HUGE }
      }],
      next_href: null
    }
  }
  const fetch = async url => {
    const parsed = new URL(url)
    if (url === 'https://soundcloud.com/') {
      return new Response('<script src="https://a-v2.sndcdn.com/assets/app.js"></script>')
    }
    if (parsed.pathname === '/assets/app.js') return new Response(`e={client_id:"${'A'.repeat(32)}"}`)
    return Response.json(routes[parsed.pathname])
  }

  const tracks = await soundcloud.search(fetch, 'night', 'tracks', null)
  assert.deepEqual(tracks.results.map(({ item }) => [item.title, item.author]),
    [[TITLE, NAME], [TITLE, NAME], ['', '']])
  const channels = await soundcloud.search(fetch, 'night', 'channels', null)
  assert.equal(channels.results[0].channel.name, NAME)
  const playlists = await soundcloud.search(fetch, 'night', 'playlists', null)
  assert.deepEqual(playlists.results.map(({ playlist }) => [playlist.title, playlist.author]), [[TITLE, NAME]])
})

test('twitch caps stream, video and clip titles', async () => {
  const channel = { id: '1001', login: 'streamer', name: 'Streamer' }
  const user = title => ({
    id: '1001',
    login: 'streamer',
    displayName: 'Streamer',
    stream: { id: '5001', title, createdAt: '2026-01-02T10:00:00Z' }
  })
  assert.equal(parseTwitchUser(user(HUGE)).feed.live[0].title, TITLE)
  assert.equal(parseTwitchUser(user(TITLE)).feed.live[0].title, TITLE)
  assert.equal(parseTwitchUser(user({})).feed.live[0].title, 'Streamer')
  assert.equal(parseTwitchVideo({ id: '2001', title: HUGE }, channel)[0].title, TITLE)
  assert.equal(parseTwitchVideo({ id: '2001', title: TITLE }, channel)[0].title, TITLE)
  assert.equal(parseTwitchVideo({ id: '2001', title: 42 }, channel)[0].title, 'Streamer')
  assert.equal(parseTwitchClip({ slug: 'clip-one', title: HUGE }, channel)[0].title, TITLE)
  assert.equal(parseTwitchClip({ slug: 'clip-one', title: TITLE }, channel)[0].title, TITLE)
  assert.equal(parseTwitchClip({ slug: 'clip-one', title: null }, channel)[0].title, 'Streamer')

  const fetcher = async () => Response.json({
    data: { user: { id: '1001', stream: { title: HUGE, createdAt: '2026-01-02T10:00:00Z' } } }
  })
  assert.equal((await fetchTwitchStreamInfo(fetcher, 'streamer')).title, TITLE)
})
