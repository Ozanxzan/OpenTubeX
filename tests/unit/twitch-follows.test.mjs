import assert from 'node:assert/strict'
import test from 'node:test'

import { fetchTwitchChannels, fetchTwitchStreamInfo, getTwitchLiveNotificationTarget, parseChannel, parseTwitchCollaborations, parseTwitchVideo } from '../../src/twitchFollows.js'

function user(overrides = {}) {
  return {
    id: '1001',
    login: 'Streamer',
    displayName: 'Streamer',
    profileImageURL: 'https://cdn.example.test/avatar.png',
    stream: null,
    videos: { edges: [] },
    clips: { edges: [] },
    ...overrides
  }
}

test('lists live streams, videos and clips without the archive of the running stream', async () => {
  const requests = []
  const fetcher = async (url, options) => {
    requests.push({ url, body: JSON.parse(options.body), clientId: options.headers['Client-ID'] })
    return Response.json({
      errors: [{ message: 'service error', path: ['users', 1, 'clips'] }],
      data: {
        users: [
          user({
            stream: {
              id: 'stream-1',
              title: '  Live now  ',
              createdAt: '2026-01-02T10:00:00Z',
              viewersCount: 50,
              previewImageURL: 'https://cdn.example.test/live.jpg',
              game: { displayName: 'Chess', slug: 'chess' },
              archiveVideo: { id: '30' }
            },
            videos: {
              edges: [
                { node: { id: '30', title: 'Running archive', publishedAt: '2026-01-02T10:00:00Z' } },
                {
                  node: {
                    id: '20',
                    title: 'Older VOD',
                    publishedAt: '2026-01-01T10:00:00Z',
                    lengthSeconds: 3600,
                    viewCount: 7,
                    previewThumbnailURL: 'javascript:alert(1)',
                    deletedAt: '2026-01-08T10:00:00Z',
                    animatedPreviewURL: 'https://cdn.example.test/strip-0.jpg',
                    // Overlapping parts count once, and parts past the end only up to it
                    muteInfo: { mutedSegmentConnection: { nodes: [{ offset: 0, duration: 180 }, { offset: 120, duration: 180 }, { offset: 3500, duration: 360 }, { offset: 10, duration: null }] } },
                    moments: {
                      edges: [
                        { node: { description: 'Chatting', positionMilliseconds: 0, details: { game: { displayName: 'Chatting', boxArtURL: 'https://cdn.example.test/chatting.jpg' } } } },
                        { node: { description: 'Chess', positionMilliseconds: 1_200_500, details: { game: { displayName: ' Chess ', boxArtURL: 'http://cdn.example.test/chess.jpg' } } } },
                        // Without a game, the description names the chapter
                        { node: { description: 'Music', positionMilliseconds: 2_400_000, details: {} } },
                        // Markers out of order or past the end would end chapters before they start
                        { node: { description: 'Earlier', positionMilliseconds: 600_000, details: {} } },
                        { node: { description: 'After the end', positionMilliseconds: 3_600_000, details: {} } }
                      ]
                    }
                  }
                }
              ]
            },
            clips: { edges: [{ node: { slug: 'Funny-Clip_1', title: 'Clip', createdAt: '2026-01-01T12:00:00Z', durationSeconds: 30 } }] }
          }),
          // The clip service failed for this channel, and does again on the retry
          user({
            id: '1002',
            login: 'other',
            displayName: '',
            stream: { id: 'stream-2', title: '', viewersCount: 500 },
            // A single chapter is the whole video
            videos: { edges: [{ node: { id: '40', title: 'Newest VOD', publishedAt: '2026-01-03T10:00:00Z', deletedAt: null, animatedPreviewURL: 'http://cdn.example.test/strip-0.jpg', muteInfo: { mutedSegmentConnection: { nodes: [] } }, moments: { edges: [{ node: { description: 'Chess', positionMilliseconds: 0 } }] } } }] },
            clips: null
          }),
          // Deleted channels have no user
          null
        ]
      }
    })
  }

  const { channels, feed, failed, failedClips } = await fetchTwitchChannels(fetcher, ['1001', '1002', '1003', 'not-an-id', '1001'])

  assert.equal(requests[0].url, 'https://gql.twitch.tv/gql')
  assert.ok(requests[0].clientId)
  assert.deepEqual(requests.map(request => request.body.variables), [{ ids: ['1001', '1002', '1003'] }, { ids: ['1002'] }])
  // Its videos loaded, so only its clips are unknown
  assert.deepEqual(failed, [])
  assert.deepEqual(failedClips, ['1002'])
  assert.deepEqual(channels, [
    { id: '1001', login: 'streamer', name: 'Streamer', avatar: 'https://cdn.example.test/avatar.png' },
    { id: '1002', login: 'other', name: 'other', avatar: 'https://cdn.example.test/avatar.png' }
  ])
  // Most viewers first
  assert.deepEqual(feed.live.map(item => [item.id, item.url, item.title]), [
    ['stream-2', 'https://www.twitch.tv/other', 'other'],
    ['stream-1', 'https://www.twitch.tv/streamer', 'Live now']
  ])
  assert.ok(feed.live.every(item => item.isLive === true))
  assert.equal(feed.live[1].category, 'Chess')
  assert.equal(feed.live[1].categoryId, 'chess')
  assert.equal(feed.live[1].published, Date.parse('2026-01-02T10:00:00Z'))
  // Newest first, without the running archive
  assert.deepEqual(feed.videos.map(item => [item.url, item.author]), [
    ['https://www.twitch.tv/videos/40', 'other'],
    ['https://www.twitch.tv/videos/20', 'Streamer']
  ])
  assert.equal(feed.videos[1].thumbnail, '')
  assert.equal(feed.videos[1].duration, 3600)
  assert.deepEqual(feed.videos[1].chapters, [
    { title: 'Chatting', startSeconds: 0, image: 'https://cdn.example.test/chatting.jpg' },
    { title: 'Chess', startSeconds: 1200 },
    { title: 'Music', startSeconds: 2400 }
  ])
  assert.equal(feed.videos[1].mutedSeconds, 400)
  assert.equal(feed.videos[1].expires, Date.parse('2026-01-08T10:00:00Z'))
  assert.equal(feed.videos[1].previewStrip, 'https://cdn.example.test/strip-0.jpg')
  for (const field of ['chapters', 'mutedSeconds', 'expires', 'previewStrip']) assert.equal(feed.videos[0][field], undefined)
  assert.deepEqual(feed.clips.map(item => item.url), ['https://www.twitch.tv/streamer/clip/Funny-Clip_1'])
})

