import assert from 'node:assert/strict'
import test from 'node:test'

import { getDashQualityFromDimensions } from '../../src/renderer/helpers/player/videoQuality.js'

test('uses the shorter dimension for standard landscape and portrait streams', () => {
  assert.equal(getDashQualityFromDimensions(1920, 1080), 1080)
  assert.equal(getDashQualityFromDimensions(1080, 1920), 1080)
})

test('uses the 16:9-equivalent resolution for ultrawide streams', () => {
  assert.equal(getDashQualityFromDimensions(2560, 1080), 1440)
  assert.equal(getDashQualityFromDimensions(1080, 2560), 1440)
})

test('a variant without usable dimensions has no quality', () => {
  // A manifest can report a zero, negative, or non-finite size; inventing a
  // quality from it (608 for 0x1080, -1920, Infinity) mislabels the variant
  // and can be remembered as the preferred quality.
  for (const [width, height] of [[0, 1080], [1920, 0], [-1920, 1080], [1920, -1080], [Number.NaN, 1080], [1920, Number.NaN], [Number.POSITIVE_INFINITY, 1080]]) {
    assert.equal(getDashQualityFromDimensions(width, height), null, `${width}x${height}`)
  }
})
