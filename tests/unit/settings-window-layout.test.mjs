import assert from 'node:assert/strict'
import test from 'node:test'
import { shallowRef } from 'vue'

import { setUpComponent } from '../helpers/mount-component.mjs'

const setUpSettings = (stand, props) => setUpComponent('src/renderer/views/Settings/Settings.vue', {
  props,
  stand: { store: { getters: { getSettingsPassword: '', getSettingsWindowSection: null, getTvLayout: false } }, ...stand },
})

async function settingsWindow(isCapacitor, width) {
  const window = { innerWidth: width }
  const settings = await setUpSettings({
    process: { env: { IS_CAPACITOR: isCapacitor } },
    getViewportWidth: () => window.innerWidth,
    getInitialBounds: () => ({ x: 24, y: 40, width: 720, height: 600 }),
    cancelBoundsAnimation: () => assert.fail('Forced maximization must reject window gestures'),
  })
  const resize = width => {
    window.innerWidth = width
    settings.updateNarrowLayout()
  }
  return { settings, resize }
}

function assertMaximized(settings) {
  assert.equal(settings.isWindowMaximized.value, true)
  assert.equal(settings.windowStyle.value.left, '0')
  assert.equal(settings.windowStyle.value.top, 'var(--app-safe-area-inset-top, 0px)')
  assert.equal(settings.windowStyle.value.inlineSize, '100%')
  assert.equal(settings.windowStyle.value.blockSize, 'calc(100dvh - var(--app-safe-area-inset-top, 0px))')
}

test('mobile settings stay maximized when rotating across the compact breakpoint', async () => {
  const { settings, resize } = await settingsWindow(true, 375)
  for (const width of [844, 375, 1024, 1366]) {
    resize(width)
    assertMaximized(settings)
  }
})

test('mobile settings cannot be restored, dragged, or resized on tablets', async () => {
  const { settings } = await settingsWindow(true, 1024)
  const event = { button: 0, target: { closest: () => null } }
  await settings.toggleMaximized()
  settings.handleHeaderDoubleClick(event)
  settings.startDragging(event)
  settings.startResizing(event, 'se')
  assertMaximized(settings)
})

test('desktop settings float at wide widths and maximize only at narrow widths', async () => {
  const { settings, resize } = await settingsWindow(false, 1280)
  assert.equal(settings.isWindowMaximized.value, false)
  assert.equal(settings.windowStyle.value.inlineSize, '720px')
  resize(375)
  assertMaximized(settings)
  resize(1280)
  assert.equal(settings.isWindowMaximized.value, false)
})

for (const [desktop, nested] of [[false, true], [true, true]]) {
  test(`settings Escape ${desktop ? 'on desktop' : 'on mobile'} ${nested ? 'inside a page' : 'at the root'}`, async () => {
    const actions = []
    const { handleSettingsEscape } = await setUpSettings({
      isInDesktopView: shallowRef(desktop),
      showBackButton: shallowRef(nested),
      goBack: () => actions.push('back'),
      closeSettings: () => actions.push('close'),
    })
    handleSettingsEscape({ target: { closest: () => null }, preventDefault() {}, stopPropagation() {} })
    assert.deepEqual(actions, [!desktop && nested ? 'back' : 'close'])
  })
}

test('Escape in the settings search clears it instead of closing the window', async () => {
  const actions = []
  const { handleSettingsEscape: handle } = await setUpSettings({
    isInDesktopView: shallowRef(true),
    showBackButton: shallowRef(false),
    settingsSearchQuery: shallowRef('theme'),
    isComposingKey: event => event.isComposing === true,
    handleSettingsSearch: value => actions.push(`search:${value}`),
    settingsSearchInputRef: shallowRef({ focus: () => actions.push('focus-search') }),
    goBack: () => actions.push('back'),
    closeSettings: () => actions.push('close'),
  })
  const event = selector => ({
    target: { closest: candidate => candidate.includes(selector) ? {} : null },
    preventDefault() {},
    stopPropagation() {},
  })
  handle(event('.settingsSearch'))
  handle(event('.settingsSearchResults'))
  // Escape that cancels an IME composition leaves the search alone
  handle({ ...event('.settingsSearch'), isComposing: true })
  assert.deepEqual(actions, ['search:', 'focus-search', 'search:', 'focus-search'])
})

