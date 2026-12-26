import assert from 'node:assert/strict'
import test from 'node:test'

import { webDownloadOptions } from '../../src/renderer/helpers/webDownloads.js'

test('web downloads relay through the instance with the title as filename', () => {
  const options = webDownloadOptions({
    instance: 'https://inv.example/',
    videoId: 'v1',
    title: 'My: Video?',
    formatStreams: [],
    adaptiveFormats: [
      { itag: '140', type: 'audio/mp4', bitrate: '131000' },
      { itag: '140', type: 'audio/mp4', bitrate: '128000' },
      { itag: '251', type: 'audio/webm', bitrate: '140000' },
      { itag: '302', qualityLabel: '720p60', type: 'video/webm', bitrate: '3000000' },
      { itag: '298', qualityLabel: '720p60', type: 'video/mp4', bitrate: '3400000' },
      { itag: '134', qualityLabel: '360p', type: 'video/mp4', bitrate: '600000' }
    ]
  })

  assert.deepEqual(options.map(option => option.label), [
    '720p60 video only (no audio) MP4',
    '360p video only (no audio) MP4',
    'Audio 140 kbps WEBM',
    'Audio 131 kbps M4A'
  ])
  assert.equal(
    options[0].url,
    'https://inv.example/latest_version?id=v1&itag=298&local=true&title=My-%20Video-.mp4'
  )
  assert.equal(options[0].filename, 'My- Video-.mp4')
  assert.equal(options[3].filename, 'My- Video-.m4a')
})

test('a combined format leads and suppresses video-only rows', () => {
  const options = webDownloadOptions({
    instance: 'https://inv.example',
    videoId: 'v1',
    title: 'T',
    formatStreams: [{ itag: 18, qualityLabel: '360p', type: 'video/mp4' }],
    adaptiveFormats: [
      { itag: '298', qualityLabel: '720p60', type: 'video/mp4' },
      { itag: '140', type: 'audio/mp4', bitrate: '131000' }
    ]
  })

  assert.deepEqual(options.map(option => option.label), [
    '360p video+audio MP4',
    'Audio 131 kbps M4A'
  ])
  assert.deepEqual(webDownloadOptions({ instance: '', videoId: 'v1', title: 'T' }), [])
})

test('combined and video-only rows are ordered by quality, not itag', () => {
  const combined = webDownloadOptions({
    instance: 'https://inv.example',
    videoId: 'v1',
    title: 'T',
    // itag 43 is 360p WebM, itag 22 is 720p MP4
    formatStreams: [
      { itag: 43, qualityLabel: '360p', type: 'video/webm', bitrate: '500000' },
      { itag: 22, qualityLabel: '720p', type: 'video/mp4', bitrate: '2000000' },
      { itag: 18, qualityLabel: '360p', type: 'video/mp4', bitrate: '600000' }
    ]
  })
  assert.deepEqual(combined.map(option => option.label), [
    '720p video+audio MP4',
    '360p video+audio MP4',
    '360p video+audio WEBM'
  ])

  const videoOnly = webDownloadOptions({
    instance: 'https://inv.example',
    videoId: 'v1',
    title: 'T',
    adaptiveFormats: [
      { itag: '137', qualityLabel: '1080p', type: 'video/mp4', bitrate: '4000000' },
      { itag: '299', qualityLabel: '1080p60', type: 'video/mp4', bitrate: '6000000' },
      { itag: '140', type: 'audio/mp4' }
    ]
  })
  assert.deepEqual(videoOnly.map(option => option.label), [
    '1080p60 video only (no audio) MP4',
    '1080p video only (no audio) MP4',
    'Audio M4A'
  ])
})

test('the file name stays a plain, savable name whatever the instance and title say', () => {
  const [option] = webDownloadOptions({
    instance: 'https://inv.example',
    videoId: 'v1',
    title: `${'🎬'.repeat(100)}\r\nSet-Cookie: x`,
    adaptiveFormats: [{ itag: '140', type: 'audio/mp4', bitrate: '128000', container: 'mp4/../../evil' }]
  })

  assert.ok(option.filename.endsWith('.m4a'))
  assert.ok(!option.filename.includes('/') && !option.filename.includes('\r'))
  assert.ok(new TextEncoder().encode(option.filename).length <= 240)
})

