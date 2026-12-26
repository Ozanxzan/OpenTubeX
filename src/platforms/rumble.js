// @ts-check

/**
 * Rumble has no public API, so this module reads its web pages. Channel pages
 * embed their video lists as JSON for a web component; search pages are plain
 * HTML. There is no DOMParser in Node, so the HTML is read with regular
 * expressions, one result at a time, and results that don't parse are skipped.
 *
 * @typedef {import('./types.js').Platform} Platform
 * @typedef {import('./types.js').PlatformChannel} PlatformChannel
 * @typedef {import('./types.js').PlatformChannelTab} PlatformChannelTab
 * @typedef {import('./types.js').PlatformFetch} PlatformFetch
 * @typedef {import('./types.js').PlatformItem} PlatformItem
 * @typedef {import('./types.js').PlatformPage} PlatformPage
 * @typedef {import('./types.js').PlatformResult} PlatformResult
 * @typedef {import('./types.js').PlatformSearchType} PlatformSearchType
 */

import { isBrowserCheckResponse, PlatformBrowserCheckError } from './browserCheck.js'
import { boundedText, count, dateTimestamp, decodeEntities, emptyPage, httpsUrl, MAX_CHANNEL_DESCRIPTION_LENGTH, MAX_DISPLAY_NAME_LENGTH, MAX_TITLE_LENGTH, siteUrl } from './normalize.js'
import { platformFetch, readPlatformResponse } from './request.js'
import { getPlatformMetadata } from './routes.js'

const PLATFORM = 'rumble'
const ORIGIN = 'https://rumble.com'
const MAX_PAGE = 10_000
/**
 * Results read from one page. A Rumble page lists a few dozen, and the other
 * platforms ask for 20 to 30, so this only stops a page that lists far more
 * than Rumble sends from mounting that many cards at once. Reading also
 * stops after the entries below, so repeats and removed videos cannot keep
 * the parser busy without giving new results either.
 */
const MAX_RESULTS_PER_PAGE = 100
const MAX_ENTRIES_PER_PAGE = 1000
const RUMBLE_HOSTS = ['rumble.com', 'www.rumble.com']
/** Rumble's own image hosts. Some avatars link to other sites, such as Facebook, which the app shouldn't contact. */
const IMAGE_HOST_PATTERN = /(?:^|\.)rumble\.(?:com|cloud)$/
const CHANNEL_ID_PATTERN = /^(c|user)\/[\w.-]{1,100}$/
const VIDEO_PATH_PATTERN = /^\/(v[a-z\d]{1,20})(?:-[^/]*)?\.html$/i
/** The `livestream_status` values, which match the `live` values that yt-dlp reads from Rumble */
const LIVE_STATUS_UPCOMING = 1
const LIVE_STATUS_LIVE = 2
const SEARCH_PATHS = /** @type {Partial<Record<PlatformSearchType, string>>} */ ({
  videos: '/search/video',
  channels: '/search/channel'
})
/** The filters of the video search, by those of `searchFilters.js` */
const SEARCH_SORTS = /** @type {Record<string, string | undefined>} */ ({ popularity: 'views', date: 'date' })
const SEARCH_DATES = /** @type {Record<string, string | undefined>} */ ({ today: 'today', week: 'this-week', month: 'this-month', year: 'this-year' })
const SEARCH_DURATIONS = /** @type {Record<string, string | undefined>} */ ({ '-4': 'short', '20-': 'long' })
const COUNT_SUFFIXES = /** @type {Record<string, number>} */ ({ k: 1e3, m: 1e6, b: 1e9 })
/** The blocks whose text isn't part of a fragment's text, such as icon titles */
const BLOCK_NAMES = ['svg', 'script', 'style']
const BLOCK_OPEN_PATTERN = /<(svg|script|style)\b/gi
const BLOCK_CLOSE_PATTERN = /<\/(svg|script|style)\s*>/gi
const BLOCK_CLOSE_PATTERNS = /** @type {Record<string, RegExp>} */ ({
  svg: /<\/svg\s*>/gi,
  script: /<\/script\s*>/gi,
  style: /<\/style\s*>/gi
})

/**
 * One pass of removing svg, script and style blocks: the leftmost opening
 * tag that has a closing tag of the same name claims the earliest such
 * closing tag, as a lazy pattern matching a whole block did, and scanning
 * resumes after it. Opening tags without a closing tag stay, so an unclosed
 * block doesn't hide a closed one inside it. Finding the last closing tag
 * of each name first keeps opening tags that can never match from
 * rescanning the rest of the fragment, which made many unclosed tags
 * quadratic. Returns null when nothing was removed.
 * @param {string} html
 * @returns {string | null}
 */
function removeBlocksOnce(html) {
  const lastClose = /** @type {Record<string, number>} */ ({ svg: -1, script: -1, style: -1 })
  BLOCK_CLOSE_PATTERN.lastIndex = 0
  for (let match; (match = BLOCK_CLOSE_PATTERN.exec(html));) {
    lastClose[match[1].toLowerCase()] = match.index
  }
  if (lastClose.svg === -1 && lastClose.script === -1 && lastClose.style === -1) return null

  const parts = []
  let pos = 0
  BLOCK_OPEN_PATTERN.lastIndex = 0
  for (let match; (match = BLOCK_OPEN_PATTERN.exec(html));) {
    const name = match[1].toLowerCase()
    if (match.index >= lastClose[name]) continue
    const closePattern = BLOCK_CLOSE_PATTERNS[name]
    closePattern.lastIndex = match.index + match[0].length
    const close = closePattern.exec(html)
    if (!close) continue
    parts.push(html.slice(pos, match.index))
    pos = close.index + close[0].length
    BLOCK_OPEN_PATTERN.lastIndex = pos
  }
  if (parts.length === 0) return null
  parts.push(html.slice(pos))
  return parts.join('')
}