test('activity navigation focuses its new target even when a previous highlight remains', async () => {
  const focused = []
  const targets = ['first', 'second'].map(name => ({
    matches: () => true,
    focus: () => focused.push(name),
  }))
  let nextTarget = 0
  let navigation
  await setUpSettings({
    settingsSearchNavigationKey: 'navigation',
    provide(key, value) { if (key === 'navigation') navigation = value },
    openSearchResult: async () => targets[nextTarget++],
    settingsWindowRef: shallowRef({ querySelector: () => targets[0], focus() {} }),
  })
  await navigation.open({ section: 'playback', match: { label: 'First setting' } })
  await navigation.open({ section: 'playback', match: { label: 'Second setting' } })
  assert.deepEqual(focused, ['first', 'second'])
})

test('opening touch settings focuses the close button without raising the software keyboard', async () => {
  for (const [capacitor, keyboard, narrow, expected] of [
    [true, false, false, 'close'],
    [true, false, true, 'close'],
    [true, true, false, 'search'],
    [false, false, false, 'search']
  ]) {
    const focused = []
    const focus = name => shallowRef({ focus: () => focused.push(name) })
    const settings = await setUpSettings({
      process: { env: { IS_CAPACITOR: capacitor } },
      nextTick: callback => callback(),
      settingsCloseButtonRef: focus('close'),
      settingsSearchInputRef: focus('search'),
    }, { hardwareKeyboardAttached: keyboard })
    settings.isNarrowLayout.value = narrow
    settings.updateNarrowLayout = () => {}
    settings.handleMounted()
    assert.deepEqual(focused, [expected])
  }
})

test('settings search keys with a modifier keep their browser meaning', async () => {
  const focused = []
  const opened = []
  const buttons = [{ focus: () => focused.push(0) }, { focus: () => focused.push(1) }]
  const api = await setUpSettings({
    isComposingKey: () => false,
    settingsSearchResults: shallowRef([{ section: { type: 'general' }, match: {} }]),
    settingsSearchResultListRef: shallowRef({ querySelector: () => buttons[0], querySelectorAll: () => buttons }),
    settingsSearchInputRef: shallowRef({ focus: () => focused.push('input') }),
    openSearchResult: (section, match) => opened.push([section, match]),
  })
  const event = (key, modifiers = {}) => ({
    key,
    target: buttons[0],
    defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true },
    ...modifiers,
  })

  // Ctrl+Enter, Alt+ArrowDown and Ctrl+Home belong to the browser and the
  // page, not to the search results, like on the settings tabs.
  for (const modifiers of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
    for (const key of ['ArrowDown', 'Enter']) {
      const searchEvent = event(key, modifiers)
      api.handleSettingsSearchKeydown(searchEvent)
      assert.equal(searchEvent.defaultPrevented, false, `${key} ${JSON.stringify(modifiers)}`)
    }
    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) {
      const resultEvent = event(key, modifiers)
      api.handleSearchResultKeydown(resultEvent)
      assert.equal(resultEvent.defaultPrevented, false, `${key} ${JSON.stringify(modifiers)}`)
    }
  }
  assert.deepEqual(focused, [])
  assert.deepEqual(opened, [])

  const plain = event('ArrowDown')
  api.handleSettingsSearchKeydown(plain)
  assert.equal(plain.defaultPrevented, true)
  assert.deepEqual(focused, [0])
  const plainResult = event('End')
  api.handleSearchResultKeydown(plainResult)
  assert.equal(plainResult.defaultPrevented, true)
  assert.deepEqual(focused, [0, 1])
})
