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
