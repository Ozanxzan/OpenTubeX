import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

import { MAX_PLATFORM_RESPONSE_BYTES, ResponseTooLargeError, limitResponseBody } from '../../src/platforms/request.js'

const source = await readFile(new URL('../../src/renderer/helpers/api/local.js', import.meta.url), 'utf8')
const start = source.indexOf('async function localApiFetch(')
const end = source.indexOf('\n}\n', start) + 3
assert.ok(start >= 0 && end > start, 'Update the harness after changing local.js')
const localApiFetchSource = source.slice(start, end)

/**
 * A chunked JSON body of `chunks` mebibytes of text, counting how many
 * chunks the reader actually pulled.
 * @param {number} chunks
 * @param {string} [url]
 */
function chunkedJson(chunks, url) {
  const state = { pulled: 0 }
  const chunk = new Uint8Array(1024 * 1024).fill(0x61)
  const response = new Response(new ReadableStream({
    pull(controller) {
      if (state.pulled === 0) controller.enqueue(new TextEncoder().encode('{"x":"'))
      else if (state.pulled <= chunks) controller.enqueue(chunk)
      else if (state.pulled === chunks + 1) {
        controller.enqueue(new TextEncoder().encode('"}'))
        controller.close()
      }
      state.pulled++
    }
  }), { status: 200, headers: { 'content-type': 'application/json' } })
  if (url) Object.defineProperty(response, 'url', { value: url })
  return { response, state }
}

/**
 * @param {(input: any, init: any) => Promise<Response>} fetch
 */
function makeLocalApiFetch(fetch) {
  return vm.runInNewContext(`${localApiFetchSource}; localApiFetch`, {
    Headers,
    Request,
    URL,
    process: { env: { SUPPORTS_LOCAL_API: true } },
    warmLocalVisitorData: () => {},
    limitResponseBody,
    MAX_PLATFORM_RESPONSE_BYTES,
    fetchFromBackend: fetch
  })
}

test('an Innertube body past the cap fails its reader instead of being read whole', async () => {
  const { response, state } = chunkedJson(20, 'https://www.youtube.com/youtubei/v1/browse')
  const localApiFetch = makeLocalApiFetch(async () => response)

  // youtubei.js reads the body itself, with response.json() in Actions
  const capped = await localApiFetch('https://www.youtube.com/youtubei/v1/browse', { method: 'POST' })
  assert.equal(capped.status, 200)
  assert.equal(capped.url, 'https://www.youtube.com/youtubei/v1/browse')
  await assert.rejects(capped.json(), ResponseTooLargeError)
  // The rest of the body was cancelled, not pulled through
  assert.ok(state.pulled < 22, `pulled ${state.pulled} chunks`)
})

test('a media segment past the cap still streams through the same fetch', async () => {
  // youtubei.js fetches an OTF segment and format downloads from
  // googlevideo through this fetch; a segment may pass the cap
  const { response } = chunkedJson(17, 'https://rr1---sn.example.googlevideo.com/videoplayback?sq=0')
  const localApiFetch = makeLocalApiFetch(async () => response)

  const media = await localApiFetch('https://rr1---sn.example.googlevideo.com/videoplayback?sq=0')
  assert.equal((await media.json()).x.length, 17 * 1024 * 1024)
})

test('the media exception follows the host that answered, not the one asked', async () => {
  // A media address redirecting elsewhere must not carry the exception
  const { response } = chunkedJson(17, 'https://example.com/big')
  const localApiFetch = makeLocalApiFetch(async () => response)

  const capped = await localApiFetch('https://rr1---sn.example.googlevideo.com/videoplayback?sq=0')
  await assert.rejects(capped.json(), ResponseTooLargeError)
})

test('the cap counts bytes read, so an unread or exactly-at-cap body passes', async () => {
  const atCap = limitResponseBody(new Response('abcd'), 4)
  assert.equal(await atCap.text(), 'abcd')

  const overCap = limitResponseBody(new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('abc'))
      controller.enqueue(new TextEncoder().encode('de'))
      controller.close()
    }
  }), { status: 500 }), 4)
  assert.equal(overCap.status, 500)
  await assert.rejects(overCap.text(), ResponseTooLargeError)

  // A HEAD answer describes a large file but carries no body to read
  const head = new Response(null, { headers: { 'content-length': String(MAX_PLATFORM_RESPONSE_BYTES + 1) } })
  assert.equal(limitResponseBody(head, MAX_PLATFORM_RESPONSE_BYTES), head)

  // An opaque answer's status cannot be rebuilt around a capped stream
  const opaque = { status: 0, body: new ReadableStream({ start: controller => controller.close() }) }
  assert.equal(limitResponseBody(opaque, 4), opaque)
})

test('a Capacitor rawText answer past the cap is refused before parsing', async () => {
  const rawText = {
    ok: true,
    status: 200,
    headers: new Headers(),
    url: 'https://www.youtube.com/youtubei/v1/browse',
    redirected: false,
    text: async () => `{"x":"${'a'.repeat(MAX_PLATFORM_RESPONSE_BYTES)}"}`,
    json: async () => ({})
  }
  const capped = limitResponseBody(rawText, MAX_PLATFORM_RESPONSE_BYTES)
  await assert.rejects(capped.json(), ResponseTooLargeError)
  await assert.rejects(capped.text(), ResponseTooLargeError)
})
