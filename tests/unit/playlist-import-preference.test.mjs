import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

import * as playlistPreferences from '../../src/renderer/helpers/playlist-preferences-sync.js'
import { mergeSourceRead } from '../../src/renderer/helpers/playlist-source.js'
import { isRecord } from '../../src/sharedUtils.js'
import { normalizeImportedPlaylistVideos } from '../../src/renderer/helpers/externalMediaHistory.js'
import { mergeImportedPlaylist } from '../../src/renderer/helpers/unifiedBackup.js'

// Older sources pick through utils.js, newer ones through the platform files module.
const pickers = pick => ({ pickFilesWithPicker: pick, platformFiles: { pickFiles: pick } })

const source = await readFile(new URL('../../src/renderer/components/Settings/Data/DataSettings.vue', import.meta.url), 'utf8')
const importSource = source.slice(source.indexOf('async function importPlaylists()'), source.indexOf('async function exportPlaylists()'))
// Imports stop after a profile switch, which these tests do not make.
const importScope = { getDataScope: () => null, importScopeChanged: () => false, checkImportScope: () => {} }
const takeoutSource = source.slice(source.indexOf('async function importExternalPlaylist('), source.indexOf('async function normalizeImportedPlaylistThumbnail('))

for (const [preference, existing] of [[undefined, true], [false, true], [true, false]]) {
  test(`playlist import retains preference ${preference} with an existing playlist ${existing}`, async () => {
    const imported = { _id: 'custom', playlistName: 'My playlist', videos: [{ videoId: 'new-a', title: 'A', lengthSeconds: 60, timeAdded: 1 }, { videoId: 'new-b', title: 'B', lengthSeconds: 60, timeAdded: 1 }], ...(preference === undefined ? {} : { addVideosToTop: preference }) }
    const current = { _id: 'custom', playlistName: 'My playlist', videos: [{ videoId: 'existing', title: 'Existing', lengthSeconds: 60, timeAdded: 1 }], addVideosToTop: true }
    const toasts = []
    const writes = []
    const run = vm.runInNewContext(importSource + '\nimportPlaylists', {
      // Only playlist databases
      detectImportFormat: () => null,
      isRecord,
      normalizeImportedPlaylistVideos,
      ...playlistPreferences,
      mergeSourceRead,
      ...importScope,
      allPlaylists: { value: existing ? [current] : [] },
      ...pickers(async () => [{ name: 'playlist.db', text: async () => JSON.stringify(imported) }]),
      IMPORT_DIRECTORY_ID: 'import',
      START_IN_DIRECTORY: 'documents',
      parseImportedLineDelimitedJson: data => [JSON.parse(data)],
      normalizeImportedPlaylistThumbnail: async () => {},
      isJsonObject: value => value !== null && typeof value === 'object' && !Array.isArray(value),
      deepCopy: structuredClone,
      processToBeAddedPlaylistVideo: () => {},
      store: {
        dispatch: async (action, payload) => {
          writes.push({ action, payload })
          // The datastore merges into the saved playlist when it writes.
          return action === 'mergeImportedPlaylist' ? mergeImportedPlaylist(current, payload.playlist, payload.mode) : true
        },
      },
      showToast: value => toasts.push(value),
      createImportWarnings: () => message => toasts.push({ message }),
      t: value => value,
      console,
    })
    await run()
    assert.equal(writes.length, 1)
    const playlist = existing ? mergeImportedPlaylist(current, writes[0].payload.playlist, writes[0].payload.mode) : writes[0].payload[0]
    assert.equal(playlist.addVideosToTop, preference === undefined && existing ? true : preference)
    assert.ok(toasts.every(toast => !toast.message.includes('Unknown data key')))
    const expected = !existing ? ['new-a', 'new-b'] : playlist.addVideosToTop ? ['new-a', 'new-b', 'existing'] : ['existing', 'new-a', 'new-b']
    assert.deepEqual(Array.from(playlist.videos, video => video.videoId), expected)
  })
}

