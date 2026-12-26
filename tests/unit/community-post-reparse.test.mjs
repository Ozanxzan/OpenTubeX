import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const source = readFileSync(
  new URL('../../src/renderer/components/FtCommunityPost/FtCommunityPost.vue', import.meta.url),
  'utf8'
)
const code = source.slice(
  source.indexOf('function parseCommunityData()'),
  source.indexOf('const swiperContainerRef')
)

function parse(data) {
  const context = {
    process: { env: { SUPPORTS_LOCAL_API: true } },
    props: { data },
    backendPreference: { value: 'local' },
    usesInvidiousApi: () => false,
    youtubeImageUrlToInvidious: url => url,
    getPostText: text => ({ linked: `linked:${text}`, source: text }),
    postType: { value: '' },
    postText: { value: '' },
    postTextSource: { value: '' },
    postId: { value: '' },
    authorThumbnail: { value: '' },
    postContent: { value: {} },
    author: { value: '' },
    authorId: { value: '' },
    voteCount: { value: null },
    commentCount: { value: null },
  }
  vm.runInNewContext(`${code}\nparseCommunityData()`, context)
  return context
}

const fullPost = {
  postText: 'Hello',
  postId: 'post-1',
  author: 'Channel',
  authorId: 'UCchannel',
  authorThumbnails: [
    { width: 48, url: '//images.test/small.jpg' },
    null,
    { width: 176, url: '//images.test/large.jpg' },
    { width: 999, url: 42 },
  ],
  voteCount: 1200,
  commentCount: 34,
  postContent: { type: 'image', content: [{ width: 100, url: 'https://images.test/post.jpg' }] },
}

test('a complete community post keeps its fields', () => {
  const parsed = parse(fullPost)

  assert.equal(parsed.postText.value, 'linked:Hello')
  assert.equal(parsed.postTextSource.value, 'Hello')
  assert.equal(parsed.postId.value, 'post-1')
  assert.equal(parsed.author.value, 'Channel')
  assert.equal(parsed.authorId.value, 'UCchannel')
  assert.equal(parsed.authorThumbnail.value, 'https://images.test/large.jpg')
  assert.equal(parsed.voteCount.value, 1200)
  assert.equal(parsed.commentCount.value, 34)
  assert.equal(parsed.postType.value, 'image')
})

test('replacing the card data reparses it and clears fields the new data lacks', () => {
  const parsed = parse(fullPost)

  parsed.props.data = {
    postText: 'Updated',
    postId: 'post-1',
    author: 'Renamed',
    authorId: 'UCchannel',
    voteCount: 1300,
    postContent: { type: 'multiImage', content: [[{ width: 100, url: 'https://images.test/a.jpg' }]] },
  }
  vm.runInNewContext(`${code}\nparseCommunityData()`, parsed)

  assert.equal(parsed.postText.value, 'linked:Updated')
  assert.equal(parsed.postTextSource.value, 'Updated')
  assert.equal(parsed.author.value, 'Renamed')
  assert.equal(parsed.authorThumbnail.value, '')
  assert.equal(parsed.voteCount.value, 1300)
  assert.equal(parsed.commentCount.value, null)
  assert.equal(parsed.postType.value, 'multiImage')
  // The card must reparse when its data prop is replaced, like FtListChannel,
  // and a carousel gained after mount must still be initialized.
  assert.match(source, /watch\(\[\(\) => props\.data, backendPreference\], parseCommunityData, \{ immediate: true \}\)/)
  assert.match(source, /watch\(\(\) => props\.data, \(data, previous\) => nextTick\(\(\) => initializeSwiper\(/)
  // Translation follows the reparsed text, not the first post's.
  assert.match(source, /useTextTranslation\(\(\) => postTextSource\.value/)
})

test('replacing a post with sparse or damaged data clears the old fields', () => {
  const parsed = parse(fullPost)

  parsed.props.data = {
    postText: 42,
    postId: null,
    author: ['Channel'],
    authorThumbnails: 'https://images.test/avatar.jpg',
    voteCount: Number.NaN,
    commentCount: 'many',
    postContent: null,
  }
  vm.runInNewContext(`${code}\nparseCommunityData()`, parsed)

  assert.equal(parsed.postText.value, 'linked:')
  assert.equal(parsed.postTextSource.value, '')
  assert.equal(parsed.postId.value, '')
  assert.equal(parsed.author.value, '')
  assert.equal(parsed.authorId.value, '')
  assert.equal(parsed.authorThumbnail.value, '')
  assert.equal(parsed.voteCount.value, null)
  assert.equal(parsed.commentCount.value, null)
  assert.equal(parsed.postType.value, 'text')
  assert.deepEqual({ ...parsed.postContent.value }, {})
})

test('attachment lists are bounded lists, and counts are counts', () => {
  const parsed = parse(fullPost)

  // A string would render a slide per character; a huge list, a slide each.
  parsed.props.data = {
    ...fullPost,
    voteCount: -5,
    commentCount: 12.9,
    postContent: { type: 'multiImage', content: 'x'.repeat(10000) },
  }
  vm.runInNewContext(`${code}\nparseCommunityData()`, parsed)
  assert.equal(parsed.postContent.value.content.length, 0)
  assert.equal(parsed.voteCount.value, null)
  assert.equal(parsed.commentCount.value, 12)

  parsed.props.data = {
    ...fullPost,
    postContent: { type: 'poll', content: Array.from({ length: 100 }, (_, index) => ({ text: `Choice ${index}` })) },
  }
  vm.runInNewContext(`${code}\nparseCommunityData()`, parsed)
  assert.equal(parsed.postContent.value.content.length, 32)

  // A quiz reveal and a carousel position belong to the post they were
  // made on, and a shared post never nests another shared post.
  const poll = readFileSync(
    new URL('../../src/renderer/components/FtCommunityPoll/FtCommunityPoll.vue', import.meta.url),
    'utf8'
  )
  assert.match(poll, /watch\(\(\) => props\.postId, \(\) => \{ revealAnswer\.value = false \}\)/)
  assert.match(source, /v-if="!embedded && postContent\.content"/)
  assert.match(source, /data\.postId !== previous\?\.postId/)
  // A video title that is not text must not take the card down.
  assert.match(source, /typeof rawTitle === 'string'/)
})
