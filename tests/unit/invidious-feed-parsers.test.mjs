import assert from 'node:assert/strict'
import test from 'node:test'

import { createInvidiousFeedParsers, normalizeEntryCounts } from '../../src/renderer/helpers/api/invidious-feed-parsers.js'
import { withYouTubeTextLanguage } from '../../src/renderer/helpers/youtube-text.js'
import {
  getSubscriptionVideoSortTimestamp,
  reconcileFetchedSubscriptionEntries
} from '../../src/renderer/helpers/subscription-entries.js'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const CHANNEL_ID = 'UCaaaaaaaaaaaaaaaaaaaaaa'
// A channel's first fetch has no previous fetch time and falls back to the clock
const firstFetch = Date.now()
const scheduledTime = firstFetch + 90 * DAY

const { normalizeInvidiousRecommendedVideos, normalizeInvidiousSubscriptionFeed } = createInvidiousFeedParsers(() => 'https://invidious.example')

test('preserves unknown Invidious post comment counts without losing known zero and one counts', () => {
  const posts = normalizeInvidiousSubscriptionFeed('posts', {
    comments: [undefined, null, 0, 1].map((replyCount, index) => ({
      commentId: `post-${index}`,
      contentHtml: 'A community update',
      authorThumbnails: [],
      publishedText: '1 day ago',
      ...(replyCount !== undefined && { replyCount })
    }))
  }, CHANNEL_ID)

  assert.deepEqual(posts.map(post => post.commentCount), [null, null, 0, 1])
})

/**
 * Invidious has no publication text for upcoming entries and reports the time
 * it parsed the channel page instead.
 * @param {number} fetchTime
 * @param {object[]} [newVideos]
 */
function fetchChannel(fetchTime, newVideos = []) {
  return normalizeInvidiousSubscriptionFeed('videos', {
    videos: [
      ...newVideos,
      {
        videoId: 'upcoming',
        authorId: CHANNEL_ID,
        isUpcoming: true,
        liveNow: false,
        published: Math.floor(fetchTime / 1000),
        premiereTimestamp: Math.floor(scheduledTime / 1000)
      },
      {
        videoId: 'older',
        authorId: CHANNEL_ID,
        isUpcoming: false,
        liveNow: false,
        published: Math.floor((firstFetch - 5 * DAY) / 1000),
        premiereTimestamp: 0
      }
    ]
  }, CHANNEL_ID)
}

test('keeps an upcoming Invidious entry at its first-seen position across refreshes', () => {
  let cache = reconcileFetchedSubscriptionEntries(fetchChannel(firstFetch), null, 'videoId', null)
  let cacheTimestamp = firstFetch
  const firstSeen = cache.find(video => video.videoId === 'upcoming').subscriptionFeedPublished

  for (const days of [1, 2, 7]) {
    const fetchTime = firstFetch + days * DAY
    const uploaded = {
      videoId: `uploaded-${days}`,
      authorId: CHANNEL_ID,
      isUpcoming: false,
      liveNow: false,
      published: Math.floor((fetchTime - 2 * HOUR) / 1000),
      premiereTimestamp: 0
    }
    cache = reconcileFetchedSubscriptionEntries(fetchChannel(fetchTime, [uploaded]), cache, 'videoId', cacheTimestamp)
    cacheTimestamp = fetchTime

    assert.equal(cache.find(video => video.videoId === 'upcoming').subscriptionFeedPublished, firstSeen)

    const order = cache
      .toSorted((a, b) => getSubscriptionVideoSortTimestamp(b, false, fetchTime) -
        getSubscriptionVideoSortTimestamp(a, false, fetchTime))
      .map(video => video.videoId)
    assert.deepEqual(order.slice(0, 2), [`uploaded-${days}`, 'upcoming'])
  }
})

test('reads the views and dates of recommended videos, which Invidious and Yattee format differently', () => {
  const published = Date.UTC(2026, 10, 23, 11, 33)
  const videos = [
    // Invidious
    { viewCountText: '524K', published: '2026-11-23T11:33:00Z', lengthSeconds: 1248 },
    { viewCountText: '1.2B', published: '2026-11-23T11:33:00Z', lengthSeconds: 1248 },
    // Unknown views and date
    { viewCountText: '0', published: '', lengthSeconds: 1248 },
    // A live stream, whose count is its viewers
    { viewCountText: '1.1K', published: '', lengthSeconds: 0 },
    // Yattee
    { viewCount: 524000, viewCountText: '524K views', published: published / 1000, lengthSeconds: 1248 },
  ]
  // Turkish abbreviates thousands as "B", but the servers' counts are always English
  withYouTubeTextLanguage('tr', () => normalizeInvidiousRecommendedVideos(videos))

  assert.deepEqual(videos.map(video => [video.viewCount, video.published]), [
    [524_000, published],
    [1_200_000_000, published],
    [undefined, undefined],
    [undefined, undefined],
    [524_000, published],
  ])
})

