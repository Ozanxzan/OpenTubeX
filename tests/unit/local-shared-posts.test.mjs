import assert from 'node:assert/strict'
import test from 'node:test'
import { YT } from 'youtubei.js'
import { createLocalFeedParsers } from '../../src/renderer/helpers/api/local-feed-parsers.js'

const { parseLocalCommunityPosts } = createLocalFeedParsers(() => false)

const SHARER_ID = 'UCMDQxm7cUx3yXkfeHa5zJIQ'
const ORIGINAL_AUTHOR_ID = 'UCMvBjCzggK1Xd5TNBxVqZwA'

const text = value => ({ runs: [{ text: value }] })
const channelEndpoint = (id, handle) => ({
  commandMetadata: { webCommandMetadata: { url: `/@${handle}`, webPageType: 'WEB_PAGE_TYPE_CHANNEL', apiUrl: '/youtubei/v1/browse' } },
  browseEndpoint: { browseId: id, canonicalBaseUrl: `/@${handle}` }
})
const avatar = name => ({ thumbnails: [{ url: `//yt3.googleusercontent.com/${name}=s76`, width: 76, height: 76 }] })

function backstagePost (postId, content, extra = {}) {
  return {
    backstagePostRenderer: {
      postId,
      authorText: { runs: [{ text: 'YouTube TV', navigationEndpoint: channelEndpoint(ORIGINAL_AUTHOR_ID, 'youtubetv') }] },
      authorThumbnail: avatar('original'),
      authorEndpoint: channelEndpoint(ORIGINAL_AUTHOR_ID, 'youtubetv'),
      contentText: text(content),
      publishedTimeText: text('1 month ago'),
      voteCount: { simpleText: '511' },
      actionButtons: { commentActionButtonsRenderer: { replyButton: { buttonRenderer: { text: { simpleText: '60' } } } } },
      ...extra
    }
  }
}

// Trimmed from a signed-out @TeamYouTube posts tab response
function sharedPost (postId, content, originalPost) {
  return {
    sharedPostRenderer: {
      postId,
      displayName: { runs: [{ text: 'YouTube Viewers', navigationEndpoint: channelEndpoint(SHARER_ID, 'YouTubeViewers') }] },
      thumbnail: avatar('sharer'),
      endpoint: channelEndpoint(SHARER_ID, 'YouTubeViewers'),
      content: text(content),
      publishedTimeText: text('shared 2 days ago'),
      navigationEndpoint: { browseEndpoint: { browseId: 'FEpost_detail', canonicalBaseUrl: `/post/${postId}` } },
      ...(originalPost && { originalPost })
    }
  }
}

function postsTab (posts) {
  return {
    contents: {
      twoColumnBrowseResultsRenderer: {
        tabs: [{
          tabRenderer: {
            selected: true,
            title: 'Posts',
            endpoint: { commandMetadata: { webCommandMetadata: { url: '/@YouTubeViewers/posts' } }, browseEndpoint: { browseId: SHARER_ID } },
            content: {
              sectionListRenderer: {
                contents: [{
                  itemSectionRenderer: {
                    contents: posts.map(post => ({ backstagePostThreadRenderer: { post } }))
                  }
                }]
              }
            }
          }
        }]
      }
    },
    header: {
      c4TabbedHeaderRenderer: { channelId: SHARER_ID, title: 'YouTube Viewers', avatar: avatar('sharer'), navigationEndpoint: channelEndpoint(SHARER_ID, 'YouTubeViewers') }
    },
    metadata: { channelMetadataRenderer: { title: 'YouTube Viewers', externalId: SHARER_ID, avatar: avatar('sharer') } }
  }
}

const image = {
  backstageImageRenderer: { image: { thumbnails: [{ url: 'https://yt3.ggpht.com/image=s640', width: 640, height: 360 }] } }
}