/**
 * Removes svg, script and style blocks in one scan, for fragments where
 * removing a block joins the parts of another one many times over, as with
 * `<scr<script>ipt>`, so repeating passes would rescan the fragment for
 * every level. Kept text builds up in `out` and the kept opening tags of
 * each name are remembered in order; a closing tag claims the earliest
 * unclaimed opening of its name and removes everything from there on,
 * which is the match the repeated passes make. A block inside an earlier
 * block whose closing tag is still ahead stays until that outer block
 * closes, since the outer match claims it whole. Removing a block right
 * after a kept `<name` also stays when the joined character is a word
 * character and that outer block can still close, even by joining, as in
 * `<script<style></style>x>` followed by a joined `</script>`: removing
 * the inner block first would join the word character onto the outer
 * opening tag and lose it. Blocks left standing either way are removed by
 * the passes that follow the scan. An opening tag only counts once the
 * character after its name is known not to be a word character, and a
 * removal that joins text right after a kept `<name` drops its
 * registration until the next character decides again, since the joined
 * character can turn it into a longer name.
 * @param {string} html
 */
function removeBlocksScan(html) {
  const lastClose = /** @type {Record<string, number>} */ ({ svg: -1, script: -1, style: -1 })
  BLOCK_CLOSE_PATTERN.lastIndex = 0
  for (let match; (match = BLOCK_CLOSE_PATTERN.exec(html));) {
    lastClose[match[1].toLowerCase()] = match.index
  }
  const out = []
  // Unclaimed opening tags per name, as positions in `out` in order, with
  // the index of the earliest one still unclaimed, and the openings whose
  // removal a closing tag claimed but left standing for now
  const queues = /** @type {Record<string, number[]>} */ ({ svg: [], script: [], style: [] })
  const heads = /** @type {Record<string, number>} */ ({ svg: 0, script: 0, style: 0 })
  const pending = /** @type {Record<string, number[]>} */ ({ svg: [], script: [], style: [] })
  const pendingHeads = /** @type {Record<string, number>} */ ({ svg: 0, script: 0, style: 0 })
  const registered = /** @type {Record<string, Set<number>>} */ ({ svg: new Set(), script: new Set(), style: new Set() })
  // Built on demand per name: whether `</name>` is still a subsequence of
  // the rest of the fragment from each position, so a closing tag joined
  // together by later removals still counts as ahead
  const suffixSubseq = /** @type {Record<string, Uint8Array | undefined>} */ ({})

  /**
   * @param {string} name
   * @param {number} from
   */
  function canStillClose(name, from) {
    if (!suffixSubseq[name]) {
      const pattern = `</${name}>`
      const table = new Uint8Array(html.length + 1)
      let mask = 1 << pattern.length
      for (let i = html.length - 1; i >= 0; i--) {
        const ch = html[i].toLowerCase()
        for (let k = pattern.length - 1; k >= 0; k--) {
          if (ch === pattern[k] && (mask & (1 << (k + 1)))) mask |= 1 << k
        }
        table[i] = mask & 1
      }
      suffixSubseq[name] = table
    }
    return suffixSubseq[name][from] === 1
  }

  /**
   * @param {string} name
   */
  function earliestOpening(name) {
    const queue = queues[name]
    const waiting = pending[name]
    const unclaimed = heads[name] < queue.length ? queue[heads[name]] : Infinity
    const deferred = pendingHeads[name] < waiting.length ? waiting[pendingHeads[name]] : Infinity
    return Math.min(unclaimed, deferred)
  }

  /**
   * @param {number} pos
   */
  function truncate(pos) {
    out.length = pos
    for (const candidate of BLOCK_NAMES) {
      const queue = queues[candidate]
      while (queue.length > heads[candidate] && queue[queue.length - 1] >= pos) {
        registered[candidate].delete(/** @type {number} */ (queue.pop()))
      }
      if (queue.length === heads[candidate]) {
        queue.length = 0
        heads[candidate] = 0
      }
      const waiting = pending[candidate]
      while (waiting.length > pendingHeads[candidate] && waiting[waiting.length - 1] >= pos) {
        registered[candidate].delete(/** @type {number} */ (waiting.pop()))
      }
      if (waiting.length === pendingHeads[candidate]) {
        waiting.length = 0
        pendingHeads[candidate] = 0
      }
      const boundary = pos - 1 - candidate.length
      if (boundary >= 0 && registered[candidate].has(boundary)) {
        registered[candidate].delete(boundary)
        if (queue.length > heads[candidate] && queue[queue.length - 1] === boundary) queue.pop()
        if (waiting.length > pendingHeads[candidate] && waiting[waiting.length - 1] === boundary) waiting.pop()
        if (queue.length === heads[candidate]) {
          queue.length = 0
          heads[candidate] = 0
        }
        if (waiting.length === pendingHeads[candidate]) {
          waiting.length = 0
          pendingHeads[candidate] = 0
        }
      }
    }
  }

  for (let i = 0; i < html.length; i++) {
    const ch = html[i]
    out.push(ch)
    if (ch === '>') {
      let j = out.length - 2
      while (j >= 0 && /\s/.test(out[j])) j--
      let name = /** @type {string | null} */ (null)
      for (const candidate of BLOCK_NAMES) {
        const start = j - candidate.length + 1
        if (start >= 2 && out[start - 1] === '/' && out[start - 2] === '<' &&
          out.slice(start, j + 1).join('').toLowerCase() === candidate) {
          name = candidate
          break
        }
      }
      if (name && heads[name] < queues[name].length) {
        const opening = queues[name][heads[name]]
        let defer = false
        for (const other of BLOCK_NAMES) {
          if (other === name) continue
          if (earliestOpening(other) < opening && lastClose[other] > i) {
            defer = true
            break
          }
          const boundary = opening - 1 - other.length
          if (boundary >= 0 && registered[other].has(boundary) && i + 1 < html.length) {
            const code = html.charCodeAt(i + 1)
            const word = (code >= 48 && code <= 57) || (code >= 65 && code <= 90) ||
              (code >= 97 && code <= 122) || code === 95
            if (word && canStillClose(other, i + 1)) {
              defer = true
              break
            }
          }
        }
        heads[name]++
        if (heads[name] === queues[name].length) {
          queues[name].length = 0
          heads[name] = 0
        }
        if (defer) {
          pending[name].push(opening)
          continue
        }
        registered[name].delete(opening)
        truncate(opening)
        continue
      }
    }
    const code = ch.charCodeAt(0)
    const word = (code >= 48 && code <= 57) || (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) || code === 95
    if (!word && out.length >= 5) {
      const last = out[out.length - 2].toLowerCase()
      if (last === 't' || last === 'e' || last === 'g') {
        for (const candidate of BLOCK_NAMES) {
          const start = out.length - candidate.length - 2
          if (start >= 0 && out[start] === '<' &&
            out.slice(start + 1, start + 1 + candidate.length).join('').toLowerCase() === candidate) {
            if (!registered[candidate].has(start)) {
              registered[candidate].add(start)
              queues[candidate].push(start)
            }
            break
          }
        }
      }
    }
  }
  return out.join('')
}

