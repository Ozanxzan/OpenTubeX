import assert from 'node:assert/strict'
import test from 'node:test'
import { strToU8, unzipSync, zipSync } from 'fflate'

import { MAIN_PROFILE_ID } from '../../src/constants.js'
import { BACKUP_SECTIONS, createUnifiedBackup, mergeBackupHistoryRecord, mergeBackupPlaylist, mergeBackupProfile, mergeBackupWatchStatsAdjustment, mergeBackupWatchStatsRecord, readUnifiedBackup, unrestorableBackupProfileIds, validateBackupWatchStats, validateUnifiedBackup } from '../../src/renderer/helpers/unifiedBackup.js'

const data = {
  settings: { theme: 'dark' },
  profiles: [{ _id: 'main', name: 'Main', subscriptions: [] }],
  playlists: [{ _id: 'favorites', playlistName: 'Favorites', videos: [] }],
  // Saving progress can create a record without `timeWatched`.
  history: [{ videoId: 'abcdefghijk', timeWatched: 1 }, { videoId: 'lmnopqrstuv', watchProgress: 30 }],
  searchHistory: [{ _id: 'search', query: 'music', lastUpdatedAt: 1 }],
  watchStats: {
    records: [{ date: '2026-09-26', seconds: 42, historyEstimateApplied: true }],
    adjustment: { defaultSpeed: 1.5 },
  },
  commentPins: [{ _id: 'main:video:abcdefghijk', commentIds: ['comment'], commentSnapshots: [], updatedAt: 1 }],
}
// The sections of backups made before manifests listed them, which had no comment pins
const { commentPins: _, ...dataBeforeManifestList } = data

test('round trips every backup section in a ZIP archive', async () => {
  const backup = createUnifiedBackup(data)
  const result = await readUnifiedBackup(backup)
  assert.equal(result.manifest.format, 'opentubex-backup')
  assert.equal(result.manifest.version, 1)
  assert.deepEqual(result.data, data)
  assert.deepEqual(Object.keys(result.data), BACKUP_SECTIONS)
})

test('partial backups contain and restore only the selected sections', async () => {
  for (const sections of BACKUP_SECTIONS.map(section => [section]).concat([['profiles', 'history']])) {
    const selected = Object.fromEntries(sections.map(section => [section, data[section]]))
    const backup = createUnifiedBackup(selected)
    assert.deepEqual(Object.keys(unzipSync(new Uint8Array(await backup.arrayBuffer()))), ['manifest.json', ...sections.map(section => `${section}.json`)])
    const restored = await readUnifiedBackup(backup)
    assert.deepEqual(restored.manifest.sections, sections)
    assert.deepEqual(restored.data, selected)
  }
  assert.throws(() => createUnifiedBackup({}), /No backup sections selected/)
})

test('complete backups without a sections manifest still restore all data', async () => {
  const files = Object.fromEntries(Object.entries(dataBeforeManifestList).map(([section, value]) => [`${section}.json`, strToU8(JSON.stringify(value))]))
  files['manifest.json'] = strToU8('{"format":"opentubex-backup","version":1}')
  assert.deepEqual((await readUnifiedBackup(new Blob([zipSync(files)]))).data, dataBeforeManifestList)
})

test('backups without comment pins leave their section out, so older versions still read them', async () => {
  const backup = await readUnifiedBackup(createUnifiedBackup({ ...data, commentPins: [] }))
  assert.deepEqual(backup.manifest.sections, Object.keys(dataBeforeManifestList))
  assert.deepEqual((await readUnifiedBackup(createUnifiedBackup({ commentPins: [] }))).data, { commentPins: [] })
})

test('rejects invalid section lists and missing, extra, or malformed selected data', async () => {
  for (const sections of [[], ['unknown'], ['settings', 'settings'], 'settings', [null]]) {
    const files = { 'manifest.json': strToU8(JSON.stringify({ format: 'opentubex-backup', version: 1, sections })) }
    await assert.rejects(readUnifiedBackup(new Blob([zipSync(files)])), /Invalid backup sections/)
  }
  const manifest = strToU8('{"format":"opentubex-backup","version":1,"sections":["settings"]}')
  for (const files of [{}, { 'settings.json': strToU8('{}'), 'history.json': strToU8('[]') }]) {
    await assert.rejects(readUnifiedBackup(new Blob([zipSync({ 'manifest.json': manifest, ...files })])), /missing or unexpected files/)
  }
  await assert.rejects(readUnifiedBackup(createUnifiedBackup({ history: [null] })), /Invalid backup history/)
})

