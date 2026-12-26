import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

import { reportMenuTriggerExpanded } from '../../src/renderer/components/FtContextMenu/contextMenuTrigger.js'

function fakeTrigger(attributes = {}) {
  const values = new Map(Object.entries(attributes))
  return {
    matches: selector => selector.split(', ').some(part => values.has(part.slice(1, -1))),
    setAttribute: (name, value) => values.set(name, value),
    getAttribute: name => values.get(name) ?? null
  }
}

test('a desktop button menu reports its trigger expanded, then collapsed on close', () => {
  const more = fakeTrigger({ 'aria-haspopup': 'menu' })
  let reported = reportMenuTriggerExpanded(null, more)
  assert.equal(more.getAttribute('aria-expanded'), 'true')

  reported = reportMenuTriggerExpanded(reported, null)
  assert.equal(reported, null)
  assert.equal(more.getAttribute('aria-expanded'), 'false')
})

test('opening another menu collapses the previous trigger', () => {
  const first = fakeTrigger({ 'aria-expanded': 'false' })
  const second = fakeTrigger({ 'aria-haspopup': 'menu' })

  let reported = reportMenuTriggerExpanded(null, first)
  reported = reportMenuTriggerExpanded(reported, second)

  assert.equal(reported, second)
  assert.equal(first.getAttribute('aria-expanded'), 'false')
  assert.equal(second.getAttribute('aria-expanded'), 'true')
})

test('a trigger without menu semantics is left alone', () => {
  const plain = fakeTrigger()
  const reported = reportMenuTriggerExpanded(null, plain)

  assert.equal(reported, null)
  assert.equal(plain.getAttribute('aria-expanded'), null)
})

test('FtContextMenu reports its trigger expanded while open and collapsed on close', async () => {
  // Run the real showMenu head (reporting happens before it waits for the
  // menu to render) and the real close(), which every dismissal path uses,
  // with the real helper. Only the surrounding component state is stubbed.
  const source = readFileSync(
    new URL('../../src/renderer/components/FtContextMenu/FtContextMenu.vue', import.meta.url), 'utf8')
  const showStart = source.indexOf('async function showMenu')
  const showHead = source.slice(showStart, source.indexOf('await nextTick()', showStart))
  const closeFn = source.slice(source.indexOf('function close(event)'), source.indexOf('\nasync function positionSubmenu'))
  const ref = value => ({ value })
  const api = vm.runInNewContext(`
    let expandedTrigger = null
    let previousFocus = null
    let previousFocusContainer = null
    let hoverPointerType = null
    let stopFollowingTrigger = null
    let openRequest = 0
    ${showHead}}
    ${closeFn}
    ;({ showMenu, close })
  `, {
    reportMenuTriggerExpanded,
    items: ref([]),
    resolveItemFavicons: () => {},
    sessionId: ref(null),
    anchorBottom: ref(false),
    submenuAnchorBottom: ref(new Set()),
    hoveredSubmenu: ref(null),
    focusedSubmenu: ref(null),
    hoverMaxHeight: ref(null),
    followingStyle: ref(null),
    position: ref({ x: 0, y: 0 }),
    anchor: ref({ x: 0, y: 0 }),
    submenusOpenStart: ref(false),
    verticalTabLayout: ref(false),
    isOpen: ref(false),
    localItems: ref(null),
    touchFriendly: ref(false),
    fullscreenDockTheme: ref(false),
    menuRef: ref(null),
    scrollResizeObserver: null,
    restoreFocus: () => {},
    freezeFollowingPosition: () => {},
    document: { activeElement: null, querySelector: () => null },
    window: { innerWidth: 1024 },
    Element: class {}
  })

  const first = fakeTrigger({ 'aria-haspopup': 'menu' })
  const second = fakeTrigger({ 'aria-haspopup': 'menu' })
  const plain = fakeTrigger()

  await api.showMenu([], null, 0, 0, 1, false, first)
  assert.equal(first.getAttribute('aria-expanded'), 'true')

  // Replacing the menu collapses the previous trigger.
  await api.showMenu([], null, 0, 0, 2, false, second)
  assert.equal(first.getAttribute('aria-expanded'), 'false')
  assert.equal(second.getAttribute('aria-expanded'), 'true')

  api.close()
  assert.equal(second.getAttribute('aria-expanded'), 'false')

  await api.showMenu([], null, 0, 0, 3, false, plain)
  assert.equal(plain.getAttribute('aria-expanded'), null)
  api.close()
  assert.equal(plain.getAttribute('aria-expanded'), null)
})