test('parses shared posts in page order with their original post nested instead of listed separately', () => {
  const data = postsTab([
    backstagePost('regular-1', 'A regular post'),
    sharedPost('shared-1', 'Check this out', backstagePost('original-1', 'NFL Sunday Ticket is back', { backstageAttachment: image })),
    backstagePost('regular-2', 'Another regular post')
  ])
  const channel = new YT.Channel(null, { data })
  const posts = parseLocalCommunityPosts(channel)

  assert.deepEqual(posts.map(post => post.postId), ['regular-1', 'shared-1', 'regular-2'])

  const shared = posts[1]
  assert.equal(shared.postText, 'Check this out')
  assert.equal(shared.author, 'YouTube Viewers')
  assert.equal(shared.authorId, SHARER_ID)
  assert.equal(shared.authorThumbnails[0].url, 'https://yt3.googleusercontent.com/sharer=s76')
  assert.ok(Math.abs(shared.publishedTime - (Date.now() - 2 * 86400000)) < 60000)
  assert.equal(shared.voteCount, null)
  assert.equal(shared.commentCount, null)
  assert.equal(shared.postContent.type, 'sharedPost')

  const original = shared.postContent.content
  assert.equal(original.postId, 'original-1')
  assert.equal(original.postText, 'NFL Sunday Ticket is back')
  assert.equal(original.author, 'YouTube TV')
  assert.equal(original.authorId, ORIGINAL_AUTHOR_ID)
  assert.equal(original.authorThumbnails[0].url, 'https://yt3.googleusercontent.com/original=s76')
  assert.equal(original.voteCount, 511)
  assert.equal(original.commentCount, 60)
  assert.equal(original.postContent.type, 'image')
  assert.equal(original.postContent.content[0].url, 'https://yt3.ggpht.com/image=s640')
})

test('keeps shared posts whose original post was deleted', () => {
  const channel = new YT.Channel(null, { data: postsTab([sharedPost('shared-1', '')]) })
  const [shared] = parseLocalCommunityPosts(channel)

  assert.equal(shared.postId, 'shared-1')
  assert.equal(shared.postText, '')
  assert.deepEqual(shared.postContent, { type: 'sharedPost', content: null })
})

test('uses the untranslated channel name for the header and own posts when preferred', () => {
  const data = {
    ...postsTab([sharedPost('shared-1', 'Check this out', backstagePost('original-1', 'Original post'))]),
    microformat: {
      microformatDataRenderer: {
        title: 'YouTube Viewers',
        channelProfileMicroformatDetails: { profilePage: { mainEntity: { name: 'Original Viewers ' } } }
      }
    }
  }
  const translated = createLocalFeedParsers(() => false)
  const original = createLocalFeedParsers(() => false, () => true)

  assert.equal(translated.parseLocalChannelHeader(new YT.Channel(null, { data }), true).name, 'YouTube Viewers')
  assert.equal(translated.parseLocalCommunityPosts(new YT.Channel(null, { data }))[0].author, 'YouTube Viewers')

  assert.equal(original.parseLocalChannelHeader(new YT.Channel(null, { data }), true).name, 'Original Viewers')
  const [shared] = original.parseLocalCommunityPosts(new YT.Channel(null, { data }))
  assert.equal(shared.author, 'Original Viewers')
  // Posts shared from other channels keep their own author name.
  assert.equal(shared.postContent.content.author, 'YouTube TV')
})

test('bounds the HTML Autolinker expands a post into without splitting markup', () => {
  // The runs fit the post bound, but linking every address in them
  // expands the HTML well past it
  const post = backstagePost('links-1', 'example.com '.repeat(2000))
  const [parsed] = parseLocalCommunityPosts(new YT.Channel(null, { data: postsTab([post]) }))

  assert.ok(parsed.postText.length <= 20_000)
  assert.ok(parsed.postText.endsWith('</a>'))
  assert.ok(!/<[^>]*$/.test(parsed.postText))
})

test('shows channel mentions by their name instead of the channel URL', () => {
  const post = backstagePost('mention-1', '')
  post.backstagePostRenderer.contentText = {
    runs: [
      { text: 'Thanks to ' },
      // Mentions can name the channel instead of its handle
      { text: '@Example Channel', navigationEndpoint: channelEndpoint(SHARER_ID, 'examplechannel') },
      { text: '!' }
    ]
  }
  const [parsed] = parseLocalCommunityPosts(new YT.Channel(null, { data: postsTab([post]) }))

  assert.equal(parsed.postText, `Thanks to <a href="https://www.youtube.com/channel/${SHARER_ID}">@Example Channel</a>!`)
})

const thumbnails = count => Array.from({ length: count }, (_, index) => ({
  url: `//yt3.googleusercontent.com/thumb-${index}=s76`,
  width: 76,
  height: 76
}))

function fakePost (postId, attachment) {
  return {
    type: 'BackstagePost',
    id: postId,
    content: { isEmpty: () => false, runs: [{ text: 'A post' }] },
    author: { id: ORIGINAL_AUTHOR_ID, name: 'YouTube TV', thumbnails: thumbnails(40) },
    published: { text: '1 day ago' },
    vote_count: { text: '1' },
    action_buttons: { reply_button: { text: '2' } },
    attachment
  }
}