test('loads the channels whose videos or clips failed again, and reports the lists that fail twice', async () => {
  const clips = { edges: [{ node: { slug: 'clip', title: 'Clip', createdAt: '2026-01-01T12:00:00Z' } }] }
  const videos = { edges: [{ node: { id: '20', title: 'VOD', publishedAt: '2026-01-01T10:00:00Z' } }] }
  const answers = [
    // Twitch fails the videos of one channel and the clips of two
    [user({ videos, clips: null }), user({ id: '1002', login: 'second', videos: null, clips }), user({ id: '1003', login: 'third', videos: null, clips: null }), user({ id: '1004', login: 'fourth', videos, clips })],
    // The retry loads some of them, and fails others in their place
    [user({ videos: null, clips: null }), user({ id: '1002', login: 'second', videos: null, clips: null }), user({ id: '1003', login: 'third', videos, clips })]
  ]
  const requests = []
  const fetcher = async (_url, options) => {
    requests.push(JSON.parse(options.body).variables)
    return Response.json({ data: { users: answers[requests.length - 1] } })
  }

  const { channels, feed, failed, failedClips } = await fetchTwitchChannels(fetcher, ['1001', '1002', '1003', '1004'])

  assert.deepEqual(requests, [{ ids: ['1001', '1002', '1003', '1004'] }, { ids: ['1001', '1002', '1003'] }])
  assert.deepEqual(channels.map(channel => channel.id), ['1001', '1002', '1003', '1004'])
  // Each list from the response that has it
  assert.deepEqual(failed, ['1002'])
  assert.deepEqual(failedClips, ['1001'])
  assert.deepEqual(feed.videos.map(item => item.channelId).sort(), ['1001', '1003', '1004'])
  assert.deepEqual(feed.clips.map(item => item.channelId).sort(), ['1002', '1003', '1004'])

  // A failed retry leaves the lists failed
  answers[1] = null
  requests.length = 0
  const unretried = await fetchTwitchChannels(async (_url, options) => {
    requests.push(JSON.parse(options.body).variables)
    return requests.length === 1 ? Response.json({ data: { users: answers[0] } }) : new Response('', { status: 503 })
  }, ['1001', '1002', '1003', '1004'])
  assert.equal(requests.length, 2)
  assert.deepEqual(unretried.failed, ['1002', '1003'])
  assert.deepEqual(unretried.failedClips, ['1001'])

  // A retry batch that fails leaves the others loaded
  const many = Array.from({ length: 25 }, (_, index) => String(2001 + index))
  const asked = new Set()
  const partly = await fetchTwitchChannels(async (_url, options) => {
    const { ids } = JSON.parse(options.body).variables
    const retry = asked.has(ids.join())
    asked.add(ids.join())
    if (retry && ids.length < 20) return new Response('', { status: 503 })
    return Response.json({ data: { users: ids.map(id => user({ id, login: `user${id}`, videos: retry ? videos : null })) } })
  }, many)
  assert.deepEqual(partly.failed, many.slice(20))
})

