import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createLocalCaption,
  MAX_LOCAL_CAPTION_FILE_SIZE,
  normalizeLocalCaptionText,
  readLocalCaptionFileText,
} from '../../src/renderer/helpers/player/localCaptions.js'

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

test('rejects files that are not SRT or WebVTT subtitles', () => {
  for (const fileName of ['movie.ass', 'movie.txt', 'srt', 'movie.srt.zip', 'movie.constructor', 'movie.__proto__']) {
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
