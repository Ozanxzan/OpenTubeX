import assert from 'node:assert/strict'
import test from 'node:test'

import {
  assertLocalCaptionFits,
  boundedLocalCaptions,
  createLocalCaption,
  decodeLocalCaption,
  MAX_LOCAL_CAPTION_FILE_SIZE,
  MAX_LOCAL_CAPTIONS,
  MAX_LOCAL_CAPTIONS_TOTAL_URL_LENGTH,
  normalizeLocalCaptionText,
  readLocalCaptionFileText,
  toWebVtt,
} from '../../src/renderer/helpers/player/localCaptions.js'
import { playerHandoffMethods } from '../../src/renderer/views/Watch/playerHandoff.js'

const srt = '1\n00:00:01,000 --> 00:00:02,000\nÜbersetzung & mehr\n'

test('keeps the subtitle file local in a data URL of the matching Shaka text type', () => {
  for (const [fileName, mimeType] of [['movie.srt', 'text/srt'], ['movie.en.VTT', 'text/vtt']]) {
    const caption = createLocalCaption(fileName, srt, [])
    assert.deepEqual(caption, {
      url: `data:${mimeType};charset=utf-8,${encodeURIComponent(srt)}`,
      label: fileName,
      language: 'und',
      mimeType,
    })
    assert.equal(decodeURIComponent(caption.url.slice(caption.url.indexOf(',') + 1)), srt)
  }
})

test('decodes subtitle files that are not UTF-8', () => {
  const utf8 = new TextEncoder().encode(srt)
  assert.equal(decodeLocalCaption(utf8), srt)
  assert.equal(decodeLocalCaption(Uint8Array.of(0xEF, 0xBB, 0xBF, ...utf8)), srt)
  assert.equal(decodeLocalCaption(Uint8Array.from(srt, character => character.charCodeAt(0))), srt)
  for (const [bom, littleEndian] of [[[0xFF, 0xFE], true], [[0xFE, 0xFF], false]]) {
    const bytes = [...srt].flatMap(character => {
      const code = character.charCodeAt(0)
      return littleEndian ? [code & 0xFF, code >> 8] : [code >> 8, code & 0xFF]
    })
    assert.equal(decodeLocalCaption(Uint8Array.of(...bom, ...bytes)), srt)
  }
})

test('converts SRT timing and separators that Shaka cannot parse', () => {
  assert.equal(
    normalizeLocalCaptionText('movie.SRT', '1\r\n00:00:01.000 --> 00:00:02,500 X1:10\r\nAt 1.5 seconds\r\n \t\r\n2\r00:00:03.000 --> 00:00:04.000\rWorld\r'),
    '1\n00:00:01,000 --> 00:00:02,500 X1:10\nAt 1.5 seconds\n\n2\n00:00:03,000 --> 00:00:04,000\nWorld\n'
  )
  const vtt = 'WEBVTT\r\n\r\n00:00:01.000 --> 00:00:02.000\r\nHello\r\n'
  assert.equal(normalizeLocalCaptionText('movie.vtt', vtt), vtt)
})

test('pads a short SRT fraction to milliseconds instead of reading it as milliseconds', () => {
  // Shaka reads `,50` as 50 ms, so half a second would land almost on the second.
  assert.equal(
    normalizeLocalCaptionText('movie.srt', '1\n00:00:01,50 --> 00:00:02.5\nHalf a second in\n\n2\n00:00:03,5 --> 00:00:04,2500\nAt 1,5 in the text\n'),
    '1\n00:00:01,500 --> 00:00:02,500\nHalf a second in\n\n2\n00:00:03,500 --> 00:00:04,250\nAt 1,5 in the text\n'
  )
  // Dialogue holding an arrow and a time is not a timing line.
  assert.equal(
    normalizeLocalCaptionText('movie.srt', '1\n00:00:01,000 --> 00:00:02,000\nMeet at 12:30,5 --> then go\n'),
    '1\n00:00:01,000 --> 00:00:02,000\nMeet at 12:30,5 --> then go\n'
  )
})

test('rejects files that are not SRT/WebVTT/ASS/SSA subtitles as text', () => {
  for (const fileName of ['movie.sub', 'movie.txt', 'srt', 'movie.srt.zip', 'movie.constructor', 'movie.__proto__']) {
    assert.equal(createLocalCaption(fileName, srt, []), null, fileName)
  }
})

test('rejects a subtitle file larger than a caption response before reading it', async () => {
  let reads = 0
  const file = size => ({ name: 'movie.srt', size, text: async () => { reads++; return srt } })
  await assert.rejects(readLocalCaptionFileText(file(MAX_LOCAL_CAPTION_FILE_SIZE + 1)), /too large/)
  assert.equal(reads, 0)
  assert.equal(await readLocalCaptionFileText(file(MAX_LOCAL_CAPTION_FILE_SIZE)), srt)
})

test('gives a file loaded again a distinct label', () => {
  assert.equal(createLocalCaption('movie.srt', srt, ['English', 'movie.srt']).label, 'movie.srt (2)')
  assert.equal(createLocalCaption('movie.srt', srt, ['movie.srt', 'movie.srt (2)']).label, 'movie.srt (3)')
})