test('loads many channels in batches and only the live status when asked', async () => {
  const requests = []
  const fetcher = async (_url, options) => {
    const body = JSON.parse(options.body)
    requests.push(body)
    return Response.json({ data: { users: body.variables.ids.map(id => user({ id, login: `user${id}` })) } })
  }

  const ids = Array.from({ length: 45 }, (_, index) => String(index + 1))
  const { channels } = await fetchTwitchChannels(fetcher, ids, { liveOnly: true })

  // Each channel once, split over several requests
  assert.ok(requests.length > 1)
  assert.deepEqual(requests.flatMap(body => body.variables.ids).sort((a, b) => a - b), ids)
  assert.equal(channels.length, 45)
  assert.ok(requests.every(body => !body.query.includes('videos(') && !body.query.includes('clips(')))
  assert.ok(requests.every(body => !body.query.includes('guestStarChannelCollaboration')))

  // The Stream Together sessions come with the channels, and leave the others as they are
  requests.length = 0
  const live = answer => async (_url, options) => {
    const body = JSON.parse(options.body)
    requests.push(body)
    return Response.json(answer(body))
  }
  const stream = id => ({ id: `stream-${id}`, title: 'Live', viewersCount: 10 })
  const together = await fetchTwitchChannels(live(({ variables }) => ({
    data: {
      users: variables.ids.map(id => user({ id, login: `user${id}`, stream: stream(id) })),
      guestStarChannelCollaboration: [
        { id: '1', session: { guests: [{ user: { id: '1', login: 'user1', stream: { viewersCount: 10, collaborationViewersCount: 15 } } }, { user: { id: '9', login: 'friend', stream: { viewersCount: 5 } } }] } },
        { id: '2', session: null }
      ]
    }
  })), ['1', '2'], { liveOnly: true, collaborations: true })
  assert.equal(requests.length, 1)
  assert.deepEqual(together.feed.live.map(item => [item.channelId, item.collaborators?.map(channel => channel.id), item.collaborationViewerCount]), [
    ['1', ['9'], 15],
    ['2', undefined, undefined]
  ])
  // A failed session field leaves the streams
  const alone = await fetchTwitchChannels(live(({ variables }) => ({
    errors: [{ message: 'service error', path: ['guestStarChannelCollaboration'] }],
    data: { users: variables.ids.map(id => user({ id, login: `user${id}`, stream: stream(id) })), guestStarChannelCollaboration: null }
  })), ['1'], { liveOnly: true, collaborations: true })
  assert.deepEqual(alone.feed.live.map(item => [item.channelId, 'collaborators' in item]), [['1', false]])
})

test('sums the viewers of a Stream Together session only when every stream has a count', () => {
  const session = (hostViewers) => [{
    id: '1',
    session: {
      guests: [
        { user: { id: '1', login: 'host', stream: hostViewers === undefined ? {} : { viewersCount: hostViewers } } },
        { user: { id: '2', login: 'guest', stream: { viewersCount: 3 } } },
        // Without a stream of their own
        { user: { id: '3', login: 'visitor', stream: null } }
      ]
    }
  }]
  assert.equal(parseTwitchCollaborations(session(7), ['1']).get('1').collaborationViewerCount, 10)
  const partial = parseTwitchCollaborations(session(undefined), ['1']).get('1')
  assert.deepEqual(partial.collaborators.map(channel => channel.id), ['2', '3'])
  assert.equal('collaborationViewerCount' in partial, false)
})

