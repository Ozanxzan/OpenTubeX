import assert from 'node:assert/strict'
import test from 'node:test'

import twitch from '../../src/platforms/twitch.js'

/**
 * Answers GraphQL requests with the data the handler returns for them.
 * @param {(body: { query: string, variables: Record<string, unknown> }) => unknown} handler
 */
function answer(handler) {
  const requests = []
  const fetcher = async (url, options) => {
    const body = JSON.parse(options.body)
    requests.push({ ...body, clientId: options.headers['Client-ID'] })
    return Response.json(handler(body))
  }
  return { fetcher, requests }
}

function game(overrides = {}) {
  return {
    slug: 'chess',
    displayName: ' Chess ',
    viewersCount: 1200,
    boxArtURL: 'https://cdn.example.test/chess-285x380.jpg',
    ...overrides
  }
}

function stream(id, broadcaster = { id: '1001', login: 'Streamer', displayName: 'Streamer' }) {
  return {
    id,
    title: `Stream ${id}`,
    createdAt: '2026-01-02T10:00:00Z',
    viewersCount: 50,
    previewImageURL: 'https://cdn.example.test/live.jpg',
    game: { displayName: 'Chess' },
    broadcaster
  }
}

test('searches categories page by page, skips categories without a valid address, and fails without results', async () => {
  const items = [game(), game({ slug: '../directory', displayName: 'Broken' }), ...Array.from({ length: 18 }, (_, index) => game({ slug: `game-${index}`, viewersCount: null }))]
  const { fetcher, requests } = answer(() => ({ data: { searchFor: { games: { cursor: 'MjA=', items } } } }))

  const page = await twitch.search(fetcher, ' chess ', 'categories', null)

  assert.match(requests[0].query, /index: GAME/)
  assert.deepEqual(requests[0].variables, { query: 'chess', cursor: null })
  assert.equal(page.results.length, 19)
  assert.deepEqual(page.results[0], {
    kind: 'category',
    category: {
      platform: 'twitch',
      id: 'chess',
      name: 'Chess',
      url: 'https://www.twitch.tv/directory/category/chess',
      thumbnail: 'https://cdn.example.test/chess-285x380.jpg',
      viewerCount: 1200
    }
  })
  assert.equal('viewerCount' in page.results[1].category, false)
  // The request held a full page, so there can be more
  assert.equal(page.continuation, 'MjA=')

  // A failed field must not look like a search without matches
  const failed = answer(() => ({ errors: [{ message: 'service error', path: ['searchFor', 'games'] }], data: { searchFor: { games: null } } }))
  await assert.rejects(twitch.search(failed.fetcher, 'chess', 'categories', null))
})

