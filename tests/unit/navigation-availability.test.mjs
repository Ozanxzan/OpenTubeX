import assert from 'node:assert/strict'
import test from 'node:test'

import {
  filterAvailableNavigationItems,
  isMostPopularAvailable,
  isTrendingAvailable,
} from '../../src/navigationAvailability.js'

test('exposes only navigation supported by the selected provider', () => {
  const localOnly = {
    supportsLocalApi: true,
    backendPreference: 'local',
    backendFallback: false,
  }
  assert.equal(isTrendingAvailable(localOnly), true)
  assert.equal(isMostPopularAvailable(localOnly), false)

  const invidiousOnly = { ...localOnly, backendPreference: 'invidious' }
  assert.equal(isTrendingAvailable(invidiousOnly), false)
  assert.equal(isMostPopularAvailable(invidiousOnly), true)

  // Another case still names its backend, and a broken one follows the
  // default the picker shows
  assert.equal(isTrendingAvailable({ ...localOnly, backendPreference: 'LOCAL' }), true)
  assert.equal(isMostPopularAvailable({ ...localOnly, backendPreference: 'YATTEE' }), true)
  assert.equal(isTrendingAvailable({ ...localOnly, backendPreference: 'bogus' }), true)
  assert.equal(isMostPopularAvailable({ ...localOnly, backendPreference: 'bogus' }), false)
})

test('filters unavailable navigation items without changing their order', () => {
  assert.deepEqual(filterAvailableNavigationItems(
    ['history', 'stats', 'popular', 'twitch', 'notes', 'home', 'trending'],
    {
      supportsLocalApi: true,
      backendPreference: 'local',
      backendFallback: false,
      showWatchStats: false,
      supportsYtDlp: false,
      enableTwitchPage: true,
      enableTimestampNotes: false,
    }
  ), ['history', 'home', 'trending'])
})

test('shows the Twitch page only where yt-dlp plays it and the user has it on', () => {
  const options = {
    supportsLocalApi: true,
    backendPreference: 'local',
    backendFallback: false,
    showWatchStats: true,
    supportsYtDlp: true,
    enableTwitchPage: true,
  }
  assert.deepEqual(filterAvailableNavigationItems(['home', 'twitch'], options), ['home', 'twitch'])
  assert.deepEqual(filterAvailableNavigationItems(['home', 'twitch'], { ...options, enableTwitchPage: false }), ['home'])
})
