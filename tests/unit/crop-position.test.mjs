import assert from 'node:assert/strict'
import test from 'node:test'

import { cropArrowDelta, cropPositionPercents } from '../../src/renderer/helpers/cropPosition.js'

test('arrow keys move the crop image the way they point', () => {
  assert.deepEqual(cropArrowDelta({ key: 'ArrowLeft' }), { x: -4, y: 0 })
  assert.deepEqual(cropArrowDelta({ key: 'ArrowRight' }), { x: 4, y: 0 })
  assert.deepEqual(cropArrowDelta({ key: 'ArrowUp' }), { x: 0, y: -4 })
  assert.deepEqual(cropArrowDelta({ key: 'ArrowDown' }), { x: 0, y: 4 })
  // Shift moves further, for crossing a wide image without holding the key
  assert.deepEqual(cropArrowDelta({ key: 'ArrowRight', shiftKey: true }), { x: 32, y: 0 })
})

test('each crop slider takes only its own axis', () => {
  // The horizontal slider reports X, so up/down belong to the vertical one
  assert.deepEqual(cropArrowDelta({ key: 'ArrowRight' }, 'x'), { x: 4, y: 0 })
  assert.equal(cropArrowDelta({ key: 'ArrowDown' }, 'x'), null)
  assert.equal(cropArrowDelta({ key: 'ArrowUp' }, 'x'), null)
  assert.deepEqual(cropArrowDelta({ key: 'ArrowDown' }, 'y'), { x: 0, y: 4 })
  assert.deepEqual(cropArrowDelta({ key: 'ArrowUp', shiftKey: true }, 'y'), { x: 0, y: -32 })
  assert.equal(cropArrowDelta({ key: 'ArrowLeft' }, 'y'), null)
  assert.equal(cropArrowDelta({ key: 'ArrowDown', ctrlKey: true }, 'y'), null)
})

test('modified and other keys keep their shortcuts', () => {
  assert.equal(cropArrowDelta({ key: 'ArrowRight', ctrlKey: true }), null)
  assert.equal(cropArrowDelta({ key: 'ArrowRight', altKey: true }), null)
  assert.equal(cropArrowDelta({ key: 'ArrowRight', metaKey: true }), null)
  assert.equal(cropArrowDelta({ key: 'Tab' }), null)
})

test('crop position is a percentage of the room to move', () => {
  // A 640x320 image at zoom 1 fills the height and can move 160px sideways
  const wide = { width: 640, height: 320 }
  assert.deepEqual(cropPositionPercents({ x: 0, y: 0 }, wide, 1), { x: 50, y: 50 })
  assert.deepEqual(cropPositionPercents({ x: -160, y: 0 }, wide, 1), { x: 0, y: 50 })
  assert.deepEqual(cropPositionPercents({ x: 160, y: 0 }, wide, 1), { x: 100, y: 50 })
  // Zooming a square image gives it room on both axes
  assert.deepEqual(cropPositionPercents({ x: 0, y: -160 }, { width: 320, height: 320 }, 2), { x: 50, y: 0 })
  // No image yet, and offsets past the edge, stay in range
  assert.deepEqual(cropPositionPercents({ x: 999, y: 0 }, null, 1), { x: 50, y: 50 })
  assert.deepEqual(cropPositionPercents({ x: 999, y: 0 }, wide, 1), { x: 100, y: 50 })
})