test('caps Stream Together collaborators per channel and stops reading past the cap', () => {
  const guest = id => ({ user: { id: String(id), login: `user${id}`, stream: { viewersCount: 1 } } })
  const host = total => ({ user: { id: '1', login: 'host', stream: { viewersCount: 7, ...(total === undefined ? {} : { collaborationViewersCount: total }) } } })
  const session = guests => [{ id: '1', session: { guests } }]

  // Exactly at the cap nothing is cut, so the summed total stands
  const full = parseTwitchCollaborations(session([host(), ...Array.from({ length: 20 }, (_, index) => guest(index + 2))]), ['1']).get('1')
  assert.equal(full.collaborators.length, 20)
  assert.equal(full.collaborationViewerCount, 27)

  // Past the cap the list is cut and the partial sum is no total, but
  // Twitch's own total still shows; reading stops, so a guest that throws
  // on access past the cap is never touched
  const guests = [host(999), ...Array.from({ length: 100 }, (_, index) => guest(index + 2))]
  Object.defineProperty(guests, 50, { get () { throw new Error('read past the cap') } })
  const capped = parseTwitchCollaborations(session(guests), ['1']).get('1')
  assert.equal(capped.collaborators.length, 20)
  assert.equal(capped.collaborationViewerCount, 999)
  const cappedNoTotal = parseTwitchCollaborations(session([host(), ...Array.from({ length: 100 }, (_, index) => guest(index + 2))]), ['1']).get('1')
  assert.equal(cappedNoTotal.collaborators.length, 20)
  assert.equal('collaborationViewerCount' in cappedNoTotal, false)

  // The channel itself listed after the cap is still found
  const hostLast = parseTwitchCollaborations(session([...Array.from({ length: 100 }, (_, index) => guest(index + 2)), host(999)]), ['1']).get('1')
  assert.equal(hostLast.collaborators.length, 20)
  assert.equal(hostLast.collaborationViewerCount, 999)
})

test('reads only the requested Stream Together sessions, the first of each', () => {
  const session = (id, friend) => ({
    id,
    session: {
      guests: [
        { user: { id, login: `user${id}`, stream: { viewersCount: 7, collaborationViewersCount: 15 } } },
        { user: { id: friend, login: `user${friend}`, stream: { viewersCount: 5 } } }
      ]
    }
  })
  // Sessions of channels that weren't asked for, a second session of one
  // that was, and anything past the last requested one are never read
  const unread = id => ({ id, get session() { throw new Error(`read session ${id}`) } })
  const result = parseTwitchCollaborations([
    unread('3'),
    session('1', '9'),
    unread('1'),
    { id: '2', session: null },
    unread('4')
  ], ['1', '2'])
  assert.deepEqual([...result.keys()], ['1'])
  assert.deepEqual(result.get('1').collaborators.map(channel => channel.id), ['9'])
  assert.equal(result.get('1').collaborationViewerCount, 15)
})

test('fails for errors that leave no data', async () => {
  await assert.rejects(fetchTwitchChannels(async () => new Response('', { status: 503 }), ['1']), /HTTP 503/)
  await assert.rejects(fetchTwitchChannels(async () => Response.json({ errors: [{ message: 'failed' }] }), ['1']), /no data/)
  // A failed list of channels isn't an empty one, which would clear their cached items
  await assert.rejects(fetchTwitchChannels(async () => Response.json({ data: { users: null }, errors: [{ message: 'failed' }] }), ['1']), /no channels/)
})

test('notifications only lead to the live page of a valid channel, one per broadcast', () => {
  assert.deepEqual(getTwitchLiveNotificationTarget('Streamer', '123'), {
    kind: 'live',
    path: '/external-media',
    query: { url: 'https://www.twitch.tv/streamer', stream: '123' }
  })
  assert.equal(getTwitchLiveNotificationTarget('../settings', '123'), null)
  assert.equal(getTwitchLiveNotificationTarget('streamer', '1&url=https://example.test'), null)
  assert.equal(getTwitchLiveNotificationTarget({ login: 'streamer' }, '123'), null)
})

test('loads channels with all-digit logins by their login, not as user IDs', async () => {
  const { default: twitch } = await import('../../src/platforms/twitch.js')
  const requests = []
  const fetcher = async (_url, options) => {
    requests.push(JSON.parse(options.body).variables)
    return Response.json({ data: { user: { id: '987', login: '123456', displayName: 'Digits' } } })
  }

  assert.equal(twitch.parseChannelUrl('https://www.twitch.tv/123456'), '@123456')
  assert.equal(twitch.parseChannelUrl('https://www.twitch.tv/Streamer'), 'streamer')
  assert.equal(twitch.parseChannelUrl('https://www.twitch.tv/streamer/videos?filter=archives'), 'streamer')
  // Clips and videos aren't pages of the channel
  assert.equal(twitch.parseChannelUrl('https://www.twitch.tv/streamer/clip/Some-Slug_1'), null)
  assert.equal(twitch.parseChannelUrl('https://www.twitch.tv/streamer/v/123'), null)
  assert.equal((await twitch.getChannel(fetcher, '@123456'))?.id, '987')
  await twitch.getChannel(fetcher, '987')
  assert.deepEqual(requests, [{ login: '123456' }, { id: '987' }])
})

