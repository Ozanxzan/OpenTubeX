import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Misc, YTNodes } from 'youtubei.js'
import { boundLocalEntryText, boundLocalHtml, createLocalFeedParsers, parseLocalShowSeasons } from '../../src/renderer/helpers/api/local-feed-parsers.js'
import { parseLocalCollaboratorItems } from '../../src/renderer/helpers/video-collaborators.js'

const fixture = JSON.parse(await readFile(new URL('../../e2e/fixtures/innertube/watch/review-channel-lockup.json', import.meta.url), 'utf8'))
const { parseLockupView, parseLocalTextRuns } = createLocalFeedParsers(() => false)
const big = 'x'.repeat(200_000)

test('cuts absurd title and author text a lockup sends, keeping real text whole', () => {
  const raw = structuredClone(fixture)
  raw.metadata.lockupMetadataViewModel.title.content = big
  raw.metadata.lockupMetadataViewModel.metadata.contentMetadataViewModel.metadataRows[0].metadataParts[0].text.content = big
  const video = parseLockupView(new YTNodes.LockupView(raw))
  assert.equal(video.title.length, 500)
  assert.equal(video.author.length, 200)
  assert.equal(video.videoId, 'sampleVid01')

  const real = structuredClone(fixture)
  real.metadata.lockupMetadataViewModel.title.content = 't'.repeat(500)
  assert.equal(parseLockupView(new YTNodes.LockupView(real)).title, 't'.repeat(500))
})

test('cuts nested post, poll, and collaborator text with their entry', () => {
  const entry = boundLocalEntryText({
    postText: big,
    author: big,
    collaborators: [{ id: 'UCa', name: big, subtitle: big }],
    postContent: {
      type: 'sharedPost',
      content: { postText: big, author: big, postContent: { type: 'poll', content: [{ text: big, explanation: big }] } }
    }
  })
  assert.equal(entry.postText.length, 20_000)
  assert.equal(entry.author.length, 200)
  assert.deepEqual(entry.collaborators.map(({ name, subtitle }) => [name.length, subtitle.length]), [[200, 500]])
  assert.equal(entry.postContent.content.postText.length, 20_000)
  assert.equal(entry.postContent.content.author.length, 200)
  assert.deepEqual(entry.postContent.content.postContent.content.map(({ text, explanation }) => [text.length, explanation.length]), [[500, 5000]])
  assert.equal(boundLocalEntryText(null), null)
})

test('caps local channel tags like the Yattee channel tags', () => {
  const { parseLocalChannelHeader } = createLocalFeedParsers(() => false)
  const tags = Array.from({ length: 150 }, (_, i) => `tag-${i}-${big}`)
  const header = parseLocalChannelHeader({
    header: { type: 'Unknown' },
    metadata: { tags: [...tags, 42, null] }
  })
  assert.equal(header.tags.length, 100)
  assert.equal(header.tags[0].length, 500)
  assert.equal(header.tags[99].startsWith('tag-99-'), true)

  const entry = boundLocalEntryText({ tags: [...tags, { text: 'not a tag' }] })
  assert.equal(entry.tags.length, 100)
  assert.equal(entry.tags.every(tag => typeof tag === 'string' && tag.length <= 500), true)

  // Blank and repeated tags, also ones the cut makes alike, are no chip
  const deduped = boundLocalEntryText({ tags: ['a', '', 'a', 42, `${big}1`, `${big}2`, 'b'] })
  assert.deepEqual(deduped.tags, ['a', 'x'.repeat(500), 'b'])
})

test('cuts description and comment HTML from text runs without splitting an emoji', () => {
  assert.equal(parseLocalTextRuns([{ text: big }]).length, 20_000)
  const cut = parseLocalTextRuns([{ text: `${'x'.repeat(19_999)}😀${big}` }])
  assert.equal(cut.length, 19_999)
  assert.equal(parseLocalTextRuns([{ text: 'real text' }]), 'real text')
})

test('cuts show season and collaborator names', () => {
  const memo = {
    getType: () => [{
      collection: {
        sub_menu_items: [{
          endpoint: { metadata: { url: 'https://www.youtube.com/playlist?season=1' }, payload: { params: 'abc' } },
          title: big
        }]
      }
    }]
  }
  assert.equal(parseLocalShowSeasons(memo)[0].title.length, 500)

  const collaborators = parseLocalCollaboratorItems([{
    title: { text: big, endpoint: { payload: { browseId: 'UCa' } } },
    subtitle: { text: `@handle ${big}` },
    leading_accessory: { image: [{ url: 'https://example.com/a.jpg' }] }
  }])
  assert.equal(collaborators[0].name.length, 200)
  assert.equal(collaborators[0].subtitle.length, 500)
  assert.equal(collaborators[0].handle, '@handle')
})

