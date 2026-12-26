import assert from 'node:assert/strict'
import test from 'node:test'

import {
  MAX_CAPTION_TRACKS,
  MAX_MEDIA_FORMATS,
  MAX_MEDIA_URL_LENGTH,
  MAX_RECOMMENDED_VIDEOS,
  MAX_THUMBNAILS
} from '../../src/mediaLimits.js'
import { normalizeYatteeVideo } from '../../src/renderer/helpers/api/yattee.js'
import { getVisionOsStreamsFallbackReason } from '../../src/renderer/helpers/api/visionos-streams.js'
import { getCompatibleAdaptiveFormats } from '../../src/renderer/helpers/player/compatibleAdaptiveFormats.js'
import { webDownloadOptions } from '../../src/renderer/helpers/webDownloads.js'
import {
  getExternalStreamRequests,
  getOriginalAudioLanguage,
  mapExternalPlaybackMetadata,
  mapDownloadSubtitleLanguages,
  mapPlaybackCaptions,
  mapPlaybackFormat,
  parseYtDlpPlaybackInfo
} from '../../src/ytDlpMetadata.js'

const HUGE = 100_000
const bigUrl = `https://example.com/${'a'.repeat(MAX_MEDIA_URL_LENGTH)}`
const list = (length, entry) => Array.from({ length }, () => entry)

test('a Yattee video caps every media list and drops addresses past the bound', () => {
  const format = { itag: '18', url: 'https://example.com/v', type: 'video/mp4', container: 'mp4' }
  const caption = { label: 'en', languageCode: 'en', url: 'https://example.com/c' }
  const video = normalizeYatteeVideo({
    formatStreams: list(HUGE, format),
    adaptiveFormats: list(HUGE, format),
    captions: [{ ...caption, url: bigUrl }, ...list(HUGE, caption)],
    videoThumbnails: [{ url: bigUrl }, ...list(HUGE, { url: 'https://example.com/t' })],
    authorThumbnails: list(HUGE, { url: 'https://example.com/a' }),
    recommendedVideos: list(HUGE, {
      videoId: 'x',
      authorId: '',
      videoThumbnails: list(HUGE, { url: 'https://example.com/t' })
    }),
    hlsUrl: bigUrl
  }, 'https://server.example', false)

  assert.equal(video.formatStreams.length, MAX_MEDIA_FORMATS)
  assert.equal(video.adaptiveFormats.length, MAX_MEDIA_FORMATS)
  // The examined entries are capped, so the dropped first caption is not replaced
  assert.equal(video.captions.length, MAX_CAPTION_TRACKS - 1)
  assert.ok(video.captions.every(entry => entry.url.length <= MAX_MEDIA_URL_LENGTH))
  assert.equal(video.videoThumbnails.length, MAX_THUMBNAILS - 1)
  assert.equal(video.authorThumbnails.length, MAX_THUMBNAILS)
  assert.equal(video.recommendedVideos.length, MAX_RECOMMENDED_VIDEOS)
  assert.equal(video.recommendedVideos[0].videoThumbnails.length, MAX_THUMBNAILS)
  assert.equal(video.hlsUrl, null)
})

test('a video with many caption languages and dubbed formats stays whole', () => {
  const captions = Array.from({ length: 200 }, (_, index) => ({
    label: `Language ${index}`,
    languageCode: `l${index}`,
    url: `https://example.com/captions/${index}`
  }))
  const format = { itag: '140', url: 'https://example.com/a', type: 'audio/mp4', container: 'm4a' }
  const video = normalizeYatteeVideo({
    captions,
    adaptiveFormats: list(200, format)
  }, 'https://server.example', false)

  assert.equal(video.captions.length, 200)
  assert.equal(video.adaptiveFormats.length, 200)
})

test('yt-dlp playback metadata caps formats, captions, and addresses', () => {
  const format = { format_id: '18', url: 'https://example.com/v', protocol: 'https' }
  const info = parseYtDlpPlaybackInfo(`${JSON.stringify({
    title: 'x',
    formats: list(HUGE, format)
  })}\n`)
  assert.equal(info.formats.length, MAX_MEDIA_FORMATS)

  const mapped = mapPlaybackFormat({ format_id: '18', url: bigUrl, manifest_url: bigUrl })
  assert.equal(mapped.url, null)
  assert.equal(mapped.manifestUrl, null)
  assert.equal(mapPlaybackFormat(format).url, format.url)

  const subtitles = {}
  for (let index = 0; index < HUGE; index++) {
    subtitles[`l${index}`] = { ext: 'vtt', url: `https://example.com/c?lang=l${index}` }
  }
  assert.equal(mapPlaybackCaptions(subtitles).captions.length, MAX_CAPTION_TRACKS)
  assert.equal(mapDownloadSubtitleLanguages(subtitles, null, false).length, MAX_CAPTION_TRACKS)
  assert.equal(mapPlaybackCaptions({ en: { ext: 'vtt', url: bigUrl } }).captions.length, 0)

  const requests = getExternalStreamRequests({
    formats: list(HUGE, format),
    requested_subtitles: subtitles
  })
  assert.ok(requests.length <= MAX_MEDIA_FORMATS + MAX_CAPTION_TRACKS)

  // The original track past the examined bound is not searched for whole
  const dubbed = { url: 'https://example.com/v?xtags=acont%3Ddubbed%3Alang%3Des', language: 'es' }
  const original = { url: 'https://example.com/v?xtags=acont%3Doriginal%3Alang%3Den', language: 'en' }
  assert.equal(getOriginalAudioLanguage([...list(HUGE, dubbed), original]), null)
  assert.equal(getOriginalAudioLanguage([dubbed, original]), 'en')
})