for (const addVideosToTop of [false, true]) {
  test(`Takeout merges retain existing duplicates and insert only new entries with top insertion ${addVideosToTop}`, async () => {
    const current = {
      _id: 'custom',
      playlistName: 'My playlist',
      addVideosToTop,
      videos: [{ videoId: 'existing', timeAdded: 1, playlistItemId: 'first' }, { videoId: 'existing', timeAdded: 1, playlistItemId: 'duplicate' }],
    }
    let saved
    const run = vm.runInNewContext(takeoutSource + '\nimportExternalPlaylist', {
      allPlaylists: { value: [current] },
      deepCopy: structuredClone,
      processToBeAddedPlaylistVideo: () => {},
      store: { dispatch: async (action, payload) => { assert.equal(action, 'mergeImportedPlaylist'); saved = mergeImportedPlaylist(current, payload.playlist, payload.mode); return saved } },
    })
    await run({ playlistName: 'My playlist', videos: [{ videoId: 'existing', timeAdded: 1 }, { videoId: 'new-a', timeAdded: 2 }, { videoId: 'new-b', timeAdded: 3 }, { videoId: 'new-a', timeAdded: 2 }] })
    const expected = addVideosToTop ? ['new-a', 'new-b', 'existing', 'existing'] : ['existing', 'existing', 'new-a', 'new-b']
    assert.deepEqual(Array.from(saved.videos, video => video.videoId), expected)
    assert.deepEqual(Array.from(saved.videos.filter(video => video.videoId === 'existing'), video => video.playlistItemId), ['first', 'duplicate'])
    assert.deepEqual(current.videos.map(video => video.playlistItemId), ['first', 'duplicate'])
  })
}

test('playlist import applies each picked database file to the previous file\'s result', async () => {
  const playlists = { value: [{ _id: 'custom', playlistName: 'My playlist', videos: [] }] }
  const file = videoId => ({
    name: `${videoId}.db`,
    text: async () => JSON.stringify({ _id: 'custom', playlistName: 'My playlist', videos: [{ videoId, title: videoId, lengthSeconds: 60, timeAdded: 1 }] }),
  })
  const run = vm.runInNewContext(importSource + '\nimportPlaylists', {
    // Only playlist databases
    detectImportFormat: () => null,
    isRecord,
    normalizeImportedPlaylistVideos,
    ...playlistPreferences,
    mergeSourceRead,
    ...importScope,
    allPlaylists: playlists,
    ...pickers(async () => [file('first'), file('second')]),
    IMPORT_DIRECTORY_ID: 'import',
    START_IN_DIRECTORY: 'documents',
    parseImportedLineDelimitedJson: data => [JSON.parse(data)],
    normalizeImportedPlaylistThumbnail: async () => {},
    isJsonObject: value => value !== null && typeof value === 'object' && !Array.isArray(value),
    deepCopy: structuredClone,
    processToBeAddedPlaylistVideo: () => {},
    // Saves finish after the dispatch returns, like the datastore round trip
    store: {
      dispatch: async (action, payload) => {
        await new Promise(resolve => setImmediate(resolve))
        assert.equal(action, 'mergeImportedPlaylist')
        const saved = mergeImportedPlaylist(playlists.value[0], payload.playlist, payload.mode)
        playlists.value = [saved]
        return saved
      },
    },
    showToast: () => {},
    createImportWarnings: () => () => {},
    t: value => value,
    console,
  })
  await run()
  assert.deepEqual(playlists.value[0].videos.map(video => video.videoId), ['first', 'second'])
})

test('playlist import reports a malformed database file and continues with the next one', async () => {
  const toasts = []
  const writes = []
  const run = vm.runInNewContext(importSource + '\nimportPlaylists', {
    // Only playlist databases
    detectImportFormat: () => null,
    isRecord,
    normalizeImportedPlaylistVideos,
    ...playlistPreferences,
    mergeSourceRead,
    ...importScope,
    allPlaylists: { value: [] },
    ...pickers(async () => [
      { name: 'broken.db', text: async () => '[not json]' },
      { name: 'valid.db', text: async () => JSON.stringify({ playlistName: 'Valid', videos: [] }) },
    ]),
    IMPORT_DIRECTORY_ID: 'import',
    START_IN_DIRECTORY: 'documents',
    parseImportedLineDelimitedJson: data => [JSON.parse(data)],
    normalizeImportedPlaylistThumbnail: async () => {},
    isJsonObject: value => value !== null && typeof value === 'object' && !Array.isArray(value),
    store: { dispatch: async (action, payload) => writes.push({ action, payload }) },
    showToast: value => toasts.push(value.message),
    createImportWarnings: () => message => toasts.push(message),
    t: value => value,
    console: { error: () => {} },
  })
  await run()
  assert.deepEqual(writes.map(({ payload }) => Array.from(payload, playlist => playlist.playlistName)), [['Valid']])
  assert.ok(toasts.includes('Settings.Data Settings.Unable to read file: broken.db'))
})

