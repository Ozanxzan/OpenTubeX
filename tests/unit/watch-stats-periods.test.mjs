import assert from 'node:assert/strict'
import test from 'node:test'

import { currentWeekWatchSeconds, isValidDateKey, watchStatsPeriod } from '../../src/renderer/helpers/watchStatsPeriods.js'

test('only real calendar days are date keys', () => {
  for (const date of ['2026-12-27', '2024-02-29', '2000-02-29', '0000-02-29']) {
    assert.equal(isValidDateKey(date), true, date)
  }
  for (const date of ['0000-00-00', '2026-02-29', '1900-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '2026-01-00', 'bad', 20261227, null]) {
    assert.equal(isValidDateKey(date), false, String(date))
  }
})

test('the current week stops at today and skips impossible days', () => {
  const now = new Date(2026, 11, 27)
  assert.equal(currentWeekWatchSeconds({
    '2026-12-21': 1,
    '2026-12-27': 10,
    '2026-12-28': 100,
    '9999-12-31': 1000,
    '2026-12-32': 10000,
  }, 1, now), 11)
})

test('an impossible day does not hang or move the all-time period', () => {
  const now = new Date(2026, 11, 27)
  const period = watchStatsPeriod('all', ['0000-00-00', '2026-02-31', '2026-12-20'], 1, now)
  assert.equal(period.startKey, '2026-12-20')
  assert.ok(period.buckets.length > 0)
  assert.equal(watchStatsPeriod('all', ['0000-00-00'], 1, now).startKey, '2026-12-21')
})

test('a valid year below 100 keeps its own monthly buckets', () => {
  const period = watchStatsPeriod('all', ['0001-06-15'], 1, new Date(2026, 11, 27))
  assert.equal(period.chartStartKey, '0001-06-01')
  assert.equal(period.buckets[1].key, '0001-07-01')
  assert.equal(currentWeekWatchSeconds({ '2026-12-27': Number.NaN, '2026-12-26': -5, '2026-12-25': '40' }, 1, new Date(2026, 11, 27)), 0)
})