/**
 * Removes svg, script and style blocks until none is left, since removing
 * one can join the parts of another. A few passes cover ordinary
 * fragments; deeper joining finishes in one scan instead of a pass per
 * level, and passes run again after a scan that left blocks standing.
 * Every pass and every scan that changes the fragment makes it shorter,
 * so this ends.
 * @param {string} html
 */
function removeBlocks(html) {
  let content = html
  for (;;) {
    for (let pass = 0; pass < 4; pass++) {
      const next = removeBlocksOnce(content)
      if (next === null) return content
      content = next
    }
    content = removeBlocksScan(content)
  }
}

/**
 * The fragment with each tag replaced by a space, as replacing `<[^>]*>`
 * did. Searching for the next `>` instead keeps a fragment of `<` without
 * any `>` from rescanning the rest for every one of them.
 * @param {string} html
 */
function stripTags(html) {
  const parts = []
  let pos = 0
  for (;;) {
    const start = html.indexOf('<', pos)
    const end = start === -1 ? -1 : html.indexOf('>', start + 1)
    if (end === -1) break
    parts.push(html.slice(pos, start), ' ')
    pos = end + 1
  }
  parts.push(html.slice(pos))
  return parts.join('')
}

/**
 * The text of an HTML fragment. Icons go first, since their titles, such as
 * "Verified", aren't part of names. Exported for tests.
 * @param {string} html
 */
export function text(html) {
  return decodeEntities(stripTags(removeBlocks(html)))
    .replaceAll(/\s+/g, ' ')
    .trim()
}

/**
 * The start of the next `<name` with a word boundary after the name, as
 * `<name\b` matched, or of the next `<` followed by a letter when `names`
 * is null, as `<[a-zA-Z]` matched. Names are lowercase and end in a word
 * character, so the boundary is the next character not being one.
 * @param {string} html
 * @param {string[] | null} names
 * @param {number} from
 * @returns {number} -1 when there is none
 */
function nextTagStart(html, names, from) {
  for (let index = html.indexOf('<', from); index !== -1; index = html.indexOf('<', index + 1)) {
    if (names === null) {
      const code = html.charCodeAt(index + 1)
      if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) return index
    } else if (names.some(name => isTagStart(html, name, index))) {
      return index
    }
  }
  return -1
}

/**
 * Whether a `<name` with a word boundary after the name starts at a
 * position. The name is lowercase and ends in a word character, so the
 * boundary is the next character not being one.
 * @param {string} html
 * @param {string} name
 * @param {number} index
 */
function isTagStart(html, name, index) {
  if (html[index] !== '<') return false
  // ASCII folding only, as the pattern's `i` flag did: lowercasing the
  // slice whole would also turn the Kelvin sign into a `k`
  for (let i = 0; i < name.length; i++) {
    let code = html.charCodeAt(index + 1 + i)
    if (code >= 65 && code <= 90) code += 32
    if (code !== name.charCodeAt(i)) return false
  }
  const code = html.charCodeAt(index + 1 + name.length)
  return !((code >= 48 && code <= 57) || (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) || code === 95)
}

/**
 * The next opening tag `<name\b[^>]*>`, or `<[a-zA-Z][^>]*>` when `names`
 * is null. A tag ends at the first `>` after its start, which is the only
 * place `[^>]*>` can end, and a start with no `>` after it means no later
 * start has one either. Searching for that `>` instead of matching
 * `[^>]*>` keeps a page of repeated `<a ` without any `>` from rescanning
 * the rest of the page for every one of them, which was quadratic.
 * @param {string} html
 * @param {string[] | null} names
 * @param {number} [from]
 * @returns {{ tag: string, index: number, end: number } | null}
 */
function nextOpeningTag(html, names, from = 0) {
  const index = nextTagStart(html, names, from)
  if (index === -1) return null
  const close = html.indexOf('>', index + 1)
  return close === -1 ? null : { tag: html.slice(index, close + 1), index, end: close + 1 }
}

/**
 * The opening tags of a fragment in order, without overlapping, as
 * matching them with a global pattern did.
 * @param {string} html
 * @param {string[] | null} names
 * @returns {Generator<{ tag: string, index: number, end: number }>}
 */
