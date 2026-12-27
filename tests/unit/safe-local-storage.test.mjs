import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  getLocalStorage,
  getLocalStorageItem,
  removeLocalStorageItem,
  setLocalStorageItem
} from '../../src/renderer/helpers/safeLocalStorage.js'
import { usePanelSize } from '../../src/renderer/composables/usePanelSize.js'
import { getRememberedPlayerVolume, setRememberedPlayerVolume } from '../../src/renderer/helpers/player/volume-storage.js'
import { readAnnouncedRssFeedItems } from '../../src/renderer/helpers/rssFeedNewItems.js'
import { loadLastSearchPlatform, saveLastSearchPlatform } from '../../src/renderer/helpers/searchPlatforms.js'
import { getFrequentTwitchEmotes, recordTwitchEmoteUses } from '../../src/renderer/views/ExternalMedia/twitchFrequentEmotes.js'
import { loadCachedAiSlopList } from '../../src/renderer/helpers/aiSlopList.js'
import { loadLegacyChannelThumbnailCache } from '../../src/renderer/helpers/channelThumbnailStorage.js'
import { storedTimestamp } from '../../src/renderer/helpers/feedRefreshState.js'
import { loadBandwidthEstimate, saveBandwidthEstimate } from '../../src/renderer/helpers/player/startQuality.js'

test('blocked site storage degrades to in-memory state instead of throwing', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  try {
    // Accessing localStorage itself throws when site data is blocked
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new Error('blocked') }
    })
    assert.equal(getLocalStorageItem('tab'), null)
    setLocalStorageItem('tab', 'live')
    removeLocalStorageItem('tab')

    // So does every operation on a full or read-only store
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem() { throw new Error('blocked') },
        setItem() { throw new Error('quota') },
        removeItem() { throw new Error('blocked') }
      }
    })
    assert.equal(getLocalStorageItem('tab'), null)
    setLocalStorageItem('tab', 'live')
    removeLocalStorageItem('tab')
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete globalThis.localStorage
  }
})

test('working site storage round-trips through the safe accessors', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const values = new Map()
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
        removeItem: key => values.delete(key)
      }
    })
    assert.equal(getLocalStorageItem('tab'), null)
    setLocalStorageItem('tab', 'live')
    assert.equal(getLocalStorageItem('tab'), 'live')
    removeLocalStorageItem('tab')
    assert.equal(getLocalStorageItem('tab'), null)
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete globalThis.localStorage
  }
})

test('the subscriptions, feed, and sync receipt code never touches localStorage directly', () => {
  // A module-level read in the feed helpers would fail the whole import,
  // and a throwing write in a watcher would skip the rest of it.
  for (const path of [
    'src/renderer/views/Subscriptions/Subscriptions.vue',
    'src/renderer/helpers/platformFeed.js',
    'src/renderer/helpers/rssFeeds.js',
    'src/renderer/helpers/rssFeedNotifications.js',
    'src/renderer/helpers/platformLiveNotifications.js',
    'src/renderer/composables/useSubscriptionsHoldRefresh.js',
    // An unguarded receipt write here aborted the whole event refresh and
    // skipped the acknowledgement when site storage was blocked.
    'src/renderer/store/modules/sync-server.js',
    // Panel sizes, the startup locale, and the refresh-cancel signal all
    // degrade to in-memory state when site storage is blocked.
    'src/renderer/composables/usePanelSize.js',
    'src/renderer/i18n/index.js',
    'src/renderer/helpers/subscriptions.js'
  ]) {
    const source = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /\blocalStorage\s*\./, path)
  }
})

test('panel size and remembered volume survive blocked site storage', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new Error('blocked') }
    })
    // Reading the stored size used to throw before the panel could mount
    const size = usePanelSize('blocked-storage-panel')
    assert.equal(size.value, null)
    size.value = 120
    assert.equal(size.value, 120)
    size.value = null
    assert.equal(size.value, null)

    // So did reading the remembered volume before playback could start
    assert.equal(getRememberedPlayerVolume(null), null)
    assert.equal(getRememberedPlayerVolume('speakers'), null)
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete globalThis.localStorage
  }
})

test('second-half direct localStorage files degrade silently through the safe accessors', () => {
  // These accesses already caught storage errors silently, so they move to
  // the shared helper unchanged. Files whose error is logged or changes
  // state (volume, tutorial, groups, playlists, wellbeing, subscribed
  // channels, sync device ID, tab session, pending-download enumeration,
  // the standalone boot script, and the tvOS storage shim) stay direct.
  for (const path of [
    'src/renderer/helpers/rssFeedNewItems.js',
    'src/renderer/helpers/searchPlatforms.js',
    'src/renderer/helpers/startupSplash.js',
    'src/renderer/icons/iconPackState.js',
    'src/renderer/main.js',
    'src/renderer/views/ExternalMedia/twitchFrequentEmotes.js',
    'src/renderer/views/Settings/Settings.vue'
  ]) {
    const source = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /\blocalStorage\s*\./, path)
  }

  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new Error('blocked') }
    })
    assert.equal(loadLastSearchPlatform(), 'youtube')
    saveLastSearchPlatform('twitch')
    assert.deepEqual(readAnnouncedRssFeedItems(), [])
    recordTwitchEmoteUses(['Kappa'])
    assert.deepEqual(getFrequentTwitchEmotes(), ['Kappa'])
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete globalThis.localStorage
  }
})