function fakeFeed (posts) {
  return {
    memo: { getType: () => posts.map(post => ({ post })) },
    metadata: { external_id: SHARER_ID }
  }
}

test('examines only a page of an oversized local community posts response', () => {
  const posts = Array.from({ length: 150 }, (_, index) => fakePost(`post-${index}`))
  const parsed = parseLocalCommunityPosts(fakeFeed(posts))

  // A posts page holds a few dozen entries, like an Invidious page
  assert.equal(parsed.length, 100)
  assert.equal(parsed[0].postId, 'post-0')
  assert.equal(parsed[99].postId, 'post-99')
  // The author's thumbnails are bounded like an Invidious post's
  assert.equal(parsed[0].authorThumbnails.length, 32)
  assert.equal(parsed[0].authorThumbnails[0].url, 'https://yt3.googleusercontent.com/thumb-0=s76')
})

test('bounds the attachment lists of a local community post', () => {
  const choice = index => ({ text: { text: `Choice ${index}` }, image: thumbnails(40) })
  const parsed = parseLocalCommunityPosts(fakeFeed([
    fakePost('image', { type: 'BackstageImage', image: thumbnails(40) }),
    fakePost('multi', {
      type: 'PostMultiImage',
      images: Array.from({ length: 40 }, () => ({ image: thumbnails(40) }))
    }),
    fakePost('poll', {
      type: 'Poll',
      total_votes: { text: '10' },
      choices: Array.from({ length: 40 }, (_, index) => choice(index))
    }),
    fakePost('quiz', {
      type: 'Quiz',
      total_votes: { text: '10' },
      choices: Object.fromEntries(Array.from({ length: 40 }, (_, index) => [
        `choice-${index}`,
        { ...choice(index), is_correct: index === 0, explanation: { text: 'Because' } }
      ]))
    })
  ]))

  // A post carries a handful of images or choices, as on Invidious, and
  // each image a handful of thumbnail sizes
  assert.equal(parsed[0].postContent.content.length, 32)
  assert.equal(parsed[1].postContent.content.length, 32)
  assert.equal(parsed[1].postContent.content[0].length, 32)
  assert.equal(parsed[2].postContent.content.length, 32)
  assert.equal(parsed[2].postContent.content[0].image.length, 32)
  assert.equal(parsed[3].postContent.content.length, 32)
  assert.equal(parsed[3].postContent.content[0].image.length, 32)
})

test('a corrupt thumbnail does not take a local community post down with it', () => {
  const giant = { url: `https://example.com/${'a'.repeat(8192)}`, width: 4096 }
  const usable = { url: '//yt3.googleusercontent.com/thumb=s76', width: 76 }
  const post = fakePost('corrupt', { type: 'BackstageImage', image: [null, { url: 42 }, giant, usable] })
  post.author.thumbnails = [null, giant, usable]
  const [parsed] = parseLocalCommunityPosts(fakeFeed([post]))

  // The corrupt sizes are dropped, not blanked: a blanked widest size
  // would hide the usable one from the card that picks by width
  assert.deepEqual(parsed.authorThumbnails.map(thumbnail => thumbnail.url),
    ['https://yt3.googleusercontent.com/thumb=s76'])
  assert.deepEqual(parsed.postContent.content.map(thumbnail => thumbnail.url),
    ['https://yt3.googleusercontent.com/thumb=s76'])
})

test('a shared post nested absurdly deep does not recurse without end', () => {
  let post = fakePost('original')
  for (let depth = 0; depth < 50; depth++) {
    post = {
      type: 'SharedPost',
      id: `shared-${depth}`,
      content: { isEmpty: () => false, runs: [{ text: 'Shared' }] },
      thumbnail: thumbnails(1),
      published: { text: '1 day ago' },
      author: { id: SHARER_ID, name: 'YouTube Viewers' },
      original_post: post
    }
  }
  const [parsed] = parseLocalCommunityPosts(fakeFeed([post]))

  let nested = parsed
  let depth = 0
  while (nested.postContent?.content) {
    nested = nested.postContent.content
    depth++
  }
  assert.ok(depth <= 4, `shared post nested ${depth} deep`)
})

test('examines only the post a post page was opened for', () => {
  const posts = Array.from({ length: 150 }, (_, index) => fakePost(`post-${index}`))
  const feed = fakeFeed(posts)
  const parsed = parseLocalCommunityPosts(feed, feed, 1)

  assert.deepEqual(parsed.map(post => post.postId), ['post-0'])
})
