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

// The subscription group editor hands its channels to FtGroupEditor, which
// already pages the picker a hundred at a time, so opening it with thousands
// of subscriptions mounts one page of channel bubbles, not all of them.
test('subscription group editor picker is paged by the group editor', () => {
  assert.match(subscriptionGroupEditor, /:items="channels"/)
  assert.match(subscriptionGroupEditor, /v-for="channel in items"/)
  assert.match(groupEditor, /:items="pagedItems"/)
  assert.match(groupEditor, /useListPagination\(displayedItems, \{\s*pageSize: 100,\s*append: true,/)
  assert.doesNotMatch(groupEditor, /:items="displayedItems"/)
})

// Pins have no count cap in the settings normalizers, so an import or sync can
// leave thousands of them; the side navigation mounted every pinned playlist,
// group and channel link (and the phone's More sheet repeated them), unlike
// the active subscriptions below them, which already page in as they scroll.
test('side navigation renders pinned rows a page at a time', () => {
  assert.match(sideNav, /v-for="playlist in displayedPinnedPlaylists"/)
  assert.match(sideNav, /v-for="group in displayedPinnedSubscriptionGroups"/)
  assert.match(sideNav, /v-for="channel in displayedPinnedChannels"/)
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

  // Each section grows the shared limit when its sentinel scrolls into view.
  assert.equal(sideNav.match(/v-if="hasMorePinned(Playlists|SubscriptionGroups|Channels)"/g).length, 3)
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
  assert.match(sideNav, /rendered: computed\(\(\) => displayedPinnedPlaylists\.value\.map/)
  assert.match(sideNav, /rendered: computed\(\(\) => displayedPinnedChannels\.value\.map/)
  assert.match(sideNav, /rendered: computed\(\(\) => displayedPinnedSubscriptionGroups\.value\.map/)
  assert.match(sideNav, /total: computed\(\(\) => pinnedPlaylists\.value\.length\)/)
  assert.match(sideNav, /total: computed\(\(\) => pinnedChannels\.value\.length\)/)
  assert.match(sideNav, /total: computed\(\(\) => pinnedSubscriptionGroups\.value\.length\)/)
  assert.match(sideNav, /total: total\.value,/)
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
  assert.match(sideNav, /reorder\.total\.value > order\.length/)
  assert.match(moreOptions, /index \+ offset === order\.length && props\.hasMorePinned/)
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
