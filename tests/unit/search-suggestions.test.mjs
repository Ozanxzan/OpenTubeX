import assert from 'node:assert/strict'
import test from 'node:test'

import { normalizeSearchSuggestions } from '../../src/renderer/helpers/api/search-suggestions.js'

test('legitimate suggestions pass through unchanged', () => {
  const suggestions = ['lofi', 'lofi beats', 'lofi hip hop radio', 'x'.repeat(100)]
  assert.deepEqual(normalizeSearchSuggestions(suggestions), suggestions)
  assert.deepEqual(normalizeSearchSuggestions([]), [])
})

test('a giant duplicate list is not swept past the display limit', () => {
  let examinedPastLimit = 0
  const giant = new Proxy(Array(1_000_000).fill('lofi'), {
    get(target, property, receiver) {
      if (typeof property === 'string' && /^\d+$/.test(property) && Number(property) >= 14) {
        examinedPastLimit++
      }
      return Reflect.get(target, property, receiver)
    }
  })

  assert.deepEqual(normalizeSearchSuggestions(giant), ['lofi'])
  assert.equal(examinedPastLimit, 0)
})

test('count, length, type, blanks and duplicates are bounded', () => {
  const many = Array.from({ length: 20 }, (_, i) => `suggestion ${i}`)
  assert.deepEqual(normalizeSearchSuggestions(many), many.slice(0, 14))

  assert.deepEqual(
    normalizeSearchSuggestions(['ok', 'x'.repeat(101), 42, null, '', '   ', 'ok', 'also ok']),
    ['ok', 'also ok']
  )
  assert.deepEqual(normalizeSearchSuggestions('lofi'), [])
  assert.deepEqual(normalizeSearchSuggestions(undefined), [])
})
