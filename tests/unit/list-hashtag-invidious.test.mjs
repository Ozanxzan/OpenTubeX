import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const source = readFileSync(
  new URL('../../src/renderer/components/FtListHashtag/FtListHashtag.vue', import.meta.url),
  'utf8'
)
const code = source.slice(
  source.indexOf('/** @type {string} */\nconst title'),
  source.indexOf('\nconst formattedChannelCount')
)

function parse(data) {
  return vm.runInNewContext(`${code}\n;({ title, channelCount, videoCount, url })`, {
    props: { data },
  })
}

test('a hashtag result in another shape reads as empty fields', () => {
  // Search results are only checked for their type, so an instance can send
  // a non-string title (which crashed on substring) and counts that are not
  // finite numbers (which showed a count label with no number in it).
  for (const broken of ['many', Infinity, NaN, null, undefined, {}, -1, 0]) {
    const parsed = parse({ type: 'hashtag', title: 42, channelCount: broken, videoCount: broken })

    assert.equal(parsed.title, '', String(broken))
    assert.equal(parsed.channelCount, null, String(broken))
    assert.equal(parsed.videoCount, null, String(broken))
    assert.equal(parsed.url, '/hashtag/')
  }
})

test('a complete hashtag result keeps its fields', () => {
  const parsed = parse({ type: 'hashtag', title: '#cats', channelCount: 12, videoCount: 3400 })

  assert.equal(parsed.title, '#cats')
  assert.equal(parsed.channelCount, 12)
  assert.equal(parsed.videoCount, 3400)
  assert.equal(parsed.url, '/hashtag/cats')
})
