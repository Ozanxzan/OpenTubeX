import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { YTNodes } from 'youtubei.js'
import { boundLocalEntryText, createLocalFeedParsers, parseLocalShowSeasons } from '../../src/renderer/helpers/api/local-feed-parsers.js'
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
