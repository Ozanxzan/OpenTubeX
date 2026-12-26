// @ts-check
import { appendPlatformResults, platformResultKey } from './results.js'

/**
 * Searches several sources at once and lists their results together.
 *
 * @typedef {import('./types.js').MixedSearchResult} MixedSearchResult
 * @typedef {object} SearchSource
 * @property {string} id
 * @property {(continuation: any, signal: AbortSignal) => Promise<{ results: MixedSearchResult[], continuation: any }>} search
 *   Loads a page. The first has no continuation, and the last returns null as the next one.
 * @typedef {object} MergedSearchState
 * @property {MixedSearchResult[]} results
 * @property {boolean} loading Whether the user waits for the first results of a page
 * @property {string[]} pending The sources still loading
 * @property {Map<string, unknown>} errors What failed the last page of a source, by its ID
 * @property {boolean} hasMore Whether a source that isn't loading has another page
 * @property {boolean} paused Whether automatic loading waits for the button after empty pages
 * @property {number} progress Changes when the sources got further, also without new results
 */

/**
 * How long results wait for those of slower sources to mix with. It counts from
 * the first ones, so on a slow connection too, no source fills the start alone.
 */
const PATIENCE_MS = 2000
// Pages that filtering emptied still have a continuation, and automatic
// loading asks for the next one as soon as it shows. After this many in a
// row from a source it waits for the button instead of paging without end.
const MAX_EMPTY_PAGES = 5

/**
 * Takes the first result of each page, then the second of each, and so on, as
 * the platforms' ranks don't compare.
 * @param {MixedSearchResult[][]} pages
 */
function interleave(pages) {
  /** @type {MixedSearchResult[]} */
  const results = []
  const length = Math.max(0, ...pages.map(page => page.length))
  for (let index = 0; index < length; index++) {
    for (const page of pages) if (index < page.length) results.push(page[index])
  }
  return results
}

/**
 * Results that show stay where they are: later ones, also of slow sources,
 * come after them. A source that fails leaves the others alone.
 * @param {object} options
 * @param {SearchSource[]} options.sources in the order that results of the same rank come in
 * @param {AbortSignal} options.signal ends the search
 * @param {(state: MergedSearchState) => void} options.onChange
 * @param {(result: MixedSearchResult) => boolean} [options.isResultShown] whether the caller
 *   shows the result; a page whose new results it all hides counts as empty
 */
export function createMergedSearch({ sources, signal, onChange, isResultShown = () => true }) {
  const states = sources.map(source => ({
    source,
    /** @type {any} undefined before the first page */
    continuation: undefined,
    loading: false,
    emptyPages: 0,
    /** @type {unknown} */
    error: null
  }))
  /** @type {MixedSearchResult[]} */
  let results = []
  /** Pages that don't show yet, by the position of their source @type {Map<number, MixedSearchResult[]>} */
  const arrived = new Map()
  let loading = false
  let progress = 0
  let shownProgress = 0
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true })

  const isLoading = () => states.some(state => state.loading)
  const readyIndexes = () => [...states.keys()].filter(index => {
    const { continuation, loading, error, emptyPages } = states[index]
    return !loading && error === null && continuation !== null && emptyPages < MAX_EMPTY_PAGES && !arrived.has(index)
  })
  const pausedIndexes = () => [...states.keys()].filter(index => {
    const { continuation, loading, error, emptyPages } = states[index]
    return !loading && error === null && continuation !== null && emptyPages >= MAX_EMPTY_PAGES && !arrived.has(index)
  })

  function publish() {
    onChange({
      results,
      loading,
      pending: states.filter(state => state.loading).map(state => state.source.id),
      errors: new Map(states.filter(state => state.error !== null).map(state => [state.source.id, state.error])),
      hasMore: readyIndexes().length > 0 || pausedIndexes().length > 0,
      paused: readyIndexes().length === 0 && pausedIndexes().length > 0,
      progress: shownProgress
    })
  }

  function showArrived() {
    clearTimeout(timer)
    timer = undefined
    results = appendPlatformResults(results, interleave([...arrived].sort(([a], [b]) => a - b).map(([, page]) => page)))
    arrived.clear()
    shownProgress = progress
    loading = false
  }

  /** @param {number} index */
  async function loadPage(index) {
    const state = states[index]
    state.loading = true
    state.error = null
    let startsWait = false
    try {
      const page = await state.source.search(state.continuation ?? null, signal)
      if (signal.aborted) return
      // A source that repeats its continuation would load the same page in a
      // loop, so a repeated (or missing) one ends that source.
      const continuation = page.continuation ?? null
      // A malformed result, or the caller failing to judge one, fails the
      // page like a failed request: checked before anything moves on, so
      // showing it can't throw past the error handling and leave the
      // search loading for good, and a retry asks for the same page again
      // instead of the one after it.
      const keys = page.results.map(platformResultKey)
      // A page of results that already show adds nothing, like an empty
      // one: a source handing it back with a fresh continuation each time
      // would otherwise page without end, since progress keeps changing.
      // The same goes for a page whose new results the caller all hides,
      // such as watched or low-view videos.
      const shown = new Set([...results, ...[...arrived.values()].flat()].map(platformResultKey))
      // Every new result is judged, not just until the first shown one, so a
      // caller failing on a later one still fails the page as above.
      const addsShown = keys.map((key, resultIndex) => !shown.has(key) && isResultShown(page.results[resultIndex])).some(Boolean)
      if (continuation !== state.continuation) progress++
      state.continuation = continuation !== null && continuation === state.continuation ? null : continuation
      state.emptyPages = addsShown ? 0 : state.emptyPages + 1
      if (page.results.length > 0) {
        // The wait for a failure to show ends before the results that follow could mix
        startsWait = arrived.size === 0
        arrived.set(index, page.results)
      }
    } catch (error) {
      if (signal.aborted) return
      console.error(`Failed to search ${state.source.id}`, error)
      state.error = error ?? new Error('The search failed')
    }
    state.loading = false
    if (!isLoading()) {
      showArrived()
    } else if (startsWait || timer === undefined) {
      clearTimeout(timer)
      timer = setTimeout(() => {
        showArrived()
        publish()
      }, PATIENCE_MS)
    }
    publish()
  }

  return {
    /** Loads the next page of every source that has one, the first at the start */
    loadMore() {
      if (loading) return
      let indexes = readyIndexes()
      if (indexes.length === 0) {
        // Automatic loading is paused then, so this is the button asking
        // for more pages from the sources that only sent empty ones.
        for (const index of pausedIndexes()) states[index].emptyPages = 0
        indexes = readyIndexes()
      }
      if (indexes.length === 0) return
      loading = true
      for (const index of indexes) loadPage(index)
      publish()
    },
    /**
     * Loads the page again that failed a source.
     * @param {string} id
     */
    retry(id) {
      const index = states.findIndex(state => state.source.id === id && state.error !== null)
      if (index === -1) return
      states[index].emptyPages = 0
      // Like a page load, so the list shows it loading and loadMore waits
      loading = true
      loadPage(index)
      publish()
    }
  }
}