test('loads a category with its details and live streams, nothing for unknown ones, and fails without its streams', async () => {
  const details = { description: ' A board game. ', followersCount: 300, tags: [{ localizedName: 'Strategy' }, { localizedName: ' ' }, null] }
  const guest = (id, login, stream) => ({ user: { id, login, displayName: login, profileImageURL: `https://cdn.example.test/${login}.png`, stream } })
  const { fetcher, requests } = answer(({ query, variables }) => query.includes('guestStarChannelCollaboration')
    // Each session lists all of its channels, the host first
    ? {
        data: {
          guestStarChannelCollaboration: variables.ids.map(id => ({
            id,
            session: {
              guests: [
                guest('2002', 'Host', { viewersCount: 3, collaborationViewersCount: 60 }),
                guest('1001', 'Streamer', { viewersCount: 50, collaborationViewersCount: 61 }),
                // Guests can take part without a stream of their own
                guest('3003', 'Guest', null),
                guest('2002', 'Host', { viewersCount: 3 }),
                guest('../x', 'Broken', null)
              ]
            }
          }))
        }
      }
    : variables.slug === 'chess'
      ? { data: { game: { ...game(), ...details, streams: { edges: [{ node: stream('11', { id: '1001', login: 'Streamer', displayName: 'Streamer', profileImageURL: 'https://cdn.example.test/streamer-70x70.png' }) }, { node: stream('12', null) }, null] } } } }
      : variables.slug === 'refused'
        ? { errors: [{ message: 'failed integrity check', path: ['game', 'streams'] }], data: { game: { ...game(), streams: null } } }
        : { data: { game: null } })

  const result = await twitch.getCategory(fetcher, 'chess', 'live')
  assert.equal(result.category.name, 'Chess')
  assert.equal(result.category.description, 'A board game.')
  assert.equal(result.category.followerCount, 300)
  assert.deepEqual(result.category.tags, ['Strategy'])
  // Without filters, the most watched streams come first
  assert.deepEqual(requests[0].variables.options, { sort: 'VIEWER_COUNT' })
  // Twitch refuses later pages to its website's client without an integrity token, and gives them to its TV app's
  assert.equal(requests[0].clientId, 'ue6666qo983tsx6so1t0vnawi233wa')
  // A list without a next page is complete
  assert.equal(result.continuation, null)
  // The stream without a channel is left out, and each stream shows its channel's avatar
  assert.deepEqual(result.items.map(item => [item.id, item.channelId, item.url, item.isLive, item.authorAvatar]), [
    ['11', '1001', 'https://www.twitch.tv/streamer', true, 'https://cdn.example.test/streamer-70x70.png']
  ])
  // The other channels of the stream's Stream Together session, once each, with the viewers the channel counts
  assert.deepEqual(requests[1].variables, { ids: ['1001'] })
  assert.deepEqual(result.items[0].collaborators, [
    { id: '2002', name: 'Host', url: 'https://www.twitch.tv/host', avatar: 'https://cdn.example.test/Host.png', viewerCount: 3 },
    { id: '3003', name: 'Guest', url: 'https://www.twitch.tv/guest', avatar: 'https://cdn.example.test/Guest.png' }
  ])
  assert.equal(result.items[0].collaborationViewerCount, 61)

  assert.equal(await twitch.getCategory(fetcher, 'unknown', 'live'), null)
  assert.equal(await twitch.getCategory(fetcher, 'Not/A Slug', 'live'), null)
  // A failed list is asked for once more before it fails
  await assert.rejects(twitch.getCategory(fetcher, 'refused', 'live'))
  assert.equal(requests.length, 5)

  // Streams still show when their sessions fail, and channels that stream alone have none
  const alone = answer(({ query }) => query.includes('guestStarChannelCollaboration')
    ? { data: { guestStarChannelCollaboration: [{ id: '1001', session: { guests: [guest('1001', 'Streamer', { viewersCount: 50 })] } }] } }
    : { data: { game: { ...game(), streams: { edges: [{ node: stream('11') }] } } } })
  assert.equal('collaborators' in (await twitch.getCategory(alone.fetcher, 'chess', 'live')).items[0], false)
  const failing = answer(({ query }) => query.includes('guestStarChannelCollaboration')
    ? { errors: [{ message: 'service error', path: ['guestStarChannelCollaboration'] }], data: { guestStarChannelCollaboration: null } }
    : { data: { game: { ...game(), streams: { edges: [{ node: stream('11') }] } } } })
  assert.deepEqual((await twitch.getCategory(failing.fetcher, 'chess', 'live')).items.map(item => item.id), ['11'])
})

test('filters the streams of a category, leaving out languages and tags Twitch does not take', async () => {
  const { fetcher, requests } = answer(() => ({ data: { game: { ...game(), streams: { edges: [] } } } }))

  await twitch.getCategory(fetcher, 'chess', 'live', {
    sort: 'started',
    languages: ['de', 'yue', 'ase', 'other', 'xx'],
    tags: [...Array(20).fill(''), ' Deutsch ', 'a'.repeat(26)]
  })
  assert.deepEqual(requests[0].variables.options, {
    sort: 'RECENT',
    broadcasterLanguages: ['DE', 'ZH_HK', 'ASL', 'OTHER'],
    freeformTags: ['Deutsch']
  })

  // Orders of other tabs don't sort streams
  await twitch.getCategory(fetcher, 'chess', 'live', { sort: 'views', languages: [], tags: [] })
  assert.deepEqual(requests[1].variables.options, { sort: 'VIEWER_COUNT' })
})

