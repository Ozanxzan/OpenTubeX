import assert from 'node:assert/strict'
import test from 'node:test'

import { loadModule } from '../helpers/load-module.mjs'

const { getApiOrder } = await import('../../src/apiBackends.js')
const settingsModule = await loadModule('src/renderer/store/modules/settings.js', {
  getApiOrder: (backend, fallback) => getApiOrder(backend, fallback, true),
})
const { getters, mutations } = settingsModule.default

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
    // These sliders format their value with `toFixed`, so a broken imported
    // value must still read as a number instead of crashing Settings
    ['getSegmentPrefetchLimit', 'segmentPrefetchLimit', 4, 1, 10, 1],
    ['getBufferAhead', 'bufferAhead', 240, 10, 600, 180],
    ['getBufferBehind', 'bufferBehind', 120, 10, 600, 300],
    ['getBufferBeforePlaying', 'bufferBeforePlaying', 3, 0, 10, 0],
    ['getYtDlpPreloadCount', 'ytDlpPreloadCount', 5, 0, 10, 0],
    ['getRssPreloadCount', 'rssPreloadCount', 5, 0, 10, 0],
    ['getYtDlpPreloadConcurrency', 'ytDlpPreloadConcurrency', 8, 1, 32, 2],
    ['getWatchedPercentageThreshold', 'watchedPercentageThreshold', 75, 0, 100, 90],
  ]

  for (const [getter, setting, offered, low, high, fallback] of cases) {
    assert.equal(getters[getter]({ [setting]: offered }), offered, getter)
    assert.equal(getters[getter]({ [setting]: -100 }), low, getter)
    assert.equal(getters[getter]({ [setting]: 1000 }), high, getter)
    assert.equal(getters[getter]({ [setting]: 'abc' }), fallback, getter)
    assert.equal(getters[getter]({ [setting]: null }), fallback, getter)
    assert.equal(getters[getter]({ [setting]: '' }), fallback, getter)
    assert.equal(getters[getter]({ [setting]: {} }), fallback, getter)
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

test('imported appearance and general numbers outside their sliders are clamped, broken ones use the default', () => {
  // getter, setting, a value the slider offers, below the slider, above it, a broken value and its default
  const cases = [
    ['getUiScale', 'uiScale', 125, 50, 300, 100],
    ['getUiRoundness', 'uiRoundness', 50, 0, 200, 100],
    ['getAnimationSpeed', 'animationSpeed', 50, 25, 200, 100],
    ['getFontSize', 'fontSize', 125, 75, 150, 100],
    ['getThumbnailSize', 'thumbnailSize', 120, 60, 180, 100],
    ['getPlaylistThumbnailSize', 'playlistThumbnailSize', 120, 60, 180, 100],
    ['getVisibleSearchSuggestions', 'visibleSearchSuggestions', 20, 5, 50, 10],
    ['getVerticalTabBarWidth', 'verticalTabBarWidth', 300, 150, 400, 220],
  ]

  for (const [getter, setting, offered, low, high, fallback] of cases) {
    assert.equal(getters[getter]({ [setting]: offered }), offered, getter)
    assert.equal(getters[getter]({ [setting]: -100 }), low, getter)
    assert.equal(getters[getter]({ [setting]: 10000 }), high, getter)
    assert.equal(getters[getter]({ [setting]: 'abc' }), fallback, getter)
    assert.equal(getters[getter]({ [setting]: null }), fallback, getter)
    assert.equal(getters[getter]({ [setting]: '' }), fallback, getter)
    assert.equal(getters[getter]({ [setting]: NaN }), fallback, getter)
  }

  // A numeric string still names its number, as with the player settings
  assert.equal(getters.getFontSize({ fontSize: '125' }), 125)
})

test('imported appearance and general numbers with a normalizer show the value that acts', () => {
  assert.equal(getters.getScrollbarThumbWidth({ scrollbarThumbWidth: 10 }), 10)
  assert.equal(getters.getScrollbarThumbWidth({ scrollbarThumbWidth: 100 }), 20)
  assert.equal(getters.getScrollbarThumbWidth({ scrollbarThumbWidth: 'abc' }), 6)
  assert.equal(getters.getScrollSpeed({ scrollSpeed: 150 }), 150)
  assert.equal(getters.getScrollSpeed({ scrollSpeed: 0 }), 100)
  assert.equal(getters.getScrollSpeed({ scrollSpeed: null }), 100)
  assert.equal(getters.getVerticalTabHeight({ verticalTabHeight: 40 }), 40)
  assert.equal(getters.getVerticalTabHeight({ verticalTabHeight: 1000 }), 56)
  assert.equal(getters.getVerticalTabHeight({ verticalTabHeight: 'abc' }), 30)
  // 0 sizes tabs to their titles and stays 0
  assert.equal(getters.getFixedTabWidth({ fixedTabWidth: 0 }), 0)
  assert.equal(getters.getFixedTabWidth({ fixedTabWidth: 200 }), 200)
  assert.equal(getters.getFixedTabWidth({ fixedTabWidth: 'abc' }), 0)
  assert.equal(getters.getVimNavigationScrollStep({ vimNavigationScrollStep: 100 }), 100)
  assert.equal(getters.getVimNavigationScrollStep({ vimNavigationScrollStep: 10000 }), 600)
  assert.equal(getters.getVimNavigationScrollStep({ vimNavigationScrollStep: null }), 60)
})

test('imported appearance and general fixed numbers no picker offers show as their defaults', () => {
  assert.equal(getters.getGridColumns({ gridColumns: 5 }), 5)
  assert.equal(getters.getGridColumns({ gridColumns: '5' }), 5)
  // One column is the full width view type, not a column count
  assert.equal(getters.getGridColumns({ gridColumns: 1 }), 0)
  assert.equal(getters.getGridColumns({ gridColumns: 100 }), 0)
  assert.equal(getters.getPlaylistGridColumns({ playlistGridColumns: 3 }), 3)
  assert.equal(getters.getPlaylistGridColumns({ playlistGridColumns: null }), 0)
  assert.equal(getters.getTitleLineLimit({ titleLineLimit: 3 }), 3)
  assert.equal(getters.getTitleLineLimit({ titleLineLimit: 0 }), 0)
  assert.equal(getters.getTitleLineLimit({ titleLineLimit: 100 }), 2)
  assert.equal(getters.getAutoUnloadMemoryThreshold({ autoUnloadMemoryThreshold: 70 }), 70)
  assert.equal(getters.getAutoUnloadMemoryThreshold({ autoUnloadMemoryThreshold: 55 }), 50)
  assert.equal(getters.getAutoUnloadTabPercentage({ autoUnloadTabPercentage: 25 }), 25)
  assert.equal(getters.getAutoUnloadTabPercentage({ autoUnloadTabPercentage: 'abc' }), 50)
  assert.equal(getters.getInactiveChannelNotificationDays({ inactiveChannelNotificationDays: 90 }), 90)
  assert.equal(getters.getInactiveChannelNotificationDays({ inactiveChannelNotificationDays: '365' }), 365)
  assert.equal(getters.getInactiveChannelNotificationDays({ inactiveChannelNotificationDays: 45 }), 0)
})

test('imported appearance choices no picker offers show as their defaults', () => {
  assert.equal(getters.getCapacitorLayoutMode({ capacitorLayoutMode: 'tablet' }), 'tablet')
  assert.equal(getters.getCapacitorLayoutMode({ capacitorLayoutMode: 'bogus' }), 'auto')
  assert.equal(getters.getUiDensity({ uiDensity: 'compact' }), 'compact')
  assert.equal(getters.getUiDensity({ uiDensity: 'COMPACT' }), 'compact')
  assert.equal(getters.getUiDensity({ uiDensity: '__proto__' }), 'default')
  assert.equal(getters.getModalBackdrop({ modalBackdrop: 'dim' }), 'dim')
  assert.equal(getters.getModalBackdrop({ modalBackdrop: 'bogus' }), 'blur')
  assert.equal(getters.getLinkUnderline({ linkUnderline: 'always' }), 'always')
  assert.equal(getters.getLinkUnderline({ linkUnderline: null }), 'hover')
  assert.equal(getters.getReducedMotion({ reducedMotion: 'on' }), 'on')
  assert.equal(getters.getReducedMotion({ reducedMotion: 'bogus' }), 'system')
  assert.equal(getters.getIconPack({ iconPack: 'remix' }), 'remix')
  assert.equal(getters.getIconPack({ iconPack: 'bogus' }), 'material')
  assert.equal(getters.getMainColor({ mainColor: 'Blue' }), 'Blue')
  assert.equal(getters.getMainColor({ mainColor: 'blue' }), 'Blue')
  assert.equal(getters.getMainColor({ mainColor: 'bogus' }), 'Red')
  assert.equal(getters.getSecColor({ secColor: 'bogus' }), 'Blue')
  assert.equal(getters.getListType({ listType: 'fullWidth' }), 'fullWidth')
  assert.equal(getters.getListType({ listType: 'FULLWIDTH' }), 'fullWidth')
  assert.equal(getters.getListType({ listType: 'bogus' }), 'grid')
  assert.equal(getters.getPlaylistViewType({ playlistViewType: 'list' }), 'list')
  assert.equal(getters.getPlaylistViewType({ playlistViewType: 123 }), 'grid')
  // An empty page view type follows the global one, a broken one too
  assert.equal(getters.getHomeListType({ homeListType: 'list' }), 'list')
  assert.equal(getters.getHomeListType({ homeListType: '' }), '')
  assert.equal(getters.getSearchListType({ searchListType: 'bogus' }), '')
  assert.equal(getters.getThumbnailPreviewMode({ thumbnailPreviewMode: 'off' }), 'off')
  assert.equal(getters.getThumbnailPreviewMode({ thumbnailPreviewMode: 'bogus' }), 'animated')
  assert.equal(getters.getThumbnailDataSaverMode({ thumbnailDataSaverMode: 'always' }), 'always')
  assert.equal(getters.getThumbnailDataSaverMode({ thumbnailDataSaverMode: 'bogus' }), 'off')
  assert.equal(getters.getThumbnailPreference({ thumbnailPreference: 'hidden' }), 'hidden')
  assert.equal(getters.getThumbnailPreference({ thumbnailPreference: 'bogus' }), '')
  assert.equal(getters.getExtraThumbnailAction({ extraThumbnailAction: 'download' }), 'download')
  assert.equal(getters.getExtraThumbnailAction({ extraThumbnailAction: 'bogus' }), '')
  assert.equal(getters.getThumbnailLeftSwipeAction({ thumbnailLeftSwipeAction: 'share' }), 'share')
  assert.equal(getters.getThumbnailLeftSwipeAction({ thumbnailLeftSwipeAction: 'bogus' }), 'disabled')
  assert.equal(getters.getThumbnailRightSwipeAction({ thumbnailRightSwipeAction: 'addToQueue' }), 'addToQueue')
  assert.equal(getters.getThumbnailRightSwipeAction({ thumbnailRightSwipeAction: null }), 'disabled')
  assert.equal(getters.getNavigationBarLabels({ navigationBarLabels: 'none' }), 'none')
  assert.equal(getters.getNavigationBarLabels({ navigationBarLabels: 'bogus' }), 'all')
  assert.equal(getters.getPhoneHistoryButtons({ phoneHistoryButtons: 'both' }), 'both')
  assert.equal(getters.getPhoneHistoryButtons({ phoneHistoryButtons: 'bogus' }), 'none')
})

test('imported general choices no picker offers show as their defaults', () => {
  assert.equal(getters.getStartupBehavior({ startupBehavior: 'emptySession' }), 'emptySession')
  assert.equal(getters.getStartupBehavior({ startupBehavior: 'bogus' }), 'loadLastActiveTab')
  assert.equal(getters.getDefaultCommentOrder({ defaultCommentOrder: 'newest' }), 'newest')
  assert.equal(getters.getDefaultCommentOrder({ defaultCommentOrder: 'bogus' }), 'video')
  assert.equal(getters.getNewTabPosition({ newTabPosition: 'end' }), 'end')
  assert.equal(getters.getNewTabPosition({ newTabPosition: null }), 'afterCurrentInOrder')
  assert.equal(getters.getTabCloseFocus({ tabCloseFocus: 'nextTab' }), 'nextTab')
  assert.equal(getters.getTabCloseFocus({ tabCloseFocus: 'bogus' }), 'lastActiveTab')
  assert.equal(getters.getTabBarPosition({ tabBarPosition: 'left' }), 'left')
  assert.equal(getters.getTabBarPosition({ tabBarPosition: 'bogus' }), 'top')
  assert.equal(getters.getTabLoadingIndicator({ tabLoadingIndicator: 'dot' }), 'dot')
  assert.equal(getters.getTabLoadingIndicator({ tabLoadingIndicator: 'bogus' }), 'bar')
  assert.equal(getters.getNotificationMode({ notificationMode: 'off' }), 'off')
  assert.equal(getters.getNotificationMode({ notificationMode: 'bogus' }), 'both')
  assert.equal(getters.getToastPosition({ toastPosition: 'top-left' }), 'top-left')
  assert.equal(getters.getToastPosition({ toastPosition: 'bogus' }), 'bottom-center')
  assert.equal(getters.getDateFormat({ dateFormat: 'YYYY-MM-DD' }), 'YYYY-MM-DD')
  assert.equal(getters.getDateFormat({ dateFormat: 'yyyy-mm-dd' }), 'YYYY-MM-DD')
  assert.equal(getters.getDateFormat({ dateFormat: 'bogus' }), 'locale')
  assert.equal(getters.getTimeFormat({ timeFormat: '24-hour' }), '24-hour')
  assert.equal(getters.getTimeFormat({ timeFormat: 'bogus' }), 'locale')
  assert.equal(getters.getTranslationModelDownloads({ translationModelDownloads: 'ask' }), 'ask')
  assert.equal(getters.getTranslationModelDownloads({ translationModelDownloads: 'bogus' }), 'manual')
})

test('imported focus choices no picker offers show as their defaults', () => {
  assert.equal(getters.getGrayscaleMode({ grayscaleMode: 'bedtime' }), 'bedtime')
  assert.equal(getters.getGrayscaleMode({ grayscaleMode: 'bogus' }), 'off')
  assert.equal(getters.getGrayscaleScope({ grayscaleScope: 'notDownloaded' }), 'notDownloaded')
  assert.equal(getters.getGrayscaleScope({ grayscaleScope: null }), 'app')
  assert.equal(getters.getDailyWatchTimeLimitDevices({ dailyWatchTimeLimitDevices: 'local' }), 'local')
  assert.equal(getters.getDailyWatchTimeLimitDevices({ dailyWatchTimeLimitDevices: 'bogus' }), 'all')
  assert.equal(getters.getDailyLimitAction({ dailyLimitAction: 'fit' }), 'fit')
  assert.equal(getters.getDailyLimitAction({ dailyLimitAction: 'bogus' }), 'pause')
  assert.equal(getters.getBreakReminderAction({ breakReminderAction: 'remind' }), 'remind')
  assert.equal(getters.getBreakReminderAction({ breakReminderAction: 123 }), 'pause')
  assert.equal(getters.getBedtimeStart({ bedtimeStart: '23:30' }), '23:30')
  assert.equal(getters.getBedtimeStart({ bedtimeStart: '25:00' }), '22:00')
  assert.equal(getters.getBedtimeEnd({ bedtimeEnd: '07:00' }), '07:00')
  assert.equal(getters.getBedtimeEnd({ bedtimeEnd: 'bogus' }), '06:00')
  assert.equal(getters.getAiVideoSummaryMode({ aiVideoSummaryMode: 'expanded' }), 'expanded')
  assert.equal(getters.getAiVideoSummaryMode({ aiVideoSummaryMode: 'bogus' }), 'hide')
  assert.equal(getters.getVideoDescriptionMode({ videoDescriptionMode: 'hide' }), 'hide')
  assert.equal(getters.getVideoDescriptionMode({ videoDescriptionMode: null }), 'collapsed')
  assert.equal(getters.getBlockedItemsMode({ blockedItemsMode: 'blur' }), 'blur')
  assert.equal(getters.getBlockedItemsMode({ blockedItemsMode: 'bogus' }), 'hide')
  // The block list readers follow the same normalized mode
  assert.equal(getters.getBlockListsActive({ blockedItemsMode: 'bogus' }, { getBlockedItemsMode: 'hide' }), true)
  assert.equal(getters.getBlockListsActive({ blockedItemsMode: 'show' }, { getBlockedItemsMode: 'show' }), false)
  assert.equal(getters.getBlurBlockedItemsActive({ blockedItemsMode: 'BLUR' }, { getBlockedItemsMode: 'blur' }), true)
  assert.deepEqual(
    getters.getVideoCardAiSummaries({ videoCardAiSummaries: ['hover', 'bogus', 'MENU'] }),
    ['hover', 'menu']
  )
  assert.deepEqual(getters.getVideoCardAiSummaries({ videoCardAiSummaries: 'hover' }), [])
  assert.deepEqual(getters.getVideoCardAiSummaries({ videoCardAiSummaries: null }), [])
})

test('imported focus numbers no picker offers show as their defaults', () => {
  assert.equal(getters.getDailyWatchTimeLimit({ dailyWatchTimeLimit: 60 }), 60)
  assert.equal(getters.getDailyWatchTimeLimit({ dailyWatchTimeLimit: '60' }), 60)
  assert.equal(getters.getDailyWatchTimeLimit({ dailyWatchTimeLimit: 99999 }), 0)
  assert.equal(getters.getDailyWatchTimeLimit({ dailyWatchTimeLimit: 'abc' }), 0)
  assert.equal(getters.getDailyShortsLimit({ dailyShortsLimit: 15 }), 15)
  assert.equal(getters.getDailyShortsLimit({ dailyShortsLimit: -5 }), 0)
  assert.equal(getters.getBreakReminderInterval({ breakReminderInterval: 45 }), 45)
  assert.equal(getters.getBreakReminderInterval({ breakReminderInterval: 1 }), 0)
  assert.equal(getters.getSearchMinimumViews({ searchMinimumViews: 1000 }), 1000)
  assert.equal(getters.getSearchMinimumViews({ searchMinimumViews: '1000' }), 1000)
  assert.equal(getters.getSearchMinimumViews({ searchMinimumViews: 999999999 }), 0)
  assert.equal(getters.getSearchMinimumViews({ searchMinimumViews: null }), 0)
})

test('imported subscription numbers and choices no picker offers show as their defaults', () => {
  assert.equal(getters.getOnlyShowLatestFromChannelNumber({ onlyShowLatestFromChannelNumber: 5 }), 5)
  assert.equal(getters.getOnlyShowLatestFromChannelNumber({ onlyShowLatestFromChannelNumber: 0 }), 1)
  assert.equal(getters.getOnlyShowLatestFromChannelNumber({ onlyShowLatestFromChannelNumber: 10000 }), 30)
  assert.equal(getters.getOnlyShowLatestFromChannelNumber({ onlyShowLatestFromChannelNumber: 'abc' }), 1)

  for (const getter of [
    'getSubscriptionFeedAutoRefreshInterval',
    'getSubscriptionShortsAutoRefreshInterval',
    'getSubscriptionLiveAutoRefreshInterval',
    'getSubscriptionPostsAutoRefreshInterval',
    'getRssFeedsAutoRefreshInterval',
    'getPlatformFeedAutoRefreshInterval',
  ]) {
    const setting = getter[3].toLowerCase() + getter.slice(4)
    assert.equal(getters[getter]({ [setting]: '3600000' }), '3600000', getter)
    assert.equal(getters[getter]({ [setting]: 3600000 }), '3600000', getter)
    // A tiny imported interval would refresh in a loop instead of on the picker's schedule
    assert.equal(getters[getter]({ [setting]: '1000' }), '0', getter)
    assert.equal(getters[getter]({ [setting]: 'abc' }), '0', getter)
    assert.equal(getters[getter]({ [setting]: null }), '0', getter)
  }

  assert.equal(getters.getRemovedVideoRetentionDays({ removedVideoRetentionDays: 365 }), 365)
  assert.equal(getters.getRemovedVideoRetentionDays({ removedVideoRetentionDays: 0 }), 0)
  assert.equal(getters.getRemovedVideoRetentionDays({ removedVideoRetentionDays: 1 }), 90)
  // Above the default, rounding up keeps normalizing from deleting sooner
  // than the saved value asked; past the largest choice is forever
  assert.equal(getters.getRemovedVideoRetentionDays({ removedVideoRetentionDays: 180 }), 365)
  assert.equal(getters.getRemovedVideoRetentionDays({ removedVideoRetentionDays: 730 }), 0)
  assert.equal(getters.getRemovedVideoCheckIntervalHours({ removedVideoCheckIntervalHours: 6 }), 6)
  assert.equal(getters.getRemovedVideoCheckIntervalHours({ removedVideoCheckIntervalHours: 0 }), 0)
  assert.equal(getters.getRemovedVideoCheckIntervalHours({ removedVideoCheckIntervalHours: 0.001 }), 24)
  assert.equal(getters.getRemovedVideoCheckIntervalHours({ removedVideoCheckIntervalHours: 720 }), 168)

  assert.deepEqual(
    getters.getSubscriptionFeedsRefreshedTogether({ subscriptionFeedsRefreshedTogether: ['videos', 'bogus', 'FEEDS'] }),
    ['videos', 'feeds']
  )
  assert.deepEqual(getters.getSubscriptionFeedsRefreshedTogether({ subscriptionFeedsRefreshedTogether: 'videos' }), [])
  assert.deepEqual(getters.getSubscriptionFeedsRefreshedTogether({ subscriptionFeedsRefreshedTogether: null }), [])
  assert.deepEqual(
    getters.getNewSubscriptionFeedExcludedTypes({ newSubscriptionFeedExcludedTypes: ['shorts', 'bogus'] }),
    ['shorts']
  )
  assert.deepEqual(getters.getNewSubscriptionFeedExcludedTypes({ newSubscriptionFeedExcludedTypes: {} }), [])
})

test('imported data numbers no picker offers show as their defaults', () => {
  assert.equal(getters.getScheduledBackupInterval({ scheduledBackupInterval: 30 }), 30)
  assert.equal(getters.getScheduledBackupInterval({ scheduledBackupInterval: 2 }), 7)
  assert.equal(getters.getScheduledBackupInterval({ scheduledBackupInterval: 'abc' }), 7)
  // A longer saved interval does not rotate backups out sooner at the default
  assert.equal(getters.getScheduledBackupInterval({ scheduledBackupInterval: 365 }), 30)
  assert.equal(getters.getScheduledBackupKeepCount({ scheduledBackupKeepCount: 10 }), 10)
  // A count the main process already keeps stays, so fewer backups are not deleted
  assert.equal(getters.getScheduledBackupKeepCount({ scheduledBackupKeepCount: 50 }), 50)
  assert.equal(getters.getScheduledBackupKeepCount({ scheduledBackupKeepCount: 1000 }), 100)
  assert.equal(getters.getScheduledBackupKeepCount({ scheduledBackupKeepCount: 99.5 }), 100)
  assert.equal(getters.getScheduledBackupKeepCount({ scheduledBackupKeepCount: 0 }), 5)
  assert.equal(getters.getScheduledBackupKeepCount({ scheduledBackupKeepCount: 1.5 }), 5)
  assert.equal(getters.getYtDlpPlaybackCacheMaxEntrySize({ ytDlpPlaybackCacheMaxEntrySize: 16 }), 16)
  assert.equal(getters.getYtDlpPlaybackCacheMaxEntrySize({ ytDlpPlaybackCacheMaxEntrySize: 1000 }), 5)
  assert.equal(getters.getYtDlpPlaybackCacheMaxEntrySize({ ytDlpPlaybackCacheMaxEntrySize: 'abc' }), 5)
})

test('imported advanced choices no picker offers show as their defaults', () => {
  assert.equal(getters.getVideoPlaybackEngine({ videoPlaybackEngine: 'yt-dlp' }), 'yt-dlp')
  assert.equal(getters.getVideoPlaybackEngine({ videoPlaybackEngine: 'YT-DLP' }), 'yt-dlp')
  assert.equal(getters.getVideoPlaybackEngine({ videoPlaybackEngine: 'bogus' }), 'built-in')
  assert.equal(getters.getVideoPlaybackEngine({ videoPlaybackEngine: null }), 'built-in')

  assert.equal(getters.getYtDlpSource({ ytDlpSource: 'managed' }), 'managed')
  // Another case still names the choice, and the main process reads the
  // saved value through the same normalizeSettingChoice, so what the picker
  // shows is what runs
  assert.equal(getters.getYtDlpSource({ ytDlpSource: 'MANAGED' }), 'managed')
  assert.equal(getters.getYtDlpSource({ ytDlpSource: 'bogus' }), 'system')
  assert.equal(getters.getYtDlpFfmpegSource({ ytDlpFfmpegSource: 'managed' }), 'managed')
  assert.equal(getters.getYtDlpFfmpegSource({ ytDlpFfmpegSource: ' managed ' }), 'managed')
  assert.equal(getters.getYtDlpFfmpegSource({ ytDlpFfmpegSource: 123 }), 'system')

  assert.equal(getters.getYtDlpChannel({ ytDlpChannel: 'nightly' }), 'nightly')
  assert.equal(getters.getYtDlpChannel({ ytDlpChannel: 'Nightly' }), 'nightly')
  assert.equal(getters.getYtDlpChannel({ ytDlpChannel: 'master' }), 'master')
  assert.equal(getters.getYtDlpChannel({ ytDlpChannel: 'bogus' }), 'stable')
  assert.equal(getters.getYtDlpChannel({ ytDlpChannel: null }), 'stable')

  // A broken cookie source is not `none`, so it showed the browser-cookie
  // and cookie-uses rows while no cookies were used
  assert.equal(getters.getYtDlpPlaybackAuthMode({ ytDlpPlaybackAuthMode: 'file' }), 'file')
  assert.equal(getters.getYtDlpPlaybackAuthMode({ ytDlpPlaybackAuthMode: 'FILE' }), 'file')
  assert.equal(getters.getYtDlpPlaybackAuthMode({ ytDlpPlaybackAuthMode: 'browser' }), 'browser')
  assert.equal(getters.getYtDlpPlaybackAuthMode({ ytDlpPlaybackAuthMode: 'bogus' }), 'none')
  assert.equal(getters.getYtDlpPlaybackAuthMode({ ytDlpPlaybackAuthMode: {} }), 'none')

  assert.equal(getters.getExternalSoftwareUpdateMode({ externalSoftwareUpdateMode: 'manual' }), 'manual')
  assert.equal(getters.getExternalSoftwareUpdateMode({ externalSoftwareUpdateMode: 'automatic' }), 'automatic')
  // The default update mode is automatic on Electron and ask elsewhere
  assert.equal(
    getters.getExternalSoftwareUpdateMode({ externalSoftwareUpdateMode: 'bogus' }),
    process.env.IS_ELECTRON ? 'automatic' : 'ask'
  )
  assert.equal(
    getters.getExternalSoftwareUpdateMode({ externalSoftwareUpdateMode: null }),
    process.env.IS_ELECTRON ? 'automatic' : 'ask'
  )

  // A broken external player was not none, so its rows and menu entries
  // showed while the main process refused to launch it
  assert.equal(getters.getExternalPlayer({ externalPlayer: 'mpv' }), 'mpv')
  assert.equal(getters.getExternalPlayer({ externalPlayer: 'MPV' }), 'mpv')
  assert.equal(getters.getExternalPlayer({ externalPlayer: ' mpc-hc ' }), 'mpc-hc')
  assert.equal(getters.getExternalPlayer({ externalPlayer: '' }), '')
  assert.equal(getters.getExternalPlayer({ externalPlayer: 'bogus' }), '')
  assert.equal(getters.getExternalPlayer({ externalPlayer: 123 }), '')

  // The picker lists the installed yt-dlp's own browsers, so a browser a
  // newer yt-dlp adds stays a choice; one that names no browser, or was not
  // text and broke the section that names it, is none
  assert.equal(getters.getYtDlpPlaybackCookiesBrowser({ ytDlpPlaybackCookiesBrowser: 'firefox' }), 'firefox')
  assert.equal(getters.getYtDlpPlaybackCookiesBrowser({ ytDlpPlaybackCookiesBrowser: 'Firefox' }), 'firefox')
  assert.equal(getters.getYtDlpPlaybackCookiesBrowser({ ytDlpPlaybackCookiesBrowser: 'whale' }), 'whale')
  assert.equal(getters.getYtDlpPlaybackCookiesBrowser({ ytDlpPlaybackCookiesBrowser: ' arc ' }), 'arc')
  assert.equal(getters.getYtDlpPlaybackCookiesBrowser({ ytDlpPlaybackCookiesBrowser: '' }), '')
  assert.equal(getters.getYtDlpPlaybackCookiesBrowser({ ytDlpPlaybackCookiesBrowser: 'not a browser' }), '')
  assert.equal(getters.getYtDlpPlaybackCookiesBrowser({ ytDlpPlaybackCookiesBrowser: 'firefox:profile' }), '')
  assert.equal(getters.getYtDlpPlaybackCookiesBrowser({ ytDlpPlaybackCookiesBrowser: 123 }), '')

  // A broken proxy protocol left its picker empty while that protocol
  // went to the proxy
  assert.equal(getters.getProxyProtocol({ proxyProtocol: 'http' }), 'http')
  assert.equal(getters.getProxyProtocol({ proxyProtocol: 'SOCKS4' }), 'socks4')
  assert.equal(getters.getProxyProtocol({ proxyProtocol: 'bogus' }), 'socks5')
  assert.equal(getters.getProxyProtocol({ proxyProtocol: 123 }), 'socks5')
  assert.equal(getters.getProxyProtocol({ proxyProtocol: null }), 'socks5')

  // The host and port fields keep showing saved text so it can be repaired
  // or cleared while typing, but a value that is not text shows the value
  // that acts instead of breaking the field
  assert.equal(getters.getProxyHostname({ proxyHostname: 'proxy.example' }), 'proxy.example')
  assert.equal(getters.getProxyHostname({ proxyHostname: '' }), '')
  assert.equal(getters.getProxyHostname({ proxyHostname: '127.0.0.1@evil.example' }), '127.0.0.1@evil.example')
  assert.equal(getters.getProxyHostname({ proxyHostname: 123 }), '127.0.0.1')
  assert.equal(getters.getProxyHostname({ proxyHostname: null }), '127.0.0.1')
  assert.equal(getters.getProxyPort({ proxyPort: '8080' }), '8080')
  assert.equal(getters.getProxyPort({ proxyPort: '' }), '')
  assert.equal(getters.getProxyPort({ proxyPort: 8080 }), '8080')
  assert.equal(getters.getProxyPort({ proxyPort: {} }), '9050')
  assert.equal(getters.getProxyPort({ proxyPort: null }), '9050')

  // A broken backend acted as the local API behind an empty picker, and
  // another case hid the Yattee settings; without the local API the
  // default and a saved local preference both show as Invidious
  assert.equal(getters.getBackendPreference({ backendPreference: 'yattee' }), 'yattee')
  assert.equal(getters.getBackendPreference({ backendPreference: 'YATTEE' }), 'yattee')
  assert.equal(getters.getBackendPreference({ backendPreference: 'invidious' }), 'invidious')
  assert.equal(
    getters.getBackendPreference({ backendPreference: 'local' }),
    process.env.SUPPORTS_LOCAL_API ? 'local' : 'invidious'
  )
  assert.equal(
    getters.getBackendPreference({ backendPreference: 'bogus' }),
    process.env.SUPPORTS_LOCAL_API ? 'local' : 'invidious'
  )
  assert.equal(
    getters.getBackendPreference({ backendPreference: 123 }),
    process.env.SUPPORTS_LOCAL_API ? 'local' : 'invidious'
  )
})

test('the external player choices are the players the bundled map offers', async () => {
  const { readFile } = await import('node:fs/promises')
  const { EXTERNAL_PLAYER_CHOICES } = await import('../../src/settingChoice.js')
  const map = JSON.parse(await readFile(new URL('../../static/external-player-map.json', import.meta.url), 'utf8'))

  assert.deepEqual(
    [...EXTERNAL_PLAYER_CHOICES].sort(),
    map.map(entry => entry.value).filter(Boolean).sort()
  )
})

test('imported privacy choices no picker offers show as their defaults', () => {
  assert.equal(getters.getStatsWeekStartsOn({ statsWeekStartsOn: '0' }), '0')
  assert.equal(getters.getStatsWeekStartsOn({ statsWeekStartsOn: 6 }), '6')
  // A seventh day acted as Sunday and a broken one emptied the week's total
  assert.equal(getters.getStatsWeekStartsOn({ statsWeekStartsOn: '7' }), '1')
  assert.equal(getters.getStatsWeekStartsOn({ statsWeekStartsOn: 'bogus' }), '1')
  assert.equal(getters.getStatsWeekStartsOn({ statsWeekStartsOn: null }), '1')

  assert.equal(getters.getWatchedProgressSavingMode({ watchedProgressSavingMode: 'semi-auto' }), 'semi-auto')
  // Another case still names the choice that must not save progress
  assert.equal(getters.getWatchedProgressSavingMode({ watchedProgressSavingMode: 'NEVER' }), 'never')
  assert.equal(getters.getWatchedProgressSavingMode({ watchedProgressSavingMode: 'sometimes' }), 'auto')
  assert.equal(getters.getWatchedProgressSavingMode({ watchedProgressSavingMode: false }), 'auto')

  assert.equal(getters.getExternalLinkHandling({ externalLinkHandling: '' }), '')
  assert.equal(getters.getExternalLinkHandling({ externalLinkHandling: 'openLinkAfterPrompt' }), 'openLinkAfterPrompt')
  // A choice that must not open links, in another case or with stray spaces
  assert.equal(getters.getExternalLinkHandling({ externalLinkHandling: 'DONOTHING' }), 'doNothing')
  assert.equal(getters.getExternalLinkHandling({ externalLinkHandling: ' doNothing ' }), 'doNothing')
  assert.equal(getters.getExternalLinkHandling({ externalLinkHandling: 'bogus' }), '')
  assert.equal(getters.getExternalLinkHandling({ externalLinkHandling: null }), '')

  // Retention keeps everything for a value that is not whole days, so the
  // field shows that instead of a period that never deletes
  for (const getter of ['getHistoryRetentionDays', 'getSearchHistoryRetentionDays']) {
    const setting = getter[3].toLowerCase() + getter.slice(4)
    assert.equal(getters[getter]({ [setting]: '30' }), '30', getter)
    assert.equal(getters[getter]({ [setting]: 30 }), '30', getter)
    assert.equal(getters[getter]({ [setting]: '' }), '', getter)
    assert.equal(getters[getter]({ [setting]: '30.5' }), '', getter)
    assert.equal(getters[getter]({ [setting]: '-5' }), '', getter)
    assert.equal(getters[getter]({ [setting]: 'abc' }), '', getter)
    // `Number(true)` is a day, but a boolean never named one
    assert.equal(getters[getter]({ [setting]: true }), '', getter)
    assert.equal(getters[getter]({ [setting]: [30] }), '', getter)
    assert.equal(getters[getter]({ [setting]: null }), '', getter)
  }
})

test('imported voice-over and download choices show the value that acts', () => {
  assert.equal(getters.getVoiceOverTranslationLanguage({ voiceOverTranslationLanguage: 'ru' }), 'ru')
  assert.equal(getters.getVoiceOverTranslationLanguage({ voiceOverTranslationLanguage: 'KK' }), 'kk')
  assert.equal(getters.getVoiceOverTranslationLanguage({ voiceOverTranslationLanguage: 'de' }), 'en')
  assert.equal(getters.getVoiceOverTranslationLanguage({ voiceOverTranslationLanguage: null }), 'en')

  // Every count the main process runs is a picker choice, clamped as there
  assert.equal(getters.getYtDlpMaxConcurrentDownloads({ ytDlpMaxConcurrentDownloads: 7 }), 7)
  assert.equal(getters.getYtDlpMaxConcurrentDownloads({ ytDlpMaxConcurrentDownloads: '9' }), 9)
  assert.equal(getters.getYtDlpMaxConcurrentDownloads({ ytDlpMaxConcurrentDownloads: 99 }), 10)
  assert.equal(getters.getYtDlpMaxConcurrentDownloads({ ytDlpMaxConcurrentDownloads: 0 }), 1)
  assert.equal(getters.getYtDlpMaxConcurrentDownloads({ ytDlpMaxConcurrentDownloads: 'abc' }), 2)
  assert.equal(getters.getYtDlpMaxConcurrentDownloads({ ytDlpMaxConcurrentDownloads: null }), 2)

  assert.equal(getters.getYtDlpDownloadBandwidthLimit({ ytDlpDownloadBandwidthLimit: '500' }), '500')
  assert.equal(getters.getYtDlpDownloadBandwidthLimit({ ytDlpDownloadBandwidthLimit: 500 }), '500')
  assert.equal(getters.getYtDlpDownloadBandwidthLimit({ ytDlpDownloadBandwidthLimit: '99999999' }), '10000000')
  assert.equal(getters.getYtDlpDownloadBandwidthLimit({ ytDlpDownloadBandwidthLimit: '-5' }), '0')
  assert.equal(getters.getYtDlpDownloadBandwidthLimit({ ytDlpDownloadBandwidthLimit: 'abc' }), '0')
  assert.equal(getters.getYtDlpDownloadBandwidthLimit({ ytDlpDownloadBandwidthLimit: null }), '0')

  // The unmetered condition only Android offers stays known on desktop
  assert.deepEqual(
    getters.getYtDlpAutomaticDownloadConditions({ ytDlpAutomaticDownloadConditions: ['unmetered', 'CHARGING', 'bogus', 'charging'] }),
    ['unmetered', 'charging']
  )
  assert.deepEqual(getters.getYtDlpAutomaticDownloadConditions({ ytDlpAutomaticDownloadConditions: 'charging' }), [])
  assert.deepEqual(getters.getYtDlpAutomaticDownloadConditions({ ytDlpAutomaticDownloadConditions: null }), [])
})

test('imported block lists that are not JSON lists show as empty, keeping their valid entries', () => {
  // A hand-edited settings file or a synced value can hold anything. The
  // parsed getters feed every video list and the Focus settings page itself,
  // so a throw here leaves no page that could repair the value.
  for (const value of ['not json', '{}', '123', '', null, 123, {}]) {
    assert.deepEqual(getters.getChannelsHiddenParsed({ channelsHidden: value }), [], String(value))
    assert.deepEqual(getters.getVideosHiddenParsed({ videosHidden: value }), [], String(value))
    assert.deepEqual(getters.getForbiddenTitlesParsed({ forbiddenTitles: value }), [], String(value))
  }

  assert.deepEqual(
    getters.getChannelsHiddenParsed({
      channelsHidden: JSON.stringify([
        'UC-legacy',
        { name: 'UC-kept', preferredName: 'Kept', icon: 'https://example.com/i.png', iconHref: '/channel/UC-kept' },
        { name: 'UC-kept', preferredName: 'Duplicate' },
        { name: '', preferredName: 'Empty' },
        { name: 123 },
        { preferredName: 'No name' },
        null,
        123,
        { name: 'UC-broken-fields', preferredName: {}, icon: [], iconHref: {}, invalid: 'yes' },
      ]),
    }),
    [
      { name: 'UC-legacy', preferredName: '', icon: '' },
      { name: 'UC-kept', preferredName: 'Kept', icon: 'https://example.com/i.png', iconHref: '/channel/UC-kept' },
      { name: 'UC-broken-fields', preferredName: '', icon: '' },
    ]
  )
  // The list itself, not only its JSON text, as a settings file can hold it
  assert.deepEqual(
    getters.getChannelsHiddenParsed({ channelsHidden: [{ name: 'UC-direct' }] }),
    [{ name: 'UC-direct', preferredName: '', icon: '' }]
  )

  assert.deepEqual(
    getters.getVideosHiddenParsed({
      videosHidden: JSON.stringify([
        { videoId: 'kept', title: 'Kept', author: 'Author', hiddenAt: 123 },
        { videoId: 'kept', title: 'Duplicate' },
        { videoId: '' },
        { videoId: 123 },
        null,
        { videoId: 'broken-fields', title: {}, author: [], hiddenAt: 'yesterday' },
      ]),
    }),
    [
      { videoId: 'kept', title: 'Kept', author: 'Author', hiddenAt: 123 },
      { videoId: 'broken-fields', title: '', author: '' },
    ]
  )

  // An empty text is contained in every title, so it would hide everything
  assert.deepEqual(
    getters.getForbiddenTitlesParsed({ forbiddenTitles: JSON.stringify(['Foo', ' foo ', '', '   ', 123, null, 'Bar']) }),
    ['foo', 'bar']
  )
})

test('a saved sync token that is not a string shows as signed out', () => {
  // `token !== ''` decides connected in the sync settings, so a corrupt
  // `null` or number would show connected while no sync could run with it.
  const state = () => ({ syncServerToken: 'old', profileSettingsState: { shared: {} } })
  for (const value of [null, 123, true, {}, undefined]) {
    const shown = state()
    mutations.setSyncServerToken(shown, value)
    assert.equal(shown.syncServerToken, '')
    assert.equal(getters.getSyncServerToken(shown), '')
  }
  // A real token keeps its exact value, spaces and all.
  const shown = state()
  mutations.setSyncServerToken(shown, ' token ')
  assert.equal(shown.syncServerToken, ' token ')
})

test('saved sync strings that are not strings show as empty', () => {
  // The sync settings call `startsWith` on the username and `trim` on the
  // URL, and a truthy non-string privacy key or salt passes the saved-key
  // checks, then fails every encrypted sync. The URL must not fall back to
  // the default server while a saved token could be sent to it.
  const fields = {
    setSyncServerUrl: 'syncServerUrl',
    setSyncServerUsername: 'syncServerUsername',
    setSyncServerDeviceId: 'syncServerDeviceId',
    setSyncServerDeviceName: 'syncServerDeviceName',
    setSyncServerPrivacyKey: 'syncServerPrivacyKey',
    setSyncServerPrivacySalt: 'syncServerPrivacySalt',
    setSyncServerExpiredSession: 'syncServerExpiredSession',
    setSyncServerTokenRotation: 'syncServerTokenRotation',
    // Its settings field calls `trim` on the saved value.
    setPeerTubeSearchServer: 'peerTubeSearchServer',
    // SponsorBlock calls `trim` on the user ID, a truthy non-string
    // generated ID shows as set and is hashed as the ID, and the RSSHub
    // prompt calls `trim` on the saved instance when it opens.
    setSponsorBlockUserId: 'sponsorBlockUserId',
    setSponsorBlockGeneratedUserId: 'sponsorBlockGeneratedUserId',
    setRssHubInstance: 'rssHubInstance',
  }
  for (const [mutation, field] of Object.entries(fields)) {
    for (const value of [null, 123, true, {}, undefined]) {
      const shown = { [field]: 'old', profileSettingsState: { shared: {} } }
      mutations[mutation](shown, value)
      assert.equal(shown[field], '', `${field} ${String(value)}`)
    }
    // A real string keeps its exact value, spaces and all.
    const shown = { [field]: 'old', profileSettingsState: { shared: {} } }
    mutations[mutation](shown, ' value ')
    assert.equal(shown[field], ' value ', field)
  }
  for (const value of [null, 123, true, {}, undefined]) {
    const shown = { syncServerPrivacyMode: 'enhanced', profileSettingsState: { shared: {} } }
    mutations.setSyncServerPrivacyMode(shown, value)
    assert.equal(shown.syncServerPrivacyMode, 'unknown')
    const snapshot = { syncServerSnapshot: '{"a":1}' }
    mutations.setSyncServerSnapshot(snapshot, value)
    assert.equal(snapshot.syncServerSnapshot, '{}')
  }
  const shown = { syncServerPrivacyMode: 'unknown', profileSettingsState: { shared: {} } }
  mutations.setSyncServerPrivacyMode(shown, ' enhanced ')
  assert.equal(shown.syncServerPrivacyMode, ' enhanced ')
  const snapshot = { syncServerSnapshot: '{}' }
  mutations.setSyncServerSnapshot(snapshot, ' {"a":1} ')
  assert.equal(snapshot.syncServerSnapshot, ' {"a":1} ')
  // A profile's own PeerTube server skips the mutation, so showing the
  // profile normalizes it the same way, spaces and all for a real string.
  const plan = own => settingsModule.planProfileSettings({
    peerTubeSearchServer: 'shared.example',
    profileSettingsState: { applied: null, shared: {}, overrides: { profile: { peerTubeSearchServer: own } } },
  }, 'profile')
  assert.equal(plan(123).values.peerTubeSearchServer, '')
  assert.equal(plan(' own.example ').values.peerTubeSearchServer, ' own.example ')
  // A profile's own RSSHub instance skips the mutation the same way.
  const rssHubPlan = own => settingsModule.planProfileSettings({
    rssHubInstance: 'shared.example',
    profileSettingsState: { applied: null, shared: {}, overrides: { profile: { rssHubInstance: own } } },
  }, 'profile')
  assert.equal(rssHubPlan(123).values.rssHubInstance, '')
  assert.equal(rssHubPlan(' own.example ').values.rssHubInstance, ' own.example ')
})

test('imported pinned lists that are not lists of pins show as the usable pins', () => {
  // The navigation reads these on every page, and an edit derives the new
  // list from the saved one, so a value that is not a list broke both.
  const pin = { id: 'UCaaaaaaaaaaaaaaaaaaaaaa', name: 'Channel', thumbnail: 'https://yt3.googleusercontent.com/ytc/a=s88' }
  const platformPin = {
    id: 'twitch:1234', platform: 'twitch', channelId: '1234', name: 'Streamer', thumbnail: null, url: 'https://www.twitch.tv/streamer'
  }
  assert.deepEqual(getters.getPinnedChannels({ pinnedChannels: [pin, platformPin] }), [pin, platformPin])
  for (const value of [null, 'UCaaaaaaaaaaaaaaaaaaaaaa', 123, {}, undefined]) {
    assert.deepEqual(getters.getPinnedChannels({ pinnedChannels: value }), [])
  }
  assert.deepEqual(getters.getPinnedChannels({
    pinnedChannels: [null, 'x', { id: '' }, { id: 123 }, { platform: 'twitch', id: 'twitch:1' }, pin, pin,
      { id: 'UCbbbbbbbbbbbbbbbbbbbbbb', name: 42, thumbnail: 42, url: 42 },
      { id: 'UCcccccccccccccccccccccc', name: '  ', thumbnail: null }],
  }), [pin, { id: 'UCbbbbbbbbbbbbbbbbbbbbbb', name: 'UCbbbbbbbbbbbbbbbbbbbbbb', thumbnail: null },
    { id: 'UCcccccccccccccccccccccc', name: 'UCcccccccccccccccccccccc', thumbnail: null }])

  const metadata = { [pin.id]: { name: 'Channel', thumbnail: pin.thumbnail } }
  assert.deepEqual(getters.getPinnedChannelMetadata({ pinnedChannelMetadata: metadata }), metadata)
  for (const value of [null, 'x', 123, [], undefined]) {
    assert.deepEqual(getters.getPinnedChannelMetadata({ pinnedChannelMetadata: value }), {})
  }
  assert.deepEqual(getters.getPinnedChannelMetadata({
    pinnedChannelMetadata: { a: null, b: { name: 42, thumbnail: 42 }, c: { thumbnail: null }, d: { name: ' ' } },
  }), { c: { thumbnail: null } })

  for (const [getter, setting] of [
    ['getPinnedPlaylistIds', 'pinnedPlaylistIds'],
    ['getPinnedSubscriptionGroupIds', 'pinnedSubscriptionGroupIds'],
    ['getUserPlaylistsPinnedIds', 'userPlaylistsPinnedIds'],
    ['getUserPlaylistsCustomOrder', 'userPlaylistsCustomOrder'],
    ['getTwitchAutoplayLiveChannels', 'twitchAutoplayLiveChannels'],
    ['getSearchExcludedSources', 'searchExcludedSources'],
  ]) {
    assert.deepEqual(getters[getter]({ [setting]: ['a', 'b'] }), ['a', 'b'], getter)
    for (const value of [null, 'a', 123, {}, undefined]) {
      assert.deepEqual(getters[getter]({ [setting]: value }), [], getter)
    }
    assert.deepEqual(getters[getter]({ [setting]: ['a', null, '', 123, 'a', 'b'] }), ['a', 'b'], getter)
  }
  // A source that isn't offered now stays excluded.
  assert.deepEqual(getters.getSearchExcludedSources({ searchExcludedSources: ['podcasts', 'odysee'] }), ['podcasts', 'odysee'])
})

test('imported followed channels and feeds that are not lists show as the usable entries', async () => {
  // The subscriptions pages and the RSS settings read every entry on sight,
  // and an edit derives the new list from the saved one, so a value that is
  // not a list of entries broke both where nothing could repair it.
  const channel = {
    platform: 'twitch',
    id: '1234',
    name: 'Streamer',
    url: 'https://www.twitch.tv/streamer',
    avatar: 'https://example.com/a.png',
    notifications: ['clips', 'live'],
    future: { pinned: true },
  }
  const feed = {
    url: 'https://example.com/feed',
    title: 'Example',
    avatar: 'https://example.com/a.png',
    notifications: false,
    future: ['kept'],
  }
  // A rich valid entry keeps every field exactly, order of notifications too
  assert.deepEqual(getters.getFollowedChannels({ followedChannels: [channel] }), [channel])
  assert.deepEqual(getters.getFollowedRssFeeds({ followedRssFeeds: [feed] }), [feed])
  for (const value of [null, 'twitch', 123, {}, undefined]) {
    assert.deepEqual(getters.getFollowedChannels({ followedChannels: value }), [])
    assert.deepEqual(getters.getFollowedRssFeeds({ followedRssFeeds: value }), [])
  }
  assert.deepEqual(getters.getFollowedChannels({
    followedChannels: [null, 'x', [], { platform: 'twitch' }, { platform: '', id: '1' }, { platform: 'twitch', id: 123 },
      channel, channel,
      { platform: 'odysee', id: '@example', name: 42, url: 42, avatar: 42, notifications: 'live' },
      { platform: 'peertube', id: 'abc', name: '', url: '', notifications: [] },
      { platform: 'rumble', id: 'xyz', name: 'R', url: 'https://rumble.com/c/xyz', notifications: ['videos', 'bogus', null, 'videos'] }],
  }), [channel,
    { platform: 'odysee', id: '@example', name: '@example', url: '' },
    { platform: 'peertube', id: 'abc', name: '', url: '', notifications: [] },
    { platform: 'rumble', id: 'xyz', name: 'R', url: 'https://rumble.com/c/xyz', notifications: ['videos'] }])
  assert.deepEqual(getters.getFollowedRssFeeds({
    followedRssFeeds: [null, 'x', [], { title: 'No address' }, { url: '' }, { url: 123 }, feed, feed,
      { url: 'https://example.com/other', title: 42, avatar: 42, notifications: 'yes' },
      { url: 'https://example.com/untitled', title: '' }],
  }), [feed,
    { url: 'https://example.com/other', title: '' },
    { url: 'https://example.com/untitled', title: '' }])

  // An edit starts from the usable entries, so it repairs the saved value
  // instead of failing on it, and keeps the rich fields of what it keeps.
  const saved = new Map([
    ['followedChannels', [null, channel]],
    ['followedRssFeeds', 'not-a-list'],
    ['syncServerSettingUpdatedAt', {}],
  ])
  const editable = await loadModule('src/renderer/store/modules/settings.js', {
    DBSettingHandlers: {
      findValue: async id => saved.get(id),
      upsert: async (id, value) => { saved.set(id, value) },
    },
    withLock: (_name, run) => run(),
  })
  const state = {
    followedChannels: saved.get('followedChannels'),
    followedRssFeeds: saved.get('followedRssFeeds'),
    profileSettingsState: { shared: {} },
  }
  const commit = (mutation, value) => {
    const setting = mutation.slice(3)
    state[setting.charAt(0).toLowerCase() + setting.slice(1)] = value
  }
  const { actions } = editable.default
  assert.equal(await actions.updateFollowedChannels({ commit, state },
    followed => followed.map(entry => ({ ...entry, name: `${entry.name}!` }))), true)
  assert.deepEqual(saved.get('followedChannels'), [{ ...channel, name: 'Streamer!' }])
  assert.equal(await actions.updateFollowedRssFeeds({ commit, state },
    followed => [...followed, feed]), true)
  assert.deepEqual(saved.get('followedRssFeeds'), [feed])
})

test('imported cookie uses that are not a list show as the default', () => {
  assert.deepEqual(getters.getYtDlpCookieUses({ ytDlpCookieUses: ['playback', 'subtitles'] }), ['playback', 'subtitles'])
  assert.deepEqual(getters.getYtDlpCookieUses({ ytDlpCookieUses: [] }), [])
  for (const value of [null, 'downloads', 123, {}, undefined]) {
    assert.deepEqual(getters.getYtDlpCookieUses({ ytDlpCookieUses: value }), ['downloads'])
  }
  assert.deepEqual(
    getters.getYtDlpCookieUses({ ytDlpCookieUses: ['Downloads', 'bogus', null, 'downloads'] }),
    ['downloads']
  )
})

test('imported switch values that are not booleans show as their defaults', () => {
  // A saved "false" string is truthy, so a switch that imported one would
  // show on and act on while its file said off. The mutation is where a
  // saved value enters the state every reader shares.
  const shown = (mutation, setting, value) => {
    const state = { profileSettingsState: { shared: {} } }
    mutations[mutation](state, value)
    return state[setting]
  }
  assert.equal(shown('setAutoplayVideos', 'autoplayVideos', true), true)
  assert.equal(shown('setAutoplayVideos', 'autoplayVideos', false), false)
  for (const value of ['false', 'true', 0, 1, null, {}, []]) {
    assert.equal(shown('setAutoplayVideos', 'autoplayVideos', value), true, String(value))
    assert.equal(shown('setDiagnosticLogging', 'diagnosticLogging', value), false, String(value))
  }
  assert.equal(shown('setEnableDownloads', 'enableDownloads', 'false'), true)
  assert.equal(shown('setUseVoiceOverTranslation', 'useVoiceOverTranslation', 'true'), false)
  // A non-switch setting keeps its saved value exactly.
  assert.equal(shown('setCurrentLocale', 'currentLocale', 'false'), 'false')
})

test('imported SponsorBlock categories that are not usable show and act as their defaults', () => {
  // The player reads `.skip` off every category while SponsorBlock is on,
  // so a saved null crashed Watch, and a skip or color no picker offers
  // showed an empty picker and the default tile while the seek bar alone
  // kept the segment in a color no class names.
  const categories = [
    ['getSponsorBlockSponsor', 'sponsorBlockSponsor', 'Green', 'autoSkip'],
    ['getSponsorBlockSelfPromo', 'sponsorBlockSelfPromo', 'Yellow', 'promptToSkip'],
    ['getSponsorBlockInteraction', 'sponsorBlockInteraction', 'Pink', 'promptToSkip'],
    ['getSponsorBlockIntro', 'sponsorBlockIntro', 'Cyan', 'promptToSkip'],
    ['getSponsorBlockOutro', 'sponsorBlockOutro', 'Blue', 'promptToSkip'],
    ['getSponsorBlockRecap', 'sponsorBlockRecap', 'Indigo', 'promptToSkip'],
    ['getSponsorBlockHook', 'sponsorBlockHook', 'Blue', 'promptToSkip'],
    ['getSponsorBlockMusicOffTopic', 'sponsorBlockMusicOffTopic', 'Orange', 'promptToSkip'],
    ['getSponsorBlockFiller', 'sponsorBlockFiller', 'Purple', 'promptToSkip'],
    ['getSponsorBlockHighlight', 'sponsorBlockHighlight', 'Red', 'promptToSkip'],
  ]
  for (const [getter, setting, color, skip] of categories) {
    for (const value of [null, 'autoSkip', 123, [], undefined]) {
      assert.deepEqual(getters[getter]({ [setting]: value }), { color, skip }, `${getter} ${String(value)}`)
    }
    assert.deepEqual(
      getters[getter]({ [setting]: { color: 'bogus', skip: 'bogus' } }),
      { color, skip },
      getter
    )
  }

  const sponsor = value => getters.getSponsorBlockSponsor({ sponsorBlockSponsor: value })
  // A usable half stays, the broken half falls back on its own, and fields
  // a newer version saves survive an edit of either half.
  assert.deepEqual(sponsor({ color: 'Blue' }), { color: 'Blue', skip: 'autoSkip' })
  assert.deepEqual(sponsor({ skip: 'doNothing' }), { color: 'Green', skip: 'doNothing' })
  assert.deepEqual(
    sponsor({ color: '#12ab34', skip: 'showInSeekBar', future: 1 }),
    { color: '#12ab34', skip: 'showInSeekBar', future: 1 }
  )
  // Another case still names the same preset and skip, as with the choices.
  assert.deepEqual(sponsor({ color: 'blue', skip: 'AUTOSKIP' }), { color: 'Blue', skip: 'autoSkip' })
  // Highlight offers no auto-skip; it already showed and acted as a prompt.
  assert.deepEqual(
    getters.getSponsorBlockHighlight({ sponsorBlockHighlight: { color: 'Red', skip: 'autoSkip' } }),
    { color: 'Red', skip: 'promptToSkip' }
  )
})
