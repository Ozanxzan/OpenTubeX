import assert from 'node:assert/strict'
import test from 'node:test'
import { YTNodes } from 'youtubei.js'
import { createLocalFeedParsers } from '../../src/renderer/helpers/api/local-feed-parsers.js'

const { parseLocalHashtagHeader } = createLocalFeedParsers(() => false)

function pageHeader (...metadataParts) {
  return new YTNodes.PageHeader({
    pageTitle: '#minecraft',
    content: {
      pageHeaderViewModel: {
        metadata: {
          contentMetadataViewModel: {
            metadataRows: [{ metadataParts: metadataParts.map(content => ({ text: { content } })) }],
            delimiter: '•'
          }
        }
      }
    }
  })
}

test('parses the counts of a page header', () => {
  assert.deepEqual(parseLocalHashtagHeader(pageHeader('47M videos • 5.6M channels')), {
    videoCount: 47000000,
    channelCount: 5600000
  })
})

test('parses counts split across page header metadata parts', () => {
  assert.deepEqual(parseLocalHashtagHeader(pageHeader('1.8K videos', '229 channels')), {
    videoCount: 1800,
    channelCount: 229
  })
})

test('parses the counts of a legacy hashtag header', () => {
  const header = new YTNodes.HashtagHeader({
    hashtag: { simpleText: '#cats' },
    hashtagInfoText: { simpleText: '1 video • 1 channel' }
  })

  assert.deepEqual(parseLocalHashtagHeader(header), { videoCount: 1, channelCount: 1 })
})

test('examines only the first metadata parts of an oversized hashtag header', () => {
  const filler = Array.from({ length: 40 }, () => 'filler')
  assert.deepEqual(parseLocalHashtagHeader(pageHeader(...filler, '47M videos', '5.6M channels')), {
    videoCount: null,
    channelCount: null
  })
  assert.deepEqual(parseLocalHashtagHeader(pageHeader('47M videos', '5.6M channels', ...filler)), {
    videoCount: 47000000,
    channelCount: 5600000
  })
})

test('examines only the start of an absurd hashtag header text', () => {
  const header = pageHeader(`47M videos • ${'x'.repeat(10_000)} • 5.6M channels`)
  assert.deepEqual(parseLocalHashtagHeader(header), {
    videoCount: 47000000,
    channelCount: null
  })
})
