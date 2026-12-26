import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const source = readFileSync(
  new URL('../../src/renderer/components/FtListChannel/FtListChannel.vue', import.meta.url),
  'utf8'
)
const code = source.slice(source.indexOf('function parseInvidiousData()'), source.indexOf('\n</script>'))

function parse(data) {
  const context = {
    props: { data },
    name: { value: '' },
    thumbnail: '',
    id: '',
    subscriberCount: null,
    videoCount: null,
    handle: null,
    description: '',
    youtubeImageUrlToInvidious: url => url,
  }
  vm.runInNewContext(`${code}\nparseInvidiousData()`, context)
  return context
}

test('a channel result without thumbnails does not crash the card', () => {
  const parsed = parse({ type: 'channel', author: 'Channel', authorId: 'UCchannel' })

  assert.equal(parsed.thumbnail, null)
  assert.equal(parsed.name.value, 'Channel')
  assert.equal(parsed.id, 'UCchannel')
  assert.equal(parsed.subscriberCount, null)
  assert.equal(parsed.videoCount, null)
  assert.equal(parsed.handle, null)
  assert.equal(parsed.description, '')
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

  assert.equal(parsed.thumbnail, null)
  assert.equal(parsed.name.value, '')
  assert.equal(parsed.id, '')
  assert.equal(parsed.subscriberCount, null)
  assert.equal(parsed.videoCount, null)
  assert.equal(parsed.handle, null)
  assert.equal(parsed.description, '')
})

test('a malformed last thumbnail falls back to the last usable one', () => {
  const parsed = parse({
    type: 'channel',
    author: 'Channel',
    authorId: 'UCchannel',
    authorThumbnails: [{ url: 'https://images.test/small.jpg' }, null, { url: 42 }],
  })

  assert.equal(parsed.thumbnail, 'https://images.test/small.jpg')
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

  assert.equal(parsed.thumbnail, 'https://images.test/large.jpg')
  assert.equal(parsed.subscriberCount, 1200)
  assert.equal(parsed.handle, '@channel')
  assert.equal(parsed.description, 'About')
})