test('a submenu reports aria-expanded while hovered or focused within', () => {
  // The submenu itself opens from CSS :hover/:focus-within, so the button's
  // aria-expanded must track both, and stay expanded while either holds.
  const source = readFileSync(
    new URL('../../src/renderer/components/FtContextMenu/FtContextMenu.vue', import.meta.url), 'utf8')
  assert.match(source, /aria-haspopup="menu"\s*\n\s*:aria-expanded="submenuExpanded\(index\)"/)
  assert.match(source, /@pointerenter="onSubmenuPointerEnter\(index, \$event\)"/)
  assert.match(source, /@pointerleave="onSubmenuPointerLeave\(index\)"/)
  assert.match(source, /@focusin="onSubmenuFocusIn\(index, \$event\)"/)
  assert.match(source, /@focusout="onSubmenuFocusOut\(index, \$event\)"/)

  const start = source.indexOf('function submenuExpanded')
  const block = source.slice(start, source.indexOf('function close(event)', start))
  const ref = value => ({ value })
  const hoveredSubmenu = ref(null)
  const focusedSubmenu = ref(null)
  const menuRef = ref(null)
  const positioned = []
  class FakeElement {
    constructor(rowIndex) {
      this.dataset = { rowIndex: String(rowIndex) }
    }
  }
  const domHover = rowIndex => {
    menuRef.value = {
      querySelector: selector => selector.includes(':hover') && rowIndex !== null
        ? new FakeElement(rowIndex)
        : null
    }
  }
  const api = vm.runInNewContext(`
    ${block}
    ;({ submenuExpanded, onSubmenuPointerEnter, onSubmenuPointerLeave, onSubmenuFocusIn, onSubmenuFocusOut })
  `, {
    hoveredSubmenu,
    focusedSubmenu,
    menuRef,
    HTMLElement: FakeElement,
    positionSubmenu: event => positioned.push(event)
  })

  assert.equal(api.submenuExpanded(2), false)

  api.onSubmenuPointerEnter(2, 'enter')
  assert.equal(api.submenuExpanded(2), true)
  assert.equal(api.submenuExpanded(3), false)
  assert.deepEqual(positioned, ['enter'])

  // Focus moving in keeps it expanded after the pointer leaves.
  api.onSubmenuFocusIn(2, 'focus')
  api.onSubmenuPointerLeave(2)
  assert.equal(api.submenuExpanded(2), true)

  // Focus moving within the submenu keeps it expanded.
  const container = { contains: node => node === 'child' }
  api.onSubmenuFocusOut(2, { currentTarget: container, relatedTarget: 'child' })
  assert.equal(api.submenuExpanded(2), true)

  // Focus leaving collapses it; a stale leave for another row does not.
  api.onSubmenuPointerEnter(3, 'enter3')
  domHover(3)
  api.onSubmenuFocusOut(2, { currentTarget: container, relatedTarget: 'outside' })
  assert.equal(api.submenuExpanded(2), false)
  assert.equal(api.submenuExpanded(3), true)
  api.onSubmenuPointerLeave(2)
  assert.equal(api.submenuExpanded(3), true)
  domHover(null)
  api.onSubmenuPointerLeave(3)
  assert.equal(api.submenuExpanded(3), false)

  // A tap leaves :hover stuck on the row, keeping its submenu visible after
  // the pointer leaves and after focus moves on; aria-expanded must not
  // report it collapsed while the DOM still shows it hovered.
  api.onSubmenuPointerEnter(3, 'tap')
  domHover(3)
  api.onSubmenuPointerLeave(3)
  assert.equal(api.submenuExpanded(3), true)
  domHover(null)
  api.onSubmenuPointerLeave(3)
  assert.equal(api.submenuExpanded(3), false)
  api.onSubmenuFocusIn(3, 'tap-focus')
  domHover(3)
  api.onSubmenuFocusOut(3, { currentTarget: container, relatedTarget: 'outside' })
  assert.equal(api.submenuExpanded(3), true)
})

