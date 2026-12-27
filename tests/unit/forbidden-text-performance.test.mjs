import assert from 'node:assert/strict'
import test from 'node:test'

import { loadModule } from '../helpers/load-module.mjs'

const { isVideoHiddenByPreferences } = await loadModule(
  'src/renderer/helpers/subscriptionFilters.js',
  { isOnAiSlopList: () => false },
  { shallow: true }
)

test('forbidden text is matched without rescanning the whole list per video', () => {
  // A long forbidden list (imported or synced) times a long feed used to
  // cost one substring scan of the title and author per phrase per video.
  const phrases = Array.from({ length: 50 }, (_, index) => `forbidden phrase ${index}`)
  let elementReads = 0
  const forbiddenTitles = new Proxy(phrases, {
    get(target, property, receiver) {
      if (typeof property === 'string' && /^\d+$/.test(property)) elementReads += 1
      return Reflect.get(target, property, receiver)
    }
  })

  for (let index = 0; index < 100; index++) {
    assert.equal(isVideoHiddenByPreferences(
      { title: `Some Video Title ${index}`, author: `Channel ${index}` },
      { forbiddenTitles }
    ), false)
  }
  // Building the matcher reads each phrase once; later videos reuse it.
  assert.ok(elementReads <= phrases.length, `read ${elementReads} phrases for 100 videos`)

  assert.equal(isVideoHiddenByPreferences(
    { title: 'Has Forbidden Phrase 7 inside', author: 'Channel' },
    { forbiddenTitles }
  ), true)
})

test('forbidden phrases match literally, not as patterns', () => {
  const forbiddenTitles = ['c++', 'a.b', '(live)', '100%']
  const hidden = (title, author = 'Channel') =>
    isVideoHiddenByPreferences({ title, author }, { forbiddenTitles })

  assert.equal(hidden('Learn C++ today'), true)
  assert.equal(hidden('Learn C today'), false)
  assert.equal(hidden('a.b'), true)
  assert.equal(hidden('acb'), false)
  assert.equal(hidden('Stream (live) now'), true)
  assert.equal(hidden('Stream live now'), false)
  assert.equal(hidden('100% real'), true)
  assert.equal(hidden('Plain title', 'C++ Channel'), true)
  assert.equal(isVideoHiddenByPreferences(
    { title: 'Plain title', author: 'C++ Channel' },
    { forbiddenTitles, hideChannelsBasedOnText: false }
  ), false)
  assert.equal(isVideoHiddenByPreferences({ author: 'Channel' }, { forbiddenTitles }), false)
  assert.equal(isVideoHiddenByPreferences({ title: 'C++' }, { forbiddenTitles: [] }), false)
})