test('rejects a backup entry whose data no longer matches its checksum', async () => {
  const archive = zipSync({
    'manifest.json': strToU8('{"format":"opentubex-backup","version":1,"sections":["history"]}'),
    'history.json': strToU8('[{"videoId":"abcdefghijk","timeWatched":1}]'),
  }, { level: 0 })
  // Altered stored data that still parses as valid history.
  const offset = Buffer.from(archive).indexOf('"timeWatched":1') + '"timeWatched":'.length
  archive[offset] = '9'.charCodeAt(0)
  await assert.rejects(readUnifiedBackup(new Blob([archive])), /Damaged ZIP entry: history\.json/)
})

test('rejects an incomplete archive before restoring data', async () => {
  const backup = new Blob([zipSync({ 'manifest.json': strToU8('{"format":"opentubex-backup","version":1}') })])
  await assert.rejects(readUnifiedBackup(backup), /missing or unexpected files/)
})

test('rejects malformed records before restoring data', async () => {
  const malformed = { ...data, playlists: [{ _id: 'broken', videos: [] }] }
  await assert.rejects(readUnifiedBackup(createUnifiedBackup(malformed)), /Invalid backup playlists/)
  await assert.rejects(readUnifiedBackup(createUnifiedBackup({
    ...data,
    profiles: [{ _id: 'broken', name: 'Broken', subscriptions: [null] }],
  })), /Invalid backup profiles/)
  // A separate profile whose ID can't name its datastores would share the others' data.
  await assert.rejects(readUnifiedBackup(createUnifiedBackup({
    ...data,
    profiles: [{ _id: 'é'.repeat(33), name: 'Separate', separate: true, subscriptions: [] }],
  })), /Invalid backup profiles/)
  // Only the main profile may lack a name; sorting reads every other name.
  await assert.rejects(readUnifiedBackup(createUnifiedBackup({
    ...data,
    profiles: [{ _id: 'unnamed', name: null, subscriptions: [] }],
  })), /Invalid backup profiles/)
  // The profile editor doesn't allow an empty name either.
  await assert.rejects(readUnifiedBackup(createUnifiedBackup({
    ...data,
    profiles: [{ _id: 'empty', name: '', subscriptions: [] }],
  })), /Invalid backup profiles/)
  await readUnifiedBackup(createUnifiedBackup({
    ...data,
    profiles: [{ _id: MAIN_PROFILE_ID, name: null, subscriptions: [] }],
  }))
  await assert.rejects(readUnifiedBackup(createUnifiedBackup({
    ...data,
    playlists: [{ _id: 'broken', playlistName: 'Broken', videos: [null] }],
  })), /Invalid backup playlists/)
})

test('rejects non-finite history timestamps and progress', async () => {
  const files = Object.fromEntries(Object.entries(dataBeforeManifestList).map(([section, value]) => [`${section}.json`, strToU8(JSON.stringify(value))]))
  files['manifest.json'] = strToU8('{"format":"opentubex-backup","version":1}')
  files['history.json'] = strToU8('[{"videoId":"abcdefghijk","timeWatched":1e400,"watchProgress":1e400}]')
  await assert.rejects(readUnifiedBackup(new Blob([zipSync(files)])), /Invalid backup history/)
})

test('rejects malformed watch statistics before a datastore write', () => {
  assert.throws(() => validateBackupWatchStats({ records: null, adjustment: null }), /Invalid backup watchStats/)
  assert.throws(() => validateBackupWatchStats({ records: [{ date: 'bad', seconds: 42 }], adjustment: null }), /Invalid backup watchStats/)
  assert.throws(() => validateBackupWatchStats({ records: [{ date: '0000-00-00', seconds: 42 }], adjustment: null }), /Invalid backup watchStats/)
  assert.throws(() => validateBackupWatchStats({ records: [{ date: '2026-02-31', seconds: 42 }], adjustment: null }), /Invalid backup watchStats/)
  assert.throws(() => validateBackupWatchStats({ records: [{ date: '2026-09-26', seconds: -1 }], adjustment: null }), /Invalid backup watchStats/)
  assert.throws(() => validateBackupWatchStats({ records: [], adjustment: [] }), /Invalid backup watchStats/)
  assert.doesNotThrow(() => validateBackupWatchStats(data.watchStats))
})

test('rejects backup versions the importer cannot read', async () => {
  const files = Object.fromEntries(BACKUP_SECTIONS.map(section => [`${section}.json`, strToU8(JSON.stringify(data[section]))]))
  files['manifest.json'] = strToU8('{"format":"opentubex-backup","version":3}')
  await assert.rejects(readUnifiedBackup(new Blob([zipSync(files)])), /Unsupported backup version/)
})

