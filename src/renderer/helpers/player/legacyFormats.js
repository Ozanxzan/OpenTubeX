/**
 * @typedef {{ width: number | null, height: number | null, bitrate: number | null }} LegacyFormat
 */

/**
 * Returns a function that reads the quality of a legacy format: the width of
 * portrait videos and the height of everything else. Some extractors, such as
 * yt-dlp's Twitch clips, only report a height, so a missing width never makes
 * a video portrait.
 * @param {LegacyFormat[]} legacyFormats
 * @returns {(format: LegacyFormat) => number | null} null when the format has no dimensions
 */
export function getLegacyFormatResolution(legacyFormats) {
  const first = legacyFormats[0]
  // A zero or negative size is no dimension, like a missing one
  const usable = (dimension) => Number.isFinite(dimension) && dimension > 0
  const isPortrait = usable(first?.width) && usable(first?.height) && first.height > first.width

  return (format) => {
    const resolution = isPortrait ? format.width ?? format.height : format.height ?? format.width
    return usable(resolution) ? resolution : null
  }
}

/**
 * Picks the legacy format that matches the preferred quality the closest.
 *
 * The legacy formats usually top out at 360p, so the preferred quality is often unavailable,
 * in that case the highest quality below it is used.
 * @param {LegacyFormat[]} legacyFormats
 * @param {number} preferredQuality
 * @returns {LegacyFormat}
 */
export function findLegacyFormatForQuality(legacyFormats, preferredQuality) {
  const readResolution = getLegacyFormatResolution(legacyFormats)
  /**
   * @param {LegacyFormat} format
   * @returns {number}
   */
  const resolutionOf = (format) => {
    const resolution = readResolution(format)
    return Number.isFinite(resolution) ? resolution : 0
  }
  // A format without dimensions only counts when no format has them;
  // a non-finite dimension (parseInt of a missing size) is no dimension
  const knownFormats = legacyFormats.filter(format => Number.isFinite(readResolution(format)))
  const candidates = knownFormats.length > 0 ? knownFormats : legacyFormats

  // A non-finite bitrate (parseInt of a missing one) counts as unknown, not
  // as the highest: a NaN comparator result would keep it first
  /**
   * @param {LegacyFormat} format
   * @returns {number}
   */
  const bitrateOf = (format) => Number.isFinite(format.bitrate) ? /** @type {number} */ (format.bitrate) : 0

  /** @type {(a: LegacyFormat, b: LegacyFormat) => number} */
  const ascending = (a, b) => resolutionOf(a) - resolutionOf(b) || bitrateOf(a) - bitrateOf(b)

  const exactMatches = candidates.filter(format => resolutionOf(format) === preferredQuality)

  if (exactMatches.length > 0) {
    // highest bitrate at the preferred quality, the first listed of equal ones
    return exactMatches.toSorted((a, b) => ascending(b, a))[0]
  }

  const lowerQualityMatches = candidates.filter(format => resolutionOf(format) < preferredQuality)

  if (lowerQualityMatches.length > 0) {
    // highest quality below the preferred one, the first listed of equal ones
    return lowerQualityMatches.toSorted((a, b) => ascending(b, a))[0]
  }

  // everything is above the preferred quality, so use the lowest quality one
  return candidates.toSorted(ascending)[0]
}
