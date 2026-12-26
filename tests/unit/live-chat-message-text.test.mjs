import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { Misc, YTNodes } from 'youtubei.js'

import Autolinker from 'autolinker'

import { boundLocalHtml, createLocalFeedParsers } from '../../src/renderer/helpers/api/local-feed-parsers.js'
import { mightContainAutolink } from '../../src/renderer/helpers/descriptionLinks.js'

const { parseLocalTextRuns } = createLocalFeedParsers(() => false)

const source = readFileSync(new URL('../../src/renderer/components/WatchVideoLiveChat/WatchVideoLiveChat.vue', import.meta.url), 'utf8')
function componentFunction(name, globals = {}) {
  const start = source.indexOf(`function ${name}(`)
  const functionSource = source.slice(start, source.indexOf('\n}\n', start) + 3)
  return runInNewContext(`(${functionSource})`, {
    YTNodes,
    formatLiveChatTimestamp: () => '',
    autolinker: { link: text => text },
    boundLocalHtml,
    mightContainAutolink,
    parseLocalTextRuns,
    ...globals
  })
}

const parseLiveChatMessage = componentFunction('parseLiveChatMessage')
const isLiveChatAuthorVerified = componentFunction('isLiveChatAuthorVerified')
const getLiveChatTranslationText = componentFunction('getLiveChatTranslationText')
const parseLiveChatComment = componentFunction('parseLiveChatComment', {
  getLiveChatTranslationText,
  isLiveChatAuthorVerified,
  parseLiveChatMessage,
  props: { channelId: 'channel-id' }
})
const parseLiveChatSuperChat = componentFunction('parseLiveChatSuperChat', {
  getRandomColorClass: () => 'color-class',
  getLiveChatTranslationText,
  isLiveChatAuthorVerified,
  parseLiveChatMessage
})

function simpleText(value) {
  return new Misc.Text({ simpleText: value })
}

test('parses a live-chat message represented as simple text', () => {
  const parsed = parseLiveChatComment({
    id: 'message-id',
    message: simpleText('<message>'),
    author: {
      id: 'author-id',
      name: 'Author',
      thumbnails: [{ url: 'avatar' }],
      badges: [],
      is_moderator: false
    }
  })

  assert.equal(parsed.message, '&lt;message&gt;')
})

test('parses a paid live-chat message represented as simple text', () => {
  const parsed = parseLiveChatSuperChat({
    id: 'message-id',
    message: simpleText('<paid message>'),
    purchase_amount: '$5.00',
    author: {
      id: 'author-id',
      name: 'Author',
      thumbnails: [{ url: 'avatar' }]
    }
  })

  assert.equal(parsed.message, '&lt;paid message&gt;')
  assert.equal(parsed.author.name, 'Author')
})

test('preserves the donor handle from a paid-message node', () => {
  const message = new YTNodes.LiveChatPaidMessage({
    id: 'donation',
    authorName: { simpleText: '@donor' },
    authorExternalChannelId: 'donor-channel',
    authorPhoto: { thumbnails: [{ url: 'avatar' }] },
    message: { simpleText: 'Thank you!' },
    purchaseAmountText: { simpleText: '$10.00' },
    contextMenuEndpoint: {},
    contextMenuAccessibility: { accessibilityData: { label: 'Menu' } },
    timestampUsec: '1000000'
  })

  const parsed = parseLiveChatSuperChat(message)
  assert.equal(parsed.author.name, '@donor')
  assert.equal(parsed.author.id, 'donor-channel')
  assert.equal(parsed.superChat.amount, '$10.00')
})

test('links endpoint runs even when their label has no punctuation', () => {
  const linked = []
  const parseWithAutolinker = componentFunction('parseLiveChatMessage', {
    autolinker: {
      link: text => {
        linked.push(text)
        return `<linked>${text}</linked>`
      }
    }
  })

  const parsed = parseWithAutolinker({
    runs: [{
      text: 'Watch',
      endpoint: {
        metadata: { page_type: 'WEB_PAGE_TYPE_WATCH', url: '/watch?v=dQw4w9WgXcQ' },
        payload: { videoId: 'dQw4w9WgXcQ' }
      }
    }]
  })

  assert.equal(linked.length, 1)
  assert.match(parsed, /^<linked>/)
})

test('reads redirect destinations without a scheme and escapes the ones with markup', () => {
  const redirectRun = destination => ({
    text: 'link',
    endpoint: {
      metadata: { page_type: 'WEB_PAGE_TYPE_UNKNOWN' },
      payload: { url: `https://www.youtube.com/redirect?q=${encodeURIComponent(destination)}` }
    }
  })

  // YouTube sends destinations such as these, which are not URLs on their own
  assert.equal(parseLocalTextRuns([redirectRun('example.org/shop')]), 'https://example.org/shop')
  // A port makes the host look like a scheme to the URL parser
  assert.equal(parseLocalTextRuns([redirectRun('example.org:8080/shop')]), 'https://example.org:8080/shop')
  assert.equal(parseLocalTextRuns([redirectRun('/shop')]), 'https://www.youtube.com/shop')
  assert.equal(
    parseLocalTextRuns([redirectRun('https://example.org/"><img src=https://tracker.example/p.gif>')]),
    'https://example.org/&quot;&gt;&lt;img src=https://tracker.example/p.gif&gt;'
  )
  assert.equal(parseLocalTextRuns([redirectRun('javascript:alert(1)')]), 'link')
})

test('marks live-chat authors with a VERIFIED badge as verified', () => {
  const message = new YTNodes.LiveChatTextMessage({
    id: 'message-id',
    message: { simpleText: 'Hello' },
    authorName: { simpleText: '@creator' },
    authorExternalChannelId: 'creator-channel',
    authorPhoto: { thumbnails: [{ url: 'avatar' }] },
    authorBadges: [{ liveChatAuthorBadgeRenderer: { icon: { iconType: 'VERIFIED' }, tooltip: 'VERIFIED' } }],
    contextMenuEndpoint: {},
    contextMenuAccessibility: { accessibilityData: { label: 'Menu' } },
    timestampUsec: '1000000'
  })

  assert.equal(parseLiveChatComment(message).author.isVerified, true)
})

test('a live-chat author without a thumbnail or badges does not break the chat', () => {
  const parsed = parseLiveChatComment({
    id: 'message-id',
    message: simpleText('Hello'),
    author: { id: 'author-id', name: 'Author', thumbnails: [], is_moderator: false }
  })
  assert.equal(parsed.author.thumbnailUrl, '')

  const paid = parseLiveChatSuperChat({
    id: 'paid-id',
    message: simpleText('Thanks'),
    purchase_amount: '$5.00',
    author: { id: 'author-id', name: 'Author', thumbnails: [] }
  })
  assert.equal(paid.author.thumbnailUrl, '')
})

test('bounds the HTML Autolinker expands a live-chat message into', () => {
  const parseWithAutolinker = componentFunction('parseLiveChatMessage', {
    autolinker: new Autolinker()
  })

  const parsed = parseWithAutolinker({ runs: [{ text: 'example.com '.repeat(2000) }] })

  assert.ok(parsed.length <= 20_000)
  assert.match(parsed, /<a /)
  // The cut closes the link it lands in instead of splitting its markup
  assert.equal(parsed.match(/<a /g).length, parsed.match(/<\/a>/g).length)

  // A message whose links fit stays whole
  assert.match(parseWithAutolinker({ runs: [{ text: 'see example.com' }] }), /^see <a [^>]*>example\.com<\/a>$/)
})
