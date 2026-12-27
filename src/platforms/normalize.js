// @ts-check

/**
 * Helpers that read the values of platform responses and the addresses users
 * enter, which every platform module validates the same way.
 *
 * @import { PlatformChannel, PlatformItem, PlatformPage, PlatformPlaylist, PlatformResult } from './types.js'
 */

const NAMED_ENTITIES = new Map(Object.entries({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' }))

/**
 * @param {unknown} value
 * @returns {string} the trimmed string, or empty for other values
 */
export function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * A channel description renders whole on its page, a title in cards and
 * headers and a display name beside them, so an absurd one within the
 * response limit is cut to what those can show instead of being retained
 * and laid out entire. A real description is a paragraph or two, a real
 * title far shorter than this, and a real name shorter still.
 */
export const MAX_CHANNEL_DESCRIPTION_LENGTH = 2000
export const MAX_TITLE_LENGTH = 500
export const MAX_DISPLAY_NAME_LENGTH = 200

/**
 * @param {unknown} value
 * @param {number} maxLength
 * @returns {string} the trimmed string cut to `maxLength`, or empty for other values
 */
export function boundedText(value, maxLength) {
  // The cut can split an emoji in half; its orphaned half is not text
  return text(value).slice(0, maxLength).replace(/[\uD800-\uDBFF]$/, '')
}

/**
 * @param {unknown} value
 * @returns {number | undefined} the value as a whole number, if it isn't negative and can be shown exactly
 */
export function count(value) {
  // Past the safe integers a count is already inexact, and formatting one
  // such as 1e100 gives a label hundreds of characters long. A fractional
  // count such as 1.5 followers is not a count either, and as a plural
  // choice it makes vue-i18n throw in locales whose fraction category has
  // no form of its own, such as Polish.
  // `|| 0` also turns the -0 a response can carry into a plain 0
  return typeof value === 'number' && value >= 0 && value <= Number.MAX_SAFE_INTEGER ? Math.floor(value) || 0 : undefined
}

const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/**
 * @param {unknown} value a date string, such as an ISO 8601 one
 * @returns {number | null} ms since 1970
 */
export function dateTimestamp(value) {
  if (typeof value !== 'string') return null
  // Date.parse rolls a day the month doesn't have into the next month, so
  // 2026-02-31 would publish on 3 March instead of falling back to the
  // next date field or staying undated. An extended year rolls the same
  // way, signed or not, so the year is not four digits only. RSS dates
  // name the month instead, in either order, and roll the same way.
  const numeric = /^\s*([+-]?\d{4,})[-/](\d{1,2})[-/](\d{1,2})(?=$|[\sTt])/.exec(value)
  const monthName = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?'
  // A time can stand where the year is expected, as in the asctime shape
  // "Thu Feb 29 10:00:00 2024": the year follows it, and the hour is not
  // a two-digit year, which would make that leap day impossible.
  const timeBeforeYear = '(?:\\d{1,2}:\\d{2}(?::\\d{2})?[\\s/-]+)?'
  const dayFirst = numeric
    ? null
    : new RegExp(`\\b(\\d{1,2})[\\s/-]+${monthName},?[\\s/-]+${timeBeforeYear}([+-]?\\d{2,})(?![\\d:])`, 'i').exec(value)
  const monthFirst = numeric || dayFirst
    ? null
    : new RegExp(`\\b${monthName}[\\s/-]+(\\d{1,2})(?:st|nd|rd|th)?,?[\\s/-]+${timeBeforeYear}([+-]?\\d{2,})(?![\\d:])`, 'i').exec(value)
  const yearFirst = numeric || dayFirst || monthFirst
    ? null
    : new RegExp(`\\b([+-]?\\d{4,}),?[\\s/-]+${monthName},?[\\s/-]+(\\d{1,2})\\b`, 'i').exec(value)
  const named = dayFirst ?? monthFirst ?? yearFirst
  const date = numeric
    ? numeric.slice(1).map(Number)
    : named && (dayFirst
      ? [Number(named[3]), MONTH_NAMES.indexOf(named[2].slice(0, 3).toLowerCase()) + 1, Number(named[1])]
      : monthFirst
        ? [Number(named[3]), MONTH_NAMES.indexOf(named[1].slice(0, 3).toLowerCase()) + 1, Number(named[2])]
        : [Number(named[1]), MONTH_NAMES.indexOf(named[2].slice(0, 3).toLowerCase()) + 1, Number(named[3])])
  if (date) {
    let [year, month, day] = date
    // A two-digit year, as obsolete RSS dates carry, reads as Date.parse
    // reads it, which decides whether its February has a 29th
    if (named && Math.abs(year) < 100) year += year >= 50 ? 1900 : 2000
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
    const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
    if (daysInMonth === undefined || day < 1 || day > daysInMonth) return null
  }
  const time = Date.parse(value)
  return Number.isNaN(time) ? null : time
}

/**
 * @param {unknown} value seconds since 1970
 * @returns {number | null} ms since 1970
 */
export function unixTimestamp(value) {
  if (typeof value !== 'number' || !(value > 0)) return null
  const time = value * 1000
  // Past the Date range a timestamp formats as nothing and sorts as
  // Infinity, which makes the newest-first comparison NaN.
  return time <= 8_640_000_000_000_000 ? time : null
}

/**
 * @returns {PlatformPage}
 */
export function emptyPage() {
  return { results: [], continuation: null }
}

/**
 * The page or offset a continuation names. A continuation the platform
 * didn't make, such as `NaN` or a fraction, must not be sent on or restart
 * the list, which would show its first page again as a later one. Six
 * digits of pages or offsets are far more than a list holds.
 * @param {string | null} continuation
 * @param {number} [first] the first page, or 0 for offsets
 * @returns {number | null} null for continuations the platform didn't make
 */
export function continuationPage(continuation, first = 1) {
  if (continuation === null) return first
  const pattern = first === 0 ? /^\d{1,6}$/ : /^[1-9]\d{0,5}$/
  return typeof continuation === 'string' && pattern.test(continuation) ? Number(continuation) : null
}

/**
 * The longest address a platform response may name, as for the thumbnail
 * and avatar of a sub-only Twitch VOD. A real image or page address is far
 * shorter; an absurd one within the response limit would otherwise be
 * retained whole in cards and caches and handed to the browser as an
 * image source, and normalizing it can expand it several times over
 * through percent-encoding.
 */
export const MAX_HTTPS_URL_LENGTH = 2048

/**
 * @param {PlatformItem | null} item
 * @returns {PlatformResult[]} the item as a result, or none without it
 */
export function itemResults(item) {
  return item ? [{ kind: 'item', item }] : []
}

/**
 * @param {PlatformChannel | null} channel
 * @returns {PlatformResult[]}
 */
export function channelResults(channel) {
  return channel ? [{ kind: 'channel', channel }] : []
}

/**
 * @param {PlatformPlaylist | null} playlist
 * @returns {PlatformResult[]}
 */
export function playlistResults(playlist) {
  return playlist ? [{ kind: 'playlist', playlist }] : []
}

/**
 * Images and pages that platforms link to. Credentials in them would reach
 * other sites, so such addresses are left out like other invalid ones.
 * @param {unknown} value
 * @returns {string} the normalized address, or empty for other values
 */
export function httpsUrl(value) {
  if (typeof value !== 'string' || value.length > MAX_HTTPS_URL_LENGTH) return ''
  const url = URL.parse(value)
  return url?.protocol === 'https:' && !url.username && !url.password &&
    url.href.length <= MAX_HTTPS_URL_LENGTH
    ? url.href
    : ''
}

/**
 * A page of a platform's site that a user entered. Other ports and addresses
 * with credentials aren't the platform's pages.
 * @param {unknown} input
 * @param {readonly string[] | ((hostname: string) => unknown)} hosts the site's hostnames in lowercase, or whether a hostname is one of them
 * @param {{ bareHost?: boolean }} [options] `bareHost` also takes addresses without a scheme, such as `example.com/name`
 * @returns {URL | null}
 */
export function siteUrl(input, hosts, { bareHost = false } = {}) {
  if (typeof input !== 'string') return null
  const value = input.trim()
  const url = URL.parse(bareHost && !/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? `https://${value}` : value)
  if (!url) return null
  const isSiteHost = typeof hosts === 'function' ? hosts(url.hostname) : hosts.includes(url.hostname)
  return ['https:', 'http:'].includes(url.protocol) && !url.port && !url.username && !url.password && isSiteHost
    ? url
    : null
}

/**
 * Decodes the character references of HTML text. Text that only looks like
 * one, such as a lone `&`, stays as it is.
 * @param {string} value
 */
export function decodeEntities(value) {
  return value.replaceAll(/&(?:#0*(\d{1,7})|#x0*([\da-f]{1,6})|([a-z]{2,6}));/gi, (entity, decimal, hex, name) => {
    if (name) {
      // HTML also defines &AMP; &LT; &GT; and &QUOT;, but &Lt; is another character
      const key = NAMED_ENTITIES.has(name)
        ? name
        : ['AMP', 'LT', 'GT', 'QUOT'].includes(name) ? name.toLowerCase() : null
      return key === null ? entity : NAMED_ENTITIES.get(key) ?? entity
    }
    const code = decimal ? Number(decimal) : Number.parseInt(hex, 16)
    return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : entity
  })
}

/**
 * Removes the matches of `pattern` until none is left, since removing one can
 * join the parts of another, as with `<scr<script>ipt>`.
 * @param {string} value
 * @param {RegExp} pattern a global pattern
 */
export function removeAll(value, pattern) {
  let content = value
  for (let previous; content !== previous;) {
    previous = content
    content = content.replaceAll(pattern, '')
  }
  return content
}

/**
 * Removes tags, each from a `<` to the next `>`, as the search highlighting
 * and description markup of platform responses carries them. A `<` with no
 * `>` after it is text and stays. Scanned by index instead of a pattern:
 * `<[^>]*>` retries from every `<` of a value that never closes one, which
 * is quadratic in its length, so a title or description of nothing but
 * `<` within the response limit froze parsing for hours.
 * @param {string} value
 * @param {string} [replacement] what each tag becomes, as in replacing
 * `<[^>]*>` with it
 */
export function stripTags(value, replacement = '') {
  let result = ''
  let start = 0
  while (true) {
    const open = value.indexOf('<', start)
    if (open === -1) break
    const close = value.indexOf('>', open + 1)
    if (close === -1) break
    result += value.slice(start, open) + replacement
    start = close + 1
  }
  return result + value.slice(start)
}

/**
 * Whether the text at a position equals a lowercase ASCII string, folding
 * ASCII case only, as a pattern's `i` flag did.
 * @param {string} text
 * @param {number} index
 * @param {string} expected
 */
export function equalsAsciiFolded(text, index, expected) {
  for (let i = 0; i < expected.length; i++) {
    let code = text.charCodeAt(index + i)
    if (code >= 65 && code <= 90) code += 32
    if (code !== expected.charCodeAt(i)) return false
  }
  return true
}

/**
 * Whether a `<name` with a word boundary after the name starts at a
 * position, as `<name\b` matched case-insensitively. The name is lowercase
 * and ends in a word character, so the boundary is the next character not
 * being one, and the pattern's `i` flag folds ASCII only: lowercasing the
 * slice whole would also turn the Kelvin sign into a `k`.
 * @param {string} html
 * @param {string} name
 * @param {number} index
 */
export function isTagStart(html, name, index) {
  if (html[index] !== '<') return false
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
 * The opening tags `<name\b[^>]*>` of a page in order, without overlapping,
 * as matching them with a global case-insensitive pattern did. A tag ends
 * at the first `>` after its start, which is the only place `[^>]*>` can
 * end, and a start with no `>` after it means no later start has one
 * either. Searching for that `>` instead of matching `[^>]*>` keeps a page
 * of repeated `<link ` without any `>` from rescanning the rest of the
 * page for every one of them, which was quadratic.
 * @param {string} html
 * @param {string[]} names lowercase tag names
 * @returns {Generator<{ tag: string, index: number, end: number }>}
 */
export function * openingTags(html, names) {
  let pos = 0
  for (;;) {
    let index = html.indexOf('<', pos)
    while (index !== -1 && !names.some(name => isTagStart(html, name, index))) {
      index = html.indexOf('<', index + 1)
    }
    if (index === -1) return
    const close = html.indexOf('>', index + 1)
    if (close === -1) return
    yield { tag: html.slice(index, close + 1), index, end: close + 1 }
    pos = close + 1
  }
}

/**
 * Sorts items newest first, in place, the undated ones last.
 * @template {{ published: number | null }} T
 * @param {T[]} items
 * @returns {T[]}
 */
export function sortNewestFirst(items) {
  const time = item => Number.isFinite(item.published) ? item.published : -Infinity
  return items.sort((a, b) => time(a) === time(b) ? 0 : time(b) > time(a) ? 1 : -1)
}