test('backups keep each separate profile’s data apart from the shared data', async () => {
  const profileData = {
    separate: { history: [{ videoId: 'zyxwvutsrqp', timeWatched: 2 }], searchHistory: [{ _id: 'other', query: 'news', lastUpdatedAt: 2 }] },
  }
  const result = await readUnifiedBackup(createUnifiedBackup({ ...data, profileData }))
  // Older versions refuse these archives instead of restoring part of them.
  assert.equal(result.manifest.version, 2)
  assert.deepEqual(result.data, { ...data, profileData })

  // Only the selected sections of each profile go into the archive.
  const partial = await readUnifiedBackup(createUnifiedBackup({ history: data.history, profileData }))
  assert.deepEqual(partial.data, { history: data.history, profileData: { separate: { history: profileData.separate.history } } })

  // Older versions must not restore a separate profile as one that shares its data.
  const profiles = [...data.profiles, { _id: 'separate', name: 'Kids', separate: true, subscriptions: [] }]
  const profilesOnly = await readUnifiedBackup(createUnifiedBackup({ profiles }))
  assert.equal(profilesOnly.manifest.version, 2)
  assert.deepEqual(profilesOnly.data, { profiles })

  // Profile data under an ID that can't name its datastores, or the main
  // profile's, could only fail partway through a restore.
  for (const id of ['x'.repeat(65), MAIN_PROFILE_ID]) {
    await assert.rejects(
      readUnifiedBackup(createUnifiedBackup({ history: data.history, profileData: { [id]: { history: [] } } })),
      /Invalid backup sections/
    )
  }

  const files = unzipSync(new Uint8Array(await createUnifiedBackup({ ...data, profileData }).arrayBuffer()))
  files['profile-data/0/history.json'] = strToU8('[{"timeWatched":2}]')
  await assert.rejects(readUnifiedBackup(new Blob([zipSync(files)])), /Invalid backup history/)
  delete files['profile-data/0/history.json']
  await assert.rejects(readUnifiedBackup(new Blob([zipSync(files)])), /missing or unexpected files/)
})

test('merges subscriptions and playlist videos without dropping local entries', () => {
  const currentProfile = { _id: 'main', name: 'Local', subscriptions: [{ id: 'local' }] }
  const incomingProfile = { _id: 'main', name: 'Imported', subscriptions: [{ id: 'imported' }] }
  assert.deepEqual(mergeBackupProfile(currentProfile, incomingProfile).subscriptions.map(channel => channel.id), ['local', 'imported'])

  const currentPlaylist = { _id: 'favorites', playlistName: 'Local', videos: [{ videoId: 'local', timeAdded: 1 }] }
  const incomingPlaylist = { _id: 'favorites', playlistName: 'Imported', videos: [{ videoId: 'imported', timeAdded: 2 }] }
  const merged = mergeBackupPlaylist(currentPlaylist, incomingPlaylist)
  assert.deepEqual(merged.videos.map(video => video.videoId), ['local', 'imported'])
  assert.deepEqual(mergeBackupPlaylist(merged, incomingPlaylist).videos, merged.videos)

  const protectedLocal = { ...currentPlaylist, protected: true }
  const unprotectedImport = { ...incomingPlaylist, protected: false }
  assert.equal(mergeBackupPlaylist(protectedLocal, unprotectedImport).protected, true)
})

test('clears a conflicting adjustment when both sets contain watch-time estimates', () => {
  const estimated = [{ date: '2026-09-26', seconds: 42, historyEstimateApplied: true }]
  assert.equal(mergeBackupWatchStatsAdjustment(estimated, { defaultSpeed: 2 }, estimated, null), null)
  assert.deepEqual(mergeBackupWatchStatsAdjustment(estimated, { defaultSpeed: 2 }, estimated, { defaultSpeed: 2 }), { defaultSpeed: 2 })
  assert.deepEqual(mergeBackupWatchStatsAdjustment(estimated, { defaultSpeed: 2 }, [], null), { defaultSpeed: 2 })
})

test('older backups cannot reduce watch progress or daily watch time', () => {
  const currentHistory = { videoId: 'abcdefghijk', timeWatched: 20, watchProgress: 90, isWatched: true, title: 'Latest' }
  const olderHistory = { videoId: 'abcdefghijk', timeWatched: 10, watchProgress: 30, isWatched: false, title: 'Old' }
  assert.deepEqual(mergeBackupHistoryRecord(currentHistory, olderHistory), currentHistory)
  assert.deepEqual(mergeBackupHistoryRecord(olderHistory, currentHistory), currentHistory)

  // `updateWatchProgress` can save progress for a video before its history record exists
  const progressOnly = { videoId: 'abcdefghijk', watchProgress: 95 }
  assert.deepEqual(mergeBackupHistoryRecord(progressOnly, olderHistory), { ...olderHistory, watchProgress: 95 })

  const currentStats = { date: '2026-09-26', seconds: 90 }
  const olderStats = { date: '2026-09-26', seconds: 30 }
  assert.deepEqual(mergeBackupWatchStatsRecord(currentStats, olderStats), currentStats)
  assert.deepEqual(mergeBackupWatchStatsRecord(olderStats, currentStats), currentStats)
})

