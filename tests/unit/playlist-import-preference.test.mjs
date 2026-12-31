import assert from 'node:assert/strict'
import test from 'node:test'

import { normalizeRemoveWatchedVideosThreshold, stampPlaylistPreferenceEdits } from '../../src/renderer/helpers/playlist-preferences-sync.js'
import { mergeSourceRead } from '../../src/renderer/helpers/playlist-source.js'
import { isRecord } from '../../src/sharedUtils.js'
import { normalizeImportedPlaylistVideos } from '../../src/renderer/helpers/externalMediaHistory.js'
import { mergeImportedPlaylist } from '../../src/renderer/helpers/unifiedBackup.js'
import { readImportFileText } from '../../src/renderer/helpers/import/records.js'
import { parseLineDelimitedJson } from '../../src/renderer/helpers/line-delimited-json.js'
import { getQuickBookmarkIconValue } from '../../src/renderer/helpers/quickBookmarkIcons.js'
import { setUpComposable } from '../helpers/mount-component.mjs'

/**
 * The data settings, which import playlist databases that `pickFiles` picks.
 * Imports stop after a profile switch, which most of these tests do not make.
 */
const setUpImports = ({ dispatch, ...stand }) => setUpComposable('src/renderer/composables/useDataTransfer.js', {
  stand: {
    detectImportFormat: () => null,
    isRecord,
    normalizeImportedPlaylistVideos,
    normalizeRemoveWatchedVideosThreshold,
    stampPlaylistPreferenceEdits,
    mergeSourceRead,
    mergeImportedPlaylist,
    readImportFileText,
    getQuickBookmarkIconValue,
    getDataScope: () => null,
    dataScopeLoading: () => null,
    store: { getters: { getActiveDataScope: null }, dispatch },
    parseImportedLineDelimitedJson: data => [JSON.parse(data)],
    normalizeImportedPlaylistThumbnail: async () => {},
    deepCopy: structuredClone,
    ...stand,
  },
})

