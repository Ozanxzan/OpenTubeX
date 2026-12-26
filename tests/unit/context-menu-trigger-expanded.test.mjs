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
