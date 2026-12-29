import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

import { formatIsoDateTime } from '../../src/renderer/helpers/dateFormat.js'
import { setUpComponent, setUpComposable } from '../helpers/mount-component.mjs'

// Saved and imported records can hold finite timestamps past the Date
// range. The YouTube-format exports used to throw RangeError on the first
// such record and write nothing at all.

const OUT_OF_RANGE = [1e20, -1e20, Infinity, NaN, undefined]
const WATCHED_AT = Date.parse('2026-11-09T14:00:00.000Z')

async function loadDataSettings({ history = [], searches = [] } = {}) {
  const writes = []
  const { dataItems, exportOptions } = await setUpComposable('src/renderer/composables/useDataTransfer.js', {
    stand: {
      formatIsoDateTime,
      getTodayDateStrLocalTimezone: () => '2026-12-26',
      isExternalMediaHistoryId: () => false,
      normalizeSearchSettings: settings => settings ?? {},
      showToast: () => {},
      store: {
        getters: {
          getHistoryCacheSorted: history,
          getProfileList: [],
          getSearchHistoryEntries: searches,
          getTransferableSettings: {},
        },
      },
      writeFileWithPicker: async (_name, content) => {
        writes.push(content)
        return true
      },
    },
  })
  const exportYouTube = async (itemId) => {
    dataItems.value.find(item => item.id === itemId).export()
    await exportOptions.value.find(option => option.id === 'youtube').value()
  }
  return {
    bindings: {
      exportYouTubeWatchHistory: () => exportYouTube('history'),
      exportYouTubeSearchHistory: () => exportYouTube('searchHistory'),
    },
    writes,
  }
}

test('YouTube watch history export leaves out watch times outside the Date range', async () => {
  const entry = (videoId, timeWatched) => ({
    videoId, timeWatched, title: videoId, author: 'Author', authorId: 'channel',
  })
  const { bindings, writes } = await loadDataSettings({
    history: [
      entry('keptVideo01', WATCHED_AT),
      ...OUT_OF_RANGE.map((timeWatched, index) => entry(`dropped${index}Video`, timeWatched)),
    ],
  })

  await bindings.exportYouTubeWatchHistory()

  const exported = JSON.parse(writes[0])
  assert.equal(exported.length, 1)
  assert.equal(exported[0].titleUrl, 'https://www.youtube.com/watch?v=keptVideo01')
  assert.equal(exported[0].time, '2026-11-09T14:00:00.000Z')
})

test('YouTube search history export leaves out search times outside the Date range', async () => {
  const { bindings, writes } = await loadDataSettings({
    searches: [
      { _id: 'kept', query: 'kept', lastUpdatedAt: WATCHED_AT },
      ...OUT_OF_RANGE.map((lastUpdatedAt, index) => ({ _id: `dropped${index}`, query: `dropped${index}`, lastUpdatedAt })),
    ],
  })

  await bindings.exportYouTubeSearchHistory()

  const exported = JSON.parse(writes[0])
  assert.equal(exported.length, 1)
  assert.equal(exported[0].title, 'Searched for kept')
  assert.equal(exported[0].time, '2026-11-09T14:00:00.000Z')
})

test('YouTube playlist CSV export leaves out add times outside the Date range', async () => {
  const writes = []
  const videos = [
    { videoId: 'keptVideo01', timeAdded: WATCHED_AT },
    ...OUT_OF_RANGE.map((timeAdded, index) => ({ videoId: `dropped${index}Video`, timeAdded })),
  ]
  const bindings = await setUpComponent('src/renderer/components/PlaylistInfo/PlaylistInfo.vue', {
    props: {
      title: 'Playlist',
      videos,
      sortedVideos: videos,
      videoCount: videos.length,
      viewCount: 0,
      totalPlaylistDuration: 0,
      description: '',
      infoSource: 'user',
    },
    stand: {
      formatIsoDateTime,
      getTodayDateStrLocalTimezone: () => '2026-12-26',
      isExternalMediaHistoryId: () => false,
      showToast: () => {},
      store: { getters: {} },
      writeFileWithPicker: async (_name, content) => {
        writes.push(content)
        return true
      },
    },
  })

  await bindings.exportAsYouTubeCsv()

  assert.equal(
    writes[0],
    'Video ID,Playlist video creation timestamp\nkeptVideo01,2026-11-09T14:00:00+00:00\n\n\n\n\n\n'
  )
})

test('an absurd token lifetime falls back to an hour instead of throwing', () => {
  const code = readFileSync(new URL('../../src/renderer/helpers/api/youtube-account.js', import.meta.url), 'utf8')
  const start = code.indexOf('function expiryDate(')
  const expiryDate = vm.runInNewContext(
    `${code.slice(start, code.indexOf('\n}\n', start) + 3)}\nexpiryDate`
  )

  const before = Date.now()
  for (const expiresIn of [1e20, Infinity, NaN, -5, '3600', undefined]) {
    const expiry = Date.parse(expiryDate(expiresIn))
    assert.ok(expiry >= before + 3600 * 1000 && expiry <= Date.now() + 3600 * 1000, `${expiresIn}`)
  }
  const expiry = Date.parse(expiryDate(7200))
  assert.ok(expiry >= before + 7200 * 1000 && expiry <= Date.now() + 7200 * 1000)
})