test('keeps community posts whose instance left fields out or sent them in another shape', () => {
  const posts = normalizeInvidiousSubscriptionFeed('posts', {
    comments: [
      null,
      { commentId: 'no-text', publishedText: 42 },
      { commentId: 'bad-thumbnails', contentHtml: 'Hi', authorThumbnails: [{ url: 42 }, null] },
      { commentId: 'image', contentHtml: 'Hi', authorThumbnails: [], attachment: { type: 'image' } },
      { commentId: 'poll', contentHtml: 'Hi', authorThumbnails: [], attachment: { type: 'poll', choices: [null, { text: 'Yes', image: 'nope' }] } },
      { commentId: 'multi', contentHtml: 'Hi', authorThumbnails: [], attachment: { type: 'multiImage', images: [null, [{ url: 'https://i.ytimg.com/x.jpg' }]] } },
    ]
  }, CHANNEL_ID)

  assert.equal(posts.length, 6)
  assert.equal(posts[0].postText, '')
  assert.deepEqual(posts[1].authorThumbnails, [])
  assert.deepEqual(posts[2].authorThumbnails, [{ url: null }])
  assert.deepEqual(posts[3].postContent, { type: 'image', content: [] })
  assert.deepEqual(posts[4].postContent.content, [
    { text: undefined, image: undefined },
    { text: 'Yes', image: undefined },
  ])
  assert.equal(posts[5].postContent.content[0].length, 0)
  assert.equal(posts[5].postContent.content[1][0].url, 'https://invidious.example/ggpht/x.jpg')
})

test('keeps recommended and subscription videos whose counts and dates arrive in another shape', () => {
  const seconds = Math.floor(Date.UTC(2026, 10, 23, 11, 33) / 1000)
  const recommended = [
    // The count as a number, the date as seconds in text
    { viewCountText: 524_000, published: String(seconds), lengthSeconds: 1248 },
    { viewCountText: -1, published: true, lengthSeconds: 1248 },
    { viewCountText: '1K', published: Number.NaN, lengthSeconds: 1248 },
    { viewCountText: '2K', isUpcoming: true, premiereTimestamp: 'soon', lengthSeconds: 0 },
    // An unknown count in the count field falls back to its text
    { viewCount: -1, viewCountText: '3K', published: '-5', lengthSeconds: 1248 },
    { viewCount: '4000', published: '2026', lengthSeconds: 1248 },
    // A day the month does not have is no date, not one in the next month
    { viewCount: 5, published: '2026-02-31T10:00:00Z', lengthSeconds: 1248 },
  ]
  normalizeInvidiousRecommendedVideos(recommended)
  assert.deepEqual(recommended.map(video => [video.viewCount, video.published]), [
    [524_000, seconds * 1000],
    [undefined, undefined],
    [1000, undefined],
    [undefined, undefined],
    [3000, undefined],
    [4000, Date.UTC(2026, 0, 1)],
    [5, undefined],
  ])

  const feed = normalizeInvidiousSubscriptionFeed('videos', {
    videos: [
      { videoId: 'text-seconds', published: String(seconds) },
      { videoId: 'iso', published: '2026-11-23T11:33:00Z' },
      { videoId: 'garbage', published: 'not a date' },
      { videoId: 'upcoming', isUpcoming: true, premiereTimestamp: null, published: seconds },
      { videoId: 'upcoming-text', isUpcoming: true, premiereTimestamp: String(seconds), published: 0, viewCount: '12K' },
    ]
  }, CHANNEL_ID)
  assert.deepEqual(feed.map(video => video.published),
    [seconds * 1000, seconds * 1000, undefined, undefined, seconds * 1000])
  assert.equal(feed[4].viewCount, 12_000)
})

test('reads video lengths as seconds, not as text the card would show whole', () => {
  const lengths = [1248, '1248', ' 61.9 ', 'x'.repeat(1000), -5, 1e100, null, 0]
  const expected = [1248, 1248, 61, '', '', '', '', 0]

  const recommended = lengths.map(lengthSeconds => ({ lengthSeconds }))
  normalizeInvidiousRecommendedVideos(recommended)
  assert.deepEqual(recommended.map(video => video.lengthSeconds), expected)

  const shorts = normalizeInvidiousSubscriptionFeed('shorts', {
    videos: lengths.map(lengthSeconds => ({ lengthSeconds }))
  }, CHANNEL_ID)
  assert.deepEqual(shorts.map(video => video.lengthSeconds), expected)

  const [post] = normalizeInvidiousSubscriptionFeed('posts', {
    comments: [{
      commentId: 'post',
      contentHtml: 'Hi',
      authorThumbnails: [],
      attachment: { type: 'video', videoId: 'shared', lengthSeconds: 'x'.repeat(1000) }
    }]
  }, CHANNEL_ID)
  assert.equal(post.postContent.content.lengthSeconds, '')

  // A length the instance left out stays out, as live entries have none
  const [live] = normalizeInvidiousSubscriptionFeed('videos', {
    videos: [{ videoId: 'live', liveNow: true }]
  }, CHANNEL_ID)
  assert.equal('lengthSeconds' in live, false)
})