test('loads the title, start, viewers, category and fellow streamers of a live stream, nothing while it is offline', async () => {
  const requests = []
  const respond = (data, sessions = []) => async (_url, options) => {
    const body = JSON.parse(options.body)
    requests.push(body)
    const collaborations = { guestStarChannelCollaboration: sessions }
    return Response.json({ data: body.query.includes('user(') ? { ...data, ...(body.variables.ids ? collaborations : {}) } : collaborations })
  }
  const session = {
    id: '1001',
    session: {
      guests: [
        { user: { id: '1001', login: 'streamer', displayName: 'Streamer', stream: { viewersCount: 1234, collaborationViewersCount: 1300 } } },
        { user: { id: '2002', login: 'friend', displayName: 'Friend', profileImageURL: 'https://cdn.example.test/friend.png', stream: { viewersCount: 66 } } }
      ]
    }
  }
  const live = {
    user: {
      id: '1001',
      stream: {
        title: ' Stream title ',
        createdAt: '2026-01-02T03:04:05Z',
        viewersCount: 1234,
        game: { displayName: 'Just Chatting', slug: 'just-chatting' }
      }
    }
  }
  const expected = {
    channelId: '1001',
    title: 'Stream title',
    startedAt: Date.parse('2026-01-02T03:04:05Z'),
    viewerCount: 1234,
    category: 'Just Chatting',
    categoryId: 'just-chatting',
    collaborators: [{ id: '2002', name: 'Friend', url: 'https://www.twitch.tv/friend', avatar: 'https://cdn.example.test/friend.png', viewerCount: 66 }],
    collaborationViewerCount: 1300
  }
  // The first answer names the channel, whose sessions load then
  assert.deepEqual(await fetchTwitchStreamInfo(respond(live, [session]), 'streamer'), expected)
  assert.deepEqual(requests.map(request => request.variables), [{ login: 'streamer' }, { ids: ['1001'] }])
  // Later ones ask for both at once
  requests.length = 0
  assert.deepEqual(await fetchTwitchStreamInfo(respond(live, [session]), 'streamer', undefined, '1001'), expected)
  assert.deepEqual(requests.map(request => request.variables), [{ login: 'streamer', ids: ['1001'] }])
  // A channel that streams alone has no fellow streamers
  const { collaborators, collaborationViewerCount, ...alone } = expected
  assert.deepEqual(await fetchTwitchStreamInfo(respond(live), 'streamer', undefined, '1001'), alone)
  // A slug that is not a category address only names the category.
  assert.deepEqual(
    await fetchTwitchStreamInfo(respond({ user: { id: '1001', stream: { title: ' ', createdAt: 'never', viewersCount: null, game: { displayName: 'Chess', slug: '../chess' } } } }), 'streamer'),
    { channelId: '1001', category: 'Chess' }
  )
  assert.equal(await fetchTwitchStreamInfo(respond({ user: { id: '1001', stream: null } }), 'streamer'), null)
  assert.equal(await fetchTwitchStreamInfo(respond({ user: null }), 'streamer'), null)
})

test('keeps at most 500 chapters of a video and stops reading its markers there', () => {
  const channel = { id: '1001', login: 'streamer', name: 'Streamer' }
  // Markers that name no chapter or go backwards don't use up the cap
  const edges = [
    { node: { description: '', positionMilliseconds: 0 } },
    ...Array.from({ length: 600 }, (_, index) => ({
      node: { description: `Game ${index}`, positionMilliseconds: index * 60_000 }
    }))
  ]
  // A marker back at the start is skipped too, so Game 499 is the 500th chapter
  edges.splice(2, 0, { node: { description: 'Backwards', positionMilliseconds: 0 } })
  let readPastCap = 0
  // The very next marker after the cap: reading even one marker too far trips this
  edges.splice(502, 0, { get node() { readPastCap++; return { description: 'Past the cap', positionMilliseconds: 501 * 60_000 } } })

  const [video] = parseTwitchVideo(
    { id: '20', title: 'VOD', lengthSeconds: 600 * 60, moments: { edges } },
    channel
  )

  assert.equal(video.chapters.length, 500)
  assert.deepEqual(video.chapters[0], { title: 'Game 0', startSeconds: 0 })
  assert.deepEqual(video.chapters.at(-1), { title: 'Game 499', startSeconds: 499 * 60 })
  assert.equal(readPastCap, 0)
})

