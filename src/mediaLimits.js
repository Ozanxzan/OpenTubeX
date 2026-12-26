// Bounds for the media lists a server, instance, or extractor hands the
// player. A video lists dozens of formats (a few hundred with every dubbed
// audio track), dozens of caption tracks (a few hundred counting every
// manual language and auto-translation), a handful of thumbnails per size,
// and a few dozen recommendations, so a longer list is not one to sweep,
// copy, probe, or build a manifest from whole. The examined entries are
// capped, not just the kept ones, so hostile entries cannot push the
// legitimate ones past the bound either.
export const MAX_MEDIA_FORMATS = 256
export const MAX_CAPTION_TRACKS = 512
export const MAX_THUMBNAILS = 32
export const MAX_RECOMMENDED_VIDEOS = 100

// A signed or relayed media, manifest, or subtitle address is far shorter;
// a longer one is not an address to parse, store, or request.
export const MAX_MEDIA_URL_LENGTH = 8192

/**
 * @template T
 * @param {T[] | unknown} value
 * @param {number} limit
 * @returns {T[]} the first entries of a list field, or none for another shape
 */
export function limitMediaList(value, limit) {
  return Array.isArray(value) ? value.slice(0, limit) : []
}

/**
 * @param {unknown} value
 * @returns {string | null} the address, unless it is missing or past the bound
 */
export function boundedMediaUrl(value) {
  return typeof value === 'string' && value !== '' && value.length <= MAX_MEDIA_URL_LENGTH
    ? value
    : null
}
