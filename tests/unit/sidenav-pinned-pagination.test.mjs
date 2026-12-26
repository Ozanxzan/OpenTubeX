import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

const sideNav = read('src/renderer/components/SideNav/SideNav.vue')
const tvNavRail = read('src/renderer/components/TvNavRail/TvNavRail.vue')
const moreOptions = read('src/renderer/components/SideNavMoreOptions/SideNavMoreOptions.vue')
const gridReorder = read('src/renderer/composables/useGridReorder.js')
const groupEditor = read('src/renderer/components/FtGroupEditor/FtGroupEditor.vue')
const subscriptionGroupEditor = read('src/renderer/components/FtSubscriptionGroupEditor/FtSubscriptionGroupEditor.vue')
const listPagination = read('src/renderer/composables/useListPagination.js')

// The subscription group editor hands its channels to FtGroupEditor, which
// already pages the picker a hundred at a time, so opening it with thousands
// of subscriptions mounts one page of channel bubbles, not all of them.
test('subscription group editor picker is paged by the group editor', () => {
  assert.match(subscriptionGroupEditor, /:items="channels"/)
  assert.match(subscriptionGroupEditor, /v-for="channel in items"/)
  assert.match(groupEditor, /:items="pagedItems"/)
  assert.match(groupEditor, /useListPagination\(displayedItems, \{\s*pageSize: 100,\s*resetOn: query,/)
  assert.doesNotMatch(groupEditor, /:items="displayedItems"/)
  // Pagination appends: each loaded page stays mounted above the next one.
  assert.match(listPagination, /displayedItems = computed\(\(\) => items\.value\.slice\(0, \(page\.value \+ 1\) \* pageSize\)\)/)
  assert.match(listPagination, /page\.value\+\+/)
})

// Pins have no count cap in the settings normalizers, so an import or sync can
// leave thousands of them; the side navigation mounted every pinned playlist,
// group and channel link (and the phone's More sheet repeated them), unlike
// the active subscriptions below them, which already page in as they scroll.
test('side navigation renders pinned rows a page at a time', () => {
  // One section per pin kind, rendering only that section's displayed pins.
  assert.match(sideNav, /v-for="\(section, index\) in pinnedSections"/)
  assert.match(sideNav, /v-for="item in section\.items"/)
  assert.match(sideNav, /\{ group: 'playlist', class: 'pinnedPlaylists' \},\s*\{ group: 'subscriptionGroup', class: 'pinnedSubscriptionGroups' \},\s*\{ group: 'channel', class: 'pinnedChannels' \}/)
  assert.match(sideNav, /items: pinnedItems\.value\.filter\(item => item\.group === section\.group\)/)
  assert.doesNotMatch(sideNav, /v-for="playlist in pinnedPlaylists"/)
  assert.doesNotMatch(sideNav, /v-for="group in pinnedSubscriptionGroups"/)
  assert.doesNotMatch(sideNav, /v-for="channel in pinnedChannels"/)

  for (const [displayed, full] of [
    ['displayedPinnedPlaylists', 'pinnedPlaylists'],
    ['displayedPinnedSubscriptionGroups', 'pinnedSubscriptionGroups'],
    ['displayedPinnedChannels', 'pinnedChannels'],
  ]) {
    assert.match(sideNav, new RegExp(`${displayed} = computed\\(\\(\\) => ${full}\\.value\\.slice\\(0, pinnedLimit\\.value\\)\\)`))
  }

  // Each section grows the shared limit when its sentinel scrolls into view,
  // and the sentinel remounts per page so its observer fires again.
  assert.match(sideNav, /v-if="hasMorePinnedByGroup\[section\.group\]"/)
  assert.match(sideNav, /:key="pinnedLimit"\s*v-visibility="\{ callback: onPinnedVisibilityChanged \}"/)
  assert.match(sideNav, /const hasMorePinnedByGroup = computed\(\(\) => \(\{\s*playlist: hasMorePinnedPlaylists\.value,\s*subscriptionGroup: hasMorePinnedSubscriptionGroups\.value,\s*channel: hasMorePinnedChannels\.value,\s*\}\)\)/)
  assert.match(sideNav, /function onPinnedVisibilityChanged\(isVisible\) \{\s*if \(isVisible\) loadMorePinned\(\)/)
})

test('phone More sheet shows the same displayed pins and asks for more', () => {
  assert.match(sideNav, /\.\.\.displayedPinnedPlaylists\.value\.map/)
  assert.match(sideNav, /\.\.\.displayedPinnedSubscriptionGroups\.value\.map/)
  assert.match(sideNav, /\.\.\.displayedPinnedChannels\.value\.map/)
  assert.doesNotMatch(sideNav, /\.\.\.pinned(Playlists|SubscriptionGroups|Channels)\.value\.map/)
  assert.match(sideNav, /:has-more-pinned="hasMorePinned"/)
  assert.match(sideNav, /@load-more-pinned="loadMorePinned"/)
  assert.match(moreOptions, /v-if="hasMorePinned"/)
  assert.match(moreOptions, /emit\('load-more-pinned'\)/)
})

// Reordering works on the rendered rows, which moveItemToRenderedOrder maps
// back onto the saved list; the announcement still counts every pin.
test('pin reorder uses rendered rows but announces the full total', () => {
  // The rendered rows both surfaces reorder are built from displayed pins.
  assert.match(sideNav, /\.\.\.displayedPinnedPlaylists\.value\.map/)
  assert.match(sideNav, /\.\.\.displayedPinnedSubscriptionGroups\.value\.map/)
  assert.match(sideNav, /\.\.\.displayedPinnedChannels\.value\.map/)
  assert.doesNotMatch(sideNav, /\.\.\.pinned(Playlists|SubscriptionGroups|Channels)\.value\.map/)
  // Drag commits go through move(), which maps the rendered order back onto
  // the full saved list for each pin kind's own store action.
  assert.match(sideNav, /commit: move,/)
  assert.match(sideNav, /const result = moveItemToRenderedOrder\(items, getId, id, order\)/)
  assert.match(sideNav, /playlist: createPinReorder\('playlist', id => id, 'updatePinnedPlaylistIds'\)/)
  assert.match(sideNav, /subscriptionGroup: createPinReorder\('subscriptionGroup', id => id, 'updatePinnedSubscriptionGroupIds'\)/)
  assert.match(sideNav, /channel: createPinReorder\('channel', channel => channel\.id, 'updatePinnedChannels'\)/)
  // Position comes from the rendered rows, total from every saved pin.
  assert.match(sideNav, /const items = pinnedItems\.value\.filter\(item => item\.group === group\)/)
  assert.match(sideNav, /total: \{ playlist: pinnedPlaylists\.value\.length, subscriptionGroup: pinnedSubscriptionGroups\.value\.length, channel: pinnedChannels\.value\.length \}\[group\]/)
})

// The desktop sentinel sits inside the drag list and remounts (or leaves)
// when a page appends, so a drag reaching it must survive non-item removals;
// only a removed row cancels. The More highlight and the keyboard move at a
// page boundary likewise look past the rendered page.
test('paging pins does not break drag, More highlight, or keyboard reorder', () => {
  assert.match(gridReorder, /node instanceof Element && node\.matches\(itemSelector\)/)
  assert.doesNotMatch(gridReorder, /removedNodes\.length > 0/)
  assert.match(sideNav, /pinnedPlaylists\.value\.some\(matches\)/)
  assert.match(sideNav, /pinnedChannels\.value\.some\(matches\)/)
  assert.match(sideNav, /:pinned-route-active="pinnedRouteActive"/)
  assert.match(moreOptions, /props\.pinnedRouteActive/)
  // Moving the last rendered pin down loads the next page first, then
  // re-reads that section's rows so the move can land past the old page.
  assert.match(sideNav, /items\.at\(-1\)\?\.id === item\.id && hasMorePinnedByGroup\.value\[section\.group\]\) \{\s*loadMorePinned\(\)\s*await nextTick\(\)\s*items = pinnedSections\.value\.find\(candidate => candidate\.group === section\.group\)\?\.items \?\? items/)
  assert.match(sideNav, /import \{[^}]*\bnextTick\b[^}]*\} from 'vue'/)
  assert.match(moreOptions, /items\.at\(-1\)\?\.id === id && props\.hasMorePinned\) \{\s*emit\('load-more-pinned'\)\s*await nextTick\(\)\s*items = pinnedGroups\.value\.find\(candidate => candidate\.id === group\.id\)\?\.items \?\? items/)
  // Another profile's pins start from the first page again.
  assert.match(sideNav, /watch\(\(\) => activeProfile\.value\._id, \(\) => \{\s*pinnedLimit\.value = activeSubscriptionsPerPage/)
})

// The TV rail shows the same uncapped pins as the side navigation, so it pages
// them the same way instead of mounting every pinned link and thumbnail. The
// remote moves by focus, so reaching the last rendered pin also grows the
// page; otherwise the next press down would skip the unrendered pins.
test('tv navigation rail renders pinned rows a page at a time', () => {
  assert.match(tvNavRail, /v-for="\(playlist, index\) in displayedPinnedPlaylists"/)
  assert.match(tvNavRail, /v-for="\(group, index\) in displayedPinnedSubscriptionGroups"/)
  assert.match(tvNavRail, /v-for="\(channel, index\) in displayedPinnedChannels"/)
  assert.doesNotMatch(tvNavRail, /v-for="playlist in pinnedPlaylists"/)
  assert.doesNotMatch(tvNavRail, /v-for="group in pinnedSubscriptionGroups"/)
  assert.doesNotMatch(tvNavRail, /v-for="channel in shownPinnedChannels"/)

  for (const [displayed, full] of [
    ['displayedPinnedPlaylists', 'pinnedPlaylists'],
    ['displayedPinnedSubscriptionGroups', 'pinnedSubscriptionGroups'],
    ['displayedPinnedChannels', 'shownPinnedChannels'],
  ]) {
    assert.match(tvNavRail, new RegExp(`${displayed} = computed\\(\\(\\) => ${full}\\.value\\.slice\\(0, pinnedLimit\\.value\\)\\)`))
  }

  assert.match(tvNavRail, /const PINNED_PER_PAGE = 50/)
  assert.equal(tvNavRail.match(/v-if="hasMorePinned(Playlists|SubscriptionGroups|Channels)"/g).length, 3)
  assert.match(tvNavRail, /function onPinnedVisibilityChanged\(isVisible\) \{\s*if \(isVisible\) loadMorePinned\(\)/)
  // Focus grows the page only for the focused section's own remainder, so
  // passing over the last pin of a finished section renders nothing more.
  assert.equal(tvNavRail.match(/@focus="onPinnedFocus\(index, displayedPinned\w+\.length, hasMorePinned\w+\)"/g).length, 3)
  assert.match(tvNavRail, /if \(index === renderedCount - 1 && hasMore\) loadMorePinned\(\)/)
  // The sentinels are siblings in one list, so their remount keys must differ
  // per section; a shared key lets one reuse another's spent observer.
  const sentinelKeys = [...tvNavRail.matchAll(/:key="`pinned-(\w+)-\$\{pinnedLimit\}`"/g)].map(match => match[1])
  assert.deepEqual(sentinelKeys, ['playlists', 'groups', 'channels'])
  // Another profile's pins start from the first page again.
  assert.match(tvNavRail, /watch\(\(\) => store\.getters\.getActiveProfile\._id, \(\) => \{\s*pinnedLimit\.value = PINNED_PER_PAGE/)
})
