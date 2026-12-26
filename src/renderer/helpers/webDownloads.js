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

import { limitMediaList, MAX_MEDIA_FORMATS } from '../../mediaLimits.js'

const CONTAINER_EXTENSIONS = new Set([
  'mp4', 'webm', 'm4a', 'm4v', 'mp3', 'ogg', 'opus', 'aac', 'wav', 'mkv', 'mov', '3gp', '3gpp', 'flv'
])

function extensionOf(format) {
  // The container comes from the instance; only a media extension may
  // reach the file name, never path separators, header characters, or
  // a disguise like exe or html.
  const container = String(format.container ?? '').trim().toLowerCase()
  if (CONTAINER_EXTENSIONS.has(container)) return container
  const mime = String(format.type ?? format.mimeType ?? '').split(';')[0].trim().toLowerCase()
  const extensions = {
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'audio/mp4': 'm4a',
    'audio/webm': 'webm',
    'audio/mpeg': 'mp3'
  }
  return Object.hasOwn(extensions, mime) ? extensions[mime] : 'bin'
}

function mimeOf(format) {
  // MIME types are case-insensitive, and an instance may not lowercase them.
  return String(format.type ?? format.mimeType ?? '').trim().toLowerCase()
}

function qualityOf(format) {
  // An instance can send the numbers as strings, or not as numbers at all.
  const label = format.qualityLabel ? String(format.qualityLabel).trim() : ''
  if (label && !/^[+-]?(?:infinity|nan)(?:p\d*)?$/i.test(label)) return label
  const height = Number(format.height)
  if (Number.isFinite(height) && height > 0) return `${height}p`
  const quality = format.quality ? String(format.quality).trim() : ''
  return /^[+-]?(?:infinity|nan)(?:p\d*)?$/i.test(quality) ? '' : quality
}

// Best first means tallest, then smoothest, then fattest. Itag order is
// not quality order: 43 is 360p WebM, above 22, the 720p MP4.
function qualityRank(format) {
  const [, height, fps] = /^(\d+)p(\d+)?/.exec(qualityOf(format)) ?? []
  const finite = value => Number.isFinite(value) && value > 0 ? value : 0
  return [
    finite(Number(height ?? format.height)),
    finite(Number(fps ?? format.fps)),
    finite(Number(format.bitrate))
  ]
}

function byQualityDesc(a, b) {
  return b.rank[0] - a.rank[0] || b.rank[1] - a.rank[1] || b.rank[2] - a.rank[2]
}

const MAX_FILENAME_BYTES = 240

function safeTitle(title, fallback, extension) {
  // Control characters would land in the relay's Content-Disposition
  // header; a long multibyte title would pass the 255-byte file name
  // limit of common file systems and lose its extension or fail to save.
  let cleaned = String(title ?? '')
    // Bidi controls would let the name disguise its real extension.
    // eslint-disable-next-line no-control-regex
    .replaceAll(/[/\\:*?"<>|\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '-')
    .trim()
    // Windows strips trailing dots and spaces, so "CON." is still the
    // reserved name below and "name..." would not save under its own name.
    .replace(/[. ]+$/, '')
  // Reserved on Windows even with an extension, so CON.mp4 cannot be saved.
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(cleaned)) cleaned += '-'
  const budget = MAX_FILENAME_BYTES - extension.length - 1
  const encoder = new TextEncoder()
  let result = ''
  let bytes = 0
  for (const char of cleaned || fallback) {
    // A lone surrogate from the instance's JSON would make
    // encodeURIComponent throw and take the whole Watch load with it.
    const code = char.codePointAt(0)
    const safeChar = code >= 0xd800 && code <= 0xdfff ? '-' : char
    const size = encoder.encode(safeChar).length
    if (bytes + size > budget) break
    result += safeChar
    bytes += size
  }
  // Truncation can leave trailing dots, or a reserved name behind them.
  result = result.replace(/[. ]+$/, '')
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(result)) result += '-'
  return result || fallback
}

/**
 * The local API flags the original audio track, Invidious only carries it in
 * the stream URL's `xtags`, like `convertInvidiousToLocalFormat` reads.
 * @param {object} format
 * @returns {{ isOriginal: boolean, isDrc: boolean }}
 */