test('oversized subscription feed pages and post attachments examine only a page', () => {
  const HUGE = 100_000
  const videos = Array.from({ length: HUGE }, (_, index) => ({ videoId: `v${index}` }))
  assert.equal(normalizeInvidiousSubscriptionFeed('videos', { videos }, CHANNEL_ID).length, 100)
  assert.equal(normalizeInvidiousSubscriptionFeed('shorts', { videos }, CHANNEL_ID).length, 100)

  const posts = normalizeInvidiousSubscriptionFeed('posts', {
    comments: [
      {
        commentId: 'post-0',
        contentHtml: 'x',
        authorThumbnails: Array.from({ length: HUGE }, () => ({ url: 'https://images.example/a.jpg' })),
        attachment: {
          type: 'multiImage',
          images: Array.from({ length: HUGE }, () => [{ url: 'https://images.example/i.jpg' }])
        }
      },
      ...Array.from({ length: HUGE }, (_, index) => ({
        commentId: `post-${index + 1}`,
        contentHtml: 'x',
        authorThumbnails: []
      }))
    ]
  }, CHANNEL_ID)
  assert.equal(posts.length, 100)
  assert.equal(posts[0].authorThumbnails.length, 32)
  assert.equal(posts[0].postContent.content.length, 32)

  const poll = normalizeInvidiousSubscriptionFeed('posts', {
    comments: [{
      commentId: 'poll',
      contentHtml: 'x',
      authorThumbnails: [],
      attachment: { type: 'poll', choices: Array.from({ length: HUGE }, () => ({ text: 'choice' })) }
    }]
  }, CHANNEL_ID)
  assert.equal(poll[0].postContent.content.length, 32)
})

test('bounds thumbnail lists and addresses in subscription feeds and post attachments', () => {
  const big = 'x'.repeat(200_000)
  const atCap = `https://images.example/${'a'.repeat(8192 - 'https://images.example/'.length)}`
  const feed = normalizeInvidiousSubscriptionFeed('videos', {
    videos: [{
      videoId: 'big',
      videoThumbnails: [
        { url: atCap },
        { url: `https://images.example/${big}` },
        ...Array.from({ length: 100_000 }, () => ({ url: 'https://images.example/a.jpg' }))
      ],
      authorThumbnails: Array.from({ length: 100_000 }, () => ({ url: big }))
    }, {
      videoId: 'wrong-shape',
      videoThumbnails: big,
      authorThumbnails: big
    }]
  }, CHANNEL_ID)
  // The first 32 are examined, the oversized address among them dropped,
  // and an address exactly at the bound kept whole.
  assert.equal(feed[0].videoThumbnails.length, 31)
  assert.equal(feed[0].videoThumbnails[0].url, atCap)
  assert.deepEqual(feed[0].authorThumbnails, [])
  // A thumbnail field in another shape is no list, not text to cache whole.
  assert.deepEqual(feed[1].videoThumbnails, [])
  assert.deepEqual(feed[1].authorThumbnails, [])

  const posts = normalizeInvidiousSubscriptionFeed('posts', {
    comments: [
      {
        commentId: 'video-post',
        contentHtml: 'Hi',
        authorThumbnails: [{ url: `https://i.ytimg.com/${big}` }, { url: 'https://i.ytimg.com/a.jpg' }],
        attachment: {
          type: 'video',
          videoId: 'shared',
          authorThumbnails: Array.from({ length: 100_000 }, () => ({ url: big }))
        }
      },
      {
        commentId: 'playlist-post',
        contentHtml: 'Hi',
        authorThumbnails: [],
        attachment: {
          type: 'playlist',
          playlistId: 'PLx',
          playlistThumbnail: big,
          videos: Array.from({ length: 100_000 }, (_, index) => ({
            videoId: `v${index}`,
            title: big,
            videoThumbnails: [{ url: big }]
          }))
        }
      }
    ]
  }, CHANNEL_ID)
  assert.deepEqual(posts[0].authorThumbnails.map(thumbnail => thumbnail.url),
    [null, 'https://invidious.example/ggpht/a.jpg'])
  assert.equal(posts[0].postContent.content.authorThumbnails.length, 32)
  assert.ok(posts[0].postContent.content.authorThumbnails.every(thumbnail => thumbnail.url === null))
  assert.equal(posts[1].postContent.content.playlistThumbnail, '')
  assert.equal(posts[1].postContent.content.videos.length, 100)
  assert.equal(posts[1].postContent.content.videos[0].title.length, 500)
  assert.deepEqual(posts[1].postContent.content.videos[0].videoThumbnails, [])

  const wrongShape = normalizeInvidiousSubscriptionFeed('posts', {
    comments: [{
      commentId: 'wrong-shape',
      contentHtml: 'Hi',
      authorThumbnails: [],
      attachment: { type: 'playlist', playlistId: 'PLy', videos: big, videoThumbnails: big }
    }, {
      commentId: 'wrong-shape-video',
      contentHtml: 'Hi',
      authorThumbnails: [],
      attachment: { type: 'video', videoId: 'shared', authorThumbnails: big }
    }]
  }, CHANNEL_ID)
  assert.deepEqual(wrongShape[0].postContent.content.videos, [])
  assert.deepEqual(wrongShape[0].postContent.content.videoThumbnails, [])
  assert.deepEqual(wrongShape[1].postContent.content.authorThumbnails, [])
})

