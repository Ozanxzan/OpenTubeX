import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

import { fetchOriginalTitle } from '../../src/main/originalTitle.js'
import { requestOdyseeSignInCode } from '../../src/odyseeAccount.js'
import { MAX_PLATFORM_RESPONSE_BYTES, readBytesPrefix, readLimitedText, ResponseTooLargeError } from '../../src/platforms/request.js'
import { createBackgroundPlayer } from '../../src/renderer/helpers/api/background-player.js'
import { normalizeCommentFetchResponse } from '../../src/renderer/helpers/api/local-comment-response.js'
import { fetchReleasePages } from '../../src/renderer/helpers/releaseUpdates.js'
import { loadThemeFeed } from '../../src/renderer/helpers/themeDiscovery.js'
import { getCatalog } from '../../src/renderer/helpers/translation/catalog.js'
import { pollTwitchSignIn, requestTwitchSignInCode } from '../../src/twitchAccount.js'

// A body past the 16 MiB cap the other instance and platform answers use,
// with otherwise valid content, so only its size can fail the read.
const oversized = JSON.stringify({ pad: 'x'.repeat(MAX_PLATFORM_RESPONSE_BYTES) })
const oversizedJson = (fields) => new Response(JSON.stringify({ ...fields, pad: oversized }), {
  headers: { 'content-type': 'application/json' }
})

test('an oversized oEmbed answer fails like a failed lookup, so it is retried', async () => {
  assert.equal(await fetchOriginalTitle(async () => oversizedJson({ title: 'Title' }), 'abcdefghijk'), undefined)
})

test('an oversized release page fails the update check', async () => {
  await assert.rejects(
    fetchReleasePages('https://example.invalid/releases', async () => new Response(`[{"tag_name":"v1.0.0","body":${JSON.stringify(oversized)}}]`), '1.0.0'),
    ResponseTooLargeError
  )
})

test('oversized sign-in answers fail like unusable ones', async () => {
  await assert.rejects(
    requestTwitchSignInCode(async () => oversizedJson({ device_code: 'device', user_code: 'user' })),
    /Twitch returned HTTP 200/
  )
  await assert.rejects(
    pollTwitchSignIn(async () => oversizedJson({ access_token: 'a'.repeat(30) }), 'device'),
    /Twitch returned HTTP 200/
  )
  await assert.rejects(
    requestOdyseeSignInCode(async () => oversizedJson({ device_code: 'device', user_code: 'user' })),
    /Odysee returned HTTP 200/
  )
})

test('an oversized comment response is refused before it is parsed', async () => {
  await assert.rejects(normalizeCommentFetchResponse(oversizedJson({})), ResponseTooLargeError)
})

test('an oversized player page fails before the player is extracted', async () => {
  await assert.rejects(
    createBackgroundPlayer({ get: async () => undefined, set: async () => {} }, async () => new Response(oversized), undefined, async () => assert.fail('no extraction')),
    ResponseTooLargeError
  )
})

test('an oversized theme feed fails the load', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(oversized)
  try {
    await assert.rejects(loadThemeFeed(1), ResponseTooLargeError)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('an oversized translation catalog fails the load', async () => {
  await assert.rejects(getCatalog(async () => oversizedJson({ data: [] })), ResponseTooLargeError)
})

test('JSON answers decode as UTF-8 whatever charset they are labeled with', async () => {
  // response.json() ignores the label; reading the same answer under the
  // cap must not garble its text into the labeled charset
  const body = JSON.stringify({ title: 'café — judul' })
  const response = new Response(body, { headers: { 'content-type': 'application/json; charset=iso-8859-1' } })
  assert.equal(JSON.parse(await readLimitedText(response, MAX_PLATFORM_RESPONSE_BYTES)).title, 'café — judul')
  // A page in another charset keeps it, as response.text() would
  const page = new Response(new Uint8Array([0x63, 0x61, 0x66, 0xe9]), {
    headers: { 'content-type': 'text/html; charset=iso-8859-1' }
  })
  assert.equal(await readLimitedText(page, MAX_PLATFORM_RESPONSE_BYTES), 'café')
})

test('a byte-range probe still reads a stream whose server ignores the range', async () => {
  assert.deepEqual(
    [...await readBytesPrefix(new Response(new Uint8Array([1, 2, 3, 4])), 2)],
    [1, 2]
  )

  const source = await readFile(new URL('../../src/renderer/helpers/player/streamByteRanges.js', import.meta.url), 'utf8')
  // ftyp, moov and sidx boxes at the start, then a whole stream past the
  // probe cap, as a range-ignoring server sends it
  const stream = new Uint8Array(1024 * 1024 + 100)
  const view = new DataView(stream.buffer)
  for (const [offset, type] of [[0, 'ftyp'], [16, 'moov'], [32, 'sidx']]) {
    view.setUint32(offset, 16)
    for (let index = 0; index < 4; index++) stream[offset + 4 + index] = type.charCodeAt(index)
  }
  const context = vm.createContext({
    AbortSignal,
    DataView,
    readBytesPrefix,
    fetchGoogleVideo: async () => new Response(stream)
  })
  vm.runInContext(
    source.replace(/^import.*$/gm, '').replaceAll('export function', 'function')
      .replaceAll('export async function', 'async function') + '\nglobalThis.probe = probeStreamByteRanges',
    context
  )
  assert.deepEqual(
    JSON.parse(JSON.stringify(await context.probe('https://cdn.example.test/video.mp4', false))),
    { initRange: { start: 0, end: 31 }, indexRange: { start: 32, end: 47 } }
  )
})