function audioTrackKind(format) {
  let isOriginal = format.isOriginal === true || format.is_original === true
  let isDrc = format.isDrc === true || format.is_drc === true
  if (typeof format.url === 'string') {
    try {
      const xtags = new URL(format.url, 'http://localhost').searchParams.get('xtags')?.split(':') ?? []
      isOriginal ||= xtags.includes('acont=original')
      isDrc ||= xtags.includes('drc=1')
    } catch {}
  }
  return { isOriginal, isDrc }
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
  formatStreams = limitMediaList(formatStreams, MAX_MEDIA_FORMATS)
  adaptiveFormats = limitMediaList(adaptiveFormats, MAX_MEDIA_FORMATS)
  const base = String(instance ?? '').trim().replace(/\/+$/, '')
  if (!base || !videoId) return []

  const option = (format, label) => {
    const itag = Number(format.itag)
    if (!Number.isInteger(itag) || itag <= 0) return null
    const extension = extensionOf(format)
    const filename = `${safeTitle(title, videoId, extension)}.${extension}`
    const url = `${base}/latest_version?id=${encodeURIComponent(videoId)}&itag=${itag}&local=true&title=${encodeURIComponent(filename)}`
    return { label, url, filename, itag, rank: qualityRank(format) }
  }
  const plain = ({ label, url, filename }) => ({ label, url, filename })

  // The relay serves a format by itag alone, so a repeated itag is the same
  // download twice in the menu, like the audio and video rows below.
  const combinedByItag = new Map()
  for (const format of formatStreams) {
    const quality = qualityOf(format)
    const candidate = option(format, `${quality ? `${quality} ` : ''}video+audio ${extensionOf(format).toUpperCase()}`)
    if (!candidate) continue
    const kept = combinedByItag.get(candidate.itag)
    if (!kept || byQualityDesc(candidate, kept) < 0) combinedByItag.set(candidate.itag, candidate)
  }
  const combined = [...combinedByItag.values()].sort(byQualityDesc)

  const audioByItag = new Map()
  for (const format of adaptiveFormats.filter(format => mimeOf(format).startsWith('audio/'))) {
    const bitrate = Number(format.bitrate)
    const kbps = Number.isFinite(bitrate) && bitrate > 0 ? Math.round(bitrate / 1000) : 0
    const candidate = option(format, kbps > 0
      ? `Audio ${kbps} kbps ${extensionOf(format).toUpperCase()}`
      : `Audio ${extensionOf(format).toUpperCase()}`)
    if (!candidate) continue
    // Tracks in several languages share an itag, and the relay cannot tell
    // them apart, so the row keeps the original track's bitrate for its
    // label instead of a dub's higher one. The DRC variant of that track
    // shares the itag too, so the plain original wins over it as well.
    const { isOriginal, isDrc } = audioTrackKind(format)
    const kept = audioByItag.get(candidate.itag)
    if (!kept || (isOriginal && !kept.isOriginal) ||
      (isOriginal === kept.isOriginal && !isDrc && kept.isDrc) ||
      (isOriginal === kept.isOriginal && isDrc === kept.isDrc && kbps > kept.kbps)) {
      audioByItag.set(candidate.itag, { ...candidate, kbps, isOriginal, isDrc })
    }
  }
  const audio = [...audioByItag.values()].sort((a, b) => b.kbps - a.kbps)

  if (combined.length > 0) return [...combined, ...audio].map(plain)

  const videoByQuality = new Map()
  for (const format of adaptiveFormats.filter(format => mimeOf(format).startsWith('video/'))) {
    const quality = qualityOf(format)
    if (!quality) continue
    const candidate = option(format, `${quality} video only (no audio) ${extensionOf(format).toUpperCase()}`)
    if (!candidate) continue
    // One row per quality: MP4 first, then bitrate.
    const bitrate = Number(format.bitrate)
    const score = (Number.isFinite(bitrate) && bitrate > 0 ? bitrate : 0) + (extensionOf(format) === 'mp4' ? Number.MAX_SAFE_INTEGER / 2 : 0)
    const kept = videoByQuality.get(quality)
    if (!kept || score > kept.score) videoByQuality.set(quality, { ...candidate, score })
  }
  const video = [...videoByQuality.values()].sort(byQualityDesc)

  return [...video, ...audio].map(plain)
}
