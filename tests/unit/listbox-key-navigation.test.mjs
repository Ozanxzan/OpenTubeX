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
  assert.equal(nextListboxOptionIndex({ key: 'Enter' }, 0, 100), -1)
  assert.equal(nextListboxOptionIndex({ key: 'ArrowDown' }, 0, 0), -1)
})
