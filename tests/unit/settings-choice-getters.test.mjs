import assert from 'node:assert/strict'
import test from 'node:test'

import { loadModule } from '../helpers/load-module.mjs'

const { getApiOrder } = await import('../../src/apiBackends.js')
const { getters } = (await loadModule('src/renderer/store/modules/settings.js', {
  getApiOrder: (backend, fallback) => getApiOrder(backend, fallback, true),
})).default

test('an imported region no picker offers shows as the default region', () => {
  const region = (value, values = ['DE', 'ID', 'US']) =>
    getters.getRegion({ region: value }, {}, {}, { getRegionValues: values })

  assert.equal(region('ID'), 'ID')
  // A lowercase code still names its region, as Trending already uppercased it
  assert.equal(region(' id '), 'ID')
  assert.equal(region('XX'), 'US')
  assert.equal(region(''), 'US')
  assert.equal(region(123), 'US')
  assert.equal(region(null), 'US')
  // Before the region names load, a well-formed code is kept as it is
  assert.equal(region('XX', []), 'XX')
})

test('imported choices no picker offers show as their fallback', () => {
  assert.equal(getters.getContentLanguage({ contentLanguage: 'app' }), 'app')
  assert.equal(getters.getContentLanguage({ contentLanguage: 'id' }), 'id')
  assert.equal(getters.getContentLanguage({ contentLanguage: 'xx' }), 'en')
  assert.equal(getters.getContentLanguage({ contentLanguage: 123 }), 'en')

  assert.equal(getters.getAvoidTranslationLanguages({ avoidTranslationLanguages: 'readable' }), 'readable')
  assert.equal(getters.getAvoidTranslationLanguages({ avoidTranslationLanguages: 'some' }), 'all')

  assert.equal(getters.getPreferredVideoCodec({ preferredVideoCodec: 'vp9' }), 'vp9')
  assert.equal(getters.getPreferredVideoCodec({ preferredVideoCodec: 'h265' }), 'auto')
  assert.equal(getters.getFallbackVideoCodec({ fallbackVideoCodec: 'av1' }), 'av1')
  assert.equal(getters.getFallbackVideoCodec({ fallbackVideoCodec: null }), 'auto')

  assert.equal(getters.getBuiltInStreams({ builtInStreams: 'sabr' }), 'sabr')
  assert.equal(getters.getBuiltInStreams({ builtInStreams: 'dash' }), 'auto')

  // A choice in another case still names that choice, as with the region
  assert.equal(getters.getContentLanguage({ contentLanguage: 'ID' }), 'id')
  assert.equal(getters.getContentLanguage({ contentLanguage: 'en-gb' }), 'en-GB')
  assert.equal(getters.getPreferredVideoCodec({ preferredVideoCodec: 'AV1' }), 'av1')
  assert.equal(getters.getBuiltInStreams({ builtInStreams: 'SABR' }), 'sabr')
})

test('imported qualities no picker offers show as their defaults', () => {
  assert.equal(getters.getDefaultQuality({ defaultQuality: '720' }), '720')
  assert.equal(getters.getDefaultQuality({ defaultQuality: 'auto' }), 'auto')
  assert.equal(getters.getDefaultQuality({ defaultQuality: 720 }), '720')
  assert.equal(getters.getDefaultQuality({ defaultQuality: 'abc' }), '1080')
  assert.equal(getters.getDefaultQuality({ defaultQuality: null }), '1080')

  assert.equal(getters.getMeteredNetworkQualityLimit({ meteredNetworkQualityLimit: '480' }), '480')
  assert.equal(getters.getMeteredNetworkQualityLimit({ meteredNetworkQualityLimit: '-480' }), 'none')
  assert.equal(getters.getRoamingQualityLimit({ roamingQualityLimit: 'none' }), 'none')
  assert.equal(getters.getRoamingQualityLimit({ roamingQualityLimit: {} }), 'none')
})

