import assert from 'node:assert/strict'
import test from 'node:test'

import { normalizeChannelHandle, withDecodedChannelHandle } from '../../src/renderer/helpers/feed-metadata.js'
import { boundInvidiousEntryText } from '../../src/renderer/helpers/api/invidious-feed-parsers.js'

test('decodes a percent-encoded channel handle for the resolvers', () => {
  assert.equal(
    withDecodedChannelHandle('https://www.youtube.com/%40examplechannel/videos'),
    'https://www.youtube.com/@examplechannel/videos')
  assert.equal(
    withDecodedChannelHandle('https://www.youtube.com/%40examplechannel'),
    'https://www.youtube.com/@examplechannel')
  // Addresses without an encoded handle stay as they are
  assert.equal(
    withDecodedChannelHandle('https://www.youtube.com/@examplechannel/videos'),
    'https://www.youtube.com/@examplechannel/videos')
  assert.equal(
    withDecodedChannelHandle('https://www.youtube.com/c/Some%20Name'),
    'https://www.youtube.com/c/Some%20Name')
  assert.equal(withDecodedChannelHandle('not a url'), 'not a url')
})

test('keeps only handles YouTube could have issued', () => {
  assert.equal(normalizeChannelHandle(' @example.channel-1 '), '@example.channel-1')
  assert.equal(normalizeChannelHandle('@' + 'a'.repeat(30)), '@' + 'a'.repeat(30))
  assert.equal(normalizeChannelHandle('@汉'), '@汉')
  // A server's absurd, punctuated, or bidi-carrying text is no handle, and
  // kept whole it would be stored with the subscription and shown on cards
  assert.equal(normalizeChannelHandle('@' + 'a'.repeat(31)), null)
  assert.equal(normalizeChannelHandle('@' + 'a'.repeat(100_000)), null)
  assert.equal(normalizeChannelHandle('@abc\u202Edef'), null)
  assert.equal(normalizeChannelHandle('@abc\u0001def'), null)
  assert.equal(normalizeChannelHandle('@a!b$c'), null)
  assert.equal(normalizeChannelHandle(42), null)
})

test('drops an absurd handle from a search or feed entry, keeping a real one', () => {
  const entry = boundInvidiousEntryText({
    type: 'channel',
    handle: '@' + 'a'.repeat(100_000),
    channelHandle: '@abc\u202E' + 'b'.repeat(5_000)
  })
  assert.equal(entry.handle, null)
  assert.equal(entry.channelHandle, null)
  assert.equal(boundInvidiousEntryText({ handle: '@examplechannel' }).handle, '@examplechannel')
  assert.equal(boundInvidiousEntryText({ channelHandle: '@examplechannel' }).channelHandle, '@examplechannel')
})