test('loads the videos and clips of a category with their filters, and retries a list that fails once', async () => {
  const owner = { id: '1001', login: 'Streamer', displayName: 'Streamer', profileImageURL: 'https://cdn.example.test/streamer-70x70.png' }
  const video = { id: '31', title: 'Past broadcast', publishedAt: '2026-01-02T10:00:00Z', lengthSeconds: 3600, viewCount: 5, owner }
  const clip = { slug: 'Funny-Clip_1', title: 'Clip', createdAt: '2026-01-02T10:00:00Z', durationSeconds: 30, viewCount: 9, broadcaster: owner }
  let clipFailures = 1
  const { fetcher, requests } = answer(({ query }) => {
    if (query.includes('clips(')) {
      return clipFailures-- > 0
        ? { errors: [{ message: 'service error', path: ['game', 'clips'] }], data: { game: { ...game(), clips: null } } }
        // Only the last clip has a cursor, which a page can have with fewer clips than it asked for
        : { data: { game: { ...game(), clips: { pageInfo: { hasNextPage: true }, edges: [{ cursor: null, node: clip }, { cursor: 'MzA=', node: { ...clip, slug: 'x', broadcaster: null } }] } } } }
    }
    return { data: { game: { ...game(), videos: { edges: [{ node: video }] } } } }
  })

  const videos = await twitch.getCategory(fetcher, 'chess', 'videos')
  assert.deepEqual(videos.items.map(item => [item.id, item.url, item.channelId, item.authorAvatar]), [
    ['31', 'https://www.twitch.tv/videos/31', '1001', 'https://cdn.example.test/streamer-70x70.png']
  ])
  // Without filters, every type of video comes, the most viewed first
  assert.deepEqual(requests[0].variables, { slug: 'chess', cursor: null, sort: 'VIEWS', types: null, languages: null })
  assert.equal(videos.continuation, null)

  // The next page comes with the filters of the first
  await twitch.getCategory(fetcher, 'chess', 'videos', { sort: 'published', type: 'archive', languages: ['de', 'yue'] }, '31|5|2026-01-02T10:00:00Z|1')
  // Videos name their languages in lowercase
  assert.deepEqual(requests[1].variables, { slug: 'chess', cursor: '31|5|2026-01-02T10:00:00Z|1', sort: 'TIME', types: ['ARCHIVE'], languages: ['de', 'zh-hk'] })

  const clips = await twitch.getCategory(fetcher, 'chess', 'clips', { sort: 'top_day', languages: ['de'] })
  assert.deepEqual(clips.items.map(item => [item.id, item.url]), [['Funny-Clip_1', 'https://www.twitch.tv/streamer/clip/Funny-Clip_1']])
  assert.equal(clips.continuation, 'MzA=')
  assert.equal(requests.length, 4)
  assert.deepEqual(requests[3].variables.criteria, { period: 'LAST_DAY', sort: 'VIEWS_DESC', languages: ['DE'] })

  // Without filters, the most viewed clips of the week come
  clipFailures = 0
  await twitch.getCategory(fetcher, 'chess', 'clips')
  assert.deepEqual(requests[4].variables.criteria, { period: 'LAST_WEEK', sort: 'VIEWS_DESC' })
})