test('parameter storage is null instead of throwing when site storage is blocked', () => {
  // sync-deletions and sync-search-history take a storage parameter and
  // handle its errors themselves (logged, unsaved changes retried, a
  // refused markSynced write rejecting). Only acquiring it moved to the
  // helper: `typeof localStorage` still throws on a blocked getter, which
  // used to fail the whole module import. Their in-memory null-storage
  // behaviour is the existing no-storage path.
  for (const path of [
    'src/renderer/helpers/sync-deletions.js',
    'src/renderer/helpers/sync-search-history.js'
  ]) {
    const source = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /\blocalStorage\b/, path)
    assert.match(source, /getLocalStorage\(\)/, path)
  }

  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new Error('blocked') }
    })
    assert.equal(getLocalStorage(), null)

    const storage = { getItem: () => null, setItem() {}, removeItem() {} }
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
    assert.equal(getLocalStorage(), storage)

    delete globalThis.localStorage
    assert.equal(getLocalStorage(), null)
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete globalThis.localStorage
  }
})

test('remaining silent localStorage files degrade through the safe accessors', () => {
  // Fully migrated: every access already failed silently.
  for (const path of [
    'src/renderer/helpers/channelThumbnailStorage.js',
    'src/renderer/helpers/player/decodingInfoCache.js'
  ]) {
    const source = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /\blocalStorage\s*\./, path)
  }
  // Reads migrated, writes stay direct because their error is logged:
  // aiSlopList save/remove, feedRefreshState set, and
  // inactiveChannelNotifications save. oneTimeNotice stays direct: its
  // dismiss takes a storage parameter, both errors are logged, and a
  // blocked read withholds the notice instead of showing it every startup
  // when dismissing cannot persist. externalMediaHistory stays direct: it
  // enumerates keys (length/key, which the helper does not offer) and its
  // read/remove errors are logged with partial results kept.

  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new Error('blocked') }
    })
    assert.equal(loadCachedAiSlopList(), null)
    assert.deepEqual(loadLegacyChannelThumbnailCache(), {})
    assert.equal(storedTimestamp('blocked-storage-feed', 'the feed time').ref.value, null)

    // A refused legacy cleanup no longer hides a readable AiSList cache
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: () => JSON.stringify({ fetchedAt: 1, blocked: 'UCaaaaaaaaaaaaaaaaaaaaaa', warned: '' }),
        setItem() {},
        removeItem() { throw new Error('blocked') }
      }
    })
    assert.deepEqual(loadCachedAiSlopList(), {
      fetchedAt: 1,
      blocked: ['UCaaaaaaaaaaaaaaaaaaaaaa'],
      warned: []
    })
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete globalThis.localStorage
  }
})

test('the last undecided localStorage files are sorted', () => {
  // startQuality failed silently, so it moves to the safe accessors.
  // sync-auto-sync-notice and the watch queue take a storage parameter
  // and log its errors themselves (the notice state, the restored queue),
  // so only acquiring it moved, like sync-deletions before them: a null
  // storage throws into the same catch, with the same log message and result.
  for (const path of [
    'src/renderer/helpers/player/startQuality.js',
    'src/renderer/helpers/sync-auto-sync-notice.js',
    'src/renderer/store/modules/watch-queue.js'
  ]) {
    const source = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /\blocalStorage\b/, path)
  }
  // App.vue and the settings module only mention localStorage in
  // comments; neither accesses it.
  for (const path of [
    'src/renderer/App.vue',
    'src/renderer/store/modules/settings.js'
  ]) {
    const source = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /\blocalStorage\s*(\.\w|\()/, path)
  }
  // tutorialState, wellbeing, group-module, and playlists stay direct:
  // every access is already guarded and the writes log their errors, which
  // the silent accessors would drop.

  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new Error('blocked') }
    })
    assert.equal(loadBandwidthEstimate(), null)
    saveBandwidthEstimate(5_000_000)
    assert.equal(loadBandwidthEstimate(), null)
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete globalThis.localStorage
  }
})

