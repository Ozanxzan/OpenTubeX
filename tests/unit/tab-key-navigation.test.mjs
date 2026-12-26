import assert from 'node:assert/strict'
import test from 'node:test'

import { getTabIndexForKey } from '../../src/renderer/helpers/tabKeyNavigation.js'

test('arrow keys move between tabs and wrap at both ends', () => {
  assert.equal(getTabIndexForKey('ArrowRight', 0, 4), 1)
  assert.equal(getTabIndexForKey('ArrowRight', 3, 4), 0)
  assert.equal(getTabIndexForKey('ArrowLeft', 0, 4), 3)
  assert.equal(getTabIndexForKey('ArrowLeft', 2, 4), 1)
})

test('Home and End move to the first and last tab', () => {
  assert.equal(getTabIndexForKey('Home', 2, 4), 0)
  assert.equal(getTabIndexForKey('End', 1, 4), 3)
  assert.equal(getTabIndexForKey('Home', 0, 1), 0)
  assert.equal(getTabIndexForKey('End', 0, 1), 0)
})

test('arrow keys follow the visual direction in RTL layouts', () => {
  assert.equal(getTabIndexForKey('ArrowRight', 1, 4, true), 0)
  assert.equal(getTabIndexForKey('ArrowRight', 0, 4, true), 3)
  assert.equal(getTabIndexForKey('ArrowLeft', 1, 4, true), 2)
  assert.equal(getTabIndexForKey('ArrowLeft', 3, 4, true), 0)
  assert.equal(getTabIndexForKey('Home', 2, 4, true), 0)
  assert.equal(getTabIndexForKey('End', 1, 4, true), 3)
})

test('a focused tab outside the list enters from the nearest end', () => {
  assert.equal(getTabIndexForKey('ArrowRight', -1, 4), 0)
  assert.equal(getTabIndexForKey('ArrowLeft', -1, 4), 3)
  assert.equal(getTabIndexForKey('ArrowRight', -1, 4, true), 3)
})

test('other keys and empty tablists do not move', () => {
  assert.equal(getTabIndexForKey('Enter', 0, 4), null)
  assert.equal(getTabIndexForKey('ArrowDown', 0, 4), null)
  assert.equal(getTabIndexForKey('Home', 0, 0), null)
})