test('playlist import stops without writing when the profile changes while thumbnails decode', async () => {
  const toasts = []
  const writes = []
  let profileChanged = false
  const run = vm.runInNewContext(`${source.slice(source.indexOf('const PROFILE_CHANGED_MESSAGE'), source.indexOf('async function importNewPipeBackup()'))}\n${importSource}\nimportPlaylists`, {
    // Only playlist databases
    detectImportFormat: () => null,
    isRecord,
    normalizeImportedPlaylistVideos,
    ...playlistPreferences,
    mergeSourceRead,
    getDataScope: () => profileChanged ? 'other' : null,
    store: { getters: { getActiveDataScope: null }, dispatch: async (action, payload) => writes.push({ action, payload }) },
    dataScopeLoading: () => null,
    allPlaylists: { value: [] },
    ...pickers(async () => [{ name: 'playlist.db', text: async () => JSON.stringify({ playlistName: 'New', videos: [], customThumbnail: 'data:' }) }]),
    IMPORT_DIRECTORY_ID: 'import',
    START_IN_DIRECTORY: 'documents',
    parseImportedLineDelimitedJson: data => [JSON.parse(data)],
    normalizeImportedPlaylistThumbnail: async () => { profileChanged = true },
    isJsonObject: value => value !== null && typeof value === 'object' && !Array.isArray(value),
    showToast: value => toasts.push(value.message),
    createImportWarnings: () => message => toasts.push(message),
    t: value => value,
    console: { error: () => {} },
  })
  await run()
  assert.deepEqual(writes, [])
  assert.deepEqual(toasts, ['Settings.Data Settings.Unable to read file: The profile changed during the import'])
})

test('playlist database import merges duplicate records in one file instead of creating duplicates', async () => {
  const video = videoId => ({ videoId, title: videoId, lengthSeconds: 60, timeAdded: 1 })
  const records = [
    { _id: 'first', playlistName: ' List ', videos: [video('one')] },
    { _id: 'second', playlistName: 'List', videos: [video('one'), video('two')] },
    { _id: 42, playlistName: 'Other', videos: [video('three')] },
    { playlistName: 42, videos: [video('four')] },
  ]
  const writes = []
  const run = vm.runInNewContext(importSource + '\nimportPlaylists', {
    detectImportFormat: () => null,
    isRecord,
    normalizeImportedPlaylistVideos,
    ...playlistPreferences,
    mergeSourceRead,
    mergeImportedPlaylist,
    ...importScope,
    allPlaylists: { value: [] },
    ...pickers(async () => [{ name: 'playlists.db', text: async () => 'records' }]),
    IMPORT_DIRECTORY_ID: 'import',
    START_IN_DIRECTORY: 'documents',
    parseImportedLineDelimitedJson: () => structuredClone(records),
    normalizeImportedPlaylistThumbnail: async () => {},
    store: { dispatch: async (action, payload) => { writes.push({ action, payload }); return true } },
    showToast: () => {},
    createImportWarnings: () => () => {},
    t: value => value,
    console,
  })
  await run()
  assert.equal(writes.length, 1)
  assert.equal(writes[0].action, 'addPlaylists')
  const playlists = writes[0].payload
  assert.equal(playlists.length, 2)
  assert.equal(playlists[0]._id, 'first')
  assert.deepEqual(Array.from(playlists[0].videos, entry => entry.videoId), ['one', 'two'])
  // A non-string ID is dropped so a real one is generated when saving.
  assert.equal(Object.hasOwn(playlists[1], '_id'), false)
})

test('merging an imported playlist keeps its protection and tells duplicates apart by mode', () => {
  const current = {
    _id: 'list',
    playlistName: 'List',
    protected: true,
    createdAt: 1,
    videos: [
      { videoId: 'dup', playlistItemId: 'item-1', timeAdded: 1 },
      { videoId: 'dup', playlistItemId: 'item-2', timeAdded: 2 },
    ],
  }
  const imported = {
    _id: 'list',
    playlistName: 'List',
    protected: false,
    createdAt: 99,
    videos: [
      { videoId: 'dup', playlistItemId: 'item-2', timeAdded: 2 },
      { videoId: 'dup', timeAdded: 1 },
      { videoId: 'dup', playlistItemId: 'item-3', timeAdded: 3 },
    ],
  }
  const database = mergeImportedPlaylist(current, imported, 'database')
  assert.equal(database.protected, true)
  assert.deepEqual(database.videos.map(video => video.playlistItemId), ['item-1', 'item-2', 'item-3'])

  const external = mergeImportedPlaylist(current, imported, 'external')
  assert.equal(external.protected, true)
  assert.equal(external.createdAt, 1)
  assert.deepEqual(external.videos.map(video => video.timeAdded), [1, 2, 3])

  const byVideoId = mergeImportedPlaylist(current, imported, 'videoId')
  assert.equal(byVideoId.videos.length, 2)
  assert.equal(mergeImportedPlaylist(null, imported, 'external'), null)
})
