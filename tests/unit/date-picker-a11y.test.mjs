import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test('date picker announces the selected day and weekday names', () => {
  const source = read('src/renderer/components/FtDatePicker/FtDatePicker.vue')

  // Keyboard focus lands on the day button, so the selected state must be
  // on that button (as the month buttons already report it), not only on
  // the surrounding grid cell.
  const dayButton = source.match(/<button[^>]*class="calendarDay"[^>]*>/s)?.[0] ?? ''
  assert.ok(dayButton.includes(':aria-pressed="day.selected"'), dayButton)

  // The visible weekday letter is aria-hidden, so the column header needs
  // the long weekday name itself; the abbr attribute is not announced.
  const weekdayHeader = source.match(/<th[^>]*v-for="weekday in weekdays"[^>]*>/s)?.[0] ?? ''
  assert.ok(weekdayHeader.includes(':aria-label="weekday.long"'), weekdayHeader)
})
