import assert from 'node:assert/strict'
import test from 'node:test'

import { nextPlaylistRowIndex } from '../../src/renderer/components/FtAddToPlaylistDropdown/playlistListNavigation.js'

test('arrows wrap through the rendered playlist rows and Home/End jump to the ends', () => {
  assert.equal(nextPlaylistRowIndex({ key: 'ArrowDown' }, 0, 100), 1)
  assert.equal(nextPlaylistRowIndex({ key: 'ArrowDown' }, 99, 100), 0)
  assert.equal(nextPlaylistRowIndex({ key: 'ArrowUp' }, 0, 100), 99)
  assert.equal(nextPlaylistRowIndex({ key: 'ArrowUp' }, 5, 100), 4)
  assert.equal(nextPlaylistRowIndex({ key: 'Home' }, 50, 100), 0)
  assert.equal(nextPlaylistRowIndex({ key: 'End' }, 50, 100), 99)
  // Focus outside the rows enters at the nearest end
  assert.equal(nextPlaylistRowIndex({ key: 'ArrowDown' }, -1, 100), 0)
  assert.equal(nextPlaylistRowIndex({ key: 'ArrowUp' }, -1, 100), 99)
})

test('modified and unrelated keys are left to the browser', () => {
  assert.equal(nextPlaylistRowIndex({ key: 'ArrowDown', altKey: true }, 0, 100), -1)
  assert.equal(nextPlaylistRowIndex({ key: 'Home', ctrlKey: true }, 50, 100), -1)
  assert.equal(nextPlaylistRowIndex({ key: 'End', metaKey: true }, 50, 100), -1)
  assert.equal(nextPlaylistRowIndex({ key: 'Enter' }, 0, 100), -1)
  assert.equal(nextPlaylistRowIndex({ key: 'ArrowDown' }, 0, 0), -1)
})