test('compatible adaptive formats cap instead of spreading a huge list', () => {
  const audio = { has_audio: true, has_video: false, approx_duration_ms: 1000 }
  assert.equal(getCompatibleAdaptiveFormats(list(HUGE, audio)).length, MAX_MEDIA_FORMATS)
  assert.deepEqual(getCompatibleAdaptiveFormats(null), [])
})

test('a visionOS response with too many formats or a huge address falls back', () => {
  const response = formats => ({
    playabilityStatus: { status: 'OK' },
    videoDetails: { videoId: 'v' },
    streamingData: { adaptiveFormats: formats }
  })
  const format = { url: 'https://rr.example.com/videoplayback?c=VISIONOS' }
  assert.equal(getVisionOsStreamsFallbackReason(response(list(HUGE, format)), 'v'), 'too many adaptive formats')
  assert.equal(typeof getVisionOsStreamsFallbackReason(response([{ url: bigUrl }]), 'v'), 'string')
  assert.equal(getVisionOsStreamsFallbackReason(response(list(200, format)), 'v'), null)
})

test('web download options examine only the bounded formats', () => {
  const format = { itag: 18, type: 'video/mp4', qualityLabel: '360p' }
  const options = webDownloadOptions({
    instance: 'https://instance.example',
    videoId: 'x',
    title: 'x',
    formatStreams: list(HUGE, format),
    adaptiveFormats: list(HUGE, { itag: 140, type: 'audio/mp4', bitrate: 128000 })
  })
  assert.equal(options.length, 2)
})

test('yt-dlp external metadata examines only bounded chapters and string lists', () => {
  const chapter = index => ({ start_time: index, end_time: index + 1, title: `Chapter ${index}` })
  const result = mapExternalPlaybackMetadata({
    duration: HUGE,
    chapters: Array.from({ length: HUGE }, (_, index) => chapter(index)),
    artists: list(HUGE, 'Artist'),
    genres: list(HUGE, 'Genre'),
    categories: list(HUGE, 'Category'),
    tags: list(HUGE, 'tag')
  })
  assert.equal(result.chapters.length, 500)
  assert.equal(result.chapters.at(-1).title, 'Chapter 499')
  assert.equal(result.artists.length, 100)
  assert.equal(result.genres.length, 100)
  assert.equal(result.categories.length, 100)
  assert.equal(result.tags.length, 100)

  // The examined entries are capped, so a valid entry past a hostile head
  // of invalid ones is not reached by sweeping the whole list
  const late = mapExternalPlaybackMetadata({
    chapters: [...list(500, null), chapter(0)],
    artists: [...list(100, null), 'Late artist'],
    tags: [...list(100, ''), 'late tag']
  })
  assert.deepEqual(late.chapters, [])
  assert.deepEqual(late.artists, [])
  assert.deepEqual(late.tags, [])

  // A chapter title past the cap the other chapter readers apply is cut
  // in the mapper, without leaving half an emoji behind
  const titled = mapExternalPlaybackMetadata({
    duration: 100,
    chapters: [
      { start_time: 0, end_time: 10, title: 'x'.repeat(100_000) },
      { start_time: 10, end_time: 20, title: 'y'.repeat(200) },
      { start_time: 20, end_time: 30, title: `${'z'.repeat(199)}😀` },
      { start_time: 30, end_time: 40, title: '   ' }
    ]
  })
  assert.equal(titled.chapters[0].title.length, 200)
  assert.equal(titled.chapters[1].title, 'y'.repeat(200))
  assert.equal(titled.chapters[2].title, 'z'.repeat(199))
  assert.equal(titled.chapters[3].title, '4')

  // A long chapter list and many tags of a real track stay whole
  const legit = mapExternalPlaybackMetadata({
    duration: 300,
    chapters: Array.from({ length: 300 }, (_, index) => chapter(index)),
    artists: Array.from({ length: 20 }, (_, index) => `Artist ${index}`),
    tags: Array.from({ length: 50 }, (_, index) => `tag ${index}`)
  })
  assert.equal(legit.chapters.length, 300)
  assert.equal(legit.artists.length, 20)
  assert.equal(legit.tags.length, 50)
})
