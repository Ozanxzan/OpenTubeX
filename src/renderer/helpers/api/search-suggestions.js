import { SEARCH_CHAR_LIMIT, SEARCH_RESULTS_DISPLAY_LIMIT } from '../../../constants.js'

/**
 * Search suggestions from an instance or Innertube, bounded at the API
 * boundary. The search bar never displays more than
 * SEARCH_RESULTS_DISPLAY_LIMIT rows in total, history included, so only
 * that many entries are examined: a giant list of duplicates cannot make
 * the caller sweep it looking for rows that would never be shown. A
 * suggestion longer than SEARCH_CHAR_LIMIT could not be searched anyway.
 * @param {unknown} value
 * @returns {string[]}
 */
export function normalizeSearchSuggestions(value) {
  if (!Array.isArray(value)) return []

  const suggestions = []
  const seen = new Set()
  const examined = Math.min(value.length, SEARCH_RESULTS_DISPLAY_LIMIT)
  for (let i = 0; i < examined; i++) {
    const suggestion = value[i]
    if (typeof suggestion !== 'string' ||
      suggestion.length > SEARCH_CHAR_LIMIT ||
      suggestion.trim() === '' ||
      seen.has(suggestion)) {
      continue
    }
    seen.add(suggestion)
    suggestions.push(suggestion)
  }
  return suggestions
}
