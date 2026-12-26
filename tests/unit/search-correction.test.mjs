import assert from 'node:assert/strict'
import test from 'node:test'

import { disableSearchSpellCorrection, parseSearchCorrection } from '../../src/renderer/helpers/search-correction.js'

const text = value => ({ toString: () => value })

test('parses an automatic search correction', () => {
  const results = [
    {
      type: 'ShowingResultsFor',
      corrected_query: text('minecraft speedrun'),
      original_query: text('minecarft speedrn'),
      original_query_endpoint: {}
    },
    { type: 'Video' }
  ]

  assert.deepEqual(parseSearchCorrection(results), {
    type: 'showingResultsFor',
    correctedQuery: 'minecraft speedrun',
    canSearchOriginal: true
  })
})

test('parses search suggestions without automatic correction', () => {
  assert.deepEqual(parseSearchCorrection([{ type: 'Video' }, { type: 'DidYouMean', corrected_query: text('how to tie a tie') }]), {
    type: 'didYouMean',
    correctedQuery: 'how to tie a tie',
    canSearchOriginal: false
  })
  assert.deepEqual(parseSearchCorrection([{ type: 'IncludingResultsFor', corrected_query: text('lofi'), original_query_endpoint: {} }]), {
    type: 'includingResultsFor',
    correctedQuery: 'lofi',
    canSearchOriginal: true
  })
})

test('marks corrections that YouTube offers no uncorrected search for', () => {
  // YouTube omits the "Search only for" link for hashtag searches.
  assert.deepEqual(parseSearchCorrection([{ type: 'IncludingResultsFor', corrected_query: text('cooking') }]), {
    type: 'includingResultsFor',
    correctedQuery: 'cooking',
    canSearchOriginal: false
  })
})

test('ignores searches without a usable correction', () => {
  assert.equal(parseSearchCorrection(undefined), null)
  assert.equal(parseSearchCorrection([{ type: 'Video' }]), null)
  assert.equal(parseSearchCorrection([{ type: 'DidYouMean', corrected_query: text(' ') }]), null)
})

test('drops corrections longer than a searchable query instead of truncating them', () => {
  const atLimit = 'a'.repeat(100)
  assert.deepEqual(parseSearchCorrection([{ type: 'DidYouMean', corrected_query: text(atLimit) }]), {
    type: 'didYouMean',
    correctedQuery: atLimit,
    canSearchOriginal: false
  })
  assert.equal(parseSearchCorrection([{ type: 'DidYouMean', corrected_query: text('a'.repeat(101)) }]), null)
  // Showing/including corrections are display-only beside the link back to
  // the original query, which an overlong correction must not take away.
  assert.deepEqual(parseSearchCorrection([{ type: 'ShowingResultsFor', corrected_query: text('word '.repeat(100_000)), original_query_endpoint: {} }]), {
    type: 'showingResultsFor',
    correctedQuery: `${'word '.repeat(19)}word…`,
    canSearchOriginal: true
  })
  assert.equal(parseSearchCorrection([{ type: 'IncludingResultsFor', corrected_query: text(`${'a'.repeat(99)}\uD83D\uDE00b`) }]).correctedQuery, `${'a'.repeat(99)}…`)
})

test('normalizes a correction to one line of plain text', () => {
  assert.deepEqual(parseSearchCorrection([{ type: 'DidYouMean', corrected_query: text('  minecraft\n\t speedrun\u202e  ') }]), {
    type: 'didYouMean',
    correctedQuery: 'minecraft speedrun',
    canSearchOriginal: false
  })
  assert.equal(parseSearchCorrection([{ type: 'DidYouMean', corrected_query: text('\u0000\u0085\u009f\u202e') }]), null)
})

test('turns off spelling correction without dropping the encoded filters', () => {
  // YouTube.js' params for the default filters, and YouTube's "Search instead for" params.
  assert.equal(disableSearchSpellCorrection('EgA%3D'), 'EgBCAggB')
  assert.equal(disableSearchSpellCorrection(''), 'QgIIAQ%3D%3D')
  // Popularity, this year, videos, HD
  assert.equal(disableSearchSpellCorrection('CAMSBggFEAEgAQ%3D%3D'), 'CAMSBggFEAEgAUICCAE%3D')
})

test('ignores correction nodes in another shape and keeps malformed params', () => {
  assert.equal(parseSearchCorrection('DidYouMean'), null)
  assert.equal(parseSearchCorrection([null, { type: 'DidYouMean', corrected_query: { toString: () => 42 } }]), null)
  assert.equal(parseSearchCorrection([{ type: 'constructor', corrected_query: text('x') }]), null)
  assert.equal(disableSearchSpellCorrection('%'), '%')
  const longParams = Buffer.alloc(200_000, 1).toString('base64')
  assert.ok(disableSearchSpellCorrection(longParams).length > longParams.length)
})