test('merges playlist videos like comparing each with every saved one', () => {
  // The previous quadratic merge, kept as the reference behavior.
  const reference = (current, imported) => {
    const videos = [...current.videos]
    for (const video of imported.videos) {
      const exists = videos.some(saved => video.playlistItemId != null
        ? saved.playlistItemId === video.playlistItemId
        : saved.videoId === video.videoId && saved.timeAdded === video.timeAdded)
      if (!exists) videos.push(video)
    }
    return videos
  }
  let seed = 7
  const random = (limit) => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed % limit
  }
  const video = () => ({
    videoId: `video${random(20)}`,
    timeAdded: random(4),
    ...(random(3) === 0 ? {} : { playlistItemId: `item${random(30)}` })
  })
  for (let run = 0; run < 50; run++) {
    const current = { _id: 'playlist', videos: Array.from({ length: random(40) }, video) }
    const imported = { _id: 'playlist', videos: Array.from({ length: random(40) }, video) }
    assert.deepEqual(mergeBackupPlaylist(current, imported).videos, reference(current, imported))
  }

  const large = count => ({
    _id: 'large',
    videos: Array.from({ length: count }, (_, index) => ({ videoId: `video${index}`, timeAdded: index, playlistItemId: `item${index}` }))
  })
  const merged = mergeBackupPlaylist(large(20_000), { ...large(20_000), videos: large(30_000).videos.slice(10_000) })
  assert.equal(merged.videos.length, 30_000)
})

test('restored playlist options become a new local edit so sync keeps them', () => {
  const current = { _id: 'playlist', videos: [], shuffleByDefault: true, preferencesUpdatedAt: 20 }
  const backup = { _id: 'playlist', videos: [], shuffleByDefault: false, preferencesUpdatedAt: 10 }
  assert.ok(mergeBackupPlaylist(current, backup).preferencesUpdatedAt > 20)
  // Unchanged options keep their edit time instead of the backup's older one.
  assert.equal(mergeBackupPlaylist(current, { ...backup, shuffleByDefault: true }).preferencesUpdatedAt, 20)
  assert.ok(mergeBackupPlaylist(undefined, backup).preferencesUpdatedAt > 10)
  assert.equal(Object.hasOwn(mergeBackupPlaylist(undefined, { _id: 'old', videos: [] }), 'preferencesUpdatedAt'), false)

  // The removal threshold has its own edit time.
  const restored = mergeBackupPlaylist({ ...current, removeWatchedVideosThreshold: null, watchedThresholdUpdatedAt: 30 },
    { ...backup, shuffleByDefault: true, removeWatchedVideosThreshold: 100, watchedThresholdUpdatedAt: 5 })
  assert.equal(restored.preferencesUpdatedAt, 20)
  assert.ok(restored.watchedThresholdUpdatedAt > 30)
})

test('a backup search with a time that is not a finite timestamp is invalid', () => {
  // A legacy search without a time still restores, and one without a query,
  // whose ID is the query.
  validateUnifiedBackup({ searchHistory: [{ _id: 'search', query: 'music' }, { _id: 'music', lastUpdatedAt: 1 }] })
  for (const lastUpdatedAt of ['tomorrow', Number.NaN, -1, null]) {
    assert.throws(
      () => validateUnifiedBackup({ searchHistory: [{ _id: 'search', query: 'music', lastUpdatedAt }] }),
      /Invalid backup searchHistory/
    )
  }
})

test('separate profile data without its profile cannot restore', () => {
  const backup = {
    profiles: [{ _id: 'separate', name: 'Separate', separate: true, subscriptions: [] }],
    profileData: { separate: { history: [{ videoId: 'abcdefghijk', timeWatched: 1 }] } },
  }
  const selected = new Set(['history'])
  // The profile is not on this device and its section is not selected.
  assert.deepEqual(unrestorableBackupProfileIds(backup, selected, []), ['separate'])
  // Restoring the profile creates it as a separate one.
  assert.deepEqual(unrestorableBackupProfileIds(backup, new Set(['profiles', 'history']), []), [])
  // A profile that shares its data here keeps sharing it after the restore.
  assert.deepEqual(
    unrestorableBackupProfileIds(backup, new Set(['profiles', 'history']), [{ _id: 'separate' }]),
    ['separate']
  )
  assert.deepEqual(
    unrestorableBackupProfileIds(backup, selected, [{ _id: 'separate', separate: true }]),
    []
  )
  // Nothing of the profile's data is selected.
  assert.deepEqual(unrestorableBackupProfileIds(backup, new Set(['playlists']), []), [])
  // A selected section that holds nothing loses nothing when skipped.
  assert.deepEqual(
    unrestorableBackupProfileIds({ profileData: { separate: { history: [], watchStats: { records: [], adjustment: null } } } }, new Set(['history', 'watchStats']), []),
    []
  )
})