test('bounds the HTML thousands of short runs expand into without splitting markup', () => {
  // Each run's plain text is one character, within a description's
  // 5000-character bound, but its formatting expands it many times
  const formatted = parseLocalTextRuns(
    Array.from({ length: 5000 }, () => ({ text: 'x', bold: true, italics: true, strikethrough: true }))
  )
  assert.ok(formatted.length <= 20_000)
  assert.ok(formatted.endsWith('</s>'))
  assert.ok(!/<[^>]*$/.test(formatted))

  const links = parseLocalTextRuns(Array.from({ length: 5000 }, () => ({
    text: 'x',
    endpoint: { metadata: { page_type: 'WEB_PAGE_TYPE_BROWSE', url: `/${'a'.repeat(100)}` }, payload: {} }
  })))
  assert.ok(links.length <= 20_000)
  assert.ok(links.endsWith('</a>'))
  assert.ok(!/<[^>]*$/.test(links))

  // A run cut inside its label keeps its closing tag within the bound
  const cutLink = parseLocalTextRuns([{
    text: 'x',
    endpoint: { metadata: { page_type: 'WEB_PAGE_TYPE_BROWSE', url: '/example' }, payload: {} }
  }, { text: 'y'.repeat(30_000), bold: true }])
  assert.ok(cutLink.length <= 20_000)
  assert.ok(cutLink.endsWith('</b>'))

  // Trimming a nested run for its closers can drop an inner opening
  // tag; its closer must not be left stray at the bound
  const nestedTail = parseLocalTextRuns([
    { text: 'x'.repeat(19_985) },
    { text: 'y'.repeat(100), bold: true, italics: true, strikethrough: true }
  ])
  assert.ok(nestedTail.length <= 20_000)
  assert.ok(nestedTail.endsWith('<s></s>'))
})

test('cuts an absurd accessibility label a short icon-link run expands into', () => {
  const html = parseLocalTextRuns([{
    text: '   \u2022 Example...  ',
    attachment: { element: { type: { imageType: { image: { sources: [{ url: 'https://www.gstatic.com/youtube/img/watch/yt_favicon.png' }] } } } } },
    accessibility_label: `YouTube Channel Link: Example ${'x'.repeat(200_000)}`,
    endpoint: { metadata: { page_type: 'WEB_PAGE_TYPE_WATCH', url: '/watch?v=AAAAAAAAAAA' }, payload: {} }
  }])
  assert.ok(html.length < 600)
  assert.ok(html.endsWith('</a>'))
})

test('bounds HTML expanded after the runs without splitting markup or an emoji', () => {
  // Autolinker turns each address in a comment into a link around it,
  // expanding HTML that already fit the bound
  const linked = boundLocalHtml('<a href="https://example.com">example.com</a> '.repeat(2000))
  assert.ok(linked.length <= 20_000)
  assert.ok(linked.endsWith('</a>'))
  assert.ok(!/<[^>]*$/.test(linked))
  // Trimming for the closers drops a closing tag, leaving its tag
  // open again; the result still fits the bound
  const nested = boundLocalHtml(`<b><i>${'x'.repeat(19_990)}</i>${'y'.repeat(100)}`)
  assert.equal(nested.length, 20_000)
  assert.ok(nested.endsWith('</i></b>'))
  assert.equal(boundLocalHtml('real <b>text</b>'), 'real <b>text</b>')
  assert.equal(boundLocalHtml(`${'x'.repeat(19_999)}😀${big}`).length, 19_999)
  // A cut of repeated unclosed formatting tags, or with its only `>` at
  // the very end, is read once, not once per tag start
  assert.equal(boundLocalHtml('<a '.repeat(20_000)), '')
  assert.equal(boundLocalHtml(`${'<a '.repeat(6666)}>x`.repeat(2)), '')
  assert.equal(boundLocalHtml(`<b>${'x'.repeat(30_000)}`), `<b>${'x'.repeat(19_993)}</b>`)
})

