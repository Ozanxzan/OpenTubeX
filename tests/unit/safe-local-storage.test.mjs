import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  getLocalStorageItem,
  removeLocalStorageItem,
  setLocalStorageItem
} from '../../src/renderer/helpers/safeLocalStorage.js'
import { usePanelSize } from '../../src/renderer/composables/usePanelSize.js'
import { getRememberedPlayerVolume } from '../../src/renderer/helpers/player/volume-storage.js'
import { readAnnouncedRssFeedItems } from '../../src/renderer/helpers/rssFeedNewItems.js'
import { loadLastSearchPlatform, saveLastSearchPlatform } from '../../src/renderer/helpers/searchPlatforms.js'
import { getFrequentTwitchEmotes, recordTwitchEmoteUses } from '../../src/renderer/views/ExternalMedia/twitchFrequentEmotes.js'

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