test('an imported max playback rate the slider does not offer shows as the default', () => {
  assert.equal(getters.getMaxVideoPlaybackRate({ maxVideoPlaybackRate: 4 }), 4)
  assert.equal(getters.getMaxVideoPlaybackRate({ maxVideoPlaybackRate: '10' }), 10)
  assert.equal(getters.getMaxVideoPlaybackRate({ maxVideoPlaybackRate: 'abc' }), 3)
  assert.equal(getters.getMaxVideoPlaybackRate({ maxVideoPlaybackRate: null }), 3)
  assert.equal(getters.getMaxVideoPlaybackRate({ maxVideoPlaybackRate: 100 }), 3)
  assert.equal(getters.getMaxVideoPlaybackRate({ maxVideoPlaybackRate: 1 }), 3)
})

test('an imported default playback rate outside the slider shows within it, never NaN', () => {
  const rate = value => getters.getDefaultPlayback({ defaultPlayback: value }, { getMaxVideoPlaybackRate: 3 })

  assert.equal(rate(1.5), 1.5)
  assert.equal(rate('1.5'), 1.5)
  assert.equal(rate(1.234), 1.23)
  assert.equal(rate('abc'), 1)
  assert.equal(rate(null), 1)
  assert.equal(rate(true), 1)
  assert.equal(rate({}), 1)
  assert.equal(rate(0), 0.1)
  assert.equal(rate(-2), 0.1)
  assert.equal(rate(100), 3)
})

test('an imported playback rate interval no picker offers shows as the default', () => {
  const interval = value => getters.getVideoPlaybackRateInterval({ videoPlaybackRateInterval: value })

  assert.equal(interval(0.5), 0.5)
  assert.equal(interval('0.1'), 0.1)
  assert.equal(interval(0.3), 0.25)
  assert.equal(interval('abc'), 0.25)
  assert.equal(interval(null), 0.25)
  assert.equal(interval(0), 0.25)
  assert.equal(interval(2), 0.25)
})

test('imported player numbers outside their sliders are clamped, broken ones use the default', () => {
  // getter, setting, a value the slider offers, below the slider, above it, a broken value and its default
  const cases = [
    ['getAmbientModeStrength', 'ambientModeStrength', 25, 0, 100, 50],
    ['getDefaultVolume', 'defaultVolume', 0.5, 0, 1, 1],
    ['getVideoVolumeInterval', 'videoVolumeInterval', 10, 1, 25, 5],
    ['getDefaultSkipInterval', 'defaultSkipInterval', 10, 1, 70, 5],
    ['getRewindOnResume', 'rewindOnResume', 10, 0, 30, 0],
    ['getRewindOnResumeMinimumPause', 'rewindOnResumeMinimumPause', 10, 0, 60, 0],
    ['getDefaultInterval', 'defaultInterval', 10, 0, 60, 5],
    ['getDefaultAutoplayInterruptionIntervalHours', 'defaultAutoplayInterruptionIntervalHours', 6, 1, 12, 3],
    ['getPlayingInterfaceHideDelay', 'playingInterfaceHideDelay', 5, 0.5, 10, 2.5],
    ['getPausedInterfaceHideDelay', 'pausedInterfaceHideDelay', 5, 0.5, 10, 2.5],
    ['getScreenshotQuality', 'screenshotQuality', 80, 0, 100, 95],
    ['getVoiceOverTranslationVolume', 'voiceOverTranslationVolume', 50, 0, 100, 100],
    ['getVoiceOverTranslationOriginalVolume', 'voiceOverTranslationOriginalVolume', 20, 0, 100, 10],
    ['getSponsorBlockSkippedToastDuration', 'sponsorBlockSkippedToastDuration', 10, 2, 15, 6],
  ]

  for (const [getter, setting, offered, low, high, fallback] of cases) {
    assert.equal(getters[getter]({ [setting]: offered }), offered, getter)
    assert.equal(getters[getter]({ [setting]: -100 }), low, getter)
    assert.equal(getters[getter]({ [setting]: 1000 }), high, getter)
    assert.equal(getters[getter]({ [setting]: 'abc' }), fallback, getter)
    assert.equal(getters[getter]({ [setting]: null }), fallback, getter)
    assert.equal(getters[getter]({ [setting]: '' }), fallback, getter)
  }

  // A numeric string still names its number, as with the quality choices
  assert.equal(getters.getDefaultSkipInterval({ defaultSkipInterval: '10' }), 10)
})