test('a backup setting with a nested __proto__ key is invalid', () => {
  for (const settings of [
    JSON.parse('{"__proto__":{"polluted":true}}'),
    JSON.parse('{"subscriptionChannelSettings":{"channel":{"__proto__":{"polluted":true}}}}'),
    JSON.parse('{"profileSettings":{"__proto__":{}}}'),
    { customThemes: [JSON.parse('{"__proto__":{"polluted":true}}')] },
  ]) {
    assert.throws(() => validateUnifiedBackup({ settings }), /Invalid backup settings/)
  }
  assert.equal({}.polluted, undefined)
  validateUnifiedBackup({ settings: { subscriptionChannelSettings: { channel: { notify: true } } } })
})

test('a backup thumbnail or profile icon of absurd size is invalid', () => {
  // Thumbnails are image addresses and profile icons are 256-pixel data URLs;
  // a giant one would be stored as-is and carried into every later backup.
  const giantThumbnail = `https://example.com/${'a'.repeat(8192)}`
  const giantIcon = `data:image/webp;base64,${'A'.repeat(1024 * 1024)}`
  assert.throws(
    () => validateUnifiedBackup({ profiles: [{ _id: MAIN_PROFILE_ID, name: null, icon: { type: 'image', value: giantIcon }, subscriptions: [] }] }),
    /Invalid backup profiles/
  )
  assert.throws(
    () => validateUnifiedBackup({ profiles: [{ _id: MAIN_PROFILE_ID, name: null, subscriptions: [{ id: 'channel', thumbnail: giantThumbnail }] }] }),
    /Invalid backup profiles/
  )
  assert.throws(
    () => validateUnifiedBackup({ playlists: [{ _id: 'list', playlistName: 'List', videos: [{ videoId: 'abcdefghijk', thumbnail: giantThumbnail }] }] }),
    /Invalid backup playlists/
  )
  assert.throws(
    () => validateUnifiedBackup({ history: [{ videoId: 'abcdefghijk', thumbnail: giantThumbnail }] }),
    /Invalid backup history/
  )
  assert.throws(
    () => validateUnifiedBackup({ history: [{ videoId: 'abcdefghijk', thumbnail: { url: 'https://example.com/a.jpg' } }] }),
    /Invalid backup history/
  )
  // Saved playlists and pinned comment copies carry thumbnails the same way.
  const bookmark = thumbnailUrl => ({
    playlist: { id: 'list', title: 'List', thumbnail_url: thumbnailUrl },
    uploader: { id: 'channel', name: 'Channel', avatar: 'https://example.com/a.jpg' }
  })
  assert.throws(
    () => validateUnifiedBackup({ settings: { playlistBookmarks: [bookmark(giantThumbnail)] } }),
    /Invalid backup settings/
  )
  assert.throws(
    () => validateUnifiedBackup({
      profiles: [{ _id: MAIN_PROFILE_ID, name: null, subscriptions: [], playlistBookmarks: [{ ...bookmark(null), uploader: { id: 'channel', name: 'Channel', avatar: giantThumbnail } }] }]
    }),
    /Invalid backup profiles/
  )
  for (const settings of [
    { pinnedChannels: [{ id: 'channel', thumbnail: giantThumbnail }] },
    { pinnedChannelMetadata: { channel: { thumbnail: giantThumbnail } } },
    { timestampNotes: [{ id: 'note', thumbnail: giantThumbnail }] },
    { followedChannels: [{ id: 'channel', avatar: giantThumbnail }] },
    { followedRssFeeds: [{ url: 'https://example.com/feed', avatar: giantThumbnail }] },
  ]) {
    assert.throws(() => validateUnifiedBackup({ settings }), /Invalid backup settings/)
  }
  assert.throws(
    () => validateUnifiedBackup({
      commentPins: [{
        _id: 'abcdefghijk',
        commentIds: ['comment'],
        commentSnapshots: [{ id: 'comment', replies: [{ id: 'reply', authorThumb: giantThumbnail, replies: [] }] }]
      }]
    }),
    /Invalid backup commentPins/
  )
  assert.throws(
    () => validateUnifiedBackup({
      commentPins: [{
        _id: 'abcdefghijk',
        commentIds: ['comment'],
        commentSnapshots: [{ id: 'comment', imageAttachment: { image: { sources: [{ url: giantThumbnail }] } }, replies: [] }]
      }]
    }),
    /Invalid backup commentPins/
  )
  // Ordinary thumbnails, a missing one, and a small icon still restore,
  // as do ones exactly at the limits.
  validateUnifiedBackup({
    profiles: [{ _id: MAIN_PROFILE_ID, name: null, icon: { type: 'image', value: 'A'.repeat(1024 * 1024) }, subscriptions: [] }],
    history: [{ videoId: 'abcdefghijk', thumbnail: 'a'.repeat(8192) }],
  })
  validateUnifiedBackup({
    profiles: [{ _id: MAIN_PROFILE_ID, name: null, icon: { type: 'image', value: 'data:image/webp;base64,AA==' }, subscriptions: [{ id: 'channel', thumbnail: null }, { id: 'other' }] }],
    playlists: [{ _id: 'list', playlistName: 'List', videos: [{ videoId: 'abcdefghijk', thumbnail: 'https://i.ytimg.com/vi/abcdefghijk/default.jpg' }] }],
    history: [{ videoId: 'abcdefghijk', thumbnail: 'https://i.ytimg.com/vi/abcdefghijk/default.jpg' }, { videoId: 'lmnopqrstuv' }],
    settings: { playlistBookmarks: [bookmark('https://i.ytimg.com/vi/abcdefghijk/default.jpg')] },
    commentPins: [{
      _id: 'abcdefghijk',
      commentIds: ['comment'],
      commentSnapshots: [{ id: 'comment', authorThumb: 'https://example.com/a.jpg', replies: [] }]
    }],
  })
})

