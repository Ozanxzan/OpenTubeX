import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = readFileSync(new URL('../../src/renderer/views/SubscribedChannels/SubscribedChannels.vue', import.meta.url), 'utf8')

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
  assert.doesNotMatch(source, /const storedPlatform = localStorage\.getItem/)
  assert.match(source, /try \{\n {2}storedPlatform = localStorage\.getItem\(CHANNELS_PLATFORM_STORAGE_KEY\)\n\} catch \{\}/)
  assert.match(source, /try \{\n {4}localStorage\.setItem\(CHANNELS_PLATFORM_STORAGE_KEY, platform\)\n {2}\} catch/)
})