test('cuts absurd entry and post text an instance sends, keeping real text whole', () => {
  const big = 'x'.repeat(200_000)
  const feed = normalizeInvidiousSubscriptionFeed('videos', {
    videos: [
      { videoId: 'big', title: big, author: big, description: big },
      { videoId: 'real', title: 't'.repeat(500), author: 'a'.repeat(200), description: 'd'.repeat(5000) },
    ]
  }, CHANNEL_ID)
  assert.deepEqual(feed.map(video => [video.title.length, video.author.length, video.description.length]),
    [[500, 200, 5000], [500, 200, 5000]])

  const posts = normalizeInvidiousSubscriptionFeed('posts', {
    comments: [{
      commentId: 'post',
      contentHtml: big,
      author: big,
      likeCount: 'many',
      replyCount: -1,
      attachment: { type: 'poll', totalVotes: 1e100, choices: [{ text: big }, { text: 'Yes' }] }
    }]
  }, CHANNEL_ID)
  assert.equal(posts[0].postText.length, 20_000)
  assert.equal(posts[0].author.length, 200)
  assert.equal(posts[0].voteCount, undefined)
  assert.equal(posts[0].commentCount, null)
  assert.equal(posts[0].postContent.totalVotes, 0)
  assert.deepEqual(posts[0].postContent.content.map(choice => choice.text.length), [500, 3])
})

test('normalizes entry counts an instance sends in another shape', () => {
  // A fraction reaches the plural choice, which throws in some locales, a
  // huge number formats hundreds of characters long, and a playlist card
  // renders a string count whole.
  const channel = normalizeEntryCounts({ type: 'channel', subCount: 1.5, videoCount: -1, totalViews: 1e100 })
  assert.deepEqual([channel.subCount, channel.videoCount, channel.totalViews], [1, undefined, null])

  const hashtag = normalizeEntryCounts({ type: 'hashtag', channelCount: '9'.repeat(100_000), videoCount: 3400 })
  assert.deepEqual([hashtag.channelCount, hashtag.videoCount], [undefined, 3400])

  // A playlist's -1 is the unknown count its card shows as ∞, kept whole,
  // as are real counts, including zero.
  const playlist = normalizeEntryCounts({ type: 'playlist', playlistId: 'PLx', videoCount: -1, channelCount: -1, viewCount: -1 })
  assert.deepEqual([playlist.videoCount, playlist.channelCount, playlist.viewCount], [-1, undefined, -1])
  // Another entry merely carrying a playlistId keeps no -1.
  const channelWithPlaylist = normalizeEntryCounts({ type: 'channel', playlistId: 'PLx', videoCount: -1 })
  assert.equal(channelWithPlaylist.videoCount, undefined)
  // A view count is floored, read from compact text, or unknown when absurd.
  assert.equal(normalizeEntryCounts({ type: 'video', viewCount: 1.5 }).viewCount, 1)
  assert.equal(normalizeEntryCounts({ type: 'video', viewCount: '1.2K' }).viewCount, 1200)
  assert.equal(normalizeEntryCounts({ type: 'video', viewCount: 1e100 }).viewCount, undefined)
  const rated = normalizeEntryCounts({ type: 'video', likeCount: 1.5, dislikeCount: '9'.repeat(1000) })
  assert.deepEqual([rated.likeCount, rated.dislikeCount], [1, null])
  const real = normalizeEntryCounts({ type: 'channel', subCount: 0, videoCount: 34 })
  assert.deepEqual([real.subCount, real.videoCount], [0, 34])
  assert.deepEqual(normalizeEntryCounts({ type: 'video' }), { type: 'video' })
})
