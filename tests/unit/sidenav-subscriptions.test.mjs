import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

const sideNav = read('src/renderer/components/SideNav/SideNav.vue')
const pinnedNavigation = read('src/renderer/composables/usePinnedNavigation.js')

// A restored backup only has to name each subscribed channel by a string ID,
// so a hand-edited or corrupt one can leave a numeric thumbnail or an object
// name in the profile. The desktop side navigation mapped those straight
// into `thumbnail?.replace(...)`, which throws for a non-string and breaks
// the navigation's render, and showed a non-string name as raw JSON.
test('side navigation tolerates corrupt subscription names and thumbnails', () => {
  assert.match(sideNav, /thumbnail = typeof thumbnail === 'string' && thumbnail\.trim\(\) !== '' \? thumbnail\.replace\(\/=s\\d\+\/, '=s35'\) : null/)
  assert.doesNotMatch(sideNav, /thumbnail\?\.replace/)
  assert.match(sideNav, /return \{ id, name: typeof name === 'string' && name\.trim\(\) !== '' \? name : id, thumbnail \}/)
  // The pinned rows in the same navigation: a blank or non-string playlist
  // name falls back to its ID, and a non-string custom thumbnail is no
  // thumbnail instead of an object handed to the image
  assert.match(sideNav, /label: typeof playlist\.playlistName === 'string' && playlist\.playlistName\.trim\(\) !== '' \? playlist\.playlistName : playlist\._id/)
  assert.match(pinnedNavigation, /typeof playlist\.customThumbnail === 'string' && playlist\.customThumbnail\.trim\(\) !== ''/)
})
