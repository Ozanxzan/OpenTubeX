/** Subtitle files that can be loaded for a video, as file picker types */
export const LOCAL_CAPTION_FILE_TYPES = Object.freeze({
  'text/vtt': '.vtt',
  'application/x-subrip': '.srt',
})

// The same limit a caption response may hold (`MAX_PLATFORM_RESPONSE_BYTES`).
// A picked subtitle file is read whole into memory and kept as a data URL,
// so without it a file of any size is read, normalized, encoded, and parsed.
export const MAX_LOCAL_CAPTION_FILE_SIZE = 16 * 1024 * 1024

// Loaded subtitle files are kept whole as data URLs and added to the player
// again on every reload, so successive picks need a bound of their own, not
// just the per-file one: a handful of languages is a lot for one video, and
// the kept URLs together may hold a few largest files, not grow without end.
export const MAX_LOCAL_CAPTIONS = 32
export const MAX_LOCAL_CAPTIONS_TOTAL_URL_LENGTH = 64 * 1024 * 1024

/**
 * @param {{ url: string }[]} localCaptions the subtitle files already loaded
 * @param {{ url: string }} caption the next one
 * @throws when another loaded subtitle file would pass the count or total bound
 */
export function assertLocalCaptionFits(localCaptions, caption) {
  const totalUrlLength = localCaptions.reduce((total, loaded) => total + loaded.url.length, 0)
  if (localCaptions.length >= MAX_LOCAL_CAPTIONS ||
    totalUrlLength + caption.url.length > MAX_LOCAL_CAPTIONS_TOTAL_URL_LENGTH) {
    throw new Error('Too many subtitle files loaded')
  }
}

/**
 * The local captions a player handoff may carry over, within the same count
 * and total bounds as loading them: only the first entries are examined, and
 * only ones shaped like `createLocalCaption` made them are kept.
 * @param {unknown} value
 * @returns {{ url: string, label: string, language: string, mimeType: string }[]}
 */
export function boundedLocalCaptions(value) {
  if (!Array.isArray(value)) {
    return []
  }

  const captions = []
  let totalUrlLength = 0
  for (const caption of value.slice(0, MAX_LOCAL_CAPTIONS)) {
    if (!caption || typeof caption !== 'object') {
      continue
    }
    const { url, label, language, mimeType } = caption
    if ((mimeType !== 'text/vtt' && mimeType !== 'text/srt') ||
      typeof url !== 'string' || !url.startsWith(`data:${mimeType};charset=utf-8,`) ||
      typeof label !== 'string' || label === '' || label.length > 512 ||
      typeof language !== 'string' || language === '' || language.length > 64 ||
      totalUrlLength + url.length > MAX_LOCAL_CAPTIONS_TOTAL_URL_LENGTH) {
      continue
    }
    totalUrlLength += url.length
    captions.push({ url, label, language, mimeType })
  }
  return captions
}

/**
 * The text of a picked subtitle file, rejected before it is read when it is
 * larger than a caption response may be.
 * @param {File} file
 * @returns {Promise<string>}
 */
export async function readLocalCaptionFileText(file) {
  if (file.size > MAX_LOCAL_CAPTION_FILE_SIZE) throw new Error('Subtitle file is too large')
  return file.text()
}

/** The MIME types Shaka's text parsers are registered for */
const MIME_TYPES_BY_EXTENSION = Object.freeze({
  vtt: 'text/vtt',
  srt: 'text/srt',
})

/**
 * Many subtitle files are older than UTF-8. Without a byte order mark, text that
 * isn't valid UTF-8 is most likely in the encoding of Western versions of Windows.
 * @param {Uint8Array} bytes
 */
export function decodeLocalCaption(bytes) {
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/**
 * Shaka's SRT parser only reads comma milliseconds and splits cues on empty lines,
 * other players also accept dot milliseconds and blank lines with spaces. A
 * fraction shorter than three digits is also read as that many milliseconds,
 * so `,50` would land at 50 ms instead of half a second.
 * @param {string} fileName
 * @param {string} text
 */
export function normalizeLocalCaptionText(fileName, text) {
  if (!fileName.toLowerCase().endsWith('.srt')) {
    return text
  }

  return text
    .replaceAll(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => {
      if (line.trim() === '') {
        return ''
      }
      // Only a timing line: dialogue can hold an arrow and a time of its own.
      const pad = fraction => fraction ? `,${fraction.padEnd(3, '0').slice(0, 3)}` : ''
      return line.replace(
        /^(\s*\d+:\d{2}(?::\d{2})?)(?:[.,](\d+))?(\s*-->\s*\d+:\d{2}(?::\d{2})?)(?:[.,](\d+))?/,
        (_, start, startFraction, arrow, endFraction) => `${start}${pad(startFraction)}${arrow}${pad(endFraction)}`
      )
    })
    .join('\n')
}

/**
 * Creates a caption for a subtitle file the user picked, its contents are kept in a data URL so they never leave the device.
 * @param {string} fileName
 * @param {string} text
 * @param {string[]} usedLabels labels of the video's other caption tracks, the new one gets a distinct label
 * @returns {{ url: string, label: string, language: string, mimeType: string } | null} null for unsupported file types
 */
export function createLocalCaption(fileName, text, usedLabels) {
  const extension = fileName.includes('.') ? fileName.split('.').pop().toLowerCase() : ''
  const mimeType = Object.hasOwn(MIME_TYPES_BY_EXTENSION, extension) ? MIME_TYPES_BY_EXTENSION[extension] : undefined

  if (!mimeType) {
    return null
  }

  let label = fileName
  for (let copy = 2; usedLabels.includes(label); copy++) {
    label = `${fileName} (${copy})`
  }

  return {
    url: `data:${mimeType};charset=utf-8,${encodeURIComponent(text)}`,
    label,
    language: 'und',
    mimeType,
  }
}
