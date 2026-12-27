import assert from 'node:assert/strict'
import test from 'node:test'

import { findAdjacentTileIndex, focusTile } from '../../src/renderer/helpers/tileNavigation.js'

function tile(left, top, width = 100, height = 80) {
  return { left, top, right: left + width, bottom: top + height }
}

// Three columns with a shorter last row, offset by a subpixel like fractional UI Scale layouts.
const grid = [
  tile(0, 0), tile(108, 0.4), tile(216, 0),
  tile(0, 88), tile(108, 88.3), tile(216, 88),
  tile(54, 176.2), tile(162, 176),
]

test('moves through tiles in order with left and right, wrapping between rows', () => {
  assert.equal(findAdjacentTileIndex(grid, 2, 'next'), 3)
  assert.equal(findAdjacentTileIndex(grid, 3, 'previous'), 2)
  assert.equal(findAdjacentTileIndex(grid, 0, 'previous'), -1)
  assert.equal(findAdjacentTileIndex(grid, 7, 'next'), -1)
})

test('moves to the closest tile in the neighboring row with up and down', () => {
  assert.equal(findAdjacentTileIndex(grid, 1, 'down'), 4)
  assert.equal(findAdjacentTileIndex(grid, 4, 'up'), 1)
  // A shorter last row still takes every column of the row above it.
  assert.equal(findAdjacentTileIndex(grid, 5, 'down'), 7)
  assert.equal(findAdjacentTileIndex(grid, 6, 'up'), 3)
  assert.equal(findAdjacentTileIndex(grid, 0, 'up'), -1)
  assert.equal(findAdjacentTileIndex(grid, 6, 'down'), -1)
})

test('moves one item at a time in a list', () => {
  const list = [tile(0, 0, 600), tile(0, 84, 600), tile(0, 168, 600)]

  assert.equal(findAdjacentTileIndex(list, 0, 'down'), 1)
  assert.equal(findAdjacentTileIndex(list, 2, 'up'), 1)
})

// Arrow-key focus scrolls by hand with preventScroll, so it must keep the
// card clear of the fixed bottom bar itself: the root scroll padding is the
// space that bar (mobile navigation, bottom tabs) reserves.
test('revealing a focused tile keeps it above the bottom bar', () => {
  class FakeElement {
    closest() { return null }
    focus() {}
  }
  const target = new FakeElement()
  const card = {
    isConnected: true,
    classList: { contains: () => false },
    querySelectorAll: () => [target],
    getBoundingClientRect: () => ({ left: 0, right: 160, top: 500, bottom: 760 }),
  }
  const scrolls = []
  const saved = {
    document: globalThis.document,
    window: globalThis.window,
    HTMLElement: globalThis.HTMLElement,
    getComputedStyle: globalThis.getComputedStyle,
  }
  globalThis.HTMLElement = FakeElement
  globalThis.document = {
    documentElement: {},
    elementFromPoint: () => null,
  }
  globalThis.window = {
    innerHeight: 700,
    scrollBy: options => scrolls.push(options.top),
  }
  globalThis.getComputedStyle = () => ({ scrollPaddingBlockEnd: '60px' })
  try {
    assert.equal(focusTile(card), true)
  } finally {
    Object.assign(globalThis, saved)
  }
  // The card's bottom lands 8px above the 60px bottom bar, not 8px above
  // the viewport edge behind it.
  assert.deepEqual(scrolls, [760 - (700 - 60 - 8)])
})