test('a backup name, title or description of absurd size is invalid', () => {
  // Names and titles are made far shorter than this, and descriptions and
  // comment text too; a giant one would be stored as-is and carried into
  // every later backup, as a giant thumbnail would.
  const giantName = 'a'.repeat(1001)
  const giantDescription = 'a'.repeat(20_001)
  const giantId = 'a'.repeat(8193)
  assert.throws(
    () => validateUnifiedBackup({ profiles: [{ _id: 'profile', name: giantName, subscriptions: [] }] }),
    /Invalid backup profiles/
  )
  assert.throws(
    () => validateUnifiedBackup({ profiles: [{ _id: MAIN_PROFILE_ID, name: null, subscriptions: [{ id: 'channel', name: giantName }] }] }),
    /Invalid backup profiles/
  )
  assert.throws(
    () => validateUnifiedBackup({ playlists: [{ _id: 'list', playlistName: giantName, videos: [] }] }),
    /Invalid backup playlists/
  )
  assert.throws(
    () => validateUnifiedBackup({ playlists: [{ _id: 'list', playlistName: 'List', description: giantDescription, videos: [] }] }),
    /Invalid backup playlists/
  )
  assert.throws(
    () => validateUnifiedBackup({ playlists: [{ _id: 'list', playlistName: 'List', videos: [{ videoId: 'abcdefghijk', title: giantName }] }] }),
    /Invalid backup playlists/
  )
  assert.throws(
    () => validateUnifiedBackup({ playlists: [{ _id: 'list', playlistName: 'List', videos: [{ videoId: giantId }] }] }),
    /Invalid backup playlists/
  )
  assert.throws(
    () => validateUnifiedBackup({ history: [{ videoId: 'abcdefghijk', title: giantName }] }),
    /Invalid backup history/
  )
  assert.throws(
    () => validateUnifiedBackup({ history: [{ videoId: 'abcdefghijk', author: giantName }] }),
    /Invalid backup history/
  )
  assert.throws(
    () => validateUnifiedBackup({ history: [{ videoId: 'abcdefghijk', title: { text: 'Title' } }] }),
    /Invalid backup history/
  )
  assert.throws(
    () => validateUnifiedBackup({
      commentPins: [{
        _id: 'abcdefghijk',
        commentIds: ['comment'],
        commentSnapshots: [{ id: 'comment', author: 'Author', text: 'Text', replies: [{ id: 'reply', author: 'Author', text: giantDescription, replies: [] }] }]
      }]
    }),
    /Invalid backup commentPins/
  )
  assert.throws(
    () => validateUnifiedBackup({
      commentPins: [{
        _id: 'abcdefghijk',
        commentIds: ['comment'],
        commentSnapshots: [{ id: 'comment', author: giantName, text: 'Text', replies: [] }]
      }]
    }),
    /Invalid backup commentPins/
  )
  assert.throws(
    () => validateUnifiedBackup({
      watchStats: { records: [{ date: '2026-09-26', seconds: 1, channels: [{ id: 'channel', name: giantName }] }], adjustment: null }
    }),
    /Invalid backup watchStats/
  )
  // The settings' own lists and saved playlists carry names and titles the
  // same way, in a profile's own settings too.
  for (const settings of [
    { playlistBookmarks: [{ playlist: { id: 'list', title: giantName }, uploader: { id: 'channel', name: 'Channel' } }] },
    { playlistBookmarks: [{ playlist: { id: 'list', title: 'List', description: giantDescription }, uploader: { id: 'channel', name: 'Channel' } }] },
    { pinnedChannels: [{ id: 'channel', name: giantName }] },
    { pinnedChannelMetadata: { channel: { name: giantName } } },
    { timestampNotes: [{ id: 'note', title: 'Title', text: 'a'.repeat(5001) }] },
    { timestampNotes: [{ id: 'note', title: giantName, text: 'Note' }] },
    { followedChannels: [{ platform: 'peertube', id: 'channel', name: giantName }] },
    { followedRssFeeds: [{ url: 'https://example.com/feed', title: giantName }] },
    { profileSettings: { profile: { pinnedChannels: [{ id: 'channel', name: giantName }] } } },
  ]) {
    assert.throws(() => validateUnifiedBackup({ settings }), /Invalid backup settings/)
  }
  assert.throws(
    () => validateUnifiedBackup({
      profiles: [{
        _id: MAIN_PROFILE_ID,
        name: null,
        subscriptions: [],
        playlistBookmarks: [{ playlist: { id: 'list', title: 'List' }, uploader: { id: 'channel', name: giantName } }]
      }]
    }),
    /Invalid backup profiles/
  )
  // Ordinary names, titles and descriptions still restore, as do ones
  // exactly at the limits and a long history description, which is cut as
  // the record is saved.
  validateUnifiedBackup({
    profiles: [{ _id: 'profile', name: 'a'.repeat(1000), subscriptions: [{ id: 'channel', name: 'Channel' }] }],
    playlists: [{ _id: 'list', playlistName: 'List', description: 'a'.repeat(20_000), videos: [{ videoId: 'abcdefghijk', title: 'Title', author: 'Author' }] }],
    history: [{ videoId: 'abcdefghijk', title: 'Title', author: 'Author', description: 'a'.repeat(20_001) }],
    settings: { timestampNotes: [{ id: 'note', title: 'Title', channelName: 'Channel', text: 'a'.repeat(5000) }] },
    commentPins: [{
      _id: 'abcdefghijk',
      commentIds: ['comment'],
      commentSnapshots: [{ id: 'comment', author: 'Author', text: 'a'.repeat(20_000), replies: [] }]
    }],
    watchStats: { records: [{ date: '2026-09-26', seconds: 1, channels: [{ id: 'channel', name: 'Channel', videos: ['abcdefghijk'] }] }], adjustment: null },
  })
})

