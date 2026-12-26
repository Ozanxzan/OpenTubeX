import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const transcriptSource = readFileSync(new URL('../../src/renderer/components/WatchVideoTranscript/WatchVideoTranscript.vue', import.meta.url), 'utf8')

function sliceFunction(name) {
  const start = transcriptSource.indexOf(`function ${name}(`)
  return transcriptSource.slice(start, transcriptSource.indexOf('\n}\n', start) + 2)
}

function sliceConstant(name) {
  const start = transcriptSource.indexOf(`const ${name} =`)
  return transcriptSource.slice(start, transcriptSource.indexOf('\n', start) + 1)
}

function loadParseTranscript() {
  const parsedMarkup = []
  const source = [
    sliceConstant('CUE_STYLE_TAG'),
    ...['formatTimestamp', 'parseTranscript', 'mergeRepeatedSegments', 'normalizeRollingCaptions', 'removeOverlappingPrefix', 'parseTimestamp', 'cleanCaptionText']
      .map(sliceFunction),
  ].join('\n')
  const parseTranscript = vm.runInNewContext(`${source}\nparseTranscript`, {
    formatDurationAsTimestamp: seconds => `t${seconds}`,
    DOMParser: class {
      parseFromString(markup) {
        parsedMarkup.push(markup)
        return { body: { textContent: markup.replaceAll('&amp;', '&') } }
      }
    },
  })
  return { parseTranscript, parsedMarkup }
}

test('transcript cues carry their formatted timestamp from parsing', () => {
  const { parseTranscript } = loadParseTranscript()
  const segments = parseTranscript('WEBVTT\n\n00:00:01.500 --> 00:00:03.000\nHello\n\n01:02:03.900 --> 01:02:05.000\nWorld')
  assert.deepEqual(Array.from(segments, ({ text, timestamp }) => ({ text, timestamp })), [
    { text: 'Hello', timestamp: 't1' },
    { text: 'World', timestamp: 't3723' },
  ])
})

test('transcript cues with damaged times are skipped, valid cues keep their times', () => {
  const { parseTranscript } = loadParseTranscript()
  const hugeHours = '9'.repeat(400)
  const segments = parseTranscript([
    'WEBVTT',
    '00:00:02.000 --> 00:00:03.000\nNormal',
    // 99 minutes or seconds is not a time a caption can name
    '00:99:00.000 --> 00:99:01.000\nBad minutes',
    '00:00:99.000 --> 00:01:00.000\nBad seconds',
    '99:00.000 --> 99:01.000\nBad minutes without hours',
    // So many hours that the start would be Infinity, and sorting NaN
    `${hugeHours}:00:00.000 --> ${hugeHours}:00:01.000\nHuge hours`,
    `00:00:04.000 --> ${hugeHours}:00:01.000\nHuge end`,
    '59:59.500 --> 01:00:00.000\nLast valid minute',
  ].join('\n\n'))
  assert.deepEqual(Array.from(segments, ({ text, start, end }) => ({ text, start, end })), [
    { text: 'Normal', start: 2, end: 3 },
    { text: 'Last valid minute', start: 3599.5, end: 3600 },
  ])
})

test('lines that styled captions repeat for each highlighted word are one segment', () => {
  const { parseTranscript } = loadParseTranscript()
  const cues = [
    // Two lines shown at once, each repeated with the next word highlighted
    '00:00:01.000 --> 00:00:01.400\n<c.colorFF>You,</c><c.color80> you</c>',
    '00:00:01.200 --> 00:00:01.500\n<c.colorFF>you\'re</c><c.color80> right</c>',
    '00:00:01.400 --> 00:00:02.000\n<c.colorFF>You,</c><c.colorFF> you</c>',
    '00:00:01.500 --> 00:00:02.000\n<c.colorFF>you\'re</c><c.colorFF> right</c>',
    // Repeated without a change of the colors, as when its size changes
    '00:00:02.000 --> 00:00:02.500\n<c.colorFF>You,</c><c.colorFF> you</c>',
    '00:00:05.000 --> 00:00:06.000\n<c.colorFF>You, you</c>',
  ]
  const styled = parseTranscript([
    'WEBVTT\nKind: captions\nLanguage: en\nStyle:\n::cue(c.colorFF) { color: rgb(255,255,255);\n }\n##',
    ...cues,
  ].join('\n\n'))
  assert.deepEqual(Array.from(styled, ({ start, end, text }) => ({ start, end, text })), [
    { start: 1, end: 2.5, text: 'You, you' },
    { start: 1.2, end: 2, text: 'you\'re right' },
    { start: 5, end: 6, text: 'You, you' },
  ])

  // Other captions keep lines said twice
  const other = parseTranscript(['WEBVTT', ...cues].join('\n\n'))
  assert.equal(other.length, cues.length)
})

test('styled transcript cues skip the HTML parser, other markup does not', () => {
  const { parseTranscript, parsedMarkup } = loadParseTranscript()
  // Long auto-generated tracks have thousands of cues like the first two.
  const segments = parseTranscript([
    'WEBVTT',
    '00:00:01.000 --> 00:00:03.000 align:start position:0%\n \n<00:00:01.200><c> first</c><00:00:01.600><c> words</c>',
    '00:00:03.000 --> 00:00:05.000 align:start position:0%\nfirst words\n<00:00:03.400><c.colorE5E5E5> more</c>',
    '00:00:05.000 --> 00:00:07.000\n<v Speaker Name><i title="a>b">Said</i> <font color="#ffffff">this</font></v>',
    '00:00:07.000 --> 00:00:09.000\nSalt &amp; pepper',
  ].join('\n\n'))

  assert.deepEqual(Array.from(segments, ({ text }) => text), ['first words', 'more', 'Said this', 'Salt & pepper'])
  assert.deepEqual(parsedMarkup, ['Salt &amp; pepper'])
})

test('rolling transcript cues with hundreds of thousands of words keep their text', () => {
  const { parseTranscript } = loadParseTranscript()
  // A caption file within the response cap can hold cues this large. The
  // overlap check used to copy a slice per candidate length, which is
  // quadratic in the word count and froze the page on such a cue pair.
  const previous = Array(200_000).fill('b').join(' ')
  const current = Array(200_000).fill('a').join(' ')
  const segments = parseTranscript([
    'WEBVTT',
    `00:00:01.000 --> 00:00:03.000\n<00:00:01.200>${previous}`,
    `00:00:03.000 --> 00:00:05.000\n${current}`,
    // The longest overlap still wins when words repeat.
    '00:00:05.000 --> 00:00:07.000\na a a b',
    '00:00:07.000 --> 00:00:09.000\na b a b c',
  ].join('\n\n'))
  assert.equal(segments[0].text, previous)
  assert.equal(segments[1].text, current)
  // The third cue overlaps the second cue's trailing words, the fourth
  // overlaps the third cue's full text as written.
  assert.deepEqual(Array.from(segments.slice(2), ({ text }) => text), ['b', 'a b c'])
})
