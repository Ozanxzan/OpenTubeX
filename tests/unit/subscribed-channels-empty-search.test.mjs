import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = readFileSync(new URL('../../src/renderer/views/SubscribedChannels/SubscribedChannels.vue', import.meta.url), 'utf8')
const deviceStorage = readFileSync(new URL('../../src/renderer/helpers/deviceStorage.js', import.meta.url), 'utf8')

test('a channel search without matches says so instead of showing a blank list', () => {
  const emptyList = source.indexOf('v-if="activeChannelEntries.length === 0"')
  const noInactive = source.indexOf('v-else-if="inactiveFor > 0 && activityFilteredChannels.length === 0"')
  const noMatches = source.indexOf('v-else-if="channelList.length === 0"')
  const list = source.indexOf(':is="canReorder ? TransitionGroup')

  assert.ok(emptyList !== -1 && emptyList < noInactive, 'the empty-list message stays first')
  assert.ok(noInactive < noMatches, 'the inactivity message wins over the search message')
  assert.ok(noMatches !== -1 && noMatches < list, 'the search message replaces the blank list')

  const branch = source.slice(noMatches, list)
  assert.match(branch, /Subscriptions\.RSS Feeds\.No Matching Feeds/)
  assert.match(branch, /Settings\.Channel Settings\.No Matching Channels/)
})

test('blocked site storage cannot break the channels page or a platform switch', () => {
  // The page goes through the storage helpers instead of touching
  // localStorage itself, and the helpers swallow blocked-storage errors.
  assert.doesNotMatch(source, /localStorage/)
  assert.match(source, /const storedPlatform = readStored\(CHANNELS_PLATFORM_STORAGE_KEY\)/)
  assert.match(source, /writeStored\(CHANNELS_PLATFORM_STORAGE_KEY, platform\)/)
  assert.match(deviceStorage, /try \{\n {4}return localStorage\.getItem\(key\)\n {2}\} catch/)
  assert.match(deviceStorage, /try \{\n {4}if \(value === null\) localStorage\.removeItem\(key\)\n {4}else localStorage\.setItem\(key, value\)\n {2}\} catch/)
})