test('a name saved as its own long ID or address still restores, other giant fields do not', () => {
  // Untitled media from other sites and unnamed channels are saved under
  // their address or ID, which can pass the name limit on its own.
  const longId = `https://example.com/${'a'.repeat(2000)}`
  validateUnifiedBackup({
    profiles: [{ _id: MAIN_PROFILE_ID, name: null, subscriptions: [{ id: longId, name: longId }] }],
    playlists: [{ _id: 'list', playlistName: 'List', videos: [{ videoId: longId, title: longId }] }],
    history: [{ videoId: longId, title: longId }],
    settings: {
      pinnedChannels: [{ id: longId, name: longId }],
      followedChannels: [{ platform: 'peertube', id: longId, name: longId }],
      timestampNotes: [{ id: 'note', videoId: longId, externalUrl: longId, title: longId, text: 'Note' }],
    },
  })
  const giantName = 'a'.repeat(1001)
  const giantId = 'a'.repeat(8193)
  assert.throws(
    () => validateUnifiedBackup({ history: [{ videoId: 'abcdefghijk', title: 'Title', authorThumbnail: giantId }] }),
    /Invalid backup history/
  )
  assert.throws(
    () => validateUnifiedBackup({
      commentPins: [{
        _id: 'abcdefghijk',
        commentIds: ['comment'],
        commentSnapshots: [{ id: 'comment', author: 'Author', text: 'Text', dataType: giantName, replies: [] }]
      }]
    }),
    /Invalid backup commentPins/
  )
  for (const settings of [
    { pinnedChannels: [{ id: 'channel', name: 'Channel', channelId: giantId }] },
    { pinnedChannels: [{ id: 'channel', name: 'Channel', platform: giantName }] },
  ]) {
    assert.throws(() => validateUnifiedBackup({ settings }), /Invalid backup settings/)
  }
})

