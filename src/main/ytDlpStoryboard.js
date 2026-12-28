export const MAX_STORYBOARD_CUES = 50000
/**
 * YouTube sends four storyboard levels (L0-L3) and the other sources
 * mirror them, so a metadata array naming more specs than this is not
 * a storyboard list to sweep or build from.
 */
export const MAX_STORYBOARD_SPECS = 16
/**
 * A storyboard sheet address, signed or relayed, is far shorter; a
 * longer one is not an image to repeat into every cue.
 */
export const MAX_STORYBOARD_URL_LENGTH = 2048
// yt-dlp lists dozens of formats for a video, storyboard ones among
// them, so the format list a storyboard is picked from stays that size
const MAX_STORYBOARD_FORMATS = 128
/**
 * A storyboard thumbnail is a small tile of a sprite sheet, never larger
 * than a 4K frame, and one sheet cannot contribute more tiles than the
 * cue cap, so a wider, taller, or denser grid is not a storyboard to
 * turn into cue coordinates. The interval between thumbnails is at
 * least the millisecond a WebVTT timestamp can show and at most an
 * hour, past which a seek preview has nothing to preview.
 */
const MAX_THUMBNAIL_SIZE = 4096
const MIN_STORYBOARD_FPS = 1 / 3600
const MAX_STORYBOARD_FPS = 1000
// Characters of generated storyboard data, where every cue or sheet
// repeats the template URL
const MAX_STORYBOARD_DATA_LENGTH = 16_000_000

/**
 * @param {unknown} intervalMs
 * @returns {boolean} whether thumbnails this far apart can be shown
 */
export function isUsableStoryboardIntervalMs(intervalMs) {
  return typeof intervalMs === 'number' && Number.isFinite(intervalMs) &&
    intervalMs >= 1 && intervalMs <= 3_600_000
}

/**
 * Whether a storyboard spec from YouTube, an Invidious-shaped server, or
 * a SABR manifest is one to generate cues or segment references from.
 * Real specs are far inside these bounds (tiles at most 320x180, grids
 * at most 10x10, a thumbnail every few seconds), so anything outside is
 * a corrupt or hostile response whose counts would otherwise decide how
 * much the player builds synchronously. An interval of 0 means the
 * caller derives it from the video length, and checks that interval
 * with {@link isUsableStoryboardIntervalMs}.
 * @param {{ templateUrl: unknown, width: unknown, height: unknown, rows: unknown, columns: unknown, count: unknown, intervalMs: unknown }} spec
 * @param {number} [urlRepeats] how many times the template URL is copied
 * into the generated data; every cue by default, or every sheet for SABR
 * @returns {boolean}
 */
