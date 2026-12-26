import assert from 'node:assert/strict'
import test from 'node:test'

import { nextListboxOptionIndex } from '../../src/renderer/helpers/listboxKeyNavigation.js'

test('arrows wrap through the rendered listbox options and Home/End jump to the ends', () => {
  assert.equal(nextListboxOptionIndex({ key: 'ArrowDown' }, 0, 100), 1)
  assert.equal(nextListboxOptionIndex({ key: 'ArrowDown' }, 99, 100), 0)
  assert.equal(nextListboxOptionIndex({ key: 'ArrowUp' }, 0, 100), 99)
  assert.equal(nextListboxOptionIndex({ key: 'ArrowUp' }, 5, 100), 4)
  assert.equal(nextListboxOptionIndex({ key: 'Home' }, 50, 100), 0)
  assert.equal(nextListboxOptionIndex({ key: 'End' }, 50, 100), 99)
  // Focus outside the options enters at the nearest end
  assert.equal(nextListboxOptionIndex({ key: 'ArrowDown' }, -1, 100), 0)
  assert.equal(nextListboxOptionIndex({ key: 'ArrowUp' }, -1, 100), 99)
})

test('modified and unrelated keys are left to the browser', () => {
  assert.equal(nextListboxOptionIndex({ key: 'ArrowDown', altKey: true }, 0, 100), -1)
  assert.equal(nextListboxOptionIndex({ key: 'Home', ctrlKey: true }, 50, 100), -1)
  assert.equal(nextListboxOptionIndex({ key: 'End', metaKey: true }, 50, 100), -1)
  // Shift+Home/End extends a text selection or is a shortcut, so every
  // listbox using this helper leaves it alone; Shift+arrows still move,
  // as on a native select.
  assert.equal(nextListboxOptionIndex({ key: 'Home', shiftKey: true }, 50, 100), -1)
  assert.equal(nextListboxOptionIndex({ key: 'End', shiftKey: true }, 50, 100), -1)
  assert.equal(nextListboxOptionIndex({ key: 'Home', shiftKey: true }, 5, 8, { horizontal: true }), -1)
  assert.equal(nextListboxOptionIndex({ key: 'ArrowDown', shiftKey: true }, 0, 100), 1)
  assert.equal(nextListboxOptionIndex({ key: 'ArrowRight', shiftKey: true }, 0, 8, { horizontal: true }), 1)
  assert.equal(nextListboxOptionIndex({ key: 'Enter' }, 0, 100), -1)
  assert.equal(nextListboxOptionIndex({ key: 'ArrowDown' }, 0, 0), -1)
})

test('a horizontal listbox moves with left/right and leaves up/down to spatial navigation', () => {
  const horizontal = { horizontal: true }
  assert.equal(nextListboxOptionIndex({ key: 'ArrowRight' }, 0, 8, horizontal), 1)
  assert.equal(nextListboxOptionIndex({ key: 'ArrowRight' }, 7, 8, horizontal), 0)
  assert.equal(nextListboxOptionIndex({ key: 'ArrowLeft' }, 0, 8, horizontal), 7)
  assert.equal(nextListboxOptionIndex({ key: 'ArrowDown' }, 0, 8, horizontal), -1)
  assert.equal(nextListboxOptionIndex({ key: 'ArrowUp' }, 0, 8, horizontal), -1)
  assert.equal(nextListboxOptionIndex({ key: 'Home' }, 5, 8, horizontal), 0)
  // Right-to-left rows run the other way, as the grid lays them out
  const rtl = { horizontal: true, rtl: true }
  assert.equal(nextListboxOptionIndex({ key: 'ArrowLeft' }, 0, 8, rtl), 1)
  assert.equal(nextListboxOptionIndex({ key: 'ArrowRight' }, 0, 8, rtl), 7)
  // A vertical listbox leaves left/right to spatial navigation
  assert.equal(nextListboxOptionIndex({ key: 'ArrowRight' }, 0, 8), -1)
  assert.equal(nextListboxOptionIndex({ key: 'ArrowLeft' }, 0, 8), -1)
})