function * openingTags(html, names) {
  let pos = 0
  for (let opening; (opening = nextOpeningTag(html, names, pos));) {
    yield opening
    pos = opening.end
  }
}

/**
 * The first closing tag `</name\s*>` at or after a position.
 * @param {string} html
 * @param {string} name
 * @param {number} from
 * @returns {{ index: number, end: number } | null}
 */
function closingTag(html, name, from) {
  const pattern = new RegExp(`</${name}\\s*>`, 'gi')
  pattern.lastIndex = from
  const match = pattern.exec(html)
  return match ? { index: match.index, end: match.index + match[0].length } : null
}

/**
 * The content of the first element of a kind, as matching
 * `<name\b[^>]*>([\s\S]*?)</name\s*>` did: the first opening tag claims
 * the earliest closing tag after it, and without one no later opening tag
 * can match either, since its closing tag would also follow the first.
 * @param {string} html
 * @param {string} name
 * @returns {string | undefined}
 */
function elementContent(html, name) {
  const opening = nextOpeningTag(html, [name])
  if (!opening) return undefined
  const close = closingTag(html, name, opening.end)
  return close ? html.slice(opening.end, close.index) : undefined
}

/**
 * The next article element at or after a position, as matching
 * `(<article\b[^>]*>)([\s\S]*?)</article\s*>` did.
 * @param {string} html
 * @param {number} from
 * @returns {{ tag: string, content: string, block: string, end: number } | null}
 */
function nextArticle(html, from) {
  const opening = nextOpeningTag(html, ['article'], from)
  const close = opening && closingTag(html, 'article', opening.end)
  if (!opening || !close) return null
  return {
    tag: opening.tag,
    content: html.slice(opening.end, close.index),
    block: html.slice(opening.index, close.end),
    end: close.end
  }
}

/**
 * The scripts of the page's video grids, as matching
 * `<rum-videos-grid\b[^>]*>\s*<script\b[^>]*>([\s\S]*?)</script\s*>` did.
 * A grid whose opening tag isn't followed by a script is skipped whole:
 * a grid start inside that tag ends at the same `>` and faces the same
 * following text, so it can't match either. A script without a closing
 * tag ends the search, as in `elementContent`.
 * @param {string} html
 * @returns {Generator<string>}
 */
function * gridScripts(html) {
  let pos = 0
  for (;;) {
    const opening = nextOpeningTag(html, ['rum-videos-grid'], pos)
    if (!opening) return
    let start = opening.end
    while (start < html.length && /\s/.test(html[start])) start++
    if (!isTagStart(html, 'script', start)) {
      pos = opening.end
      continue
    }
    const script = nextOpeningTag(html, ['script'], start)
    // A script start with no `>` after it leaves no `>` for a later grid
    if (!script) return
    const close = closingTag(html, 'script', script.end)
    if (!close) return
    yield html.slice(script.end, close.index)
    pos = close.end
  }
}

/**
 * Where the channel header starts, as searching for
 * `<div\b[^>]*\sclass\s*=\s*["']?channel-header--container\b` did. The
 * class can sit in a tag that never closes, so a candidate's run goes to
 * the next `>` or the end of the page, and candidates inside a run that
 * doesn't hold the class share that run, so they are skipped with it.
 * @param {string} html
 * @returns {number} -1 when there is none
 */
