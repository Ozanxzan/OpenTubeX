import assert from 'node:assert/strict'
import test from 'node:test'

import { getTranslatedCaptionUrl } from '../../src/renderer/helpers/player/captionTranslation.js'
import { MAX_PLATFORM_RESPONSE_BYTES } from '../../src/platforms/request.js'

const CAPTION_URL = 'https://www.youtube.com/api/timedtext?lang=en&tlang=de&fmt=srt'

test('translated captions are built from the original track', async () => {
  const srt = '1\n00:00:00,000 --> 00:00:01,000\nHello world\n'
  const url = await getTranslatedCaptionUrl(
    CAPTION_URL,
    'de',
    async text => text.replace('Hello world', 'Hallo Welt'),
    async () => new Response(srt),
    'caption-translation-normal'
  )
  assert.match(decodeURIComponent(url), /Hallo Welt/)
})

test('an oversized caption track is refused instead of read whole', async () => {
  const chunkBytes = 1024 * 1024
  const chunkCount = Math.floor(MAX_PLATFORM_RESPONSE_BYTES / chunkBytes) + 4
  let pulled = 0
  const body = new ReadableStream({
    pull(controller) {
      if (pulled >= chunkCount) return controller.close()
      pulled++
      const head = pulled === 1 ? '1\n00:00:00,000 --> 00:00:01,000\n' : ''
      controller.enqueue(new TextEncoder().encode(head + 'a'.repeat(chunkBytes - head.length)))
    }
  })

  await assert.rejects(
    getTranslatedCaptionUrl(
      CAPTION_URL,
      'de',
      async text => text,
      async () => new Response(body),
      'caption-translation-oversized'
    ),
    /too large/
  )
  assert.ok(pulled < chunkCount, `read ${pulled} of ${chunkCount} chunks`)
})
