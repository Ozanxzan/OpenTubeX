import assert from 'node:assert/strict'
import test from 'node:test'
import { Parser } from 'youtubei.js'
import { parseLocalVideoSummary } from '../../src/renderer/helpers/video-summary.js'

function watchNext(results, secondaryResults = []) {
  return Parser.parseResponse({
    contents: {
      twoColumnWatchNextResults: {
        results: { results: { contents: results } },
        secondaryResults: { secondaryResults: { results: secondaryResults } }
      }
    }
  })
}

function summary(paragraphs) {
  return {
    expandableMetadataRenderer: {
      expandedContent: {
        videoSummaryContentViewModel: {
          paragraphs: paragraphs.map(content => ({ videoSummaryParagraphViewModel: { text: { content } } }))
        }
      }
    }
  }
}

test('extracts YouTube summary paragraphs using the real parser', () => {
  assert.deepEqual(parseLocalVideoSummary(watchNext([summary([' First paragraph. ', '', 'Second paragraph.'])])),
    ['First paragraph.', 'Second paragraph.'])
})

test('examines at most 32 summary paragraphs', () => {
  const paragraphs = Array.from({ length: 40 }, (_, index) => `Paragraph ${index}`)
  const kept = parseLocalVideoSummary(watchNext([summary(paragraphs)]))
  assert.equal(kept.length, 32)
  assert.equal(kept.at(-1), 'Paragraph 31')

  // Paragraphs past the bound are not examined, so empty ones spend it
  assert.deepEqual(parseLocalVideoSummary(watchNext([summary([...Array.from({ length: 32 }, () => ''), 'Summary'])])), [])
  assert.deepEqual(parseLocalVideoSummary(watchNext([summary([...Array.from({ length: 31 }, () => ''), 'Summary'])])), ['Summary'])
})

test('does not use summaries from recommended videos', () => {
  assert.deepEqual(parseLocalVideoSummary(watchNext([], [summary(['Other video'])])), [])
})

test('handles missing summaries and missing watch responses', () => {
  assert.deepEqual(parseLocalVideoSummary(undefined), [])
  assert.deepEqual(parseLocalVideoSummary(watchNext([])), [])
  assert.deepEqual(parseLocalVideoSummary(watchNext([summary([' ', ''])])), [])
})

test('handles a summary with invalid paragraphs', () => {
  const info = watchNext([summary(['Paragraph'])])
  const parsedSummary = info.contents.item().results[0].expanded_content

  parsedSummary.paragraphs = null

  assert.deepEqual(parseLocalVideoSummary(info), [])
})

test('ignores non-watch response contents', () => {
  assert.deepEqual(parseLocalVideoSummary(Parser.parseResponse({
    contents: { messageRenderer: { text: { simpleText: 'Unavailable' } } }
  })), [])
})

test('examines at most 100 watch results and 32 engagement panels', () => {
  const filler = { messageRenderer: { text: { simpleText: 'Filler' } } }
  const within = watchNext([...Array.from({ length: 99 }, () => filler), summary(['Summary'])])
  assert.deepEqual(parseLocalVideoSummary(within), ['Summary'])

  const beyond = watchNext([...Array.from({ length: 100 }, () => filler), summary(['Summary'])])
  assert.deepEqual(parseLocalVideoSummary(beyond), [])

  const panel = {
    engagementPanelSectionListRenderer: {
      panelIdentifier: 'engagement-panel-structured-description',
      content: { structuredDescriptionContentRenderer: { items: [summary(['Summary'])] } }
    }
  }
  const otherPanel = {
    engagementPanelSectionListRenderer: {
      panelIdentifier: 'engagement-panel-searchable-transcript',
      content: { structuredDescriptionContentRenderer: { items: [] } }
    }
  }
  assert.deepEqual(
    parseLocalVideoSummary(Parser.parseResponse({ engagementPanels: [...Array.from({ length: 31 }, () => otherPanel), panel] })),
    ['Summary']
  )
  assert.deepEqual(
    parseLocalVideoSummary(Parser.parseResponse({ engagementPanels: [...Array.from({ length: 32 }, () => otherPanel), panel] })),
    []
  )
})

test('extracts the summary from the structured description panel used by _PEq2T_iAs4', () => {
  const parsed = Parser.parseResponse({
    engagementPanels: [{
      engagementPanelSectionListRenderer: {
        panelIdentifier: 'engagement-panel-structured-description',
        content: {
          structuredDescriptionContentRenderer: {
            items: [summary(['Cas and Chary XR explores the technical capabilities of this modular, Linux-based headset.'])]
          }
        }
      }
    }]
  })
  assert.deepEqual(parseLocalVideoSummary(parsed), [
    'Cas and Chary XR explores the technical capabilities of this modular, Linux-based headset.'
  ])
})