test('a backup settings list, unknown field or object key of absurd size is invalid', () => {
  // Groups, the block lists and the other settings lists restore as they
  // are, as does a field this version doesn't know, so a giant name, ID or
  // text in one would be stored and carried into every later backup.
  const giantName = 'a'.repeat(1001)
  const giantId = 'a'.repeat(8193)
  const giantText = 'a'.repeat(20_001)
  for (const settings of [
    { subscriptionGroups: [{ id: 'group', name: giantName, channelIds: [] }] },
    { playlistGroups: [{ id: 'group', name: 'Group', playlistIds: [giantId] }] },
    { subscriptionGroups: [{ id: 'group', name: 'Group', channelIds: [], icon: { type: 'emoji', value: giantName } }] },
    { channelsHidden: JSON.stringify([{ name: 'channel', preferredName: giantName, icon: '' }]) },
    { channelsHidden: JSON.stringify([{ name: 'channel', preferredName: 'Channel', icon: giantId }]) },
    { channelsHidden: JSON.stringify([giantId]) },
    { videosHidden: JSON.stringify([{ videoId: 'abcdefghijk', title: giantName, author: 'Author' }]) },
    { forbiddenTitles: JSON.stringify([giantText]) },
    { contextMenuSearchEngines: JSON.stringify([{ id: 'custom-1', name: 'Engine', url: giantId }]) },
    { quickPlaybackSpeedBarOptions: JSON.stringify([{ speed: 1, name: giantName }]) },
    { pinnedPlaylistIds: [giantId] },
    { sponsorBlockChannelWhitelist: [giantId] },
    { sponsorBlockDraftSegmentsByVideoId: { abcdefghijk: [{ id: giantId, category: 'sponsor' }] } },
    { sponsorBlockSponsor: { color: giantName, skip: 'autoSkip' } },
    { sponsorBlockUrl: giantId },
    // No setting this version knows, so a newer one's giant text, a giant
    // key naming a channel, and a giant entry or key inside a JSON string
    // setting are caught by the same caps.
    { futureSetting: giantText },
    { customThemes: [{ name: 'Theme', css: giantText }] },
    { subscriptionChannelSettings: { channel: { note: giantText } } },
    { pinnedChannelMetadata: { [giantId]: { name: 'Channel' } } },
    { channelPlaybackSpeeds: JSON.stringify({ channel: giantText }) },
    { channelPlaybackSpeeds: JSON.stringify({ [giantId]: 1.5 }) },
    { profileSettings: { profile: { subscriptionGroups: [{ id: 'group', name: giantName, channelIds: [] }] } } },
  ]) {
    assert.throws(() => validateUnifiedBackup({ settings }), /Invalid backup settings/)
  }
  // An unknown field of a record and a giant key in one, the same way.
  assert.throws(
    () => validateUnifiedBackup({ history: [{ videoId: 'abcdefghijk', futureField: giantText }] }),
    /Invalid backup history/
  )
  assert.throws(
    () => validateUnifiedBackup({ playlists: [{ _id: 'list', playlistName: 'List', videos: [], [giantId]: true }] }),
    /Invalid backup playlists/
  )
  // Ordinary groups and block lists still restore, as do ones exactly at
  // the limits, a JSON string setting that many entries make long, a
  // hidden video titled by its long address, and a long history
  // description, which is cut as the record is saved.
  const longId = `https://example.com/${'a'.repeat(2000)}`
  validateUnifiedBackup({
    settings: {
      subscriptionGroups: [{ id: 'group', name: 'a'.repeat(1000), channelIds: ['a'.repeat(8192)] }],
      channelsHidden: JSON.stringify(Array.from({ length: 2000 }, (_, index) =>
        ({ name: `channel${index}`, preferredName: `Channel ${index}`, icon: 'https://example.com/a.jpg' }))),
      videosHidden: JSON.stringify([{ videoId: longId, title: longId, author: 'Author' }]),
      forbiddenTitles: JSON.stringify(['a'.repeat(20_000)]),
      channelPlaybackSpeeds: JSON.stringify(Object.fromEntries(
        Array.from({ length: 5000 }, (_, index) => [`channel${index}`, 1.5]))),
      pinnedChannelMetadata: { ['a'.repeat(8192)]: { name: 'Channel' } },
      futureSetting: 'a'.repeat(20_000),
    },
    history: [{ videoId: 'abcdefghijk', description: giantText, futureField: 'a'.repeat(20_000) }],
  })
})

test('a playlist thumbnail data URL and a legacy long search still restore', () => {
  // A playlist's own thumbnail is a data URL far past the text bound,
  // kept to its own size where it is made; a search saved before its
  // query was cut is cut as the entry is merged instead.
  const thumbnail = `data:image/webp;base64,${'a'.repeat(100_000)}`
  validateUnifiedBackup({
    playlists: [{ _id: 'list', playlistName: 'List', videos: [], customThumbnail: thumbnail }],
    searchHistory: [{
      _id: 'x'.repeat(30_000),
      query: 'x'.repeat(30_000),
      title: 'x'.repeat(30_000),
      lastUpdatedAt: 1
    }]
  })
  assert.throws(
    () => validateUnifiedBackup({
      playlists: [{
        _id: 'list',
        playlistName: 'List',
        videos: [],
        customThumbnail: 'a'.repeat(2_000_001)
      }]
    }),
    /Invalid backup playlists/
  )
})
