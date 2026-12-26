import assert from 'node:assert/strict'
import test from 'node:test'

import { cleanPlatformFilterTags } from '../../src/renderer/composables/usePlatformFilters.js'

test('filter tags from the address keep only what the list takes', () => {
  assert.deepEqual(cleanPlatformFilterTags(' solo '), ['solo'])
  assert.deepEqual(cleanPlatformFilterTags([' English ', 'english', '', 'x'.repeat(26), 42, null]), ['English'])
  const many = Array.from({ length: 30 }, (_, index) => `tag-${index}`)
  assert.deepEqual(cleanPlatformFilterTags(many), many.slice(0, 20))
  assert.deepEqual(cleanPlatformFilterTags(undefined), [])
})