for (const [preference, existing] of [[undefined, true], [false, true], [true, false]]) {
  test(`playlist import retains preference ${preference} with an existing playlist ${existing}`, async () => {
    const quickBookmarkIcon = { type: 'emoji', value: '🎵' }
    const imported = { _id: 'custom', playlistName: 'My playlist', quickBookmarkIcon, videos: [{ videoId: 'new-a', title: 'A', lengthSeconds: 60, timeAdded: 1 }, { videoId: 'new-b', title: 'B', lengthSeconds: 60, timeAdded: 1 }], ...(preference === undefined ? {} : { addVideosToTop: preference }) }
    const current = { _id: 'custom', playlistName: 'My playlist', videos: [{ videoId: 'existing', title: 'Existing', lengthSeconds: 60, timeAdded: 1 }], addVideosToTop: true }
    const toasts = []
    const writes = []
    const { importPlaylists } = await setUpImports({
      allPlaylists: { value: existing ? [current] : [] },
      platformFiles: { pickFiles: async () => [{ name: 'playlist.db', text: async () => JSON.stringify(imported) }] },
      dispatch: async (action, payload) => {
        writes.push({ action, payload })
        // The datastore merges into the saved playlist when it writes.
        return action === 'mergeImportedPlaylist' ? mergeImportedPlaylist(current, payload.playlist, payload.mode) : true
      },
      showToast: value => toasts.push(value),
      createImportWarnings: () => message => toasts.push({ message }),
    })
    await importPlaylists()
    assert.equal(writes.length, 1)
    const playlist = existing ? mergeImportedPlaylist(current, writes[0].payload.playlist, writes[0].payload.mode) : writes[0].payload[0]
    assert.equal(playlist.addVideosToTop, preference === undefined && existing ? true : preference)
    assert.deepEqual(playlist.quickBookmarkIcon, quickBookmarkIcon)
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
    const { importExternalPlaylist } = await setUpImports({
      allPlaylists: { value: [current] },
      dispatch: async (action, payload) => { assert.equal(action, 'mergeImportedPlaylist'); saved = mergeImportedPlaylist(current, payload.playlist, payload.mode); return saved },
    })
    await importExternalPlaylist({ playlistName: 'My playlist', videos: [{ videoId: 'existing', timeAdded: 1 }, { videoId: 'new-a', timeAdded: 2 }, { videoId: 'new-b', timeAdded: 3 }, { videoId: 'new-a', timeAdded: 2 }] })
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
  const { importPlaylists } = await setUpImports({
    allPlaylists: playlists,
    platformFiles: { pickFiles: async () => [file('first'), file('second')] },
    // Saves finish after the dispatch returns, like the datastore round trip
    dispatch: async (action, payload) => {
      await new Promise(resolve => setImmediate(resolve))
      assert.equal(action, 'mergeImportedPlaylist')
      const saved = mergeImportedPlaylist(playlists.value[0], payload.playlist, payload.mode)
      playlists.value = [saved]
      return saved
    },
    createImportWarnings: () => () => {},
  })
  await importPlaylists()
  assert.deepEqual(playlists.value[0].videos.map(video => video.videoId), ['first', 'second'])
})

test('playlist import reports a malformed database file and continues with the next one', async () => {
  const toasts = []
  const writes = []
  const { importPlaylists } = await setUpImports({
    allPlaylists: { value: [] },
    platformFiles: {
      pickFiles: async () => [
        { name: 'broken.db', text: async () => '[not json]' },
        { name: 'valid.db', text: async () => JSON.stringify({ playlistName: 'Valid', videos: [] }) },
      ]
    },
    dispatch: async (action, payload) => { writes.push({ action, payload }); return true },
    showToast: value => toasts.push(value.message),
    createImportWarnings: () => message => toasts.push(message),
    console: { error: () => {} },
  })
  await importPlaylists()
  assert.deepEqual(writes.map(({ payload }) => Array.from(payload, playlist => playlist.playlistName)), [['Valid']])
  assert.ok(toasts.includes('Settings.Data Settings.Unable to read file: broken.db'))
})

test('playlist import stops without writing when the profile changes while thumbnails decode', async () => {
  const toasts = []
  const writes = []
  let profileChanged = false
  const { importPlaylists } = await setUpImports({
    getDataScope: () => profileChanged ? 'other' : null,
    dispatch: async (action, payload) => writes.push({ action, payload }),
    allPlaylists: { value: [] },
    platformFiles: { pickFiles: async () => [{ name: 'playlist.db', text: async () => JSON.stringify({ playlistName: 'New', videos: [], customThumbnail: 'data:' }) }] },
    normalizeImportedPlaylistThumbnail: async () => { profileChanged = true },
    showToast: value => toasts.push(value.message),
    createImportWarnings: () => message => toasts.push(message),
    console: { error: () => {} },
  })
  await importPlaylists()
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
  const { importPlaylists } = await setUpImports({
    allPlaylists: { value: [] },
    platformFiles: { pickFiles: async () => [{ name: 'playlists.db', text: async () => records.map(record => JSON.stringify(record)).join('\n') }] },
    parseImportedLineDelimitedJson: data => parseLineDelimitedJson(data).records,
    dispatch: async (action, payload) => { writes.push({ action, payload }); return true },
    showToast: () => {},
    createImportWarnings: () => () => {},
    console: { error: () => {} },
  })
  await importPlaylists()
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
    lastUpdatedAt: 20,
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
    lastUpdatedAt: 80,
    videos: [
      { videoId: 'dup', playlistItemId: 'item-2', timeAdded: 2 },
      { videoId: 'dup', timeAdded: 1 },
      { videoId: 'dup', playlistItemId: 'item-3', timeAdded: 3 },
    ],
  }
  const database = mergeImportedPlaylist(current, imported, 'database')
  assert.equal(database.protected, true)
  // Without a separate import time, the imported stamp dates added videos in every mode.
  assert.equal(database.lastUpdatedAt, 80)
  assert.equal(mergeImportedPlaylist({ ...current, lastUpdatedAt: 80 }, { ...imported, lastUpdatedAt: 20 }, 'database').lastUpdatedAt, 20)
  assert.deepEqual(database.videos.map(video => video.playlistItemId), ['item-1', 'item-2', 'item-3'])

  const external = mergeImportedPlaylist(current, imported, 'external')
  assert.equal(external.protected, true)
  assert.equal(external.createdAt, 1)
  assert.equal(mergeImportedPlaylist({ ...current, createdAt: 99 }, { ...imported, createdAt: 1 }, 'external').createdAt, 1)
  assert.equal(external.lastUpdatedAt, 80)
  assert.deepEqual(external.videos.map(video => video.timeAdded), [1, 2, 3])

  const byVideoId = mergeImportedPlaylist(current, imported, 'videoId')
  assert.equal(byVideoId.videos.length, 2)
  assert.equal(byVideoId.lastUpdatedAt, 80)
  assert.equal(mergeImportedPlaylist(null, imported, 'external'), null)
})

