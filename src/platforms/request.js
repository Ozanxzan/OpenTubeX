// @ts-check
import { withRequestTimeout } from '../sharedUtils.js'

/**
 * @typedef {import('./types.js').PlatformFetch} PlatformFetch
 */

export const PLATFORM_REQUEST_TIMEOUT_MS = 15_000
/**
 * The largest response a platform page or list may be. The biggest lists the
 * platforms send whole, such as a conference's talks or a collection's
 * videos, are a few megabytes; an instance anyone can run must not be able
 * to exhaust the app's memory with an endless answer.
 */
export const MAX_PLATFORM_RESPONSE_BYTES = 16 * 1024 * 1024

/**
 * Requests a platform without cookies or a referrer, unless `init` asks for
 * them, and gives up after the request timeout or with `signal`.
 * @param {PlatformFetch} fetch
 * @param {string} url
 * @param {RequestInit} [init]
 * @param {AbortSignal} [signal]
 * @returns {Promise<Response>}
 */
export function platformFetch(fetch, url, init = {}, signal) {
  const callerSignal = init.signal && signal ? AbortSignal.any([init.signal, signal]) : (init.signal ?? signal)
  return fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    ...init,
    signal: withRequestTimeout(callerSignal ?? undefined, PLATFORM_REQUEST_TIMEOUT_MS)
  })
}

/**
 * Reads a platform's response, which must be successful, or a 404 that
 * returns null with `nullOn404`.
 * @param {Response} response
 * @param {string} platform the platform's name, for errors
 * @param {{ as?: 'json' | 'text', nullOn404?: boolean }} [options]
 * @returns {Promise<any>} the text, or the JSON object or array
 */
export async function readPlatformResponse(response, platform, { as = 'json', nullOn404 = true } = {}) {
  if ((nullOn404 && response.status === 404) || !response.ok) {
    // The body of a failed answer is never read
    try { await response.body?.cancel() } catch { /* Already gone */ }
    if (nullOn404 && response.status === 404) return null
    throw new Error(`${platform} returned HTTP ${response.status}`)
  }
  const text = await readLimitedText(response, MAX_PLATFORM_RESPONSE_BYTES)
  if (as === 'text') return text
  let data
  try {
    data = JSON.parse(text)
  } catch {
    data = null
  }
  if (!data || typeof data !== 'object') throw new Error(`${platform} returned no data`)
  return data
}

/**
 * `platformFetch` and `readPlatformResponse` in one.
 * @param {PlatformFetch} fetch
 * @param {string} url
 * @param {{ platform: string, init?: RequestInit, signal?: AbortSignal, as?: 'json' | 'text', nullOn404?: boolean }} options
 * @returns {Promise<any>}
 */
export async function platformRequest(fetch, url, { platform, init, signal, as, nullOn404 }) {
  return readPlatformResponse(await platformFetch(fetch, url, init, signal), platform, { as, nullOn404 })
}

/** Thrown for responses larger than their reader takes */
export class ResponseTooLargeError extends Error {
  constructor() {
    super('The response is too large')
    this.name = 'ResponseTooLargeError'
  }
}

/**
 * Caps a response's body at a size for a reader that reads it whole itself,
 * such as a library calling `response.json()` or `response.text()`. The body
 * still streams and its status and headers stay readable; reading past the
 * cap fails like a failed fetch instead of handing over a truncated body.
 * A declared size alone does not fail it, so a HEAD answer that nobody reads
 * passes however large the file it describes is.
 * @param {Response} response
 * @param {number} maxBytes
 * @returns {Response}
 */
export function limitResponseBody(response, maxBytes) {
  if (!response.body) {
    // Capacitor's rawText answers carry the whole text and no body stream,
    // so the cap can only refuse the text before it reaches a parser
    const rawText = /** @type {any} */ (response)
    if (response instanceof Response || typeof rawText.text !== 'function') return response
    const text = async () => {
      const value = await rawText.text()
      if (value.length > maxBytes || new TextEncoder().encode(value).length > maxBytes) throw new ResponseTooLargeError()
      return value
    }
    return { ...rawText, text, json: async () => JSON.parse(await text()) }
  }
  // A status outside the Response constructor's range (an opaque answer's 0,
  // a 101) cannot be rebuilt around the capped stream, and its body is not
  // one a reader can take whole anyway
  if (response.status < 200 || response.status > 599 || [204, 205, 304].includes(response.status)) return response
  let size = 0
  const body = response.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      size += chunk.byteLength
      if (size > maxBytes) throw new ResponseTooLargeError()
      controller.enqueue(chunk)
    }
  }))
  const limited = new Response(body, response)
  Object.defineProperty(limited, 'url', { value: response.url })
  Object.defineProperty(limited, 'redirected', { value: response.redirected })
  return limited
}

/**
 * Reads the text of a response, up to a size. Responses that declare or turn
 * out to be larger are cancelled.
 * @param {Response} response
 * @param {number} maxBytes
 * @returns {Promise<string>}
 * @throws {ResponseTooLargeError} once the response is larger
 */
