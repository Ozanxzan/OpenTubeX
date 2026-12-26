import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const source = readFileSync(
  new URL('../../src/renderer/components/FtListChannel/FtListChannel.vue', import.meta.url),
  'utf8'
)
const code = source.slice(source.indexOf('function parseData()'), source.indexOf('\n</script>'))

function parse(data) {
  const context = {
    process: { env: { SUPPORTS_LOCAL_API: true } },
    props: { data },
    name: { value: '' },
    thumbnail: { value: '' },
    id: { value: '' },
    subscriberCount: { value: null },
    videoCount: { value: null },
    handle: { value: null },
    description: { value: '' },
    isGame: { value: null },
    youtubeImageUrlToInvidious: url => url,
  }
  vm.runInNewContext(`${code}\nparseData()`, context)
  return context
}

test('a channel result without thumbnails does not crash the card', () => {
  const parsed = parse({ type: 'channel', author: 'Channel', authorId: 'UCchannel' })

  assert.equal(parsed.thumbnail.value, null)
  assert.equal(parsed.name.value, 'Channel')
  assert.equal(parsed.id.value, 'UCchannel')
  assert.equal(parsed.subscriberCount.value, null)
  assert.equal(parsed.videoCount.value, null)
  assert.equal(parsed.handle.value, null)
  assert.equal(parsed.description.value, '')
})

test('a channel result in another shape reads as empty fields', () => {
  const parsed = parse({
    type: 'channel',
    author: 42,
    authorId: null,
    authorThumbnails: { url: 'https://images.test/avatar.jpg' },
    subCount: 'many',
    channelHandle: '',
    videoCount: Number.NaN,
    description: ['text'],
  })

  assert.equal(parsed.thumbnail.value, null)
  assert.equal(parsed.name.value, '')
  assert.equal(parsed.id.value, '')
  assert.equal(parsed.subscriberCount.value, null)
  assert.equal(parsed.videoCount.value, null)
  assert.equal(parsed.handle.value, null)
  assert.equal(parsed.description.value, '')
})

test('a malformed last thumbnail falls back to the last usable one', () => {
  const parsed = parse({
    type: 'channel',
    author: 'Channel',
    authorId: 'UCchannel',
    authorThumbnails: [{ url: 'https://images.test/small.jpg' }, null, { url: 42 }],
  })

  assert.equal(parsed.thumbnail.value, 'https://images.test/small.jpg')
})

test('a complete channel result keeps its fields', () => {
  const parsed = parse({
    type: 'channel',
    author: 'Channel',
    authorId: 'UCchannel',
    authorThumbnails: [{ url: 'https://images.test/small.jpg' }, { url: 'https://images.test/large.jpg' }],
    subCount: 1200,
    channelHandle: '@channel',
    videoCount: 34,
    description: 'About',
  })

  assert.equal(parsed.thumbnail.value, 'https://images.test/large.jpg')
  assert.equal(parsed.subscriberCount.value, 1200)
  assert.equal(parsed.handle.value, '@channel')
  assert.equal(parsed.description.value, 'About')
})

test('replacing the card data reparses it and clears fields the new data lacks', () => {
  const parsed = parse({
    type: 'channel',
    author: 'Channel',
    authorId: 'UCchannel',
    authorThumbnails: [{ url: 'https://images.test/large.jpg' }],
    subCount: 1200,
    channelHandle: '@channel',
    description: 'About',
  })

  parsed.props.data = {
    type: 'channel',
    author: 'Renamed',
    authorId: 'UCchannel',
    authorThumbnails: [{ url: 'https://images.test/new.jpg' }],
    subCount: 1300,
    videoCount: 34,
  }
  vm.runInNewContext(`${code}\nparseData()`, parsed)

  assert.equal(parsed.name.value, 'Renamed')
  assert.equal(parsed.thumbnail.value, 'https://images.test/new.jpg')
  assert.equal(parsed.subscriberCount.value, 1300)
  assert.equal(parsed.handle.value, null)
  assert.equal(parsed.videoCount.value, 34)
  assert.equal(parsed.description.value, '')
  // The card must reparse when its data prop is replaced, like FtListVideo.
  assert.match(source, /watch\(\(\) => props\.data, parseData, \{ immediate: true \}\)/)
})

test('replacing local data with a sparse game result clears the old fields', () => {
  const parsed = parse({
    type: 'channel',
    dataSource: 'local',
    thumbnail: 'https://images.test/avatar.jpg',
    name: 'Channel',
    id: 'UCchannel',
    subscribers: 1200,
    videos: 34,
    handle: '@channel',
    descriptionShort: 'About',
  })

  // Game and grid channel results can leave these out, with NaN counts.
  parsed.props.data = {
    type: 'channel',
    dataSource: 'local',
    subscribers: Number.NaN,
    videos: Number.NaN,
    isGame: true,
  }
  vm.runInNewContext(`${code}\nparseData()`, parsed)

  assert.equal(parsed.thumbnail.value, '')
  assert.equal(parsed.name.value, '')
  assert.equal(parsed.id.value, '')
  assert.equal(parsed.subscriberCount.value, null)
  assert.equal(parsed.videoCount.value, null)
  assert.equal(parsed.handle.value, null)
  assert.equal(parsed.description.value, '')
  assert.equal(parsed.isGame.value, true)
  // The original-name watcher must not put an absent name back either.
  assert.match(source, /name\.value = typeof data\.name === 'string' \? data\.name : ''/)
})