test('positionOpenSubmenu resyncs from the DOM and positions hover and focus rows', () => {
  const source = readFileSync(
    new URL('../../src/renderer/components/FtContextMenu/FtContextMenu.vue', import.meta.url), 'utf8')
  const blockStart = source.indexOf('function submenuExpanded')
  const block = source.slice(blockStart, source.indexOf('function close(event)', blockStart))
  const posStart = source.indexOf('function positionOpenSubmenu')
  const posBlock = source.slice(posStart, source.indexOf('/**\n * Entries with their own action', posStart))

  const ref = value => ({ value })
  const hoveredSubmenu = ref(null)
  const focusedSubmenu = ref(null)
  const menuRef = ref(null)
  const positioned = []
  class FakeElement {
    constructor(rowIndex) {
      this.dataset = { rowIndex: String(rowIndex) }
    }
  }
  const api = vm.runInNewContext(`
    ${block}
    ${posBlock}
    ;({ submenuExpanded, positionOpenSubmenu })
  `, {
    hoveredSubmenu,
    focusedSubmenu,
    menuRef,
    HTMLElement: FakeElement,
    positionSubmenu: container => positioned.push(Number(container.dataset.rowIndex))
  })

  // Hover and focus hold different rows open; scrolling must reposition
  // both fixed fly-outs, not just the hovered one.
  const hovered = new FakeElement(1)
  const focused = new FakeElement(4)
  menuRef.value = {
    querySelector: selector => selector.includes(':hover') ? hovered : focused
  }
  api.positionOpenSubmenu()
  assert.equal(api.submenuExpanded(1), true)
  assert.equal(api.submenuExpanded(4), true)
  assert.deepEqual(positioned, [1, 4])

  // The same row hovered and focused is positioned once.
  positioned.length = 0
  menuRef.value = { querySelector: () => hovered }
  api.positionOpenSubmenu()
  assert.deepEqual(positioned, [1])
  assert.equal(api.submenuExpanded(4), false)

  // Neither hover nor focus: both collapse, nothing positioned.
  positioned.length = 0
  menuRef.value = { querySelector: () => null }
  api.positionOpenSubmenu()
  assert.deepEqual(positioned, [])
  assert.equal(api.submenuExpanded(1), false)
})

test('plain FtIconButton menu triggers announce their menu', () => {
  // These buttons open the shared context menu from their click handler
  // instead of owning a dropdown, so nothing gave them menu semantics:
  // assistive tech heard a plain button, and the expanded reporting above
  // left them alone. FtIconButton must forward aria-haspopup to its inner
  // button (attrs otherwise land on the wrapper div), and each trigger
  // must declare it.
  const iconButton = readFileSync(
    new URL('../../src/renderer/components/FtIconButton/FtIconButton.vue', import.meta.url), 'utf8')
  assert.match(iconButton, /ariaHaspopup: \{ type: String, default: null \}/)
  assert.match(iconButton, /:aria-haspopup="ariaHaspopup \?\? \(hasDropdown \?/)

  const triggers = [
    ['../../src/renderer/components/FtListFeedItem/FtListFeedItem.vue', 'openOptionsMenu'],
    ['../../src/renderer/components/FtListPlatformPlaylist/FtListPlatformPlaylist.vue', 'openOptionsMenu'],
    ['../../src/renderer/components/FtListPlaylist/FtListPlaylist.vue', 'openPlaylistOptionsMenu'],
    ['../../src/renderer/components/FtListVideoNumbered/FtListVideoNumbered.vue', 'openPlaylistItemMenu'],
    ['../../src/renderer/views/Downloads/DownloadRow.vue', 'openMenu'],
    ['../../src/renderer/views/Downloads/Downloads.vue', 'openBulkMenu'],
    ['../../src/renderer/components/WatchVideoInfo/WatchVideoInfo.vue', 'openDownloadMenu'],
    ['../../src/renderer/components/WatchVideoQueue/WatchVideoQueue.vue', 'openQueueItemMenu']
  ]
  for (const [path, handler] of triggers) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8')
    const blocks = source.match(/<FtIconButton\b[\s\S]*?\/>/g) ?? []
    const trigger = blocks.find(block => block.includes(`@click="${handler}`))
    assert.ok(trigger, `${path} has a ${handler} FtIconButton`)
    assert.match(trigger, /aria-haspopup="menu"/, `${path} ${handler} declares its menu`)
  }

  // The video card menu button is an FtActionIconButton, which needs the
  // same forwarding, and the Shorts overflow button is a plain button
  const actionButton = readFileSync(
    new URL('../../src/renderer/components/FtIconButton/FtActionIconButton.vue', import.meta.url), 'utf8')
  assert.match(actionButton, /:aria-haspopup="ariaHaspopup"/)
  const listVideo = readFileSync(
    new URL('../../src/renderer/components/FtListVideo/FtListVideo.vue', import.meta.url), 'utf8')
  const cardTrigger = (listVideo.match(/<FtActionIconButton\b[\s\S]*?\/>/g) ?? [])
    .find(block => block.includes('@click="openVideoOptionsMenu"'))
  assert.ok(cardTrigger, 'FtListVideo has an openVideoOptionsMenu FtActionIconButton')
  assert.match(cardTrigger, /aria-haspopup="menu"/)
  const shorts = readFileSync(
    new URL('../../src/renderer/components/FtShakaVideoPlayer/overlays/ShortsTopControls.vue', import.meta.url), 'utf8')
  const shortsTrigger = (shorts.match(/<button\b[\s\S]*?>/g) ?? [])
    .find(block => block.includes('openShortsOverflowMenu'))
  assert.ok(shortsTrigger, 'ShortsTopControls has an overflow button')
  assert.match(shortsTrigger, /aria-haspopup="menu"/)
})