test('imported player choices no picker offers show as their defaults', () => {
  assert.equal(getters.getDefaultVideoFormat({ defaultVideoFormat: 'legacy' }), 'legacy')
  assert.equal(getters.getDefaultVideoFormat({ defaultVideoFormat: 'AUDIO' }), 'audio')
  assert.equal(getters.getDefaultVideoFormat({ defaultVideoFormat: 'h265' }), 'dash')
  assert.equal(getters.getDefaultVideoFormat({ defaultVideoFormat: null }), 'dash')

  assert.equal(getters.getDefaultViewingMode({ defaultViewingMode: 'theatre' }), 'theatre')
  assert.equal(getters.getDefaultViewingMode({ defaultViewingMode: 'external_player' }), 'external_player')
  assert.equal(getters.getDefaultViewingMode({ defaultViewingMode: 'bogus' }), 'default')
  assert.equal(getters.getDefaultViewingMode({ defaultViewingMode: 123 }), 'default')

  assert.equal(getters.getMobileLeftSwipeAction({ mobileLeftSwipeAction: 'volume' }), 'volume')
  assert.equal(getters.getMobileLeftSwipeAction({ mobileLeftSwipeAction: 'bogus' }), 'disabled')
  assert.equal(getters.getMobileRightSwipeAction({ mobileRightSwipeAction: 'speed' }), 'speed')
  assert.equal(getters.getMobileRightSwipeAction({ mobileRightSwipeAction: null }), 'disabled')

  assert.equal(getters.getPictureInPictureButtons({ pictureInPictureButtons: 'seek' }), 'seek')
  assert.equal(getters.getPictureInPictureButtons({ pictureInPictureButtons: 'previousnext' }), 'previousNext')
  assert.equal(getters.getPictureInPictureButtons({ pictureInPictureButtons: 'bogus' }), 'previousNext')

  assert.equal(getters.getFullscreenLandscapeRotation({ fullscreenLandscapeRotation: 'never' }), 'never')
  assert.equal(getters.getFullscreenLandscapeRotation({ fullscreenLandscapeRotation: 'bogus' }), 'always')

  assert.equal(getters.getScreenshotMode({ screenshotMode: 'clipboard' }), 'clipboard')
  assert.equal(getters.getScreenshotMode({ screenshotMode: 'default_folder' }), 'default_folder')
  assert.equal(getters.getScreenshotMode({ screenshotMode: 'bogus' }), 'prompt_folder')

  assert.equal(getters.getScreenshotFormat({ screenshotFormat: 'webp' }), 'webp')
  // The legacy spelling shows and acts as the picker's JPEG option
  assert.equal(getters.getScreenshotFormat({ screenshotFormat: 'jpg' }), 'jpeg')
  assert.equal(getters.getScreenshotFormat({ screenshotFormat: 'exe' }), 'png')
  assert.equal(getters.getScreenshotFormat({ screenshotFormat: 123 }), 'png')

  assert.deepEqual(
    getters.getAutoPictureInPictureTriggers({ autoPictureInPictureTriggers: ['tab', 'bogus', 'TAB', 'blur'] }),
    ['tab', 'blur']
  )
  assert.deepEqual(getters.getAutoPictureInPictureTriggers({ autoPictureInPictureTriggers: 'tab' }), [])
  assert.deepEqual(getters.getAutoPictureInPictureTriggers({ autoPictureInPictureTriggers: null }), [])

  assert.deepEqual(
    getters.getCastProtocols({ castProtocols: ['dlna', 'bogus', 'googlecast'] }),
    ['dlna', 'googleCast']
  )
  assert.deepEqual(getters.getCastProtocols({ castProtocols: {} }), [])
})

test('an imported avoid-translation choice no picker offers stays disabled', () => {
  const avoidTranslation = value => getters.getAvoidTranslation(
    { avoidTranslation: value, backendFallback: false },
    { getBackendPreference: 'local' }
  )

  assert.equal(avoidTranslation('watch_only'), 'watch_only')
  assert.equal(avoidTranslation('entire_app'), 'entire_app')
  assert.equal(avoidTranslation('sometimes'), 'disabled')
  assert.equal(avoidTranslation(true), 'disabled')
})
