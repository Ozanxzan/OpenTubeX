import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

import { formatDate, formatDateTime, formatIsoDateTime, formatTime, getLocalesWithFallback } from '../../src/renderer/helpers/dateFormat.js'
import { formatDurationAsTimestamp } from '../../src/renderer/helpers/durationFormat.js'

test('dates outside the Date range format as nothing instead of throwing', () => {
  for (const date of [NaN, Infinity, -Infinity, 8.64e15 + 1, new Date(NaN)]) {
    assert.equal(formatDate(date, 'en-US'), '')
    assert.equal(formatTime(date, 'en-US'), '')
    assert.equal(formatDateTime(date, 'en-US'), '')
  }
  assert.equal(formatDate(0, 'en-US', 'YYYY-MM-DD'), '1970-01-01')
  // Timestamps that arrive as strings are still timestamps: Intl reads the
  // numeric form but throws on the ISO form, and `new Date` the opposite.
  assert.equal(formatDate('1700000000000', 'en-US', 'YYYY-MM-DD', { timeZone: 'UTC' }), '2023-11-14')
  assert.equal(formatDate('2023-11-14T22:13:20Z', 'en-US', 'YYYY-MM-DD', { timeZone: 'UTC' }), '2023-11-14')
  // A named format keeps its Gregorian year and Latin digits in locales
  // whose default calendar or digits differ; the locale format does not.
  const timestamp = Date.UTC(2026, 11, 26)
  for (const locale of ['fa', 'th', 'bn']) {
    assert.equal(formatDate(timestamp, locale, 'YYYY-MM-DD', { timeZone: 'UTC' }), '2026-12-26')
  }
  assert.notEqual(formatDate(timestamp, 'fa', 'locale', { timeZone: 'UTC' }), '2026-12-26')
  // Missing values are not the epoch.
  assert.equal(formatDate(null, 'en-US'), '')
  assert.equal(formatDate(undefined, 'en-US'), '')
  assert.equal(formatDate('', 'en-US'), '')
})

test('the ISO form of a date outside the Date range is empty instead of throwing', () => {
  // Saved and synced records keep finite timestamps past the Date range;
  // the `datetime` attributes built from them used to throw RangeError
  // while the visible date beside them formatted as nothing.
  for (const date of [NaN, Infinity, -Infinity, 8.64e15 + 1, -8.64e15 - 1, 1e20, new Date(NaN), null, undefined, '', 'not a date']) {
    assert.equal(formatIsoDateTime(date), '')
  }
  assert.equal(formatIsoDateTime(0), '1970-01-01T00:00:00.000Z')
  assert.equal(formatIsoDateTime(8.64e15), '+275760-09-13T00:00:00.000Z')
  assert.equal(formatIsoDateTime('1700000000000'), '2023-11-14T22:13:20.000Z')
  assert.equal(formatIsoDateTime('2023-11-14T22:13:20Z'), '2023-11-14T22:13:20.000Z')
})

test('relative times outside the Date range are empty instead of billions of years', () => {
  const code = readFileSync(new URL('../../src/renderer/helpers/utils.js', import.meta.url), 'utf8')
  const slice = code.slice(
    code.indexOf('/** @type {Map<string, Intl.RelativeTimeFormat>} */'),
    code.indexOf('/**\n * Performs a deep copy')
  )
  const getRelativeTimeFromDate = vm.runInNewContext(
    `${slice.replaceAll('export function', 'function')}\ngetRelativeTimeFromDate`,
    { Intl, getLocalesWithFallback, i18n: { global: { locale: { value: 'en-US' }, t: key => key } } }
  )
  const now = Date.UTC(2026, 11, 26)
  assert.equal(getRelativeTimeFromDate(1e20, false, true, now), '')
  assert.equal(getRelativeTimeFromDate(-1e20, false, true, now), '')
  assert.equal(getRelativeTimeFromDate(now - 60_000, false, true, 1e20), '')
  assert.equal(getRelativeTimeFromDate(now - 60_000, false, true, now), '1 minute ago')
  assert.equal(getRelativeTimeFromDate(now + 60_000, false, true, now), 'in 1 minute')
})

test('negative and non-finite durations format as zero', () => {
  for (const seconds of [-61, -1, NaN, Infinity, -Infinity]) {
    assert.equal(formatDurationAsTimestamp(seconds), '0:00')
  }
  assert.equal(formatDurationAsTimestamp(61.9), '1:01')
  assert.equal(formatDurationAsTimestamp('LIVE'), 'LIVE')
})