export async function readLimitedText(response, maxBytes) {
  if (Number(response.headers?.get('content-length')) > maxBytes) {
    // Cancelling is best effort: a runtime that cannot cancel the body
    // must not replace the size failure with its own error
    try { await response.body?.cancel() } catch { /* Already gone */ }
    throw new ResponseTooLargeError()
  }
  // Capacitor's rawText answers carry the whole text and no body stream, so
  // the cap can only refuse the text before it reaches a parser
  if (!response.body && typeof response.text === 'function') {
    const text = await response.text()
    // UTF-8 takes at least one byte per code unit, so a longer text is
    // already too large without encoding a second copy of it to measure
    if (text.length > maxBytes || new TextEncoder().encode(text).length > maxBytes) throw new ResponseTooLargeError()
    return text
  }
  const { text, complete } = await readUpTo(response, maxBytes)
  if (!complete) throw new ResponseTooLargeError()
  return text
}

/**
 * Reads the bytes of a response, up to a size, for callers that decode the
 * text themselves. Responses that declare or turn out to be larger are
 * cancelled.
 * @param {Response} response
 * @param {number} maxBytes
 * @returns {Promise<Uint8Array>}
 * @throws {ResponseTooLargeError} once the response is larger
 */
export async function readLimitedBytes(response, maxBytes) {
  if (Number(response.headers?.get('content-length')) > maxBytes) {
    // Cancelling is best effort, as in readLimitedText
    try { await response.body?.cancel() } catch { /* Already gone */ }
    throw new ResponseTooLargeError()
  }
  const { bytes, complete } = await readBytesUpTo(response, maxBytes)
  if (!complete) throw new ResponseTooLargeError()
  return bytes
}

/**
 * Reads the start of a response's bytes, and cancels the rest. For probes
 * that asked for a range: a server may ignore it and send the whole
 * stream, whose start still answers the probe.
 * @param {Response} response
 * @param {number} maxBytes
 * @returns {Promise<Uint8Array>}
 */
export async function readBytesPrefix(response, maxBytes) {
  return (await readBytesUpTo(response, maxBytes)).bytes
}

/**
 * @param {Response} response
 * @param {number} maxBytes
 * @returns {Promise<{ bytes: Uint8Array, complete: boolean }>} `complete` is
 *   false once the body turned out larger, which is then cancelled; the
 *   bytes are then its first `maxBytes`
 */
async function readBytesUpTo(response, maxBytes) {
  if (!response.body) {
    // Capacitor's rawText answers carry only the whole text, as above
    const bytes = typeof response.arrayBuffer === 'function'
      ? new Uint8Array(await response.arrayBuffer())
      : new TextEncoder().encode(await response.text())
    return { bytes: bytes.slice(0, maxBytes), complete: bytes.length <= maxBytes }
  }
  const reader = response.body.getReader()
  const chunks = []
  let size = 0
  let complete = true
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      chunks.push(value)
      if (size > maxBytes) {
        complete = false
        try { await reader.cancel() } catch { /* Already gone */ }
        break
      }
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(Math.min(size, maxBytes))
  let offset = 0
  for (const chunk of chunks) {
    const take = Math.min(chunk.byteLength, bytes.byteLength - offset)
    bytes.set(chunk.subarray(0, take), offset)
    offset += take
  }
  return { bytes, complete }
}

/**
 * Reads the start of a response's text, and cancels the rest.
 * @param {Response} response
 * @param {number} maxBytes about how much it reads, rounded up to whole chunks of the body
 * @returns {Promise<string>}
 */
export async function readTextPrefix(response, maxBytes) {
  return (await readUpTo(response, maxBytes)).text
}

/**
 * @param {Response} response
 * @param {number} maxBytes
 * @returns {Promise<{ text: string, complete: boolean }>} `complete` is false once
 *   the body turned out larger, which is then cancelled
 */
async function readUpTo(response, maxBytes) {
  if (!response.body) return { text: '', complete: true }
  const reader = response.body.getReader()
  // As response.text() does, so a page in another charset keeps its text.
  // JSON is the exception: response.json() always decodes UTF-8, and a
  // charset a server labels it with must not garble the text it carries
  const contentType = response.headers?.get('content-type') ?? ''
  const isJson = /^\s*application\/([^;\s]*\+)?json\s*(;|$)/i.test(contentType)
  const charset = isJson ? undefined : /charset=([^;\s]+)/i.exec(contentType)?.[1].replaceAll(/["']/g, '')
  let decoder
  try {
    decoder = new TextDecoder(charset)
  } catch {
    decoder = new TextDecoder()
  }
  let text = ''
  let bytes = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return { text: text + decoder.decode(), complete: true }
      bytes += value.byteLength
      text += decoder.decode(value, { stream: true })
      if (bytes > maxBytes) {
        try { await reader.cancel() } catch { /* Already gone */ }
        return { text, complete: false }
      }
    }
  } finally {
    reader.releaseLock()
  }
}