test('retries a channel tab whose list fails once, and fails the tab, not the channel, when it fails again', async () => {
  const channel = { id: '1001', login: 'streamer', displayName: 'Streamer', stream: null }
  const video = { id: '31', title: 'Past broadcast', publishedAt: '2026-01-02T10:00:00Z' }
  let failures = 1
  const { fetcher, requests } = answer(({ query }) => {
    const field = query.includes('clips(') ? 'clips' : 'videos'
    if (failures-- > 0) return { errors: [{ message: 'service error', path: ['user', field] }], data: { user: { ...channel, [field]: null } } }
    return { data: { user: { ...channel, videos: { edges: [{ node: video }] }, clips: { edges: [] } } } }
  })

  const loaded = await twitch.getChannelWithPage(fetcher, 'streamer', 'videos')
  assert.equal(loaded.channel.name, 'Streamer')
  assert.deepEqual((await loaded.page).results.map(result => result.item.id), ['31'])
  assert.equal(requests.length, 2)

  // A list that fails twice isn't a channel without videos or clips
  failures = 2
  const failed = await twitch.getChannelWithPage(fetcher, 'streamer', 'clips')
  assert.equal(failed.channel.id, '1001')
  await assert.rejects(failed.page, /no clips/)
  failures = 2
  await assert.rejects(twitch.getChannelPage(fetcher, failed.channel, 'videos', null), /no videos/)
  // The tab's Retry button loads it again
  assert.deepEqual((await twitch.getChannelPage(fetcher, failed.channel, 'clips', null)).results, [])
  assert.equal(requests.length, 7)

  // A retry that fails keeps the channel the first request loaded
  let calls = 0
  const refused = await twitch.getChannelWithPage(async () => ++calls === 1
    ? Response.json({ data: { user: { ...channel, clips: null } } })
    : new Response('', { status: 503 }), 'streamer', 'clips')
  assert.equal(refused.channel.id, '1001')
  await assert.rejects(refused.page, /HTTP 503/)

  // Later pages leave out the live stream, which the first page has
  const live = { id: '41', title: 'Live', createdAt: '2026-01-02T10:00:00Z', viewersCount: 5, archiveVideo: { id: '32' } }
  const paged = answer(({ query, variables }) => ({
    data: {
      user: {
        ...channel,
        // Twitch answers only the fields the query asks for
        ...(query.includes('stream {') ? { stream: variables.cursor === null ? live : { archiveVideo: live.archiveVideo } } : {}),
        videos: variables.cursor === null
          ? { pageInfo: { hasNextPage: true }, edges: [{ cursor: '31|1', node: video }, { cursor: '30|1', node: { ...video, id: '30' } }] }
          : { pageInfo: { hasNextPage: false }, edges: [{ cursor: null, node: { ...video, id: '32' } }, { cursor: null, node: { ...video, id: '29' } }] }
      }
    }
  }))
  const firstPage = await (await twitch.getChannelWithPage(paged.fetcher, 'streamer', 'videos')).page
  assert.deepEqual(firstPage.results.map(result => result.item.id), ['41', '31', '30'])
  assert.equal(firstPage.continuation, '30|1')
  const nextPage = await twitch.getChannelPage(paged.fetcher, failed.channel, 'videos', firstPage.continuation)
  // The live stream's recording isn't listed besides it, also when it comes on a later page
  assert.deepEqual(nextPage.results.map(result => result.item.id), ['29'])
  assert.equal(nextPage.continuation, null)
  assert.deepEqual(paged.requests.at(-1).variables, { id: '1001', cursor: '30|1' })
  assert.doesNotMatch(paged.requests.at(-1).query, /stream \{ id/)

  // The feed of a followed channel fails like its videos
  failures = 0
  const feedFetcher = async () => Response.json({ data: { users: [{ ...channel, videos: null, clips: { edges: [] } }] } })
  await assert.rejects(twitch.getLatestItems(feedFetcher, failed.channel), /no videos/)
})

test('suggests stream tags, and fails when Twitch refuses the search', async () => {
  const { fetcher, requests } = answer(() => ({ data: { searchFreeformTags: { edges: [{ node: { tagName: 'Deutsch' } }, { node: { tagName: '' } }, null] } } }))
  assert.deepEqual(await twitch.searchStreamTags(fetcher, ' deu '), ['Deutsch'])
  assert.equal(requests[0].variables.query, 'deu')
  // Nothing Twitch could match needs a request
  assert.deepEqual(await twitch.searchStreamTags(fetcher, '  '), [])
  assert.equal(requests.length, 1)

  const failed = answer(() => ({ errors: [{ message: 'service error' }], data: { searchFreeformTags: null } }))
  await assert.rejects(twitch.searchStreamTags(failed.fetcher, 'deu'))
})

test('loads the most watched categories and filtered live streams, and fails when Twitch refuses either', async () => {
  const { fetcher, requests } = answer(() => ({
    data: {
      games: { edges: [{ node: game() }] },
      streams: { pageInfo: { hasNextPage: true }, edges: [{ cursor: 'eyJzIjoyfQ==', node: stream('21') }] }
    }
  }))
  assert.deepEqual((await twitch.getTopCategories(fetcher)).map(category => category.id), ['chess'])
  const streams = await twitch.getLiveStreams(fetcher, { sort: 'relevance', languages: ['de'], tags: ['IRL'] }, 'eyJzIjoxfQ==')
  assert.deepEqual(streams.items.map(item => item.id), ['21'])
  assert.equal(streams.continuation, 'eyJzIjoyfQ==')
  assert.deepEqual(requests[1].variables, { options: { sort: 'RELEVANCE', broadcasterLanguages: ['DE'], freeformTags: ['IRL'] }, cursor: 'eyJzIjoxfQ==' })

  // Twitch answers like this when it wants an integrity token
  const refused = answer(() => ({
    errors: [{ message: 'failed integrity check', path: ['streams'] }],
    data: { games: null, streams: null }
  }))
  await assert.rejects(twitch.getTopCategories(refused.fetcher))
  await assert.rejects(twitch.getLiveStreams(refused.fetcher))
})

test('the platform modules come in the order of the metadata that routes.js has without them', async () => {
  const { PLATFORMS } = await import('../../src/platforms/index.js')
  const { getLoadedPlatform, PLATFORM_METADATA } = await import('../../src/platforms/routes.js')
  assert.deepEqual(PLATFORMS.map(p => p.id), PLATFORM_METADATA.map(p => p.id))
  assert.equal(getLoadedPlatform('twitch'), twitch)
})

test('search does not hand out a cursor the next page would reject', async () => {
  const items = Array.from({ length: 20 }, (_, index) => game({ slug: `game-${index}` }))
  const { fetcher } = answer(() => ({ data: { searchFor: { games: { cursor: 'not a cursor!', items } } } }))
  assert.equal((await twitch.search(fetcher, 'chess', 'categories', null)).continuation, null)
})

test('caps category names in search results at a display length, keeping the slug', async () => {
  const items = [
    game({ displayName: 'x'.repeat(100_000) }),
    game({ slug: 'just-chatting', displayName: '   ' })
  ]
  const { fetcher } = answer(() => ({ data: { searchFor: { games: { cursor: null, items } } } }))
  const page = await twitch.search(fetcher, 'chess', 'categories', null)
  assert.deepEqual(page.results.map(result => [result.category.id, result.category.name]), [
    ['chess', 'x'.repeat(200)],
    // Without a name, the slug names the category, as before
    ['just-chatting', 'just-chatting']
  ])
})

test('caps a category description and its tags at what its page can show', async () => {
  const details = {
    // The cut falls inside the emoji, which leaves no orphaned half behind
    description: `${'x'.repeat(1999)}🎉more`,
    followersCount: 300,
    tags: [
      // Broken tags don't use up the cap
      null,
      { localizedName: '   ' },
      ...Array.from({ length: 60 }, (_, index) => ({ localizedName: `Tag ${index} ${'y'.repeat(200)}` }))
    ]
  }
  const { fetcher } = answer(() => ({
    data: { game: { ...game(), ...details, streams: { pageInfo: { hasNextPage: false }, edges: [] } } }
  }))
  const result = await twitch.getCategory(fetcher, 'chess', 'live')
  assert.equal(result.category.description, 'x'.repeat(1999))
  assert.equal(result.category.tags.length, 50)
  assert.equal(result.category.tags[0], `Tag 0 ${'y'.repeat(94)}`)
  assert.equal(result.category.tags.at(-1).startsWith('Tag 49 '), true)
  assert.equal(result.category.tags.at(-1).length, 100)

  // Repeats, also ones the trim or the cut makes alike, show once and don't
  // use up the cap, so the tags after them still show
  const repeated = answer(() => ({
    data: {
      game: {
        ...game(),
        tags: [
          ...Array.from({ length: 50 }, () => ({ localizedName: ' Strategy ' })),
          { localizedName: `${'x'.repeat(100)}a` },
          { localizedName: `${'x'.repeat(100)}b` },
          { localizedName: 'Puzzle' },
          // A name that is only half an emoji shows as nothing, and a name
          // that differs only in case is a different tag
          { localizedName: '\uD800' },
          { localizedName: 'strategy' }
        ],
        streams: { pageInfo: { hasNextPage: false }, edges: [] }
      }
    }
  }))
  assert.deepEqual((await twitch.getCategory(repeated.fetcher, 'chess', 'live')).category.tags,
    ['Strategy', 'x'.repeat(100), 'Puzzle', 'strategy'])
})

test('caps a channel description and stream tag suggestions at what the page can use', async () => {
  const { fetcher } = answer(() => ({
    data: { user: { id: '1001', login: 'streamer', displayName: 'Streamer', description: `${'x'.repeat(1999)}🎉more` } }
  }))
  // The cut falls inside the emoji, which leaves no orphaned half behind
  assert.equal((await twitch.getChannel(fetcher, 'streamer')).description, 'x'.repeat(1999))

  const edges = [
    // Broken, blank and over-long tags don't use up the cap, and a repeat in
    // another case is the same tag to the filter
    null,
    { node: { tagName: '   ' } },
    { node: { tagName: 'x'.repeat(26) } },
    { node: { tagName: ' Deutsch ' } },
    { node: { tagName: 'deutsch' } },
    ...Array.from({ length: 20 }, (_, index) => ({ node: { tagName: `tag${index}` } }))
  ]
  const tags = answer(() => ({ data: { searchFreeformTags: { edges } } }))
  assert.deepEqual(await twitch.searchStreamTags(tags.fetcher, 'deu'),
    ['Deutsch', ...Array.from({ length: 9 }, (_, index) => `tag${index}`)])
})

test('keeps only the page of search results, channel videos, category and live streams, categories and feed items that was asked for', async () => {
  const many = Array.from({ length: 5000 }, (_, index) => index)
  const games = many.map(index => game({ slug: `game-${index}` }))

  // Search asked for 20, however many the answer names; the cursor still
  // names the next page
  const search = answer(() => ({ data: { searchFor: { games: { cursor: 'MjA=', items: games } } } }))
  const found = await twitch.search(search.fetcher, 'game', 'categories', null)
  assert.deepEqual(found.results.map(({ category }) => category.id), many.slice(0, 20).map(index => `game-${index}`))
  assert.equal(found.continuation, 'MjA=')

  // A channel tab asked for 30; the next page starts after this page's last
  // video, not the answer's
  const channel = { id: '1001', login: 'streamer', displayName: 'Streamer', stream: null }
  const videoEdges = many.map(index => ({
    cursor: `c${index}`,
    node: { id: String(10000 + index), title: `Video ${index}`, publishedAt: '2026-01-02T10:00:00Z' }
  }))
  const tab = answer(() => ({ data: { user: { ...channel, videos: { pageInfo: { hasNextPage: true }, edges: videoEdges } } } }))
  const tabPage = await twitch.getChannelPage(tab.fetcher, { platform: 'twitch', id: '1001', name: 'Streamer' }, 'videos', null)
  assert.deepEqual(tabPage.results.map(({ item }) => item.id), many.slice(0, 30).map(index => String(10000 + index)))
  assert.equal(tabPage.continuation, 'c29')

  // Category and live streams asked for 30 each, with the same continuation
  const streamEdges = many.map(index => ({ cursor: `s${index}`, node: stream(String(20000 + index)) }))
  const category = answer(({ query }) => query.includes('guestStarChannelCollaboration')
    ? { data: { guestStarChannelCollaboration: [] } }
    : { data: { game: { ...game(), streams: { pageInfo: { hasNextPage: true }, edges: streamEdges } } } })
  const categoryPage = await twitch.getCategory(category.fetcher, 'chess', 'live')
  assert.deepEqual(categoryPage.items.map(item => item.id), many.slice(0, 30).map(index => String(20000 + index)))
  assert.equal(categoryPage.continuation, 's29')

  const live = answer(({ query }) => query.includes('guestStarChannelCollaboration')
    ? { data: { guestStarChannelCollaboration: [] } }
    : { data: { streams: { pageInfo: { hasNextPage: true }, edges: streamEdges } } })
  const livePage = await twitch.getLiveStreams(live.fetcher)
  assert.deepEqual(livePage.items.map(item => item.id), many.slice(0, 30).map(index => String(20000 + index)))
  assert.equal(livePage.continuation, 's29')

  // The most watched categories asked for 100, with no next page
  const top = answer(() => ({ data: { games: { edges: games.map(node => ({ node })) } } }))
  assert.deepEqual((await twitch.getTopCategories(top.fetcher)).map(category => category.id),
    many.slice(0, 100).map(index => `game-${index}`))

  // The feed asked for 10 videos and 5 clips of the channel
  const feed = answer(() => ({
    data: {
      users: [{
        ...channel,
        videos: { edges: videoEdges },
        clips: { edges: many.map(index => ({ node: { slug: `clip-${index}`, title: 'Clip', createdAt: '2026-01-02T10:00:00Z' } })) }
      }],
      guestStarChannelCollaboration: []
    }
  }))
  const feedPage = await twitch.getFeed(feed.fetcher, [{ platform: 'twitch', id: '1001', name: 'Streamer' }])
  assert.equal(feedPage.items.length, 10)
  assert.equal(feedPage.clips.length, 5)

  // Unasked and repeated channels in the answer neither crowd out nor
  // duplicate the channel that was asked for
  const crowded = answer(() => ({
    data: {
      users: [
        ...many.map(index => ({ ...channel, id: String(9000 + index), login: `other${index}`, videos: { edges: [] }, clips: { edges: [] } })),
        { ...channel, videos: { edges: videoEdges }, clips: { edges: [] } },
        { ...channel, videos: { edges: [] }, clips: { edges: [] } }
      ],
      guestStarChannelCollaboration: []
    }
  }))
  const crowdedPage = await twitch.getFeed(crowded.fetcher, [{ platform: 'twitch', id: '1001', name: 'Streamer' }])
  assert.deepEqual(crowdedPage.channels.map(({ id }) => id), ['1001'])
  assert.equal(crowdedPage.items.length, 10)
})

test('does not send cursors it did not make', async () => {
  const { fetcher, requests } = answer(() => ({ data: {} }))
  const channel = { platform: 'twitch', id: '1001', name: 'Streamer' }
  for (const cursor of ['', 'not a cursor!', 'x'.repeat(301)]) {
    assert.deepEqual(await twitch.getChannelPage(fetcher, channel, 'videos', cursor),
      { results: [], continuation: null }, cursor)
    assert.equal(await twitch.getCategory(fetcher, 'chess', 'live', {}, cursor), null, cursor)
    assert.deepEqual(await twitch.getLiveStreams(fetcher, {}, cursor),
      { items: [], continuation: null }, cursor)
  }
  assert.equal(requests.length, 0)
})
