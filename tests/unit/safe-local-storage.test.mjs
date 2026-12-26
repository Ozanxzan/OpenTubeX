import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  getLocalStorageItem,
  removeLocalStorageItem,
  setLocalStorageItem
} from '../../src/renderer/helpers/safeLocalStorage.js'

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

test('the subscriptions and feed code never touches localStorage directly', () => {
  // A module-level read in the feed helpers would fail the whole import,
  // and a throwing write in a watcher would skip the rest of it.
  for (const path of [
    'src/renderer/views/Subscriptions/Subscriptions.vue',
    'src/renderer/helpers/platformFeed.js',
    'src/renderer/helpers/rssFeeds.js',
    'src/renderer/helpers/rssFeedNotifications.js',
    'src/renderer/helpers/platformLiveNotifications.js',
    'src/renderer/composables/useSubscriptionsHoldRefresh.js'
  ]) {
    const source = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /\blocalStorage\s*\./, path)
  }
})
