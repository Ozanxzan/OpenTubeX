import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { ref } from 'vue'

import { loadModule } from '../helpers/load-module.mjs'

const { useListPagination } = await loadModule('src/renderer/composables/useListPagination.js')

const prompt = readFileSync(
  new URL('../../src/renderer/components/FtPlaylistAddVideoPrompt/FtPlaylistAddVideoPrompt.vue', import.meta.url),
  'utf8'
)

// The dropdown pages its playlists, but the add-to-playlist prompt mounted
// every playlist selector and thumbnail at once, so a library with hundreds
// of playlists froze the prompt on phones.
test('add-to-playlist prompt renders playlists a page at a time', () => {
  assert.match(prompt, /v-for="playlist in displayedPlaylists"/)
  assert.doesNotMatch(prompt, /v-for="playlist in activePlaylists"/)
  assert.match(prompt, /useListPagination\(activePlaylists, \{/)
  assert.match(prompt, /append: true/)
  assert.match(prompt, /User Playlists\.Load More Playlists/)
})

test('playlist paging appends pages and resets for a new view', async () => {
  const items = ref(Array.from({ length: 250 }, (_, index) => index))
  const query = ref('')
  const { displayedItems, hasMore, loadMore } = useListPagination(items, {
    pageSize: 100,
    append: true,
    resetOn: () => query.value,
  })

  assert.equal(displayedItems.value.length, 100)
  assert.equal(hasMore.value, true)

  await loadMore()
  assert.equal(displayedItems.value.length, 200)
  assert.equal(displayedItems.value.at(-1), 199)

  await loadMore()
  assert.equal(displayedItems.value.length, 250)
  assert.equal(hasMore.value, false)

  query.value = 'other'
  await Promise.resolve()
  assert.equal(displayedItems.value.length, 100)
})
