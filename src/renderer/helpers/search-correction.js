import { SEARCH_CHAR_LIMIT } from '../../constants.js'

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
    const text = typeof corrected === 'string' ? corrected : corrected?.toString()
    // One line of plain text: control and bidi-override characters could
    // reorder or disguise what the banner shows.
    correctedQuery = typeof text === 'string'
      // eslint-disable-next-line no-control-regex -- these are the characters being removed
      ? text.replaceAll(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').replaceAll(/\s+/g, ' ').trim()
      : undefined
  } catch {
    return null
  }

  if (typeof correctedQuery !== 'string' || !correctedQuery) return null
  const type = CORRECTION_TYPES[node.type]
  if (correctedQuery.length > SEARCH_CHAR_LIMIT) {
    // A did-you-mean correction is a link to search it, and the search page
    // rejects queries over the limit, so an overlong one is dropped rather
    // than truncated into a different query, like overlong suggestions.
    // The other types only display the correction next to the link back to
    // the original query: dropping them would hide that YouTube changed
    // the search and take that link away, so their display is truncated.
    if (type === 'didYouMean') return null
    correctedQuery = correctedQuery.slice(0, SEARCH_CHAR_LIMIT).replace(/[\uD800-\uDBFF]$/, '').trimEnd() + '…'
  }
  return { type, correctedQuery, canSearchOriginal: node.original_query_endpoint !== undefined }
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
