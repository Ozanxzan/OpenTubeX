import assert from 'node:assert/strict'
import test from 'node:test'

import { cropKeyDelta, cropPositionPercents, MAX_ICON_SVG_FILE_SIZE, readIconSvgText } from '../../src/renderer/helpers/cropPosition.js'

test('arrow keys move the crop image the way they point', () => {
  assert.deepEqual(cropKeyDelta({ key: 'ArrowLeft' }), { x: -4, y: 0 })
  assert.deepEqual(cropKeyDelta({ key: 'ArrowRight' }), { x: 4, y: 0 })
  assert.deepEqual(cropKeyDelta({ key: 'ArrowUp' }), { x: 0, y: -4 })
  assert.deepEqual(cropKeyDelta({ key: 'ArrowDown' }), { x: 0, y: 4 })
  // Shift moves further, for crossing a wide image without holding the key
  assert.deepEqual(cropKeyDelta({ key: 'ArrowRight', shiftKey: true }), { x: 32, y: 0 })
})

test('each crop slider takes only its own axis', () => {
  // The horizontal slider reports X, so up/down belong to the vertical one
  assert.deepEqual(cropKeyDelta({ key: 'ArrowRight' }, 'x'), { x: 4, y: 0 })
  assert.equal(cropKeyDelta({ key: 'ArrowDown' }, 'x'), null)
  assert.equal(cropKeyDelta({ key: 'ArrowUp' }, 'x'), null)
  assert.deepEqual(cropKeyDelta({ key: 'ArrowDown' }, 'y'), { x: 0, y: 4 })
  assert.deepEqual(cropKeyDelta({ key: 'ArrowUp', shiftKey: true }, 'y'), { x: 0, y: -32 })
  assert.equal(cropKeyDelta({ key: 'ArrowLeft' }, 'y'), null)
  assert.equal(cropKeyDelta({ key: 'ArrowDown', ctrlKey: true }, 'y'), null)
})

test('Home and End go to the first and last value of their slider', () => {
  // The delta runs past the edge; the caller's offset clamp lands on it
  assert.deepEqual(cropKeyDelta({ key: 'Home' }, 'x'), { x: -Infinity, y: 0 })
  assert.deepEqual(cropKeyDelta({ key: 'End' }, 'x'), { x: Infinity, y: 0 })
  assert.deepEqual(cropKeyDelta({ key: 'Home' }, 'y'), { x: 0, y: -Infinity })
  assert.deepEqual(cropKeyDelta({ key: 'End' }, 'y'), { x: 0, y: Infinity })
  // Clamping an offset moved by Home or End gives the edge percentages
  const wide = { width: 640, height: 320 }
  const clampX = offset => Math.min(160, Math.max(-160, offset))
  assert.equal(cropPositionPercents({ x: clampX(cropKeyDelta({ key: 'Home' }, 'x').x), y: 0 }, wide, 1).x, 0)
  assert.equal(cropPositionPercents({ x: clampX(cropKeyDelta({ key: 'End' }, 'x').x), y: 0 }, wide, 1).x, 100)
})

test('page keys move further than an arrow, paired with their axis', () => {
  assert.deepEqual(cropKeyDelta({ key: 'PageUp' }, 'x'), { x: 40, y: 0 })
  assert.deepEqual(cropKeyDelta({ key: 'PageDown' }, 'x'), { x: -40, y: 0 })
  // On Y the page keys move the image the way ArrowUp and ArrowDown do
  assert.deepEqual(cropKeyDelta({ key: 'PageUp' }, 'y'), { x: 0, y: -40 })
  assert.deepEqual(cropKeyDelta({ key: 'PageDown' }, 'y'), { x: 0, y: 40 })
  // Shift does not change them, and panning without an axis leaves them alone
  assert.deepEqual(cropKeyDelta({ key: 'PageUp', shiftKey: true }, 'x'), { x: 40, y: 0 })
  for (const key of ['Home', 'End', 'PageUp', 'PageDown']) {
    assert.equal(cropKeyDelta({ key }), null)
    assert.equal(cropKeyDelta({ key, ctrlKey: true }, 'x'), null)
    assert.equal(cropKeyDelta({ key, altKey: true }, 'y'), null)
    assert.equal(cropKeyDelta({ key, metaKey: true }, 'x'), null)
  }
})

test('modified and other keys keep their shortcuts', () => {
  assert.equal(cropKeyDelta({ key: 'ArrowRight', ctrlKey: true }), null)
  assert.equal(cropKeyDelta({ key: 'ArrowRight', altKey: true }), null)
  assert.equal(cropKeyDelta({ key: 'ArrowRight', metaKey: true }), null)
  assert.equal(cropKeyDelta({ key: 'Tab' }), null)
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

test('an icon SVG larger than the cap is rejected before it is read', async () => {
  let reads = 0
  const file = size => ({ name: 'icon.svg', size, text: async () => { reads++; return '<svg />' } })
  await assert.rejects(readIconSvgText(file(MAX_ICON_SVG_FILE_SIZE + 1)), /too large/)
  assert.equal(reads, 0)
  // A valid SVG at the cap still reads, so the limit only stops oversized files
  assert.equal(await readIconSvgText(file(MAX_ICON_SVG_FILE_SIZE)), '<svg />')
  assert.equal(reads, 1)
})
