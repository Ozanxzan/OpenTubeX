const DEFAULT_DATE_FORMAT = 'locale'
const DEFAULT_TIME_FORMAT = 'locale'

export const DATE_FORMAT_OPTIONS = Object.freeze([
  DEFAULT_DATE_FORMAT,
  'MM/DD/YYYY',
  'DD/MM/YYYY',
  'YYYY-MM-DD',
  'YYYY/MM/DD',
  'DD.MM.YYYY',
  'MM.DD.YYYY',
])

export const TIME_FORMAT_OPTIONS = Object.freeze([
  DEFAULT_TIME_FORMAT,
  '12-hour',
  '24-hour',
])

const CUSTOM_DATE_FORMATS = Object.freeze({
  'MM/DD/YYYY': { order: ['month', 'day', 'year'], separator: '/' },
  'DD/MM/YYYY': { order: ['day', 'month', 'year'], separator: '/' },
  'YYYY-MM-DD': { order: ['year', 'month', 'day'], separator: '-' },
  'YYYY/MM/DD': { order: ['year', 'month', 'day'], separator: '/' },
  'DD.MM.YYYY': { order: ['day', 'month', 'year'], separator: '.' },
  'MM.DD.YYYY': { order: ['month', 'day', 'year'], separator: '.' },
})

const formatterCache = new Map()

/**
 * @param {string} dateFormat
 * @returns {string}
 */
export function normalizeDateFormat(dateFormat) {
  return DATE_FORMAT_OPTIONS.includes(dateFormat) ? dateFormat : DEFAULT_DATE_FORMAT
}

/**
 * @param {string} timeFormat
 * @returns {string}
 */
export function normalizeTimeFormat(timeFormat) {
  return TIME_FORMAT_OPTIONS.includes(timeFormat) ? timeFormat : DEFAULT_TIME_FORMAT
}

/**
 * @param {string} timeFormat
 * @param {Intl.DateTimeFormatOptions} options
 * @returns {Intl.DateTimeFormatOptions}
 */
function resolveTimeOptions(timeFormat, options) {
  const normalizedFormat = normalizeTimeFormat(timeFormat)
  const resolvedOptions = { ...options }

  if (normalizedFormat !== DEFAULT_TIME_FORMAT) {
    delete resolvedOptions.hour12
    resolvedOptions.hourCycle = normalizedFormat === '12-hour' ? 'h12' : 'h23'
  }

  return resolvedOptions
}

/**
 * Chromium accepts some locales it has no date texts for, such as Azerbaijani,
 * and then prints "-1 d" for "1 day ago" and "M01" for January. Those use English.
 * See https://issues.chromium.org/issues/396060189
 * @param {string} locale
 * @returns {string[]}
 */
export function getLocalesWithFallback(locale) {
  const january = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(0)
  return january === 'M01' ? ['en'] : [locale, 'en']
}

/**
 * @param {string} locale
 * @param {Intl.DateTimeFormatOptions} options
 * @returns {Intl.DateTimeFormat}
 */
function getFormatter(locale, options) {
  const key = `${locale}|${JSON.stringify(options)}`
  let formatter = formatterCache.get(key)

  if (!formatter) {
    formatter = new Intl.DateTimeFormat(getLocalesWithFallback(locale), options)
    formatterCache.set(key, formatter)
  }

  return formatter
}

/**
 * Timestamps from instances, imports and backups can be outside the Date
 * range; Intl formatters throw on those, so they format as nothing instead.
 * Numeric and ISO strings are real timestamps too: Intl accepts the first
 * but throws on the second, and `new Date` does the opposite, so both are
 * read here and the formatters only ever see the number.
 * @param {Date | number | string} date
 * @returns {number} milliseconds since the epoch, or NaN when there is no date
 */
function toTime(date) {
  if (date instanceof Date) return date.getTime()
  if (typeof date === 'number') return date
  if (typeof date === 'string' && date.trim() !== '') {
    const numeric = Number(date)
    return Number.isNaN(numeric) ? new Date(date).getTime() : numeric
  }
  return NaN
}

/** @param {number} time */
function isValidTime(time) {
  return Number.isFinite(time) && !Number.isNaN(new Date(time).getTime())
}

