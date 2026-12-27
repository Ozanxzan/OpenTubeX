import { normalizeYouTubeText, parseCompactNumber, parseRelativeTimeSpan } from './youtube-text.js'

/**
 * A handle as typed: 3 to 30 letters and digits from any script, `_`, `-`, `.`, and `·`.
 * Han and Hangul handles can be 1 character long, and Hiragana, Katakana, and Ethiopic ones 2.
 */
export const CHANNEL_HANDLE_REGEX = /^@(?:[\p{L}\p{M}\p{N}_.·-]{3,30}|[\p{scx=Han}\p{scx=Hangul}]{1,2}|[\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Ethiopic}]{2})$/u

/**
 * Servers can send any text in their handle fields, so only handles are kept:
 * a longer or punctuated one, or one carrying control or bidi characters, is
 * not a handle YouTube issued, and kept whole it would be stored with the
 * subscription and shown on its cards.
 * @param {unknown} value
 * @returns {string | null} the handle including its leading `@`
 */
export function normalizeChannelHandle(value) {
  if (typeof value !== 'string') return null
  const handle = value.trim()
  return CHANNEL_HANDLE_REGEX.test(handle) ? handle : null
}

/**
 * @param {unknown} url a channel URL such as `http://www.youtube.com/@name`
 * @returns {string | null} the handle including its leading `@`
 */
export function getChannelHandleFromUrl(url) {
  if (typeof url !== 'string' || url === '') return null
  try {
    const segment = new URL(url, 'https://www.youtube.com').pathname.split('/')[1]
    return normalizeChannelHandle(decodeURIComponent(segment))
  } catch {
    return null
  }
}

/**
 * Channel addresses can carry the handle percent-encoded, like `/%40name`,
 * which neither YouTube's nor an instance's resolver is known to accept.
 * @param {string} url
 * @returns {string} the address with a plain `@handle` first segment
 */
export function withDecodedChannelHandle(url) {
  try {
    const parsed = new URL(url)
    const [segment, ...rest] = parsed.pathname.split('/').slice(1)
    if (!segment?.includes('%')) return url
    const handle = getChannelHandleFromUrl(url)
    if (!handle) return url
    parsed.pathname = '/' + [handle, ...rest].join('/')
    return parsed.href
  } catch {
    return url
  }
}

const PUBLISHED_TEXT_REGEX = /(\d+)\s?([a-z]+)/i

/**
 * @param {string} publishedText relative text such as "3 days ago", in English or the language set with `setYouTubeTextLanguage`
 * @param {boolean} isLive
 * @param {boolean} isUpcoming
 * @param {Date|undefined} premiereDate
 */
export function calculatePublishedDate(publishedText, isLive = false, isUpcoming = false, premiereDate = undefined) {
  const now = Date.now()
  // A corrupt amount or premiere date must not become a published time
  // outside the Date range, let alone -Infinity or NaN, which sorting
  // compares as NaN and JSON caches as null
  const asPublished = (/** @type {number | undefined} */ time) => time !== undefined && Math.abs(time) <= 8.64e15 ? time : undefined

  if (isLive) {
    return now
  } else if (isUpcoming) {
    // should never happen but just to be sure that we always return a number
    return asPublished(premiereDate?.getTime()) ?? now
  }

  if (typeof publishedText !== 'string' || !publishedText) {
    return undefined
  }

  const localizedTimeSpan = parseRelativeTimeSpan(publishedText)
  if (localizedTimeSpan !== null) return asPublished(now - localizedTimeSpan)

  const match = publishedText.match(PUBLISHED_TEXT_REGEX)

  if (!match) return undefined

  const timeFrame = match[2].toLowerCase()
  const timeAmount = parseInt(match[1])
  let timeSpan = null

  if (timeFrame.startsWith('second') || timeFrame === 's') {
    timeSpan = timeAmount * 1000
  } else if (timeFrame.startsWith('minute') || timeFrame === 'min' || timeFrame === 'm') {
    timeSpan = timeAmount * 60000
  } else if (timeFrame.startsWith('hour') || timeFrame === 'h') {
    timeSpan = timeAmount * 3600000
  } else if (timeFrame.startsWith('day') || timeFrame === 'd') {
    timeSpan = timeAmount * 86400000
  } else if (timeFrame.startsWith('week') || timeFrame === 'w') {
    timeSpan = timeAmount * 604800000
  } else if (timeFrame.startsWith('month') || timeFrame === 'mo') {
    // 30 day month being used
    timeSpan = timeAmount * 2592000000
  } else if (timeFrame.startsWith('year') || timeFrame === 'y') {
    timeSpan = timeAmount * 31556952000
  }

  return timeSpan === null ? undefined : asPublished(now - timeSpan)
}

/**
 * Whether the entry's `published` is the actual publication date instead of
 * an estimate from a relative text, see `calculatePublishedDate`.
 * @param {{ isRSS?: boolean, isPublishedExact?: boolean, isInvidiousPublicationDateEnriched?: boolean } | null | undefined} entry
 */
export function hasExactPublicationDate(entry) {
  return entry?.isPublishedExact === true || entry?.isRSS === true || entry?.isInvidiousPublicationDateEnriched === true
}

export function extractNumberFromString(str) {
  if (typeof str === 'string') {
    const number = parseInt(normalizeYouTubeText(str).replaceAll(/\D+/g, ''))
    // An absurd digit run overflows to Infinity, which is no count at all
    return Number.isFinite(number) ? number : NaN
  } else {
    return NaN
  }
}

/**
 * Parses view counts such as "1,234 views", "1.2M views" or "1,2 Mio. Aufrufe"
 * @param {string} text
 * @returns {number} `NaN` when the text has no number, such as for "Views unavailable"
 */
export function parseViewCountText(text) {
  // Instances can send the count as a number instead of text.
  if (typeof text !== 'string') return Number.isFinite(text) && text >= 0 ? text : NaN
  if (text.trim().toLowerCase() === 'no views') return 0
  return parseCompactNumber(text) ?? extractNumberFromString(text)
}

/**
 * Escapes HTML tags to avoid XSS
 * @param {string} untrusted
 * @returns {string}
 */
export function escapeHTML(untrusted) {
  return untrusted.replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\'', '&apos;')
}