test('blocked session storage degrades the playback and paging memos instead of throwing', async () => {
  const { clearSessionStorage, getSessionStorageItem, removeSessionStorageItem, setSessionStorageItem } =
    await import('../../src/renderer/helpers/safeLocalStorage.js')
  const { disableDirectPlayer, forgetDirectPlayerFallback, isDirectPlayerEnabled, recordDirectPlayerRefusal } =
    await import('../../src/renderer/helpers/api/direct-player.js')
  const { forgetVisionOsStreamsFallback, isVisionOsStreamsEnabled, recordVisionOsStreamsRefusal } =
    await import('../../src/renderer/helpers/api/visionos-streams.js')

  // Every migrated file failed silently before: a throwing read in setup
  // kept History, Playlists, Subscriptions, and Trending from mounting,
  // and a throwing memo read in local.js failed the video load itself.
  // libraryHandover and the sleep timer already guard their own accesses.
  for (const path of [
    'src/renderer/composables/useAppUpdates.js',
    'src/renderer/components/SubscriptionsFeeds/SubscriptionsFeeds.vue',
    'src/renderer/components/SubscriptionsTabUi/SubscriptionsTabUi.vue',
    'src/renderer/helpers/api/direct-player.js',
    'src/renderer/helpers/api/local.js',
    'src/renderer/helpers/api/visionos-streams.js',
    'src/renderer/helpers/factoryReset.js',
    'src/renderer/helpers/player/SabrSchemePlugin.js',
    'src/renderer/views/History/History.vue',
    'src/renderer/views/Trending/Trending.vue',
    'src/renderer/views/UserPlaylists/UserPlaylists.vue'
  ]) {
    const source = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /\bsessionStorage\s*\./, path)
  }

  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  try {
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      get() { throw new Error('blocked') }
    })
    assert.equal(getSessionStorageItem('tab'), null)
    setSessionStorageItem('tab', 'live')
    removeSessionStorageItem('tab')
    clearSessionStorage()
    // The fallback memos read as absent, so playback keeps its fast path
    // and recording a refusal cannot fail the load that hit it.
    assert.equal(isDirectPlayerEnabled('aaaaaaaaaaa'), true)
    recordDirectPlayerRefusal('aaaaaaaaaaa', 'blocked storage')
    disableDirectPlayer('blocked storage')
    forgetDirectPlayerFallback()
    assert.equal(isVisionOsStreamsEnabled('aaaaaaaaaaa'), true)
    recordVisionOsStreamsRefusal('aaaaaaaaaaa', 'blocked storage')
    forgetVisionOsStreamsFallback()

    const values = new Map()
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      value: {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
        removeItem: key => values.delete(key),
        clear: () => values.clear()
      }
    })
    setSessionStorageItem('tab', 'live')
    assert.equal(getSessionStorageItem('tab'), 'live')
    removeSessionStorageItem('tab')
    assert.equal(getSessionStorageItem('tab'), null)
    setSessionStorageItem('tab', 'live')
    clearSessionStorage()
    assert.equal(getSessionStorageItem('tab'), null)
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'sessionStorage', descriptor)
    else delete globalThis.sessionStorage
  }
})

test('corrupt remembered volumes fall back instead of silencing or blasting playback', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const values = new Map()
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
        removeItem: key => values.delete(key)
      }
    })
    values.set('playerVolume', '0.2')
    // A string or array is not a device map: its length/index must not
    // become a volume for a device that happens to be named so.
    values.set('playerVolumePerOutputDevice', '"abc"')
    assert.equal(getRememberedPlayerVolume('length').volume, 0.2)
    values.set('playerVolumePerOutputDevice', '[0.9]')
    assert.equal(getRememberedPlayerVolume('0').volume, 0.2)
    // A device never stores 0, so a non-positive or non-finite entry is
    // corrupt and must not silence (or blast) the next video.
    for (const corrupt of ['{"speakers":-5}', '{"speakers":0}', '{"speakers":1e999}']) {
      values.set('playerVolumePerOutputDevice', corrupt)
      assert.equal(getRememberedPlayerVolume('speakers').volume, 0.2, corrupt)
    }
    values.set('playerVolume', 'Infinity')
    assert.equal(getRememberedPlayerVolume(null), null)
    values.set('playerVolume', '-5')
    assert.equal(getRememberedPlayerVolume(null), null)

    // Writing over a corrupt map drops it instead of spreading its indices,
    // and a non-finite volume is never persisted.
    values.set('playerVolumePerOutputDevice', '"abc"')
    setRememberedPlayerVolume(0.4, false, 'speakers')
    assert.deepEqual(JSON.parse(values.get('playerVolumePerOutputDevice')), { speakers: 0.4 })
    setRememberedPlayerVolume(Number.NaN, false, 'speakers')
    assert.equal(values.get('playerVolume'), '0.4')

    // A device named like a prototype member is an own entry, not a setter,
    // and an absent one falls back instead of answering with the prototype.
    setRememberedPlayerVolume(0.7, false, '__proto__')
    assert.deepEqual(Object.entries(JSON.parse(values.get('playerVolumePerOutputDevice'))).find(([name]) => name === '__proto__'), ['__proto__', 0.7])
    assert.equal(getRememberedPlayerVolume('__proto__').volume, 0.7)
    assert.equal(getRememberedPlayerVolume('toString').volume, 0.7)

    // The device map stays bounded, keeping the most recently used devices.
    for (let index = 0; index < 60; index++) {
      setRememberedPlayerVolume(0.5, false, `device-${index}`)
    }
    setRememberedPlayerVolume(0.6, false, 'device-59')
    const stored = JSON.parse(values.get('playerVolumePerOutputDevice'))
    assert.equal(Object.keys(stored).length, 50)
    assert.equal(stored['device-9'], undefined)
    assert.equal(stored['device-59'], 0.6)
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete globalThis.localStorage
  }
})
