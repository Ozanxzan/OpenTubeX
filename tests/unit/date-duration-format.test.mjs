import assert from 'node:assert/strict'
import test from 'node:test'

import { formatDate, formatDateTime, formatTime } from '../../src/renderer/helpers/dateFormat.js'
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

test('negative and non-finite durations format as zero', () => {
  for (const seconds of [-61, -1, NaN, Infinity, -Infinity]) {
    assert.equal(formatDurationAsTimestamp(seconds), '0:00')
  }
  assert.equal(formatDurationAsTimestamp(61.9), '1:01')
  assert.equal(formatDurationAsTimestamp('LIVE'), 'LIVE')
})