export function isUsableStoryboardSpec(spec, urlRepeats) {
  const { templateUrl, width, height, rows, columns, count, intervalMs } = spec ?? {}
  // A line break or `-->` in the URL would start a new cue in a WebVTT track
  if (typeof templateUrl !== 'string' || templateUrl === '' || templateUrl.length > MAX_STORYBOARD_URL_LENGTH ||
    /\s/.test(templateUrl) || templateUrl.includes('-->')) {
    return false
  }
  if (![width, height, rows, columns, count].every(value => Number.isInteger(value) && value > 0) ||
    width > MAX_THUMBNAIL_SIZE || height > MAX_THUMBNAIL_SIZE) {
    return false
  }
  const grid = rows * columns
  // The last sheet is padded to a full grid of cues
  const cues = Math.ceil(count / grid) * grid
  if (grid > MAX_STORYBOARD_CUES || cues > MAX_STORYBOARD_CUES) return false
  if (intervalMs !== 0 && !isUsableStoryboardIntervalMs(intervalMs)) return false
  return (templateUrl.length + 64) * (urlRepeats ?? cues) <= MAX_STORYBOARD_DATA_LENGTH
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function finitePositiveNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

/**
 * @param {number} seconds
 */
function formatVttTimestamp(seconds) {
  const totalMilliseconds = Math.round(seconds * 1000)
  const hours = Math.floor(totalMilliseconds / 3_600_000)
  const minutes = Math.floor((totalMilliseconds % 3_600_000) / 60_000)
  const remainingSeconds = Math.floor((totalMilliseconds % 60_000) / 1000)
  const milliseconds = totalMilliseconds % 1000

  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}.${milliseconds.toString().padStart(3, '0')}`
}

// Seconds between the frames of YouTube's storyboards, by the length of the video
const YOUTUBE_INTERVALS = [1, 2, 5, 10]

/**
 * yt-dlp and yattee-server divide the duration by the number of frames. YouTube
 * takes a frame at every whole interval and one more at the end, so the frames
 * would drift from the video by up to a whole interval.
 * @param {string} url
 * @param {number} frameCount
 * @param {number | null} duration
 * @returns {number | undefined} the interval in seconds, if this is a YouTube storyboard
 */
export function getYouTubeStoryboardInterval(url, frameCount, duration) {
  if (duration === null || !url.startsWith('https://i.ytimg.com/')) return undefined
  // The duration is rounded to seconds, which can change the count by one.
  return YOUTUBE_INTERVALS.find(interval => Math.abs(Math.ceil(duration / interval) + 1 - frameCount) <= 1)
}

/**
 * Converts yt-dlp's image-grid fragments into the WebVTT thumbnail track Shaka expects.
 * @param {unknown[]} formats
 * @param {number | null} videoDuration
 * @returns {string | null}
 */
export function buildYtDlpStoryboardVtt(formats, videoDuration) {
  // Only the largest storyboard is built, so its fragments are the only
  // ones read: a format list naming more formats, or fragment lists
  // naming more sheets in total than there are cues to show, is not
  // swept whole to find it
  const candidates = (Array.isArray(formats) ? formats : [])
    .slice(0, MAX_STORYBOARD_FORMATS)
    .flatMap((format) => {
      if (format === null || typeof format !== 'object' || format.protocol !== 'mhtml') return []

      const { width, height, rows, columns } = format
      const fps = finitePositiveNumber(format.fps)
      if (![width, height, rows, columns].every(value => Number.isInteger(value) && value > 0) ||
        width > MAX_THUMBNAIL_SIZE || height > MAX_THUMBNAIL_SIZE ||
        rows * columns > MAX_STORYBOARD_CUES ||
        fps === null || fps < MIN_STORYBOARD_FPS || fps > MAX_STORYBOARD_FPS ||
        !Array.isArray(format.fragments)) {
        return []
      }

      return [{ width, height, fps, rows, columns, fragmentList: format.fragments }]
    })
    .sort((left, right) => (right.width * right.height) - (left.width * left.height))

  let storyboard
  let fragmentBudget = MAX_STORYBOARD_CUES
  for (const candidate of candidates) {
    if (fragmentBudget <= 0) break
    const examined = Math.min(candidate.fragmentList.length, fragmentBudget)
    fragmentBudget -= examined
    const fragments = candidate.fragmentList.slice(0, examined).flatMap((fragment) => {
      if (fragment === null || typeof fragment !== 'object') {
        return []
      }

      // A line break or `-->` in the URL would start a new cue in the generated WebVTT.
      // Such fragments keep their time span, so later thumbnails stay in place.
      const url = typeof fragment.url === 'string' && fragment.url.length <= MAX_STORYBOARD_URL_LENGTH &&
        /^https?:\/\/\S+$/.test(fragment.url) && !fragment.url.includes('-->')
        ? fragment.url
        : null
      return [{
        url,
        duration: finitePositiveNumber(fragment.duration)
      }]
    })

    if (fragments.some(fragment => fragment.url !== null)) {
      storyboard = { ...candidate, fragments }
      break
    }
  }
  if (storyboard === undefined) return null

  const nominalInterval = 1 / storyboard.fps
  const cellsPerFragment = storyboard.rows * storyboard.columns
  const duration = finitePositiveNumber(videoDuration)
  const durationLimit = duration ?? Number.POSITIVE_INFINITY
  const url = storyboard.fragments.find(fragment => fragment.url !== null).url
  const interval = getYouTubeStoryboardInterval(url, Math.round(storyboard.fps * duration), duration) ?? nominalInterval
  let currentTime = 0
  let generatedCueCount = 0
  let vtt = 'WEBVTT\n\n'
  let dataFull = false

  for (const fragment of storyboard.fragments) {
    if (dataFull || generatedCueCount >= MAX_STORYBOARD_CUES || currentTime >= durationLimit) break

    const fragmentDuration = fragment.duration ?? cellsPerFragment * nominalInterval
    const cueCount = Math.min(cellsPerFragment, Math.ceil((fragmentDuration / nominalInterval) - 1e-6))
    if (fragment.url === null) {
      // skip the time span in one step, as its cells add no cues
      currentTime = Math.min(currentTime + cueCount * interval, durationLimit)
      continue
    }

    for (
      let index = 0;
      index < cueCount && currentTime < durationLimit && generatedCueCount < MAX_STORYBOARD_CUES;
      index++
    ) {
      // Every cue repeats the sheet address, so the track itself stays
      // the size a usable spec's track is bounded to
      if (vtt.length + fragment.url.length + 96 > MAX_STORYBOARD_DATA_LENGTH) {
        dataFull = true
        break
      }
      const endTime = Math.min(currentTime + interval, durationLimit)
      const x = (index % storyboard.columns) * storyboard.width
      const y = Math.floor(index / storyboard.columns) * storyboard.height

      vtt += `${formatVttTimestamp(currentTime)} --> ${formatVttTimestamp(endTime)}\n`
      vtt += `${fragment.url}#xywh=${x},${y},${storyboard.width},${storyboard.height}\n\n`
      currentTime = endTime
      generatedCueCount++
    }
  }

  return generatedCueCount > 0 ? vtt : null
}
