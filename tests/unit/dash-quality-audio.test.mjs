import assert from 'node:assert/strict'
import test from 'node:test'

import { runPlayerComposables } from '../helpers/player-composables.mjs'

test('a quality change keeps an unlabeled audio language instead of the default audio', async () => {
  const variant = (id, language, height) => ({ id, language, label: null, width: height * 16 / 9, height, active: id === 'de-1080' })
  const variants = [
    variant('en-1080', 'en', 1080), variant('en-360', 'en', 360),
    variant('de-1080', 'de', 1080), variant('de-360', 'de', 360),
  ]
  let selected = null
  const { setDashQuality } = await runPlayerComposables(['useQualitySelection'], {
    props: { format: 'dash' },
    player: {
      getVariantTracks: () => variants,
      selectVariantTrack: track => { selected = track.id },
    },
    hasMultipleAudioTracks: { value: true },
    // The original audio, which playback starts with
    autoQualityVideoIds: new Set(),
    chooseAudioVariants: tracks => tracks.filter(track => track.language === 'en'),
  })

  setDashQuality(360, undefined, undefined, { language: 'de' })
  assert.equal(selected, 'de-360')
})

test('a variant with unusable dimensions is not chosen for a quality', async () => {
  const variant = (id, width, height) => ({ id, language: 'en', label: null, width, height, active: false })
  const variants = [
    variant('zero', 0, 0), variant('infinite', Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY),
    variant('real-360', 640, 360),
  ]
  let selected = null
  const { setDashQuality } = await runPlayerComposables(['useQualitySelection'], {
    props: { format: 'dash' },
    player: {
      getVariantTracks: () => variants,
      selectVariantTrack: track => { selected = track.id },
    },
    hasMultipleAudioTracks: { value: false },
    autoQualityVideoIds: new Set(),
  })

  // Below every real quality, the lowest real variant plays, not a corrupt
  // size that merely compares as below it; above, the highest real one does.
  setDashQuality(144)
  assert.equal(selected, 'real-360')
  setDashQuality(720)
  assert.equal(selected, 'real-360')
})

test('an unusable previous quality falls back to the preferred legacy quality', async () => {
  const legacyFormats = [
    { width: 640, height: 360, bitrate: 500_000, itag: 18 },
    { width: 256, height: 144, bitrate: 100_000, itag: 17 },
  ]
  const chosen = []
  const events = new EventTarget()
  events.addEventListener('setLegacyFormat', event => chosen.push(event.detail.format.itag))
  const { setLegacyQuality } = await runPlayerComposables(['useQualitySelection'], {
    props: { format: 'legacy', legacyFormats },
    events,
    preferredVideoQuality: { value: 720 },
  })

  // A corrupt active variant's size must not be remembered as the quality to
  // return to: 0 or NaN would pick the lowest legacy format instead.
  setLegacyQuality(null, 0)
  setLegacyQuality(null, Number.NaN)
  setLegacyQuality(null, 144)
  assert.deepEqual(chosen, [18, 18, 17])
})
