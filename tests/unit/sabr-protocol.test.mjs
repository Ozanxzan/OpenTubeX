import assert from 'node:assert/strict'
import test from 'node:test'
import { CompositeBuffer, UmpWriter } from 'googlevideo/ump'
import { concatenateChunks } from 'googlevideo/utils'

import {
  createAbandonedSabrResponse,
  createSabrUmpReader,
  getSabrLiveTargetDuration,
  isSabrLiveBroadcastUrl,
  parseSabrFormatId,
  parseSabrLiveHead,
  MAX_SABR_RESPONSE_BYTES
} from '../../src/renderer/helpers/player/sabrProtocol.js'

test('rejects an oversized UMP declaration before buffering its payload', async () => {
  for (const type of [21, 300]) {
    const header = new CompositeBuffer([])
    const writer = new UmpWriter(header)
    writer.writeVarInt(type)
    writer.writeVarInt(MAX_SABR_RESPONSE_BYTES + 1)
    const reader = createSabrUmpReader({ onPart: () => assert.fail('no payload received') })
    await reader.feed(concatenateChunks(header.chunks))
    await assert.rejects(reader.feed(Uint8Array.of(0)), /SABR.*limit/)
  }
})

test('accepts a part declaration up to the response budget', async () => {
  const header = new CompositeBuffer([])
  const writer = new UmpWriter(header)
  writer.writeVarInt(21)
  writer.writeVarInt(MAX_SABR_RESPONSE_BYTES)
  const reader = createSabrUmpReader({ onPart: () => assert.fail('no payload') })
  await reader.feed(concatenateChunks(header.chunks))
  await reader.feed(Uint8Array.of(0))
})

test('preserves hyphens inside SABR format xtags', () => {
  assert.deepEqual(
    parseSabrFormatId('251-1720000000000-acont=dubbed-auto:lang=ar'),
    {
      itag: 251,
      lastModified: '1720000000000',
      xtags: 'acont=dubbed-auto:lang=ar'
    }
  )
})

test('returns the response shape Shaka expects for an abandoned request', () => {
  const request = { uris: ['sabr1:video'] }
  const response = createAbandonedSabrResponse('sabr1:video', request)

  assert.equal(response.uri, 'sabr1:video')
  assert.equal(response.originalUri, 'sabr1:video')
  assert.equal(response.originalRequest, request)
  assert.equal(response.data.byteLength, 0)
  assert.equal(response.status, 200)
  assert.equal(response.timeMs, 0)
})

test('malformed live SABR inputs fall back instead of sizing the live window', () => {
  assert.equal(isSabrLiveBroadcastUrl('https://example.com/videoplayback?source=yt_live_broadcast'), true)
  assert.equal(isSabrLiveBroadcastUrl('/videoplayback?source=yt_live_broadcast'), false)
  assert.equal(isSabrLiveBroadcastUrl('not a url'), false)

  assert.equal(getSabrLiveTargetDuration([
    { target_duration_sec: 5 },
    { target_duration_sec: Infinity },
    { target_duration_sec: 0.000001 },
    { target_duration_sec: 3600 }
  ]), 5)
  assert.equal(getSabrLiveTargetDuration([{ target_duration_sec: Infinity }]), null)
  assert.equal(getSabrLiveTargetDuration([null, { target_duration_sec: 5 }]), 5)

  assert.equal(parseSabrLiveHead({ headSequenceNumber: '1000', headTimeMs: '-5000' }, 0), null)
  assert.equal(parseSabrLiveHead({ headSequenceNumber: '1000', headTimeMs: '9007199254740993' }, 0), null)
  assert.deepEqual(parseSabrLiveHead({
    headSequenceNumber: '1000',
    headTimeMs: '5000000',
    minSeekableTimeTicks: '-9000000000000000000',
    minSeekableTimescale: 1,
    maxSeekableTimeTicks: '9000000000000000000',
    maxSeekableTimescale: 1
  }, 0), {
    sequenceNumber: 1000,
    timeMs: 5_000_000,
    minSeekableTimeMs: 0,
    maxSeekableTimeMs: 5_000_000,
    receivedAtMs: 0
  })
})