test('a hostile title or container cannot break or disguise the file name', () => {
  const options = webDownloadOptions({
    instance: 'https://inv.example',
    videoId: 'v1',
    // A lone surrogate must not make encodeURIComponent throw
    title: 'bad \ud800 title',
    adaptiveFormats: [{ itag: '140', type: 'audio/mp4', container: 'exe' }]
  })
  assert.equal(options[0].filename, 'bad - title.m4a')

  const reserved = webDownloadOptions({
    instance: 'https://inv.example',
    videoId: 'v1',
    title: 'CON',
    adaptiveFormats: [{ itag: '140', type: 'audio/mp4' }]
  })
  assert.equal(reserved[0].filename, 'CON-.m4a')

  // Windows strips trailing dots, so these are the reserved name and a
  // name that would not save as written.
  for (const [title, filename] of [['CON.', 'CON-.m4a'], ['name...', 'name.m4a'], ['...', 'v1.m4a']]) {
    const dotted = webDownloadOptions({
      instance: 'https://inv.example',
      videoId: 'v1',
      title,
      adaptiveFormats: [{ itag: '140', type: 'audio/mp4' }]
    })
    assert.equal(dotted[0].filename, filename)
  }
})

test('repeated itags list once, and a shared audio itag keeps the original track label', () => {
  const options = webDownloadOptions({
    instance: 'https://inv.example',
    videoId: 'v1',
    title: 'T',
    formatStreams: [
      { itag: 18, qualityLabel: '360p', type: 'video/mp4', bitrate: '600000' },
      { itag: 18, qualityLabel: '360p', type: 'video/mp4', bitrate: '600000' }
    ],
    adaptiveFormats: [
      // A dub in another language shares the original track's itag, and the
      // relay cannot tell them apart.
      { itag: '140', type: 'audio/mp4', bitrate: '160000' },
      { itag: '140', type: 'audio/mp4', bitrate: '128000', isOriginal: true }
    ]
  })

  assert.deepEqual(options.map(option => option.label), [
    '360p video+audio MP4',
    'Audio 128 kbps M4A'
  ])

  // Invidious carries the original track only in the stream URL's xtags,
  // and its DRC variant shares the itag as well.
  const invidious = webDownloadOptions({
    instance: 'https://inv.example',
    videoId: 'v1',
    title: 'T',
    adaptiveFormats: [
      { itag: '140', type: 'audio/mp4', bitrate: '160000', url: 'https://rr.example/videoplayback?xtags=acont%3Ddubbed%3Alang%3Dde' },
      { itag: '140', type: 'audio/mp4', bitrate: '144000', url: 'https://rr.example/videoplayback?xtags=acont%3Doriginal%3Adrc%3D1%3Alang%3Den' },
      { itag: '140', type: 'audio/mp4', bitrate: '128000', url: 'https://rr.example/videoplayback?xtags=acont%3Doriginal%3Alang%3Den' }
    ]
  })
  assert.deepEqual(invidious.map(option => option.label), ['Audio 128 kbps M4A'])
})

test('an instance that does not lowercase MIME types still lists its formats', () => {
  const options = webDownloadOptions({
    instance: 'https://inv.example',
    videoId: 'v1',
    title: 'T',
    formatStreams: [{ itag: 18, type: 'Video/MP4', container: ' MP4 ' }],
    adaptiveFormats: [{ itag: '140', type: 'AUDIO/MP4', bitrate: '128000' }]
  })
  assert.deepEqual(options.map(option => option.label), [
    'video+audio MP4',
    'Audio 128 kbps M4A'
  ])

  const videoOnly = webDownloadOptions({
    instance: 'https://inv.example',
    videoId: 'v1',
    title: 'T',
    adaptiveFormats: [{ itag: '137', qualityLabel: ' 1080p ', type: 'VIDEO/WEBM' }]
  })
  assert.deepEqual(videoOnly.map(option => option.label), ['1080p video only (no audio) WEBM'])
})

test('survives formats whose type or numbers are not what an instance should send', () => {
  const options = webDownloadOptions({
    instance: 'https://inv.example',
    videoId: 'v1',
    title: 'T',
    formatStreams: [{ itag: 22, type: 'constructor', qualityLabel: '720p' }],
    adaptiveFormats: [
      { itag: 140, type: 'audio/mp4', bitrate: Infinity },
      { itag: 251, type: 'audio/webm', bitrate: 160000 }
    ]
  })
  assert.deepEqual(options.map(option => option.label), [
    '720p video+audio BIN',
    'Audio 160 kbps WEBM',
    'Audio M4A'
  ])
  assert.ok(options[0].filename.endsWith('.bin'))

  const labelled = webDownloadOptions({
    instance: 'https://inv.example',
    videoId: 'v1',
    title: 'T',
    formatStreams: [
      { itag: 22, type: 'video/mp4', height: '720' },
      { itag: 18, type: 'video/mp4', height: Infinity, quality: 'Infinity' },
      { itag: 43, type: 'video/webm', qualityLabel: 'Infinityp' }
    ]
  })
  assert.deepEqual(labelled.map(option => option.label), [
    '720p video+audio MP4',
    'video+audio MP4',
    'video+audio WEBM'
  ])
})
