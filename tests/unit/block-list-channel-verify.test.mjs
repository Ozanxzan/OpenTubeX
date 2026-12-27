import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

import { mergeVerifiedChannelTag, normalizeChannelsHidden, normalizeVideosHidden } from '../../src/renderer/helpers/blockLists.js'

const tag = {
  name: `UC${'a'.repeat(22)}`,
  preferredName: 'Saved Name',
  icon: 'https://example.com/avatar.jpg',
  iconHref: '/channel/saved'
}

test('a failed channel lookup leaves the saved tag untouched', () => {
  // findChannelTagInfo answers a transient failure with empty fields and
  // an error; writing those empties would erase the saved name and icon.
  const result = { preferredName: '', icon: '', iconHref: '', err: new Error('offline') }
  assert.equal(mergeVerifiedChannelTag(tag, result), null)
})

test('empty lookup fields do not erase saved ones', () => {
  // An Invidious answer carries no iconHref, and a channel without
  // thumbnails carries no icon; neither may blank what is saved.
  assert.deepEqual(
    mergeVerifiedChannelTag(tag, { preferredName: 'Fresh Name', icon: '' }),
    { name: tag.name, preferredName: 'Fresh Name', icon: tag.icon, iconHref: tag.iconHref }
  )
})

test('fresh lookup fields win and an invalid channel is marked', () => {
  assert.deepEqual(
    mergeVerifiedChannelTag(tag, { preferredName: 'Fresh Name', icon: 'fresh.jpg', iconHref: '/channel/fresh' }),
    { name: tag.name, preferredName: 'Fresh Name', icon: 'fresh.jpg', iconHref: '/channel/fresh' }
  )
  assert.deepEqual(
    mergeVerifiedChannelTag(tag, { invalidId: true }),
    { name: tag.name, invalid: true }
  )
})

test('verify merges into the saved entry, not the snapshot from before the lookup', async () => {
  const component = await readFile(
    new URL('../../src/renderer/components/Settings/Focus/DistractionSettings.vue', import.meta.url), 'utf8'
  )
  const start = component.indexOf('async function verifyChannelsHidden()')
  const method = component.slice(start, component.indexOf('</script>', start))

  // Sync updated the saved icon while the lookup was in flight; the answer
  // carries no icon, so the synced one must survive, not the snapshot's.
  const synced = { name: tag.name, preferredName: 'Synced Name', icon: 'synced.jpg', iconHref: '/channel/synced' }
  let saved = JSON.stringify([synced])
  let dispatched = 0
  const context = vm.createContext({
    channelsHidden: { value: [{ ...tag, preferredName: '' }] },
    channelHiderDisabled: { value: false },
    checkYoutubeChannelId: () => true,
    findChannelTagInfoWrapper: async () => ({ preferredName: 'Fresh Name', icon: '' }),
    mergeVerifiedChannelTag,
    normalizeChannelsHidden,
    store: {
      dispatch: async (action, update) => {
        dispatched++
        saved = update(saved)
      }
    }
  })
  vm.runInContext(method, context)
  await context.verifyChannelsHidden()
  assert.equal(dispatched, 1)
  assert.deepEqual(JSON.parse(saved), [
    { name: tag.name, preferredName: 'Fresh Name', icon: 'synced.jpg', iconHref: '/channel/synced' }
  ])
})

test('a corrupt saved block list reads as its usable entries, so an edit repairs it', () => {
  // Imported or synced values can hold anything. Every edit writer
  // (hide/unhide channel or video, Settings tag removal, channel verify)
  // edits the normalized list; parsing the saved value raw threw on these
  // and left the list impossible to repair from the UI.
  for (const saved of ['not json', '{}', '123', 'null', '"text"']) {
    assert.deepEqual(normalizeChannelsHidden(saved), [])
    assert.deepEqual(normalizeVideosHidden(saved), [])
  }
  assert.deepEqual(
    normalizeChannelsHidden(JSON.stringify([null, { name: 1 }, '', tag.name, { ...tag }])),
    [{ name: tag.name, preferredName: '', icon: '' }]
  )
  assert.deepEqual(
    normalizeVideosHidden(JSON.stringify([null, { videoId: 1 }, { videoId: 'abc', title: 2, hiddenAt: 'x' }])),
    [{ videoId: 'abc', title: '', author: '' }]
  )
})

test('verify repairs a saved list with corrupt entries instead of throwing', async () => {
  const component = await readFile(
    new URL('../../src/renderer/components/Settings/Focus/DistractionSettings.vue', import.meta.url), 'utf8'
  )
  const start = component.indexOf('async function verifyChannelsHidden()')
  const method = component.slice(start, component.indexOf('</script>', start))

  let saved = JSON.stringify([null, { name: 1 }, tag.name])
  const context = vm.createContext({
    channelsHidden: { value: [{ ...tag, preferredName: '', icon: '' }] },
    channelHiderDisabled: { value: false },
    checkYoutubeChannelId: () => true,
    findChannelTagInfoWrapper: async () => ({ preferredName: 'Fresh Name', icon: 'fresh.jpg' }),
    mergeVerifiedChannelTag,
    normalizeChannelsHidden,
    store: {
      dispatch: async (action, update) => {
        saved = update(saved)
      }
    }
  })
  vm.runInContext(method, context)
  await context.verifyChannelsHidden()
  assert.equal(context.channelHiderDisabled.value, false)
  assert.deepEqual(JSON.parse(saved), [
    { name: tag.name, preferredName: 'Fresh Name', icon: 'fresh.jpg' }
  ])
})
