import assert from 'node:assert/strict'
import test from 'node:test'

import { withDecodedChannelHandle } from '../../src/renderer/helpers/feed-metadata.js'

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