test('caps chapter titles at a display length a category name stays under', () => {
  const channel = { id: '1001', login: 'streamer', name: 'Streamer' }
  const [video] = parseTwitchVideo(
    {
      id: '20',
      title: 'VOD',
      lengthSeconds: 3600,
      moments: {
        edges: [
          { node: { description: 'x'.repeat(100_000), positionMilliseconds: 0 } },
          { node: { description: 'ignored', positionMilliseconds: 60_000, details: { game: { displayName: 'y'.repeat(100_000) } } } },
          { node: { description: ' Just Chatting ', positionMilliseconds: 120_000 } },
          // The cut falls inside the emoji, which leaves no orphaned half behind
          { node: { description: `${'z'.repeat(199)}🎉more`, positionMilliseconds: 180_000 } }
        ]
      }
    },
    channel
  )
  assert.deepEqual(video.chapters.map(chapter => chapter.title), [
    'x'.repeat(200),
    'y'.repeat(200),
    'Just Chatting',
    'z'.repeat(199)
  ])
})

test('caps category names at a display length, keeping the slug that addresses the category', () => {
  const channel = { id: '1001', login: 'streamer', name: 'Streamer' }
  const categoryOf = game => parseTwitchVideo({ id: '20', title: 'VOD', game }, channel)[0]
  const absurd = categoryOf({ displayName: 'x'.repeat(100_000), slug: 'chess' })
  assert.equal(absurd.category, 'x'.repeat(200))
  assert.equal(absurd.categoryId, 'chess')
  // The cut falls inside the emoji, which leaves no orphaned half behind
  assert.equal(categoryOf({ displayName: `${'z'.repeat(199)}🎉more` }).category, 'z'.repeat(199))
  assert.equal(categoryOf({ displayName: ' Just Chatting ', slug: 'just-chatting' }).category, 'Just Chatting')
  // A name of only spaces names no category
  const unnamed = categoryOf({ displayName: '   ', slug: 'chess' })
  assert.equal('category' in unnamed, false)
  assert.equal('categoryId' in unnamed, false)
})

test('totals at most 5000 muted segments of a video and stops reading them there', () => {
  const channel = { id: '1001', login: 'streamer', name: 'Streamer' }
  // Broken segments and ones past the end don't use up the cap
  const nodes = [
    { offset: null, duration: 60 },
    { offset: 0, duration: 0 },
    { offset: 999_999, duration: 60 },
    // Out of order and overlapping, so the total still counts each second once
    ...Array.from({ length: 6000 }, (_, index) => ({ offset: (5999 - index) * 10, duration: 10 }))
  ]
  let readPastCap = 0
  // The very next segment after the cap: reading even one too far trips this
  Object.defineProperty(nodes, 5003, {
    get () { readPastCap++; return { offset: 0, duration: 10 } }
  })

  const [video] = parseTwitchVideo(
    { id: '20', title: 'VOD', lengthSeconds: 60_000, muteInfo: { mutedSegmentConnection: { nodes } } },
    channel
  )

  // The 5000 kept segments cover the last 50000 seconds, 10s each
  assert.equal(video.mutedSeconds, 50_000)
  assert.equal(readPastCap, 0)
})

test('caps a channel display name at a display length, keeping the login that addresses it', () => {
  // The name is retained and rendered on every card of the channel, while
  // its page is addressed by login and ID, like a category by its slug
  const absurd = parseChannel({ id: '1001', login: 'Streamer', displayName: 'x'.repeat(100_000) })
  assert.equal(absurd.name, 'x'.repeat(200))
  assert.equal(absurd.login, 'streamer')
  // The cut falls inside the emoji, which leaves no orphaned half behind
  assert.equal(parseChannel({ id: '1001', login: 'streamer', displayName: `${'z'.repeat(199)}🎉more` }).name, 'z'.repeat(199))
  assert.equal(parseChannel({ id: '1001', login: 'streamer', displayName: ' Streamer ' }).name, 'Streamer')
  // Without a name, the login names the channel, as before
  assert.equal(parseChannel({ id: '1001', login: 'Streamer', displayName: '   ' }).name, 'Streamer')
})
