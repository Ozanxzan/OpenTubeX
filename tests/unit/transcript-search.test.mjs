import assert from 'node:assert/strict'
import test from 'node:test'

import { filterTranscriptSegments } from '../../src/renderer/components/WatchVideoTranscript/transcriptSearch.js'

const segments = [
  { index: 0, text: 'Hello this is just a' },
  { index: 1, text: 'test to demonstrate' },
  { index: 2, text: 'Another caption' }
]

test('returns every segment containing part of a cross-segment match', () => {
  assert.deepEqual(
    filterTranscriptSegments(segments, 'just a test'),
    segments.slice(0, 2)
  )
})

test('normalizes whitespace and case across segment boundaries', () => {
  const irregularSegments = [
    { ...segments[0], text: 'Hello this  is\njust a' },
    ...segments.slice(1)
  ]

  assert.deepEqual(
    filterTranscriptSegments(irregularSegments, 'IS  JUST A\nTEST TO'),
    irregularSegments.slice(0, 2)
  )
})

test('dense matches in earlier segments do not leak into later ones', () => {
  const denseSegments = [
    ...Array.from({ length: 100 }, (_, index) => ({ index, text: 'aaa' })),
    { index: 100, text: 'bbb' }
  ]

  assert.deepEqual(
    filterTranscriptSegments(denseSegments, 'a'),
    denseSegments.slice(0, 100)
  )
  // Only the last dense segment and its neighbor share the cross-segment match
  assert.deepEqual(
    filterTranscriptSegments(denseSegments, 'a b'),
    denseSegments.slice(99)
  )
})

test('empty segments and overlapping occurrences keep old behavior', () => {
  const withEmpty = [
    { index: 0, text: 'alpha' },
    { index: 1, text: '   ' },
    { index: 2, text: 'beta' }
  ]
  assert.deepEqual(filterTranscriptSegments(withEmpty, 'alpha'), [withEmpty[0]])
  assert.deepEqual(filterTranscriptSegments(withEmpty, 'beta'), [withEmpty[2]])

  const overlapping = [
    { index: 0, text: 'aa' },
    { index: 1, text: 'aa' }
  ]
  assert.deepEqual(filterTranscriptSegments(overlapping, 'a a'), overlapping)
  assert.deepEqual(filterTranscriptSegments([{ index: 0, text: 'aaa' }], 'aa'), [{ index: 0, text: 'aaa' }])
})

test('keeps existing single-segment and empty-query behavior', () => {
  assert.deepEqual(filterTranscriptSegments(segments, 'another caption'), [segments[2]])
  assert.equal(filterTranscriptSegments(segments, '  '), segments)
})

test('reuses the normalized transcript across keystrokes until segment text changes', () => {
  let normalizations = 0
  class CountedText extends String {
    trim() {
      normalizations++
      return super.trim()
    }
  }
  const changing = [
    { index: 0, text: new CountedText('Hello   WORLD') },
    { index: 1, text: new CountedText('again') }
  ]

  assert.deepEqual(filterTranscriptSegments(changing, 'hello world'), [changing[0]])
  const afterFirstSearch = normalizations
  assert.ok(afterFirstSearch > 0)

  // The next keystroke searches the same segments, so nothing is normalized again
  assert.deepEqual(filterTranscriptSegments(changing, 'world again'), changing)
  assert.equal(normalizations, afterFirstSearch)

  // Changed or added segment text is picked up instead of serving the old transcript
  changing[1].text = new CountedText('later')
  assert.deepEqual(filterTranscriptSegments(changing, 'world later'), changing)
  assert.deepEqual(filterTranscriptSegments(changing, 'again'), [])
  changing.push({ index: 2, text: new CountedText('more') })
  assert.deepEqual(filterTranscriptSegments(changing, 'more'), [changing[2]])
})