test('imported playlist time and description follow the file, the edit, and the added videos', () => {
  for (const mode of ['external', 'videoId', 'database']) {
    const current = { _id: 'list', playlistName: 'List', description: 'Edited here', lastUpdatedAt: 80, videos: [{ videoId: 'saved', timeAdded: 1 }] }
    const imported = { _id: 'list', playlistName: 'List', lastUpdatedAt: 80, importedAt: 100, videos: [{ videoId: 'saved', timeAdded: 1 }] }
    const unchanged = mergeImportedPlaylist(current, imported, mode)
    assert.equal(unchanged.lastUpdatedAt, 80, mode)
    assert.equal(unchanged.description, 'Edited here', mode)
    assert.equal(Object.hasOwn(unchanged, 'importedAt'), false, mode)

    const added = mergeImportedPlaylist(current, { ...imported, videos: [...imported.videos, { videoId: 'new', timeAdded: 2 }] }, mode)
    assert.equal(added.lastUpdatedAt, 100, mode)
    assert.equal(added.description, 'Edited here', mode)

    const filled = mergeImportedPlaylist({ ...current, videos: [] }, imported, mode)
    assert.equal(filled.lastUpdatedAt, 80, mode)

    const emptyImport = mergeImportedPlaylist(current, { ...imported, description: '' }, mode)
    assert.equal(emptyImport.description, 'Edited here', mode)
    const filledDescription = mergeImportedPlaylist({ ...current, description: '' }, { ...imported, description: 'From YouTube' }, mode)
    assert.equal(filledDescription.description, 'From YouTube', mode)
    const noDescription = mergeImportedPlaylist({ ...current, description: undefined }, { ...imported, description: undefined }, mode)
    assert.equal(Object.hasOwn(noDescription, 'description'), false, mode)
  }
  const current = { _id: 'list', playlistName: 'List', lastUpdatedAt: 80, videos: [{ videoId: 'saved', timeAdded: 1 }] }
  for (const bad of [Number.NaN, Infinity, '100', -1]) {
    const merged = mergeImportedPlaylist(current, { _id: 'list', playlistName: 'List', lastUpdatedAt: bad, importedAt: bad, videos: [{ videoId: 'new', timeAdded: 2 }] }, 'external')
    assert.equal(merged.lastUpdatedAt, 80)
  }
  const repaired = mergeImportedPlaylist({ ...current, lastUpdatedAt: '80' }, { _id: 'list', playlistName: 'List', lastUpdatedAt: 80, importedAt: 100, videos: [{ videoId: 'new', timeAdded: 2 }] }, 'external')
  assert.equal(repaired.lastUpdatedAt, 100)
})
