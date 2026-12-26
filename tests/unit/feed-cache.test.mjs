import assert from 'node:assert/strict'
import { test } from 'node:test'

import { diffFeedCacheDocuments, isFeedCacheChange } from '../../src/feedCache.js'
import { loadDatastoreHandlers } from '../helpers/datastore-handlers.mjs'

test('writes only the feed cache documents whose items or history changed', () => {
  const kept = { id: 'kept' }
  const replaced = { id: 'replaced' }
  const seen = ['kept']
  const stored = new Map([
    ['rss:https://a.example.test/feed', { items: [kept], seen }],
    ['rss:https://b.example.test/feed', { items: [replaced] }],
    ['rss:https://removed.example.test/feed', { items: [] }],
  ])
  const changed = { ...replaced, isNew: true }
  const current = new Map([
    // Rebuilt arrays with the same items and IDs are unchanged
    ['rss:https://a.example.test/feed', { items: [kept], seen: [...seen] }],
    ['rss:https://b.example.test/feed', { items: [changed] }],
    ['rss:https://added.example.test/feed', { items: [], seen: [] }],
  ])

  assert.deepEqual(diffFeedCacheDocuments(stored, current), {
    docs: [
      { _id: 'rss:https://b.example.test/feed', items: [changed] },
      { _id: 'rss:https://added.example.test/feed', items: [], seen: [] },
    ],
    removed: ['rss:https://removed.example.test/feed'],
  })
})

test('accepts only writes of feed cache documents from windows', () => {
  assert.equal(isFeedCacheChange({ docs: [{ _id: 'platform:twitch:1', live: [] }], removed: ['rss:https://a.example.test/feed'] }), true)
  assert.equal(isFeedCacheChange({ docs: [{ _id: 'settings', value: true }], removed: [] }), false)
  assert.equal(isFeedCacheChange({ docs: [], removed: [{ $ne: '' }] }), false)
  assert.equal(isFeedCacheChange({ docs: [] }), false)
})

test('a feed cache write replaces and removes documents in one transaction', async t => {
  const { db, FeedCache } = await loadDatastoreHandlers(t)
  await db.feedCache.insertAsync([{ _id: 'rss:old', items: [] }, { _id: 'rss:kept', items: [] }])
  const replaceMany = t.mock.method(db.feedCache, 'replaceManyAsync')
  await FeedCache.write({ docs: [{ _id: 'rss:kept', items: [{ id: 'a' }] }], removed: ['rss:old'] })
  assert.equal(replaceMany.mock.callCount(), 1)
  assert.deepEqual(replaceMany.mock.calls[0].arguments[1], ['rss:old'])
  assert.deepEqual(await FeedCache.find(), [{ _id: 'rss:kept', items: [{ id: 'a' }] }])
  // A removal on its own is still one write.
  await FeedCache.write({ docs: [], removed: ['rss:kept'] })
  assert.deepEqual(await FeedCache.find(), [])
})

test('compacting every datastore includes separate profiles', async t => {
  const { db, compactAllDatastores } = await loadDatastoreHandlers(t)
  await db.profiles.insertAsync([
    { _id: 'allChannels', subscriptions: [] },
    { _id: 'separate', separate: true, subscriptions: [] },
  ])
  const compacted = []
  db.profileDatastores = scope => ({
    history: { compactDatafileAsync: async () => compacted.push(`${scope}:history`) },
    playlists: { compactDatafileAsync: async () => compacted.push(`${scope}:playlists`) },
  })
  const results = await compactAllDatastores()
  assert.ok(results.every(result => result.status === 'fulfilled'))
  assert.deepEqual(compacted.sort(), ['separate:history', 'separate:playlists'])
})