function channelHeaderStart(html) {
  let pos = 0
  for (;;) {
    const index = nextTagStart(html, ['div'], pos)
    if (index === -1) return -1
    const close = html.indexOf('>', index + 1)
    const end = close === -1 ? html.length : close
    if (/^<div\b[^>]*\sclass\s*=\s*["']?channel-header--container\b/i.test(html.slice(index, end))) return index
    if (close === -1) return -1
    pos = close + 1
  }
}

/**
 * The content of the channel listing section, as matching
 * `<section\b[^>]*\bclass="[^"]*\bchannel-listing__container\b[^"]*"[^>]*>([\s\S]*?)</section\s*>`
 * did. A section start inside a tag that doesn't hold the class shares
 * that tag, so it can't hold the class either.
 * @param {string} html
 * @returns {string | undefined}
 */
function channelListing(html) {
  for (const opening of openingTags(html, ['section'])) {
    if (!/^<section\b[^>]*\bclass="[^"]*\bchannel-listing__container\b[^"]*"[^>]*>$/i.test(opening.tag)) continue
    const close = closingTag(html, 'section', opening.end)
    return close ? html.slice(opening.end, close.index) : undefined
  }
  return undefined
}

/**
 * Rumble mixes quoted and unquoted attributes. Values are read whole, so
 * text inside one, such as a title holding `src=…`, isn't an attribute.
 */
const ATTRIBUTE_PATTERN = /\s([^\s"'=<>/`]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi

/**
 * @param {string | undefined} tag an opening tag
 * @param {string} name in lowercase
 * @returns {string | undefined}
 */
function attribute(tag, name) {
  if (!tag) return undefined
  for (const match of tag.matchAll(ATTRIBUTE_PATTERN)) {
    if (match[1].toLowerCase() === name) return decodeEntities(match[2] ?? match[3] ?? match[4])
  }
  return undefined
}

/**
 * @param {string} tag
 * @param {string} className
 */
function hasClass(tag, className) {
  return (attribute(tag, 'class') ?? '').split(/\s+/).includes(className)
}

/**
 * The first element with the class: its opening tag and its content up to the
 * first closing tag of its kind, which suits elements without nested ones of
 * the same kind.
 * @param {string} html
 * @param {string} tagName
 * @param {string} className
 * @returns {{ tag: string, content: string } | null}
 */
function element(html, tagName, className) {
  for (const opening of openingTags(html, [tagName])) {
    if (!hasClass(opening.tag, className)) continue
    const close = closingTag(html, tagName, opening.end)
    return { tag: opening.tag, content: html.slice(opening.end, close?.index ?? html.length) }
  }
  return null
}

/**
 * All class names used in an HTML fragment.
 * @param {string} html
 */
function classNames(html) {
  const names = new Set()
  // Only opening tags: text such as a title holding `class=…` isn't one.
  for (const { tag } of openingTags(html, null)) {
    for (const name of (attribute(tag, 'class') ?? '').split(/\s+/)) names.add(name)
  }
  return names
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function imageUrl(value) {
  const url = httpsUrl(value)
  return url && IMAGE_HOST_PATTERN.test(new URL(url).hostname) ? url : ''
}

/**
 * @param {unknown} value
 * @returns {string | undefined}
 */
function nonEmpty(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

/**
 * Reads counts like "1,234", "1.2K" and "3M".
 * @param {string | undefined} value
 * @returns {number | undefined}
 */
function parseCount(value) {
  const match = /(\d[\d,]*(?:\.\d+)?)\s*([kmb])?(?![a-z])/i.exec(value ?? '')
  if (!match) return undefined
  const number = Number(match[1].replaceAll(',', '')) * (COUNT_SUFFIXES[match[2]?.toLowerCase() ?? ''] ?? 1)
  return count(Math.round(number))
}

/**
 * The follower count in a channel header or search result, as matching
 * `(\d[\d,.]*\s*[kmb]?)\s*followers?\b` case-insensitively did. That
 * pattern retries from every digit of a long run of digits and commas
 * that no "followers" follows, rescanning the rest of the run each time,
 * which is quadratic in its length: a description of nothing but "1,"
 * froze parsing for minutes within the response limit. Reading the
 * count backwards from each "follower" instead keeps it to one pass,
 * as a count that reaches one ends in the whole run of digits, commas
 * and dots before it, with only spaces and a suffix between them.
 * @param {string} value the text of the header or result
 * @returns {number | undefined}
 */
function readFollowerCount(value) {
  for (const match of value.matchAll(/follower/gi)) {
    const start = match.index
    let end = start + 'follower'.length
    if (value[end] === 's' || value[end] === 'S') end++
    // The word boundary after "follower" or "followers"
    if (end < value.length && /\w/.test(value[end])) continue
    let pos = start
    while (pos > 0 && /\s/.test(value[pos - 1])) pos--
    const suffixEnd = pos
    if (pos > 0 && 'kKmMbB'.includes(value[pos - 1])) {
      pos--
      while (pos > 0 && /\s/.test(value[pos - 1])) pos--
    }
    const runEnd = pos
    while (pos > 0 && /[\d,.]/.test(value[pos - 1])) pos--
    const firstDigit = value.slice(pos, runEnd).search(/\d/)
    if (firstDigit !== -1) return parseCount(value.slice(pos + firstDigit, suffixEnd))
  }
  return undefined
}

/**
 * Reads durations like "1:09:51" and "4:05".
 * @param {string | undefined} value
 * @returns {number | undefined}
 */
function parseDuration(value) {
  const parts = /^\s*(?:(\d{1,3}):)?(\d{1,2}):(\d{2})\s*$/.exec(value ?? '')
  return parts ? Number(parts[1] ?? 0) * 3600 + Number(parts[2]) * 60 + Number(parts[3]) : undefined
}

/**
 * @param {string | null} continuation
 * @returns {number | null} null for continuations this module didn't make
 */
function pageNumber(continuation) {
  if (continuation === null) return 1
  const page = /^\d{1,5}$/.test(continuation) ? Number(continuation) : 0
  return page >= 2 && page <= MAX_PAGE ? page : null
}

/**
 * The ID of the channel a page belongs to.
 * @param {string} url
 * @returns {string | null}
 */
function parseChannelUrl(url) {
  const [, kind, name] = siteUrl(url, RUMBLE_HOSTS)?.pathname.split('/') ?? []
  const id = name ? `${kind}/${name}` : ''
  return CHANNEL_ID_PATTERN.test(id) ? id : null
}

/**
 * @param {string | undefined} href a link on a Rumble page, which can be relative
 */
function channelIdFromLink(href) {
  if (!href) return null
  try {
    return parseChannelUrl(new URL(href, ORIGIN).href)
  } catch {
    return null
  }
}

/**
 * The page yt-dlp plays, without tracking parameters such as `e9s`.
 * @param {unknown} href a link on a Rumble page, which can be relative
 * @returns {{ id: string, url: string } | null}
 */
function parseVideoLink(href) {
  if (typeof href !== 'string' || !href) return null
  try {
    const url = new URL(href, ORIGIN)
    const match = VIDEO_PATH_PATTERN.exec(url.pathname)
    return match && ['https:', 'http:'].includes(url.protocol) && RUMBLE_HOSTS.includes(url.hostname)
      ? { id: match[1], url: `${ORIGIN}${url.pathname}` }
      : null
  } catch {
    return null
  }
}

/**
 * Whether the page links to another page of the same listing, as its
 * pagination does.
 * @param {string} html
 * @param {string} path such as `/search/video` or `/c/Name`
 * @param {number} page
 */
function linksToPage(html, path, page) {
  for (const { tag } of openingTags(html, ['a', 'link'])) {
    if (!tag.includes('page=')) continue
    const href = attribute(tag, 'href')
    if (!href) continue
    try {
      const url = new URL(href, ORIGIN)
      if (RUMBLE_HOSTS.includes(url.hostname) && url.pathname.toLowerCase() === path.toLowerCase() &&
        url.searchParams.get('page') === String(page)) return true
    } catch {
      // Not a link to follow
    }
  }
  return false
}

/**
 * Loads a page, or returns null when Rumble doesn't know it.
 * @param {PlatformFetch} fetcher
 * @param {string} url
 * @param {AbortSignal} [signal]
 * @returns {Promise<string | null>}
 */
async function request(fetcher, url, signal) {
  const response = await platformFetch(fetcher, url, {
    // Rumble's Cloudflare front answers requests without its cookie with a
    // redirect to the same page, so the session has to keep and send it
    credentials: 'include',
    headers: { Accept: 'text/html' }
  }, signal)
  if (await isBrowserCheckResponse(response)) throw new PlatformBrowserCheckError(PLATFORM, url)
  return readPlatformResponse(response, 'Rumble', { as: 'text' })
}

/**
 * @param {string} html a channel page
 * @param {string} id the requested channel ID
 * @returns {PlatformChannel}
 */
function parseChannelPage(html, id) {
  // Rumble redirects channel addresses in other letter case to the canonical
  // one, so the ID takes its case and matches the IDs in search results
  // The first link tag holding `rel=canonical`, as matching
  // `<link\b[^>]*\srel\s*=\s*["']?canonical\b[^>]*>` did: a link start
  // inside a tag without it shares that tag, so it can't hold it either
  let canonicalTag
  for (const { tag } of openingTags(html, ['link'])) {
    if (/^<link\b[^>]*\srel\s*=\s*["']?canonical\b[^>]*>$/i.test(tag)) {
      canonicalTag = tag
      break
    }
  }
  const canonical = channelIdFromLink(attribute(canonicalTag, 'href'))
  const channelId = canonical && canonical.toLowerCase() === id.toLowerCase() ? canonical : id

  const start = channelHeaderStart(html)
  const end = start === -1 ? -1 : html.indexOf('<section', start)
  const header = start === -1 ? '' : html.slice(start, end === -1 ? start + 30_000 : end)
  const heading = elementContent(header, 'h1')
  const avatar = imageUrl(attribute(element(header, 'img', 'channel-header--img')?.tag, 'src'))
  const banner = imageUrl(attribute(element(header, 'img', 'channel-header--backsplash-img')?.tag, 'src'))
  const followerCount = readFollowerCount(text(header))
  return {
    platform: PLATFORM,
    id: channelId,
    name: boundedText(heading !== undefined && text(heading), MAX_DISPLAY_NAME_LENGTH) || channelId.split('/')[1],
    url: `${ORIGIN}/${channelId}`,
    ...(avatar ? { avatar } : {}),
    ...(banner ? { banner } : {}),
    ...(followerCount === undefined ? {} : { followerCount })
  }
}

/**
 * @param {any} video an entry of a channel page's video list
 * @param {PlatformChannel} channel
 * @param {number} now
 * @returns {PlatformItem | null}
 */
function parseListedVideo(video, channel, now) {
  if (!video || typeof video !== 'object' || (video.object_type !== undefined && video.object_type !== 'video')) return null
  const link = parseVideoLink(video.url) ?? parseVideoLink(video.relative_url)
  if (!link) return null
  // Channel pages can list videos of other channels, such as reposts
  const byId = channelIdFromLink(nonEmpty(video.by?.url) ?? nonEmpty(video.by?.relative_url))
  const own = !byId || byId.toLowerCase() === channel.id.toLowerCase()
  const isLive = video.livestream_status === LIVE_STATUS_LIVE
  const scheduled = dateTimestamp(video.live_datetime) ?? dateTimestamp(video.upload_date)
  const isUpcoming = !isLive && video.livestream_status === LIVE_STATUS_UPCOMING && scheduled !== null && scheduled > now
  const viewCount = count(isLive ? video.watching_now : video.views)
  const duration = isLive || isUpcoming ? undefined : count(video.duration)
  return {
    platform: PLATFORM,
    id: link.id,
    url: link.url,
    title: boundedText(video.title, MAX_TITLE_LENGTH) || link.id,
    author: boundedText(own ? channel.name || video.by?.name : video.by?.name, MAX_DISPLAY_NAME_LENGTH),
    channelId: own ? channel.id : /** @type {string} */ (byId),
    thumbnail: imageUrl(video.thumb),
    published: isUpcoming ? scheduled : dateTimestamp(video.upload_date),
    ...(duration ? { duration } : {}),
    ...(viewCount === undefined ? {} : { viewCount }),
    ...(isLive ? { isLive: /** @type {true} */ (true) } : {}),
    ...(isUpcoming ? { isUpcoming: /** @type {true} */ (true) } : {})
  }
}

/**
 * Rumble's notice for a channel without videos, in each language its pages
 * come in. Other languages get the English one. If Rumble changes the notice,
 * empty channels fail until this is updated, which keeps their items, rather
 * than a changed page emptying channels that have videos.
 */
const EMPTY_CHANNEL_NOTICES = new Set([
  'No videos found',
  'Keine Videos gefunden',
  'No se han encontrado vídeos',
  'Aucune vidéo trouvée',
  'Nenhum vídeo encontrado'
])

/**
 * The videos of a channel page. They're in JSON for the page's video grids,
 * which the page renders in the browser.
 * @param {string} html
 * @param {PlatformChannel} channel
 * @returns {PlatformItem[]}
 * @throws for pages without a grid that it can read, unless they show an
 * empty channel, so a changed page doesn't count as a channel without videos
 */
function parseChannelVideos(html, channel) {
  const now = Date.now()
  /** @type {Map<string, PlatformItem>} */
  const items = new Map()
  let readGrids = 0
  let entries = 0
  let sawGrid = false
  for (const json of gridScripts(html)) {
    sawGrid = true
    if (items.size >= MAX_RESULTS_PER_PAGE || entries >= MAX_ENTRIES_PER_PAGE) break
    let videos
    try {
      videos = JSON.parse(json)?.items
    } catch {
      continue
    }
    if (!Array.isArray(videos)) continue
    readGrids++
    for (const video of videos) {
      if (items.size >= MAX_RESULTS_PER_PAGE || entries >= MAX_ENTRIES_PER_PAGE) break
      entries++
      const item = parseListedVideo(video, channel, now)
      if (item && !items.has(item.id)) items.set(item.id, item)
    }
  }
  // Empty channels have only Rumble's notice in their listing
  const listing = channelListing(html)
  const isEmptyChannel = !sawGrid && listing !== undefined && !listing.includes('<') && EMPTY_CHANNEL_NOTICES.has(text(listing))
  if (readGrids === 0 && !isEmptyChannel) throw new Error('The Rumble channel page has no videos it can read')
  return [...items.values()]
}

/**
 * @param {string} block a video search result
 * @returns {PlatformItem | null}
 */
function parseVideoResult(block) {
  /** @type {{ id: string, url: string } | null} */
  let link = null
  for (const { tag } of openingTags(block, ['a'])) {
    link = parseVideoLink(attribute(tag, 'href'))
    if (link) break
  }
  if (!link) return null
  const classes = classNames(block)
  const isLive = classes.has('video-item--live') || classes.has('video-item--img-wrapper--live')
  const isUpcoming = !isLive && (classes.has('video-item--upcoming') || classes.has('video-item--img-wrapper--upcoming'))
  const image = element(block, 'img', 'video-item--img')?.tag
  const heading = element(block, 'h3', 'video-item--title')
  const byLink = element(block, 'a', 'video-item--by-a')
  const duration = isLive || isUpcoming ? undefined : parseDuration(attribute(element(block, 'span', 'video-item--duration')?.tag, 'data-value'))
  const views = element(block, 'div', 'video-item--views')
  const watching = element(block, 'span', 'video-item--watching')
  const viewCount = parseCount(text((isLive && watching ? watching : views)?.content ?? ''))
  return {
    platform: PLATFORM,
    id: link.id,
    url: link.url,
    title: boundedText(heading && text(heading.content), MAX_TITLE_LENGTH) || boundedText(attribute(image, 'alt'), MAX_TITLE_LENGTH) || link.id,
    author: boundedText(byLink && text(byLink.content), MAX_DISPLAY_NAME_LENGTH),
    channelId: channelIdFromLink(attribute(byLink?.tag, 'href')) ?? '',
    thumbnail: imageUrl(attribute(image, 'src')),
    published: dateTimestamp(attribute(nextOpeningTag(block, ['time'])?.tag, 'datetime')),
    ...(duration ? { duration } : {}),
    ...(viewCount === undefined ? {} : { viewCount }),
    ...(isLive ? { isLive: /** @type {true} */ (true) } : {}),
    ...(isUpcoming ? { isUpcoming: /** @type {true} */ (true) } : {})
  }
}

/**
 * @param {string} html
 * @returns {PlatformResult[]}
 */
function parseVideoResults(html) {
  /** @type {PlatformResult[]} */
  const results = []
  const seen = new Set()
  let entries = 0
  let pos = 0
  for (let article; (article = nextArticle(html, pos));) {
    pos = article.end
    if (!hasClass(article.tag, 'video-item')) continue
    if (results.length >= MAX_RESULTS_PER_PAGE || entries >= MAX_ENTRIES_PER_PAGE) break
    entries++
    const item = parseVideoResult(article.content)
    if (item && !seen.has(item.id)) {
      seen.add(item.id)
      results.push({ kind: 'item', item })
    }
  }
  return results
}

/**
 * Channel search shows avatars as background images of classes like
 * `user-image--img--id-0`, defined in the page's styles.
 * @param {string} html
 * @returns {PlatformResult[]}
 */
function parseChannelResults(html) {
  /** @type {{ channel: PlatformChannel, avatarKey: string | undefined }[]} */
  const found = []
  const seen = new Set()
  let entries = 0
  let pos = 0
  for (let article; (article = nextArticle(html, pos));) {
    pos = article.end
    if (found.length >= MAX_RESULTS_PER_PAGE || entries >= MAX_ENTRIES_PER_PAGE) break
    entries++
    const block = article.block
    /** @type {string | null} */
    let id = null
    for (const { tag } of openingTags(block, ['a'])) {
      id = channelIdFromLink(attribute(tag, 'href'))
      if (id) break
    }
    if (!id || seen.has(id)) continue
    seen.add(id)
    const heading = elementContent(block, 'h3')
    const paragraph = elementContent(block, 'p')
    const description = paragraph !== undefined ? boundedText(text(paragraph), MAX_CHANNEL_DESCRIPTION_LENGTH) : ''
    const followerCount = readFollowerCount(text(block))
    found.push({
      avatarKey: /\buser-image--img--id-([\w-]+)/.exec(block)?.[1],
      channel: {
        platform: PLATFORM,
        id,
        name: boundedText(heading !== undefined && text(heading), MAX_DISPLAY_NAME_LENGTH) || id.split('/')[1],
        url: `${ORIGIN}/${id}`,
        ...(description ? { description } : {}),
        ...(followerCount === undefined ? {} : { followerCount })
      }
    })
  }

  // Only the avatars of the channels above are kept, however many style
  // rules the page carries. Every rule is still read, so a later rule for
  // the same channel wins, as it does in the page's own styles
  const wanted = new Set(found.flatMap(({ avatarKey }) => avatarKey ? [avatarKey] : []))
  /** @type {Map<string, string>} */
  const avatars = new Map()
  for (const [, key, url] of html.matchAll(/\.user-image--img--id-([\w-]+)\s*\{\s*background-image:\s*url\(\s*["']?([^"')\s]+)["']?\s*\)/g)) {
    if (wanted.has(key)) avatars.set(key, imageUrl(url))
  }

  return found.map(({ channel, avatarKey }) => {
    const avatar = avatarKey ? avatars.get(avatarKey) : undefined
    return /** @type {PlatformResult} */ ({ kind: 'channel', channel: { ...channel, ...(avatar ? { avatar } : {}) } })
  })
}

/**
 * @param {PlatformFetch} fetcher
 * @param {string} id
 * @param {AbortSignal} [signal]
 * @returns {Promise<PlatformChannel | null>}
 */
async function getChannel(fetcher, id, signal) {
  if (!CHANNEL_ID_PATTERN.test(id)) return null
  const html = await request(fetcher, `${ORIGIN}/${id}`, signal)
  return html === null ? null : parseChannelPage(html, id)
}

/**
 * The channel's main page, since its videos tab leaves out live streams and
 * recorded broadcasts.
 * @param {PlatformFetch} fetcher
 * @param {PlatformChannel} channel
 * @param {PlatformChannelTab} tab
 * @param {string | null} continuation
 * @param {AbortSignal} [signal]
 * @returns {Promise<PlatformPage>}
 */
async function getChannelPage(fetcher, channel, tab, continuation, signal) {
  const page = pageNumber(continuation)
  if (tab !== 'videos' || page === null || !CHANNEL_ID_PATTERN.test(channel.id)) return emptyPage()
  const path = `/${channel.id}`
  // Pages after the last one are missing
  const html = await request(fetcher, `${ORIGIN}${path}${page > 1 ? `?page=${page}` : ''}`, signal)
  return html === null ? emptyPage() : parseChannelVideoPage(html, channel, page)
}

/**
 * @param {string} html
 * @param {PlatformChannel} channel
 * @param {number} page
 * @returns {PlatformPage}
 */
function parseChannelVideoPage(html, channel, page) {
  return {
    results: parseChannelVideos(html, channel).map(item => ({ kind: 'item', item })),
    continuation: linksToPage(html, `/${channel.id}`, page + 1) ? String(page + 1) : null
  }
}

/**
 * The channel's page also lists its first videos.
 * @param {PlatformFetch} fetcher
 * @param {string} id
 * @param {PlatformChannelTab} tab
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ channel: PlatformChannel, page: Promise<PlatformPage> } | null>}
 */
async function getChannelWithPage(fetcher, id, tab, signal) {
  if (!CHANNEL_ID_PATTERN.test(id)) return null
  const html = await request(fetcher, `${ORIGIN}/${id}`, signal)
  if (html === null) return null
  const channel = parseChannelPage(html, id)
  // Videos that fail to parse leave the channel shown, with the page to retry
  const page = new Promise(resolve => resolve(tab === 'videos' ? parseChannelVideoPage(html, channel, 1) : emptyPage()))
  page.catch(() => {})
  return { channel, page }
}

/**
 * @param {PlatformFetch} fetcher
 * @param {PlatformChannel} channel
 * @param {AbortSignal} [signal]
 * @returns {Promise<PlatformItem[]>}
 */
async function getLatestItems(fetcher, channel, signal) {
  const { results } = await getChannelPage(fetcher, channel, 'videos', null, signal)
  return results
    .flatMap(result => result.kind === 'item' ? [result.item] : [])
    // Live streams keep the date they were created, which can be years ago
    .sort((a, b) => Number(Boolean(b.isLive)) - Number(Boolean(a.isLive)) || (b.published ?? 0) - (a.published ?? 0))
}

/**
 * @param {PlatformFetch} fetcher
 * @param {string} query
 * @param {PlatformSearchType} type
 * @param {string | null} continuation
 * @param {AbortSignal} [signal]
 * @param {import('./types.js').PlatformSearchOptions} [options]
 * @returns {Promise<PlatformPage>}
 */
async function search(fetcher, query, type, continuation, signal, options) {
  const path = Object.hasOwn(SEARCH_PATHS, type) ? SEARCH_PATHS[type] : undefined
  const page = pageNumber(continuation)
  const terms = query.trim()
  if (!path || page === null || !terms) return emptyPage()
  const url = new URL(path, ORIGIN)
  url.searchParams.set('q', terms)
  if (type === 'videos') {
    // Filter values can come from imported settings, and names like
    // `constructor` would otherwise read inherited object members
    const sort = Object.hasOwn(SEARCH_SORTS, options?.sort ?? '') ? SEARCH_SORTS[options?.sort ?? ''] : undefined
    const date = Object.hasOwn(SEARCH_DATES, options?.time ?? '') ? SEARCH_DATES[options?.time ?? ''] : undefined
    const duration = Object.hasOwn(SEARCH_DURATIONS, options?.duration ?? '') ? SEARCH_DURATIONS[options?.duration ?? ''] : undefined
    if (sort) url.searchParams.set('sort', sort)
    if (date) url.searchParams.set('date', date)
    if (duration) url.searchParams.set('duration', duration)
  }
  if (page > 1) url.searchParams.set('page', String(page))
  const html = await request(fetcher, url.href, signal)
  if (html === null) return emptyPage()
  return {
    results: type === 'videos' ? parseVideoResults(html) : parseChannelResults(html),
    continuation: linksToPage(html, path, page + 1) ? String(page + 1) : null
  }
}

/** @type {Platform} */
const rumble = {
  ...getPlatformMetadata(PLATFORM),
  parseChannelUrl,
  // Rumble's playlists aren't supported
  getChannel,
  getChannelPage,
  getChannelWithPage,
  getLatestItems,
  search,
  getPlaylist: async () => ({ playlist: null, page: emptyPage() })
}

export default rumble
