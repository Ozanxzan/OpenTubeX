import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

import { reportMenuTriggerExpanded } from '../../src/renderer/components/FtContextMenu/contextMenuTrigger.js'
import { mirrorControlStates } from '../../src/renderer/helpers/player/controlStateAttributes.js'

function fakeTrigger(attributes = {}) {
  const values = new Map(Object.entries(attributes))
  return {
    matches: selector => selector.split(', ').some(part => values.has(part.slice(1, -1))),
    setAttribute: (name, value) => values.set(name, value),
    getAttribute: name => values.get(name) ?? null,
    removeAttribute: name => values.delete(name)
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
  // showMenu and close now also go through setOpenTrigger, which reports
  // the same state with the button-menu helper; run both for real too.
  // The helper module cannot be imported here (extensionless imports),
  // so its function is extracted like the component's.
  const setOpenTriggerFn = source.slice(
    source.indexOf('function setOpenTrigger'), source.indexOf('function close(event)'))
  const buttonMenu = readFileSync(
    new URL('../../src/renderer/helpers/buttonMenu.js', import.meta.url), 'utf8')
  const setMenuButtonExpandedFn = buttonMenu
    .slice(buttonMenu.indexOf('export function setMenuButtonExpanded'),
      buttonMenu.indexOf('\n/**', buttonMenu.indexOf('export function setMenuButtonExpanded')))
    .replace('export ', '')
  const ref = value => ({ value })
  const api = vm.runInNewContext(`
    let expandedTrigger = null
    let openTrigger = null
    let dismissedTrigger = null
    let pointerPressedLast = false
    let previousFocus = null
    let previousFocusContainer = null
    let hoverPointerType = null
    let stopFollowingTrigger = null
    let openRequest = 0
    ${setMenuButtonExpandedFn}
    ${setOpenTriggerFn}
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
    modalSheet: ref(null),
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
  assert.equal(first.getAttribute('data-app-menu-open'), '')

  // Replacing the menu collapses the previous trigger.
  await api.showMenu([], null, 0, 0, 2, false, second)
  assert.equal(first.getAttribute('aria-expanded'), 'false')
  assert.equal(first.getAttribute('data-app-menu-open'), null)
  assert.equal(second.getAttribute('aria-expanded'), 'true')
  assert.equal(second.getAttribute('data-app-menu-open'), '')

  api.close()
  assert.equal(second.getAttribute('aria-expanded'), 'false')
  assert.equal(second.getAttribute('data-app-menu-open'), null)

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
    ['../../src/renderer/components/FtListPlaylist/FtListPlaylist.vue', 'openOptionsMenu'],
    ['../../src/renderer/components/FtListVideoNumbered/FtListVideoNumbered.vue', 'listVideo.openOptionsMenu'],
    ['../../src/renderer/views/Downloads/DownloadRow.vue', 'openMenu'],
    ['../../src/renderer/views/Downloads/Downloads.vue', 'openBulkMenu'],
    ['../../src/renderer/components/WatchVideoInfo/WatchVideoInfo.vue', 'openDownloadMenu'],
    ['../../src/renderer/components/WatchVideoQueue/WatchVideoQueue.vue', 'openQueueItemMenu']
  ]
  for (const [path, handler] of triggers) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8')
    const blocks = source.match(/<Ft(?:Action)?IconButton\b[\s\S]*?\/>/g) ?? []
    const trigger = blocks.find(block => block.includes(`@click="${handler}`))
    assert.ok(trigger, `${path} has a ${handler} icon button`)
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
    .find(block => block.includes('@click="openOptionsMenu'))
  assert.ok(cardTrigger, 'FtListVideo has an openOptionsMenu FtActionIconButton')
  assert.match(cardTrigger, /aria-haspopup="menu"/)
  const shorts = readFileSync(
    new URL('../../src/renderer/components/FtShakaVideoPlayer/overlays/ShortsTopControls.vue', import.meta.url), 'utf8')
  const shortsTrigger = (shorts.match(/<button\b[\s\S]*?>/g) ?? [])
    .find(block => block.includes('openShortsOverflowMenu'))
  assert.ok(shortsTrigger, 'ShortsTopControls has an overflow button')
  assert.match(shortsTrigger, /aria-haspopup="menu"/)
})

test('the Shorts More button reports its Shaka menu expanded and collapsed', () => {
  // The visible Shorts button only clicks Shaka's hidden overflow button,
  // so Shaka's own aria-expanded lands on a button nobody can reach. The
  // menu stack hanging below the Shorts button (the overflow menu, then a
  // settings menu replacing it) must be reported on the visible button,
  // while a context menu's submenu, opened another way, must not.
  const shorts = readFileSync(
    new URL('../../src/renderer/components/FtShakaVideoPlayer/overlays/ShortsTopControls.vue', import.meta.url), 'utf8')
  const shortsTrigger = (shorts.match(/<button\b[\s\S]*?>/g) ?? [])
    .find(block => block.includes('openShortsOverflowMenu'))
  assert.ok(shortsTrigger, 'ShortsTopControls has an overflow button')
  assert.match(shortsTrigger, /shortsOverflowButton/)
  assert.match(shortsTrigger, /aria-expanded="false"/)

  const matchesPart = (element, part) => {
    if (part.includes(':hover') || part.includes(':focus')) return false
    const excluded = [...part.matchAll(/:not\(\.([\w-]+)\)/g)].map(match => match[1])
    const required = [...part.replaceAll(/:not\(\.[\w-]+\)/g, '').matchAll(/\.([\w-]+)/g)]
      .map(match => match[1])
    return required.every(name => element.classes.has(name)) &&
      excluded.every(name => !element.classes.has(name))
  }
  class FakeElement {
    constructor(classes = []) {
      this.classes = new Set(classes)
      this.children = []
      this.attributes = new Map()
      this.ownerDocument = { documentElement: {}, addEventListener() {}, removeEventListener() {} }
    }

    append(...children) {
      this.children.push(...children)
      return this
    }

    matches(selector) {
      return selector.split(',').some(part => matchesPart(this, part.trim()))
    }

    querySelectorAll(selector) {
      const found = []
      const visit = (element) => {
        for (const child of element.children) {
          if (child.matches(selector)) found.push(child)
          visit(child)
        }
      }
      visit(this)
      return found
    }

    querySelector(selector) {
      return this.querySelectorAll(selector)[0] ?? null
    }

    toggleAttribute(name, force) {
      if (force) this.attributes.set(name, '')
      else this.attributes.delete(name)
      return Boolean(force)
    }

    setAttribute(name, value) {
      this.attributes.set(name, String(value))
    }

    getAttribute(name) {
      return this.attributes.get(name) ?? null
    }

    removeAttribute(name) {
      this.attributes.delete(name)
    }

    addEventListener() {}

    removeEventListener() {}
  }

  const overflowMenu = new FakeElement(['shaka-overflow-menu', 'shaka-hidden'])
  const settingsMenu = new FakeElement(['shaka-settings-menu', 'shaka-hidden'])
  const contextSubmenu = new FakeElement(['shaka-sub-menu', 'shaka-hidden'])
  const overflowButton = new FakeElement(['shaka-overflow-menu-button'])
  const settingsButton = new FakeElement(['shaka-overflow-button'])
  const controls = new FakeElement(['shaka-controls-container']).append(
    overflowButton,
    settingsButton,
    overflowMenu,
    settingsMenu,
    new FakeElement(['shaka-context-menu', 'shaka-hidden']).append(contextSubmenu)
  )
  const shortsButton = new FakeElement(['shortsTopControl', 'shortsOverflowButton'])
  shortsButton.setAttribute('aria-expanded', 'false')
  const player = new FakeElement(['ftVideoPlayer']).append(shortsButton, controls)

  // mirrorControlStates also observes the document element for input-mode
  // changes; the menu observer is the one watching the controls container.
  const observers = []
  const globals = ['Element', 'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame']
  const saved = globals.map(name => [name, globalThis[name]])
  globalThis.Element = FakeElement
  globalThis.MutationObserver = class {
    constructor(callback) {
      this.callback = callback
      observers.push(this)
    }

    observe(target) {
      this.target = target
    }

    disconnect() {}
  }
  globalThis.requestAnimationFrame = () => 1
  globalThis.cancelAnimationFrame = () => {}
  try {
    const cleanup = mirrorControlStates(player, controls)
    const menuObserver = observers.find(observer => observer.target === controls)
    assert.ok(menuObserver, 'the controls container is observed for menu changes')
    const menuClassChanged = menu => menuObserver.callback([{ target: menu }])
    assert.equal(shortsButton.getAttribute('aria-expanded'), 'false')

    overflowButton.setAttribute('aria-expanded', 'true')
    overflowMenu.classes.delete('shaka-hidden')
    menuClassChanged(overflowMenu)
    assert.equal(shortsButton.getAttribute('aria-expanded'), 'true')
    assert.equal(overflowButton.getAttribute('aria-expanded'), 'true')

    // A settings menu replacing the overflow menu keeps it expanded.
    overflowMenu.classes.add('shaka-hidden')
    settingsMenu.classes.delete('shaka-hidden')
    menuClassChanged(settingsMenu)
    assert.equal(shortsButton.getAttribute('aria-expanded'), 'true')

    // Closing it (outside click, Escape, choosing an item) collapses it,
    // and a context menu submenu opened another way does not expand it.
    settingsMenu.classes.add('shaka-hidden')
    contextSubmenu.classes.delete('shaka-hidden')
    menuClassChanged(contextSubmenu)
    assert.equal(shortsButton.getAttribute('aria-expanded'), 'false')

    // Shaka resets its own menu buttons' aria-expanded only in their click
    // handlers, so closing every menu another way (outside click, the close
    // timer) must not leave them reporting expanded.
    overflowButton.setAttribute('aria-expanded', 'true')
    settingsButton.setAttribute('aria-expanded', 'true')
    contextSubmenu.classes.add('shaka-hidden')
    menuClassChanged(contextSubmenu)
    assert.equal(overflowButton.getAttribute('aria-expanded'), 'false')
    assert.equal(settingsButton.getAttribute('aria-expanded'), 'false')

    overflowMenu.classes.delete('shaka-hidden')
    menuClassChanged(overflowMenu)
    assert.equal(shortsButton.getAttribute('aria-expanded'), 'true')
    cleanup()
    assert.equal(shortsButton.getAttribute('aria-expanded'), 'false')
  } finally {
    for (const [name, value] of saved) {
      if (value === undefined) delete globalThis[name]
      else globalThis[name] = value
    }
  }
})