test('joins only the emoji search terms that fit the alt text', () => {
  const emojiRun = (searchTerms) => new Misc.EmojiRun({
    text: ':cat:',
    emoji: {
      emojiId: ':cat:',
      shortcuts: [],
      searchTerms,
      image: { thumbnails: [{ url: 'https://example.com/cat.png', width: 16, height: 16 }] },
      isCustomEmoji: true
    }
  })

  assert.match(parseLocalTextRuns([emojiRun(['cat', 'dog'])]), /alt="cat, dog"/)

  // Terms past the alt bound are not swept: joining them whole would
  // build the absurd string the bound then cuts
  const run = emojiRun(['a'.repeat(600)])
  Object.defineProperty(run.emoji.search_terms, '1', {
    get() { throw new Error('search term past the bound was examined') }
  })
  run.emoji.search_terms.length = 2
  assert.match(parseLocalTextRuns([run]), new RegExp(`alt="${'a'.repeat(500)}"`))

  // The separator itself is cut at the bound, as a whole join then cut would
  assert.match(
    parseLocalTextRuns([emojiRun(['b'.repeat(499), 'xyz'])]),
    new RegExp(`alt="${'b'.repeat(499)},"`)
  )

  // A cut inside an emoji drops its orphaned half, as a whole join then
  // bound would, instead of leaving it in the alt text at the bound
  assert.match(
    parseLocalTextRuns([emojiRun([`${'c'.repeat(499)}😀`])]),
    new RegExp(`alt="${'c'.repeat(499)}"`)
  )
})

test('examines only the first metadata parts of an oversized channel header and lockup', () => {
  const { parseLocalChannelHeader } = createLocalFeedParsers(() => false)
  const filler = Array.from({ length: 40 }, () => ({ text: { text: 'filler' } }))
  const channel = parts => ({
    header: {
      type: 'PageHeader',
      content: {
        title: { text: { text: 'Channel' } },
        metadata: { metadata_rows: [{ metadata_parts: parts }] }
      }
    },
    metadata: { external_id: 'UCexample' }
  })
  const counts = [{ text: { text: '1.2M subscribers' } }, { text: { text: '300 videos' } }]

  assert.equal(parseLocalChannelHeader(channel([...counts, ...filler])).subscriberText,
    '1.2M subscribers')
  assert.equal(parseLocalChannelHeader(channel([...filler, ...counts])).subscriberText, undefined)

  const giantImage = channel(counts)
  giantImage.header.content.image = {
    type: 'ContentPreviewImageView',
    image: [{ url: `https://example.com/${'a'.repeat(8192)}` }]
  }
  giantImage.header.content.banner = { image: [{ url: `https://example.com/${'a'.repeat(8192)}` }] }
  const giantHeader = parseLocalChannelHeader(giantImage)
  assert.equal(giantHeader.thumbnailUrl, undefined)
  assert.equal(giantHeader.bannerUrl, undefined)

  const lockup = parts => parseLockupView({
    content_type: 'CHANNEL',
    content_id: 'UCexample',
    metadata: {
      title: { text: 'Channel' },
      metadata: { metadata_rows: [{ metadata_parts: parts }] }
    },
    content_image: {
      image: [
        { url: `https://example.com/${'a'.repeat(8192)}`, width: 4096 },
        { url: '//yt3.googleusercontent.com/thumb=s76', width: 76 }
      ]
    }
  })
  const lockupCounts = [{ text: { text: '@example' } }, { text: { text: '1.2M subscribers' } }]
  const parsed = lockup([...lockupCounts, ...filler])
  assert.equal(parsed.handle, '@example')
  assert.equal(parsed.subscribers, 1200000)
  // The giant widest image is no thumbnail, so the usable one is kept
  assert.equal(parsed.thumbnail, 'https://yt3.googleusercontent.com/thumb=s76')
  const oversized = lockup([...filler, ...lockupCounts])
  assert.equal(oversized.handle, null)
  assert.equal(oversized.subscribers, null)
})

test('caps a panel paragraphs and drops ones that are not text', () => {
  const entry = boundLocalEntryText({
    paragraphs: [42, null, { text: 'not text' }, '', big, ...Array.from({ length: 40 }, (_, i) => `Paragraph ${i}`)]
  })
  // Only the first 32 are examined, corrupt ones included, as tags are
  assert.equal(entry.paragraphs.length, 28)
  assert.equal(entry.paragraphs[0].length, 5000)
  assert.equal(entry.paragraphs.every(paragraph => typeof paragraph === 'string'), true)
})
