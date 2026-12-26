/**
 * @typedef {object} SearchCorrection
 * @property {'showingResultsFor' | 'includingResultsFor' | 'didYouMean'} type
 * @property {string} correctedQuery
 * @property {boolean} canSearchOriginal YouTube offers no uncorrected search for
 * some queries, such as hashtags, and ignores the request to turn correction off
 */

const CORRECTION_TYPES = {
  ShowingResultsFor: 'showingResultsFor',
  IncludingResultsFor: 'includingResultsFor',
  DidYouMean: 'didYouMean'
}

// Protobuf field 8 ({ 1: 1 }), which YouTube adds to the params of its
// "Search instead for" link to turn off spelling correction.
const NO_SPELL_CORRECTION_BYTES = [0x42, 0x02, 0x08, 0x01]

/**
 * @param {{ type: string, corrected_query?: { toString(): string }, original_query_endpoint?: unknown }[] | undefined} results
 * @returns {SearchCorrection | null}
 */
export function parseSearchCorrection(results) {
  if (!Array.isArray(results)) return null
  const node = results.find(item => item && typeof item === 'object' && Object.hasOwn(CORRECTION_TYPES, item.type))
  let correctedQuery
  try {
    const corrected = node?.corrected_query
    correctedQuery = typeof corrected === 'string' ? corrected.trim() : corrected?.toString()?.trim()
  } catch {
    return null
  }

  return typeof correctedQuery === 'string' && correctedQuery
    ? { type: CORRECTION_TYPES[node.type], correctedQuery, canSearchOriginal: node.original_query_endpoint !== undefined }
    : null
}

/**
 * Appending a field to encoded protobuf params merges it with the existing
 * filters, so the user's filters still apply.
 * @param {string} params URL-encoded base64 search params
 * @returns {string}
 */
export function disableSearchSpellCorrection(params) {
  if (typeof params !== 'string') return params
  let binary
  try {
    binary = atob(decodeURIComponent(params))
  } catch {
    // Params in another shape search as they are, rather than not at all
    return params
  }
  return encodeURIComponent(btoa(binary + String.fromCharCode(...NO_SPELL_CORRECTION_BYTES)))
}
