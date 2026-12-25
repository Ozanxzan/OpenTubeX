// Web downloads through the Invidious instance relay.
//
// The native apps download with yt-dlp, which a browser cannot
// run. On the web the instance companion relays a single format
// instead: `/latest_version?id=…&itag=…&local=true`, the same
// path proxied playback segments use, so the file can be saved
// cross-origin. The `title` parameter makes the relay answer
// `Content-Disposition` with the video title as the file name.
//
// Combined video+audio formats come from `formatStreams`;
// instances commonly offer none now, so video-only adaptive
// formats are listed too, labelled as such, ahead of the
// audio-only ones. Nobody should download a silent video by
// mistake.

function extensionOf(format) {
  if (format.container) return String(format.container).toLowerCase()
  const mime = String(format.type ?? format.mimeType ?? '').split(';')[0].trim()
  return {
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'audio/mp4': 'm4a',
    'audio/webm': 'webm',
    'audio/mpeg': 'mp3'
  }[mime] ?? 'bin'
}

function mimeOf(format) {
  return String(format.type ?? format.mimeType ?? '')
}

function qualityOf(format) {
  if (format.qualityLabel) return format.qualityLabel
  if (format.height) return `${format.height}p`
  return format.quality ?? ''
}

function safeTitle(title, fallback) {
  const cleaned = String(title ?? '').replaceAll(/[/\\:*?"<>|]/g, '-').trim()
  return cleaned || fallback
}

/**
 * @param {object} input
 * @param {string} input.instance Invidious instance base URL
 * @param {string} input.videoId
 * @param {string} input.title
 * @param {object[]} [input.formatStreams] combined formats
 * @param {object[]} [input.adaptiveFormats] split formats
 * @returns {{ label: string, url: string, filename: string }[]}
 */
export function webDownloadOptions({ instance, videoId, title, formatStreams = [], adaptiveFormats = [] }) {
  const base = String(instance ?? '').trim().replace(/\/+$/, '')
  if (!base || !videoId) return []

  const option = (format, label) => {
    const itag = Number(format.itag)
    if (!Number.isInteger(itag) || itag <= 0) return null
    const filename = `${safeTitle(title, videoId)}.${extensionOf(format)}`
    const url = `${base}/latest_version?id=${encodeURIComponent(videoId)}&itag=${itag}&local=true&title=${encodeURIComponent(filename)}`
    return { label, url, filename, itag }
  }

  const combined = formatStreams
    .map(format => option(format, `${qualityOf(format)} video+audio ${extensionOf(format).toUpperCase()}`))
    .filter(Boolean)
    .sort((a, b) => b.itag - a.itag)

  const audioByItag = new Map()
  for (const format of adaptiveFormats.filter(format => mimeOf(format).startsWith('audio/'))) {
    const kbps = Math.round((Number(format.bitrate) || 0) / 1000)
    const candidate = option(format, `Audio ${kbps} kbps ${extensionOf(format).toUpperCase()}`)
    if (!candidate) continue
    const kept = audioByItag.get(candidate.itag)
    if (!kept || kbps > kept.kbps) audioByItag.set(candidate.itag, { ...candidate, kbps })
  }
  const audio = [...audioByItag.values()].sort((a, b) => b.kbps - a.kbps)

  if (combined.length > 0) return [...combined, ...audio]

  const videoByQuality = new Map()
  for (const format of adaptiveFormats.filter(format => mimeOf(format).startsWith('video/'))) {
    const quality = qualityOf(format)
    if (!quality) continue
    const candidate = option(format, `${quality} video only (no audio) ${extensionOf(format).toUpperCase()}`)
    if (!candidate) continue
    // One row per quality: MP4 first, then bitrate.
    const score = (Number(format.bitrate) || 0) + (extensionOf(format) === 'mp4' ? Number.MAX_SAFE_INTEGER / 2 : 0)
    const kept = videoByQuality.get(quality)
    if (!kept || score > kept.score) videoByQuality.set(quality, { ...candidate, score, quality })
  }
  const video = [...videoByQuality.values()]
    .sort((a, b) => (parseInt(b.quality) || 0) - (parseInt(a.quality) || 0))

  return [...video, ...audio].map(({ label, url, filename }) => ({ label, url, filename }))
}
