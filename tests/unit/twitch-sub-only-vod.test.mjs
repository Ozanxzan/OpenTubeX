import assert from 'node:assert/strict'
import test from 'node:test'

import { fetchTwitchLiveVod, fetchTwitchSubOnlyVod, fetchTwitchVodDetails } from '../../src/twitchSubOnlyVod.js'

test('builds a playable HLS master from accessible Twitch VOD qualities', async () => {
  const requests = []
  const segment = Buffer.alloc(188)
  segment[0] = 0x47
  Buffer.from([0, 0, 1, 0x67, 0x64, 0, 0x28]).copy(segment, 24)
  const fetcher = async (url) => {
    requests.push(url)
    if (url === 'https://gql.twitch.tv/gql') {
      return Response.json({
        data: {
          video: {
            title: 'Subscriber archive',
            lengthSeconds: 10,
            broadcastType: 'ARCHIVE',
            seekPreviewsURL: 'https://example.cloudfront.net/cf_vods/archive-key/storyboards/metadata.json',
            owner: { login: 'example' }
          }
        }
      })
    }
    if (url.endsWith('/storyboards/metadata.json')) {
      return Response.json([{
        width: 80,
        height: 45,
        rows: 2,
        cols: 2,
        count: 5,
        images: ['low-0.jpg', 'low-1.jpg']
      }, {
        width: 160,
        height: 90,
        rows: 2,
        cols: 2,
        count: 5,
        images: ['0.jpg', '1.jpg']
      }])
    }
    if (url.endsWith('/720p60/segment-1.ts')) return new Response(segment)
    return new Response(url.includes('/720p60/') ? '#EXTM3U\nsegment-1.ts\n' : '', {
      status: url.includes('/720p60/') ? 200 : 404
    })
  }

  const result = await fetchTwitchSubOnlyVod('12345', fetcher)
  assert.equal(result.video.title, 'Subscriber archive')
  assert.match(result.playlist, /#EXT-X-STREAM-INF:BANDWIDTH=5040000,CODECS="avc1\.640028,mp4a\.40\.2",RESOLUTION=1280x720,FRAME-RATE=60/)
  assert.match(result.playlist, /https:\/\/example\.cloudfront\.net\/archive-key\/720p60\/index-dvr\.m3u8/)
  assert.equal((result.playlist.match(/#EXT-X-STREAM-INF/g) ?? []).length, 1)
  assert.match(result.storyboardVtt, /00:00:00\.000 --> 00:00:02\.000\nhttps:\/\/example\.cloudfront\.net\/cf_vods\/archive-key\/storyboards\/0\.jpg#xywh=0,0,160,90/)
  assert.match(result.storyboardVtt, /00:00:02\.000 --> 00:00:04\.000\n.*0\.jpg#xywh=160,0,160,90/)
  assert.match(result.storyboardVtt, /00:00:08\.000 --> 00:00:10\.000\n.*1\.jpg#xywh=0,0,160,90/)
  assert.equal((result.storyboardVtt.match(/ --> /g) ?? []).length, 5)
  assert.doesNotMatch(result.storyboardVtt, /low-/)
  assert.equal(requests.length, 10)
})

test('unavailable or invalid seekbar previews do not prevent Twitch VOD playback', async t => {
  const valid = { width: 160, height: 90, rows: 2, cols: 2, count: 5, images: ['0.jpg', '1.jpg'] }
  const scenarios = [
    ['network error', () => { throw new Error('preview request failed') }],
    ['HTTP error', () => new Response('', { status: 403 })],
    ['invalid JSON', () => new Response('not JSON')],
    ['invalid metadata', () => Response.json({})],
    ['invalid dimensions', () => Response.json([{ ...valid, cols: 0 }])],
    ['unsafe image URL', () => Response.json([{ ...valid, images: ['http://localhost/private.jpg'] }])]
  ]
  for (const [name, previewResponse] of scenarios) {
    await t.test(name, async () => {
      const segment = Buffer.from([0, 0, 1, 0x67, 0x64, 0, 0x28])
      const fetcher = async url => {
        if (url === 'https://gql.twitch.tv/gql') {
          return Response.json({
            data: {
              video: {
                lengthSeconds: 10,
                seekPreviewsURL: 'https://example.cloudfront.net/archive-key/storyboards/metadata.json'
              }
            }
          })
        }
        if (url.endsWith('/storyboards/metadata.json')) return previewResponse()
        if (url.endsWith('/720p60/index-dvr.m3u8')) return new Response('#EXTM3U\nsegment-1.ts\n')
        if (url.endsWith('/720p60/segment-1.ts')) return new Response(segment)
        return new Response('', { status: 404 })
      }
      const result = await fetchTwitchSubOnlyVod('12345', fetcher)
      assert.equal(result.storyboardVtt, null)
      assert.match(result.playlist, /#EXT-X-STREAM-INF/)
    })
  }
})

test('bounds Twitch storyboard counts to the thumbnails that can be shown', async () => {
  const segment = Buffer.from([0, 0, 1, 0x67, 0x64, 0, 0x28])
  const storyboardVtt = async spec => {
    const fetcher = async url => {
      if (url === 'https://gql.twitch.tv/gql') {
        return Response.json({
          data: {
            video: {
              // one thumbnail an hour at the largest count that can be shown
              lengthSeconds: 50000 * 3600,
              seekPreviewsURL: 'https://example.cloudfront.net/archive-key/storyboards/metadata.json'
            }
          }
        })
      }
      if (url.endsWith('/storyboards/metadata.json')) return Response.json([spec])
      if (url.endsWith('/720p60/index-dvr.m3u8')) return new Response('#EXTM3U\nsegment-1.ts\n')
      if (url.endsWith('/720p60/segment-1.ts')) return new Response(segment)
      return new Response('', { status: 404 })
    }
    return (await fetchTwitchSubOnlyVod('12345', fetcher)).storyboardVtt
  }
  const spec = { width: 160, height: 90, rows: 2, cols: 2, count: 50000, images: ['0.jpg'] }

  assert.match(await storyboardVtt(spec), /00:00:00\.000 --> 01:00:00\.000/)
  assert.equal(await storyboardVtt({ ...spec, count: 50001 }), null)
  assert.equal(await storyboardVtt({ ...spec, count: 1e15 }), null)
  assert.equal(await storyboardVtt({ ...spec, count: 2.5 }), null)
  assert.equal(await storyboardVtt({ ...spec, images: Array.from({ length: 50001 }, (_, i) => `${i}.jpg`) }), null)
})

test('bounds Twitch storyboard spec lists and sheet addresses', async () => {
  const segment = Buffer.from([0, 0, 1, 0x67, 0x64, 0, 0x28])
  const storyboardVtt = async metadata => {
    const fetcher = async url => {
      if (url === 'https://gql.twitch.tv/gql') {
        return Response.json({
          data: {
            video: {
              lengthSeconds: 10,
              seekPreviewsURL: 'https://example.cloudfront.net/archive-key/storyboards/metadata.json'
            }
          }
        })
      }
      if (url.endsWith('/storyboards/metadata.json')) return Response.json(metadata)
      if (url.endsWith('/720p60/index-dvr.m3u8')) return new Response('#EXTM3U\nsegment-1.ts\n')
      if (url.endsWith('/720p60/segment-1.ts')) return new Response(segment)
      return new Response('', { status: 404 })
    }
    return (await fetchTwitchSubOnlyVod('12345', fetcher)).storyboardVtt
  }
  const small = { width: 80, height: 45, rows: 2, cols: 2, count: 5, images: ['small.jpg'] }
  const large = { width: 160, height: 90, rows: 2, cols: 2, count: 5, images: ['large.jpg'] }

  // A few preview sizes are real; a larger spec past the list bound is
  // not swept for
  assert.match(await storyboardVtt([...Array(15).fill(small), large]), /large\.jpg/)
  const pastList = await storyboardVtt([...Array(16).fill(small), large])
  assert.match(pastList, /small\.jpg/)
  assert.doesNotMatch(pastList, /large\.jpg/)

  // Sheet addresses at the image bound still build; past it, whether
  // as sent or once resolved against the preview address, they do not
  const prefix = 'https://example.cloudfront.net/archive-key/storyboards/'
  const image = length => `${'a'.repeat(length - prefix.length - '.jpg'.length)}.jpg`
  assert.match(await storyboardVtt([{ ...large, images: [image(2048)] }]), /#xywh=0,0,160,90/)
  assert.equal(await storyboardVtt([{ ...large, images: [image(2049)] }]), null)
  assert.equal(await storyboardVtt([{ ...large, images: [`${'a'.repeat(2048)}.jpg`] }]), null)

  // Sheet addresses resolved across every spec stay within the cue
  // cap, even when the spec naming them turns out unusable
  const unusable = { ...large, count: 50000, images: Array(50000).fill('https://other.example/0.jpg') }
  assert.equal(await storyboardVtt([unusable, small]), null)
})

test('stalled seekbar previews have a short deadline without preventing Twitch VOD playback', async t => {
  for (const stage of ['request', 'body']) {
    await t.test(stage, async t => {
      // Expire deadlines on demand instead of waiting for them.
      const deadlines = new Map()
      t.mock.method(AbortSignal, 'timeout', milliseconds => {
        const controller = new AbortController()
        deadlines.set(controller.signal, { milliseconds, expire: () => controller.abort(new DOMException('The operation timed out.', 'TimeoutError')) })
        return controller.signal
      })
      let previewSignal
      const fetcher = async (url, options) => {
        if (url === 'https://gql.twitch.tv/gql') {
          return Response.json({
            data: {
              video: {
                lengthSeconds: 10,
                seekPreviewsURL: 'https://example.cloudfront.net/archive-key/storyboards/metadata.json'
              }
            }
          })
        }
        if (url.endsWith('/storyboards/metadata.json')) {
          previewSignal = options.signal
          const stalled = () => new Promise((resolve, reject) => {
            previewSignal.addEventListener('abort', () => reject(previewSignal.reason), { once: true })
            deadlines.get(previewSignal).expire()
          })
          return stage === 'request' ? stalled() : new Response(new ReadableStream({ pull: () => stalled() }))
        }
        if (url.endsWith('/720p60/index-dvr.m3u8')) return new Response('#EXTM3U\nsegment-1.ts\n')
        if (url.endsWith('/720p60/segment-1.ts')) return new Response(Buffer.from([0, 0, 1, 0x67, 0x64, 0, 0x28]))
        return new Response('', { status: 404 })
      }
      const result = await fetchTwitchSubOnlyVod('12345', fetcher)
      assert.ok(deadlines.get(previewSignal).milliseconds < 2000, 'Optional previews may delay playback for two seconds')
      assert.equal(previewSignal.aborted, true)
      assert.equal(result.storyboardVtt, null)
      assert.match(result.playlist, /#EXT-X-STREAM-INF/)
    })
  }
})

test('uses each Twitch transport stream quality’s declared H.264 codec', async () => {
  const segment = (profile, constraints, level) => {
    const bytes = Buffer.alloc(188)
    bytes[0] = 0x47
    Buffer.from([0, 0, 1, 0x67, profile, constraints, level]).copy(bytes, 24)
    return bytes
  }
  const fetcher = async (url, options) => {
    if (url === 'https://gql.twitch.tv/gql') {
      return Response.json({
        data: {
          video: {
            seekPreviewsURL: 'https://example.cloudfront.net/archive-key/storyboards/1.jpg'
          }
        }
      })
    }
    if (url.endsWith('/chunked/index-dvr.m3u8') || url.endsWith('/480p30/index-dvr.m3u8')) {
      return new Response('#EXTM3U\n#EXTINF:10,\nsegment-1.ts\n')
    }
    if (url.endsWith('/chunked/segment-1.ts')) {
      assert.equal(options.headers.Range, 'bytes=0-65535')
      return new Response(segment(0x64, 0, 0x28))
    }
    if (url.endsWith('/480p30/segment-1.ts')) {
      assert.equal(options.headers.Range, 'bytes=0-65535')
      return new Response(segment(0x4d, 0x40, 0x1f))
    }
    return new Response('', { status: 404 })
  }

  const result = await fetchTwitchSubOnlyVod('12345', fetcher)
  assert.match(result.playlist, /CODECS="avc1\.640028,mp4a\.40\.2"/)
  assert.match(result.playlist, /CODECS="avc1\.4D401F,mp4a\.40\.2"/)
})

test('keeps a Twitch VOD quality playable when its first segment is muted', async () => {
  const requests = []
  const segment = Buffer.alloc(188)
  segment[0] = 0x47
  Buffer.from([0, 0, 1, 0x67, 0x64, 0, 0x28]).copy(segment, 24)
  const fetcher = async url => {
    requests.push(url)
    if (url === 'https://gql.twitch.tv/gql') {
      return Response.json({
        data: {
          video: {
            seekPreviewsURL: 'https://example.cloudfront.net/archive-key/storyboards/1.jpg'
          }
        }
      })
    }
    if (url.endsWith('/720p60/index-dvr.m3u8')) {
      return new Response('#EXTM3U\n#EXTINF:10,\n0-unmuted.ts\n')
    }
    if (url.endsWith('/720p60/0-muted.ts')) return new Response(segment)
    return new Response('', { status: 403 })
  }

  const result = await fetchTwitchSubOnlyVod('12345', fetcher)
  assert.match(result.playlist, /CODECS="avc1\.640028,mp4a\.40\.2"/)
  assert.match(result.playlist, /\/720p60\/index-dvr\.m3u8/)
  assert.ok(requests.includes('https://example.cloudfront.net/archive-key/720p60/0-muted.ts'))
  assert.ok(!requests.some(url => url.endsWith('0-unmuted.ts')))
})

test('muted segment probing preserves directory names and signed query strings', async () => {
  const requests = []
  const segment = Buffer.alloc(188)
  Buffer.from([0, 0, 1, 0x67, 0x64, 0, 0x28]).copy(segment, 24)
  const expectedUrl = 'https://example.cloudfront.net/archive-key/720p60/parts-unmuted/0-muted.ts?token=keep-unmuted'
  const fetcher = async url => {
    requests.push(url)
    if (url === 'https://gql.twitch.tv/gql') {
      return Response.json({
        data: {
          video: {
            seekPreviewsURL: 'https://example.cloudfront.net/archive-key/storyboards/1.jpg'
          }
        }
      })
    }
    if (url.endsWith('/720p60/index-dvr.m3u8')) {
      return new Response('#EXTM3U\n#EXTINF:10,\nparts-unmuted/0-unmuted.ts?token=keep-unmuted\n')
    }
    if (url === expectedUrl) return new Response(segment)
    return new Response('', { status: 403 })
  }

  const result = await fetchTwitchSubOnlyVod('12345', fetcher)
  assert.match(result.playlist, /CODECS="avc1\.640028,mp4a\.40\.2"/)
  assert.ok(requests.includes(expectedUrl))
})

test('rejects an unsafe preview URL before fetching a quality', async () => {
  let requests = 0
  const fetcher = async () => {
    requests++
    return Response.json({ data: { video: { seekPreviewsURL: 'https://localhost/private/storyboards/1.jpg' } } })
  }
  await assert.rejects(fetchTwitchSubOnlyVod('12345', fetcher), /preview host is invalid/)
  assert.equal(requests, 1)
})

test('reads an MP4 highlight codec from its playlist init segment', async () => {
  const box = (type, data) => {
    const result = Buffer.alloc(8 + data.length)
    result.writeUInt32BE(result.length)
    result.write(type, 4, 4, 'ascii')
    data.copy(result, 8)
    return result
  }
  const init = (type, profile, compatibility, level) => {
    const config = Buffer.from([1, profile, compatibility, 0, 0, 0, 0xb0, 0, 0, 0, 0, 0, level])
    const sample = box(type, Buffer.concat([Buffer.alloc(78), box('hvcC', config)]))
    return box('stsd', Buffer.concat([Buffer.alloc(4), Buffer.from([0, 0, 0, 1]), sample]))
  }
  const requested = []
  const fetcher = async url => {
    requested.push(url)
    if (url === 'https://gql.twitch.tv/gql') {
      return Response.json({
        data: {
          video: {
            broadcastType: 'HIGHLIGHT',
            seekPreviewsURL: 'https://example.cloudfront.net/archive-key/storyboards/1.jpg'
          }
        }
      })
    }
    if (url.endsWith('/360p30/highlight-12345.m3u8') || url.endsWith('/720p60/highlight-12345.m3u8')) {
      return new Response('#EXTM3U\n#EXT-X-MAP:URI="init-0.mp4"\n#EXTINF:4,\nsegment-0.mp4\n')
    }
    if (url.endsWith('/360p30/init-0.mp4')) return new Response(init('hvc1', 1, 0x60, 93))
    if (url.endsWith('/720p60/init-0.mp4')) return new Response(init('hev1', 2, 0x40, 120))
    return new Response('', { status: 404 })
  }

  const result = await fetchTwitchSubOnlyVod('12345', fetcher)
  assert.match(result.playlist, /CODECS="hvc1\.1\.6\.L93\.B0,mp4a\.40\.2"/)
  assert.match(result.playlist, /CODECS="hev1\.2\.2\.L120\.B0,mp4a\.40\.2"/)
  assert.match(result.playlist, /\/360p30\/highlight-12345\.m3u8/)
  assert.ok(requested.includes('https://example.cloudfront.net/archive-key/360p30/init-0.mp4'))
})

test('finds the recording of an ongoing broadcast, which keeps every segment since its start', async () => {
  let archiveVideo = null
  const fetcher = async (url, options) => {
    if (url === 'https://gql.twitch.tv/gql') {
      assert.match(JSON.parse(options.body).query, /user\(login: "example"\)/)
      return Response.json({ data: { user: { stream: { createdAt: '2026-01-01T00:00:00Z', archiveVideo } } } })
    }
    if (url.endsWith('/chunked/index-dvr.m3u8')) {
      return new Response('#EXTM3U\n#EXT-X-PLAYLIST-TYPE:EVENT\n#EXT-X-MAP:URI="init-0.mp4"\n#EXTINF:10,\n0.mp4\n')
    }
    if (url.endsWith('/chunked/init-0.mp4')) {
      const avcC = Buffer.from([0, 0, 0, 12, ...Buffer.from('avcC'), 1, 0x64, 0, 0x28])
      const sample = Buffer.concat([Buffer.from([0, 0, 0, 98, ...Buffer.from('avc1')]), Buffer.alloc(78), avcC])
      return new Response(Buffer.concat([Buffer.from([0, 0, 0, 114, ...Buffer.from('stsd'), 0, 0, 0, 0, 0, 0, 0, 1]), sample]))
    }
    return new Response('', { status: 404 })
  }

  assert.equal(await fetchTwitchLiveVod('example', fetcher), null)

  archiveVideo = {
    id: '12345',
    status: 'RECORDED',
    broadcastType: 'ARCHIVE',
    seekPreviewsURL: 'https://example.cloudfront.net/archive-key/storyboards/12345-info.json'
  }
  assert.equal(await fetchTwitchLiveVod('example', fetcher), null)

  archiveVideo.status = 'RECORDING'
  assert.deepEqual(await fetchTwitchLiveVod('example', fetcher), {
    playlist: '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=8534000,CODECS="avc1.640028,mp4a.40.2",FRAME-RATE=60\nhttps://example.cloudfront.net/archive-key/chunked/index-dvr.m3u8\n',
    startedAt: Date.parse('2026-01-01T00:00:00Z')
  })
})

test('stops loading a Twitch VOD when the caller gives up', async () => {
  const controller = new AbortController()
  const signals = []
  const fetcher = (url, options) => {
    signals.push(options.signal)
    if (url === 'https://gql.twitch.tv/gql') {
      return Promise.resolve(Response.json({ data: { video: { lengthSeconds: 10, seekPreviewsURL: 'https://example.cloudfront.net/archive-key/storyboards/metadata.json' } } }))
    }
    // The previews and qualities stall until their request is aborted
    if (signals.length === 9) queueMicrotask(() => controller.abort())
    return new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true }))
  }

  await assert.rejects(fetchTwitchSubOnlyVod('12345', fetcher, controller.signal), { name: 'AbortError' })
  assert.equal(signals.length, 9)
  assert.ok(signals.every(signal => signal.aborted))
})

test('names a VOD owner by a real login and a display-length name', async () => {
  const details = owner => fetchTwitchVodDetails('12345', async () => Response.json({
    data: { video: { title: 'Archive', owner } }
  }))
  // The login names the uploader's page, so a path is no login
  assert.deepEqual((await details({ login: '../../evil', displayName: 'x'.repeat(100_000), profileImageURL: 'https://cdn.example.test/a.png' })).owner,
    { login: null, displayName: 'x'.repeat(200), profileImageURL: 'https://cdn.example.test/a.png' })
  assert.deepEqual((await details({ login: 'example', displayName: '  ' })).owner,
    { login: 'example', displayName: 'example', profileImageURL: null })
  assert.equal((await details('example')).owner, null)
})

test('bounds a VOD title, description and image addresses', async () => {
  const details = video => fetchTwitchVodDetails('12345', async () => Response.json({
    data: { video }
  }))
  const owner = profileImageURL => ({ login: 'example', displayName: 'Example', profileImageURL })

  // Exactly at each bound, a value passes whole
  const thumbnail = `https://cdn.example.test/${'a'.repeat(2048 - 'https://cdn.example.test/'.length)}`
  const atBound = await details({
    title: 't'.repeat(500),
    description: 'd'.repeat(2000),
    previewThumbnailURL: thumbnail,
    owner: owner('http://cdn.example.test/a.png')
  })
  assert.equal(atBound.title, 't'.repeat(500))
  assert.equal(atBound.description, 'd'.repeat(2000))
  assert.equal(atBound.thumbnail, thumbnail)
  assert.equal(atBound.owner.profileImageURL, 'http://cdn.example.test/a.png')

  const absurd = await details({
    title: 't'.repeat(100_000),
    description: 'd'.repeat(100_000),
    previewThumbnailURL: 'javascript:alert(1)',
    owner: owner('data:image/png;base64,AAAA')
  })
  assert.equal(absurd.title, 't'.repeat(500))
  assert.equal(absurd.description, 'd'.repeat(2000))
  assert.equal(absurd.thumbnail, null)
  assert.equal(absurd.owner.profileImageURL, null)

  // Values of the wrong kind, an overlong address and credentials in one
  // are no title, description or image at all
  const broken = await details({
    title: { text: 'Archive' },
    description: 42,
    previewThumbnailURL: `https://cdn.example.test/${'a'.repeat(100_000)}`,
    owner: owner('https://user:pass@cdn.example.test/a.png')
  })
  assert.equal(broken.title, null)
  assert.equal(broken.description, null)
  assert.equal(broken.thumbnail, null)
  assert.equal(broken.owner.profileImageURL, null)

  // An address within the bound whose normalized form passes it, as each
  // non-ASCII character becomes percent escapes, is no image either
  const expanded = await details({
    previewThumbnailURL: `https://cdn.example.test/${'é'.repeat(1000)}`
  })
  assert.equal(expanded.thumbnail, null)
})

test('bounds a VOD duration, view count and creation date', async () => {
  // Raw JSON, as Twitch sends it: 1e999 parses to Infinity
  const details = video => fetchTwitchVodDetails('12345', async () => new Response(`{"data":{"video":${video}}}`))

  // Exactly at each bound, a value passes whole
  const atBound = await details(`{"lengthSeconds":${Number.MAX_SAFE_INTEGER},"viewCount":0,"createdAt":"+275760-09-13T00:00:00.000Z"}`)
  assert.equal(atBound.duration, Number.MAX_SAFE_INTEGER)
  assert.equal(atBound.viewCount, 0)
  assert.equal(atBound.createdAt, '+275760-09-13T00:00:00.000Z')
  const earliest = await details('{"lengthSeconds":3600,"viewCount":42,"createdAt":"-271821-04-20T00:00:00.000Z"}')
  assert.equal(earliest.duration, 3600)
  assert.equal(earliest.viewCount, 42)
  assert.equal(earliest.createdAt, '-271821-04-20T00:00:00.000Z')

  // A fractional count is floored and -0 is a plain 0, as in the Twitch feed
  const fractional = await details('{"lengthSeconds":2.5,"viewCount":-0,"createdAt":"2026-01-01T00:00:00Z"}')
  assert.equal(fractional.duration, 2)
  assert.equal(fractional.viewCount, 0)
  assert.equal(fractional.createdAt, '2026-01-01T00:00:00Z')

  // An ISO date with milliseconds and an offset passes, and one exactly at
  // the length bound passes whole; a character past it, giant padding and
  // giant fractional seconds are no date to keep
  const offset = await details('{"createdAt":"2026-01-01T00:00:00.123+07:00"}')
  assert.equal(offset.createdAt, '2026-01-01T00:00:00.123+07:00')
  const longest = `2026-01-01T00:00:00.${'1'.repeat(43)}Z`
  assert.equal(longest.length, 64)
  assert.equal((await details(JSON.stringify({ createdAt: longest }))).createdAt, longest)
  for (const createdAt of [
    `2026-01-01T00:00:00.${'1'.repeat(44)}Z`,
    `${' '.repeat(100_000)}2026-01-01 00:00:00`,
    `2026-01-01T00:00:00.${'1'.repeat(100_000)}Z`
  ]) {
    assert.equal((await details(JSON.stringify({ createdAt }))).createdAt, null)
  }

  // Values of the wrong kind, negative, endless or past the safe integers
  // are no duration or count at all, and a date that cannot exist or lies
  // outside the Date range is no date, instead of rolling into another day
  // or reaching the page as a NaN timestamp
  for (const video of [
    '{"lengthSeconds":"3600","viewCount":{"n":5},"createdAt":12345}',
    '{"lengthSeconds":1e999,"viewCount":-5,"createdAt":"not a date"}',
    '{"lengthSeconds":1.5e100,"viewCount":9007199254740992,"createdAt":"2026-02-31T00:00:00Z"}',
    '{"lengthSeconds":-1,"viewCount":1e999,"createdAt":"+275760-09-14T00:00:00.000Z"}',
    '{"createdAt":"-271821-04-19T00:00:00.000Z"}'
  ]) {
    const absurd = await details(video)
    assert.equal(absurd.duration, null, video)
    assert.equal(absurd.viewCount, null, video)
    assert.equal(absurd.createdAt, null, video)
  }
})

test('spreads seekbar previews only over a duration within the safe integers', async () => {
  const segment = Buffer.from([0, 0, 1, 0x67, 0x64, 0x00, 0x28])
  const vod = lengthSeconds => {
    let previewFetched = false
    const fetcher = async url => {
      if (url === 'https://gql.twitch.tv/gql') {
        return Response.json({
          data: {
            video: {
              lengthSeconds,
              seekPreviewsURL: 'https://example.cloudfront.net/archive-key/storyboards/metadata.json'
            }
          }
        })
      }
      if (url.endsWith('/storyboards/metadata.json')) {
        previewFetched = true
        return Response.json([{ width: 160, height: 90, rows: 2, cols: 2, count: 5, images: ['0.jpg', '1.jpg'] }])
      }
      if (url.endsWith('/720p60/index-dvr.m3u8')) return new Response('#EXTM3U\nsegment-1.ts\n')
      if (url.endsWith('/720p60/segment-1.ts')) return new Response(segment)
      return new Response('', { status: 404 })
    }
    return fetchTwitchSubOnlyVod('12345', fetcher).then(result => ({ result, previewFetched }))
  }

  // A giant finite length is no duration in the details and spreads no
  // thumbnails either, instead of cue times in scientific notation
  const giant = await vod(1e100)
  assert.equal(giant.result.video.duration, null)
  assert.equal(giant.result.storyboardVtt, null)
  assert.equal(giant.previewFetched, false)
  assert.match(giant.result.playlist, /#EXT-X-STREAM-INF/)

  // Exactly at the bound the length is still fetched, but five thumbnails
  // over it are an interval of years, not a seek preview, so none spread;
  // a fractional length keeps its fraction
  const atBound = await vod(Number.MAX_SAFE_INTEGER)
  assert.equal(atBound.previewFetched, true)
  assert.equal(atBound.result.storyboardVtt, null)
  const fractional = await vod(2.5)
  assert.match(fractional.result.storyboardVtt, /00:00:02\.000 --> 00:00:02\.500/)
})
