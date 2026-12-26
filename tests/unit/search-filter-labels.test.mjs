import assert from 'node:assert/strict'
import test from 'node:test'

import { getSearchFilterLabels } from '../../src/renderer/helpers/searchFilterLabels.js'

test('search filter labels do not inherit Object members', () => {
  const labels = getSearchFilterLabels(key => key)

  // A synced or imported search can carry these as filter values. The
  // history label must skip them, not print the inherited function.
  for (const map of Object.values(labels)) {
    assert.equal(map.constructor, undefined)
    assert.equal(map.toString, undefined)
    assert.equal(map.hasOwnProperty, undefined)
  }
  assert.equal(labels.prioritize.popularity, 'Search Filters.Prioritize.Popularity')
  assert.equal(labels.features.live, 'Search Filters.Features.Live')
})