test('bounds how many subtitle files load one after another, and their total size', () => {
  const caption = urlLength => ({ url: 'x'.repeat(urlLength), label: 'movie.vtt', language: 'und', mimeType: 'text/vtt' })
  const full = Array.from({ length: MAX_LOCAL_CAPTIONS }, () => caption(1))
  assert.throws(() => assertLocalCaptionFits(full, caption(1)), /Too many/)
  assert.doesNotThrow(() => assertLocalCaptionFits(full.slice(1), caption(1)))

  // Entries share one string, so the total is counted without holding it all.
  const chunk = MAX_LOCAL_CAPTIONS_TOTAL_URL_LENGTH / MAX_LOCAL_CAPTIONS
  const loaded = Array.from({ length: MAX_LOCAL_CAPTIONS - 1 }, () => caption(chunk))
  assert.doesNotThrow(() => assertLocalCaptionFits(loaded, caption(chunk)))
  assert.throws(() => assertLocalCaptionFits(loaded, caption(chunk + 1)), /Too many/)
})

test('keeps only bounded, well-formed local captions from a player handoff', () => {
  const caption = (label, urlLength = 40) => ({
    url: `data:text/vtt;charset=utf-8,${'x'.repeat(urlLength)}`,
    label,
    language: 'und',
    mimeType: 'text/vtt',
  })
  assert.deepEqual(boundedLocalCaptions(undefined), [])
  assert.deepEqual(boundedLocalCaptions('movie.vtt'), [])
  assert.deepEqual(
    boundedLocalCaptions([
      null,
      'junk',
      { url: 42, label: 'a.vtt', language: 'und', mimeType: 'text/vtt' },
      { ...caption('b.vtt'), mimeType: 'text/srt' },
      { ...caption('c.vtt'), url: 'https://example.com/c.vtt' },
      { ...caption('d.vtt'), label: 'x'.repeat(513) },
      caption('kept.vtt'),
    ]).map(({ label }) => label),
    ['kept.vtt']
  )

  // Only the first entries are examined, so a valid one past them is not swept for.
  const pastBound = [...Array.from({ length: MAX_LOCAL_CAPTIONS }, () => null), caption('late.vtt')]
  assert.deepEqual(boundedLocalCaptions(pastBound), [])
  assert.equal(
    boundedLocalCaptions(Array.from({ length: MAX_LOCAL_CAPTIONS + 10 }, (_, i) => caption(`${i}.vtt`))).length,
    MAX_LOCAL_CAPTIONS
  )

  // A caption that would pass the total is skipped, a later small one still fits.
  const chunk = MAX_LOCAL_CAPTIONS_TOTAL_URL_LENGTH / 2
  const big = caption('big.vtt', chunk)
  const kept = boundedLocalCaptions([big, big, caption('small.vtt')])
  assert.deepEqual(kept.map(({ label }) => label), ['big.vtt', 'small.vtt'])
  assert.ok(kept.reduce((total, { url }) => total + url.length, 0) <= MAX_LOCAL_CAPTIONS_TOTAL_URL_LENGTH)

  const view = { currentPlaybackRate: 1, normalizeVideoQuality: () => null, ...playerHandoffMethods }
  view.setPlayerHandoffState({ localCaptions: Array.from({ length: 1000 }, () => caption('same.vtt')) })
  assert.equal(view.playerHandoffState.localCaptions.length, MAX_LOCAL_CAPTIONS)
})

test('converts SRT with its tags and coordinates to WebVTT', () => {
  assert.equal(
    toWebVtt('film.srt', '\uFEFF1\r\n0:00:01,5 --> 00:00:02,500 X1:10 X2:20\r\n{\\an8}<font color="red"><I>Tom</I> & 1 < 2 &amp; &lt;b&gt; &#39;</font>\r\nTom --> Ann and Bob at 1:23.4\r\n'),
    'WEBVTT\n\n1\n00:00:01.500 --> 00:00:02.500\n<i>Tom</i> &amp; 1 &lt; 2 &amp; &lt;b&gt; &#39;\nTom --&gt; Ann and Bob at 1:23.4\n'
  )
})

test('converts SRT times without hours', () => {
  assert.equal(toWebVtt('film.srt', '1\n00:01.500 --> 1:03,5\nHello\n'), 'WEBVTT\n\n1\n00:00:01.500 --> 00:01:03.500\nHello\n')
})

test('converts the text of SubStation Alpha to WebVTT, in the order it shows', () => {
  const ass = `[V4+ Styles]
Format: Name, Fontname
Style: Default,Arial

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:01:02.50,0:01:04.00,Default,,0,0,0,,{\\an8\\i1}Yes, {\\i0}really\\N1 < 2
Comment: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,Not shown
Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,{\\p1}m 0 0 l 100 0{\\p0}
Dialogue: 0,0:00:02.00,0:00:03.00,Default,,0,0,0,,{\\pos(1,2)\\p1}m 0 0{\\p0}Beside a {\\p2}m 1 1{\\b1}2 2{\\p0}drawing
Dialogue: 0,0:00:03.00,0:00:04.00,Default,,0,0,0,,First\\hline
`
  assert.equal(
    toWebVtt('film.ass', ass.replaceAll('\n', '\r\n')),
    'WEBVTT\n\n00:00:02.000 --> 00:00:03.000\nBeside a drawing\n\n00:00:03.000 --> 00:00:04.000\nFirst\u00A0line\n\n00:01:02.500 --> 00:01:04.000\nYes, really\n1 &lt; 2\n\n'
  )
})