/**
 * The `datetime` attribute form of a timestamp. `Date#toISOString` throws
 * on timestamps outside the Date range, which saved and synced records can
 * hold, so those format as nothing like the visible date does.
 * @param {Date | number | string} date
 * @returns {string}
 */
export function formatIsoDateTime(date) {
  const time = toTime(date)
  return isValidTime(time) ? new Date(time).toISOString() : ''
}

/**
 * @param {Date | number | string} date
 * @param {string} locale
 * @param {string} dateFormat
 * @param {Intl.DateTimeFormatOptions} options
 * @returns {string}
 */
export function formatDate(date, locale, dateFormat = DEFAULT_DATE_FORMAT, options = {}) {
  const time = toTime(date)
  if (!isValidTime(time)) return ''
  const normalizedFormat = normalizeDateFormat(dateFormat)
  if (normalizedFormat === DEFAULT_DATE_FORMAT) {
    return getFormatter(locale, options).format(time)
  }

  // The options are named for the Gregorian calendar in Latin digits
  // (`YYYY-MM-DD`), so a locale whose default calendar or digits differ,
  // such as Persian or Thai, must not silently change the year shown.
  const numericOptions = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    calendar: 'gregory',
    numberingSystem: 'latn',
  }
  for (const key of ['calendar', 'numberingSystem', 'timeZone']) {
    if (options[key] !== undefined) numericOptions[key] = options[key]
  }

  const values = Object.fromEntries(
    getFormatter(locale, numericOptions)
      .formatToParts(time)
      .filter(part => ['year', 'month', 'day'].includes(part.type))
      .map(part => [part.type, part.value])
  )
  const { order, separator } = CUSTOM_DATE_FORMATS[normalizedFormat]
  return order.map(part => values[part]).join(separator)
}

/**
 * @param {Date | number | string} date
 * @param {string} locale
 * @param {string} timeFormat
 * @param {Intl.DateTimeFormatOptions} options
 * @returns {string}
 */
export function formatTime(date, locale, timeFormat = DEFAULT_TIME_FORMAT, options = {}) {
  const time = toTime(date)
  if (!isValidTime(time)) return ''
  return getFormatter(locale, resolveTimeOptions(timeFormat, options)).format(time)
}

/**
 * @param {Date | number | string} date
 * @param {string} locale
 * @param {string} dateFormat
 * @param {Intl.DateTimeFormatOptions} dateOptions
 * @param {Intl.DateTimeFormatOptions} timeOptions
 * @param {string} timeFormat
 * @returns {string}
 */
export function formatDateTime(
  date,
  locale,
  dateFormat = DEFAULT_DATE_FORMAT,
  dateOptions = {},
  timeOptions = {},
  timeFormat = DEFAULT_TIME_FORMAT
) {
  const time = toTime(date)
  if (!isValidTime(time)) return ''
  const normalizedFormat = normalizeDateFormat(dateFormat)
  const normalizedTimeFormat = normalizeTimeFormat(timeFormat)
  if (normalizedFormat === DEFAULT_DATE_FORMAT) {
    const resolvedOptions = { ...dateOptions, ...resolveTimeOptions(normalizedTimeFormat, timeOptions) }
    return getFormatter(locale, resolvedOptions).format(time)
  }

  return `${formatDate(date, locale, normalizedFormat, dateOptions)}, ${formatTime(date, locale, normalizedTimeFormat, timeOptions)}`
}

/**
 * @param {Date | number | string} date
 * @param {string} locale
 * @param {string} dateFormat
 * @param {string} timeFormat
 * @returns {string}
 */
export function formatShortDateTime(
  date,
  locale,
  dateFormat = DEFAULT_DATE_FORMAT,
  timeFormat = DEFAULT_TIME_FORMAT
) {
  return formatDateTime(
    date,
    locale,
    dateFormat,
    { dateStyle: 'short' },
    { timeStyle: 'short' },
    timeFormat
  )
}

/**
 * @param {Date | number} date
 * @param {string} locale
 * @param {string} dateFormat
 * @param {string} timeFormat
 * @param {'short' | 'medium'} [timeStyle]
 */
export function formatMediumDateTime(date, locale, dateFormat, timeFormat, timeStyle = 'short') {
  return formatDateTime(date, locale, dateFormat, { dateStyle: 'medium' }, { timeStyle }, timeFormat)
}
