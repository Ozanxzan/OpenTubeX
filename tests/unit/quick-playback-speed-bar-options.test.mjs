import assert from 'node:assert/strict'
import test from 'node:test'

import {
  normalizeQuickPlaybackSpeedBarOptions,
  QUICK_PLAYBACK_SPEED_LIMIT,
} from '../../src/renderer/helpers/player/quickPlaybackSpeedBarOptions.js'

test('quick playback speed options keep their valid entries exactly', () => {
  const options = [
    { id: 'speed-a', speed: 0.5, name: '' },
    { id: 'speed-b', speed: 1.25, name: 'Lecture' },
    { id: 'speed-c', speed: 3, name: '  Fast  ' },
  ]
  assert.deepEqual(normalizeQuickPlaybackSpeedBarOptions(JSON.stringify(options)), options)
  // The list itself, not only its JSON text, as an import or sync can store it;
  // the player used to show only 1x for it while the editor showed defaults.
  assert.deepEqual(normalizeQuickPlaybackSpeedBarOptions(options), options)
  // A hand-edited file's text speed still names its speed
  assert.deepEqual(
    normalizeQuickPlaybackSpeedBarOptions('[{"id":"a","speed":"1.5","name":""}]'),
    [{ id: 'a', speed: 1.5, name: '' }]
  )
})

test('damaged quick playback speed options show as their usable entries', () => {
  for (const value of ['not json', '{}', '123', '', null, 123, true, {}]) {
    assert.deepEqual(normalizeQuickPlaybackSpeedBarOptions(value), [], String(value))
  }

  assert.deepEqual(
    normalizeQuickPlaybackSpeedBarOptions(JSON.stringify([
      { id: 'kept', speed: 2, name: 'Fast' },
      { id: 'junk-speed', speed: '2abc', name: '' },
      { id: 'hex-speed', speed: '0x10', name: '' },
      { id: 'list-speed', speed: [2], name: '' },
      { id: 'zero', speed: 0, name: '' },
      { id: 'negative', speed: -1, name: '' },
      { id: 'infinite', speed: 'Infinity', name: '' },
      null,
      'fast',
      { speed: 1.5, name: 42 },
      { id: 'kept', speed: 2.5, name: 'Duplicate id' },
    ])),
    [
      { id: 'kept', speed: 2, name: 'Fast' },
      { id: 'speed-1', speed: 1.5, name: '' },
      // A repeated id would make the editor edit the first row with it
      { id: 'speed-2', speed: 2.5, name: 'Duplicate id' },
    ]
  )
})

test('quick playback speed options stop at the editor limit', () => {
  // Each option becomes a button in the player and a row in the editor, so
  // an imported list far past what the editor keeps must not flood either.
  const many = Array.from({ length: 1000 }, (_, index) => ({ id: `s${index}`, speed: 1, name: '' }))
  const options = normalizeQuickPlaybackSpeedBarOptions(JSON.stringify(many))
  assert.equal(options.length, QUICK_PLAYBACK_SPEED_LIMIT)
  assert.equal(options.at(-1).id, `s${QUICK_PLAYBACK_SPEED_LIMIT - 1}`)
})
