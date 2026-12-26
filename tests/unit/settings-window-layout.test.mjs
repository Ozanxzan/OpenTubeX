import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import { computed, ref } from 'vue'

const component = await readFile(new URL('../../src/renderer/views/Settings/Settings.vue', import.meta.url), 'utf8')

function componentFunction(name) {
  const start = component.search(new RegExp(`(?:async )?function ${name}\\(`))
  assert.notEqual(start, -1)
  return component.slice(start, component.indexOf('\n}', start) + 2)
}

// Run the real window sizing and interaction logic without the settings pages'
// browser-only imports. Vue refs keep viewport changes reactive in this harness.
function settingsWindow(isCapacitor, width) {
  const window = { innerWidth: width }
  const initialState = component.slice(component.indexOf('const isMaximized ='), component.indexOf('const activeSection ='))
  const windowState = component.slice(component.indexOf('const windowBounds ='), component.indexOf('const settingsWindowMorphing ='))
  const functions = ['updateNarrowLayout', 'getWindowTranslate', 'toggleMaximized', 'handleHeaderDoubleClick', 'startDragging', 'startResizing']
    .map(componentFunction).join('\n')
  const api = vm.runInNewContext(`${initialState}\n${windowState}\n${functions}\n;({
    isWindowMaximized, windowStyle, updateNarrowLayout,
    toggleMaximized, handleHeaderDoubleClick, startDragging, startResizing
  })`, {
    computed,
    ref,
    window,
    getViewportWidth: () => window.innerWidth,
    IS_CAPACITOR: isCapacitor,
    store: { getters: { getTvLayout: false } },
    SETTINGS_DESKTOP_WIDTH_THRESHOLD: 760,
    getInitialBounds: () => ({ x: 24, y: 40, width: 720, height: 600 }),
    t: key => key,
    cancelBoundsAnimation: () => assert.fail('Forced maximization must reject window gestures')
  })
  return {
    ...api,
    resize(width) {
      window.innerWidth = width
      api.updateNarrowLayout()
    }
  }
}

function assertMaximized(settings) {
  assert.equal(settings.isWindowMaximized.value, true)
  assert.equal(settings.windowStyle.value.left, '0')
  assert.equal(settings.windowStyle.value.top, 'var(--app-safe-area-inset-top, 0px)')
  assert.equal(settings.windowStyle.value.inlineSize, '100%')
  assert.equal(settings.windowStyle.value.blockSize, 'calc(100dvh - var(--app-safe-area-inset-top, 0px))')
}

test('mobile settings stay maximized when rotating across the compact breakpoint', () => {
  const settings = settingsWindow(true, 375)
  for (const width of [844, 375, 1024, 1366]) {
    settings.resize(width)
    assertMaximized(settings)
  }
})

test('mobile settings cannot be restored, dragged, or resized on tablets', async () => {
  const settings = settingsWindow(true, 1024)
  const event = { button: 0, target: { closest: () => null } }
  await settings.toggleMaximized()
  settings.handleHeaderDoubleClick(event)
  settings.startDragging(event)
  settings.startResizing(event, 'se')
  assertMaximized(settings)
})

test('desktop settings float at wide widths and maximize only at narrow widths', () => {
  const settings = settingsWindow(false, 1280)
  assert.equal(settings.isWindowMaximized.value, false)
  assert.equal(settings.windowStyle.value.inlineSize, '720px')
  settings.resize(375)
  assertMaximized(settings)
  settings.resize(1280)
  assert.equal(settings.isWindowMaximized.value, false)
})

for (const [desktop, nested] of [[false, true], [true, true]]) {
  test(`settings Escape ${desktop ? 'on desktop' : 'on mobile'} ${nested ? 'inside a page' : 'at the root'}`, () => {
    const actions = []
    const handle = vm.runInNewContext(`${componentFunction('handleSettingsEscape')}; handleSettingsEscape`, {
      isInDesktopView: ref(desktop),
      showBackButton: ref(nested),
      settingsSearchQuery: ref(''),
      isComposingKey: () => false,
      handleSettingsSearch: () => actions.push('clear-search'),
      settingsSearchInputRef: { value: { focus: () => actions.push('focus-search') } },
      goBack: () => actions.push('back'),
      closeSettings: () => actions.push('close'),
    })
    handle({ target: { closest: () => null }, preventDefault() {}, stopPropagation() {} })
    assert.deepEqual(actions, [!desktop && nested ? 'back' : 'close'])
  })
}

test('Escape in the settings search clears it instead of closing the window', () => {
  const actions = []
  const handle = vm.runInNewContext(`${componentFunction('handleSettingsEscape')}; handleSettingsEscape`, {
    isInDesktopView: ref(true),
    showBackButton: ref(false),
    settingsSearchQuery: ref('theme'),
    isComposingKey: event => event.isComposing === true,
    handleSettingsSearch: value => actions.push(`search:${value}`),
    settingsSearchInputRef: { value: { focus: () => actions.push('focus-search') } },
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
  const start = component.indexOf('provide(settingsSearchNavigationKey, {')
  const end = component.indexOf('\nconst settingsSearchMatches', start)
  vm.runInNewContext(component.slice(start, end), {
    settingsSearchNavigationKey: Symbol('settingsSearchNavigationKey'),
    provide(_key, value) { navigation = value },
    openSearchResult: async () => targets[nextTarget++],
    settingsWindowRef: {
      value: {
        querySelector: () => targets[0],
        focus() {},
      }
    },
  })
  await navigation.open({ section: 'playback', match: { label: 'First setting' } })
  await navigation.open({ section: 'playback', match: { label: 'Second setting' } })
  assert.deepEqual(focused, ['first', 'second'])
})

test('opening touch settings focuses the close button without raising the software keyboard', () => {
  for (const [capacitor, keyboard, narrow, expected] of [
    [true, false, false, 'close'],
    [true, false, true, 'close'],
    [true, true, false, 'search'],
    [false, false, false, 'search']
  ]) {
    const focused = []
    const focus = name => ({ value: { focus: () => focused.push(name) } })
    vm.runInNewContext(`${componentFunction('handleMounted')}; handleMounted()`, {
      IS_CAPACITOR: capacitor,
      props: { hardwareKeyboardAttached: keyboard },
      unlocked: ref(false),
      store: { getters: { getSettingsPassword: '' } },
      updateNarrowLayout() {},
      handleResize() {},
      setInitialSection() {},
      nextTick: callback => callback(),
      observeProfileManager() {},
      observeStandaloneContent() {},
      settingsWindowRef: ref(null),
      windowBounds: ref({ width: 1080 }),
      isNarrowLayout: ref(narrow),
      settingsCloseButtonRef: focus('close'),
      settingsSearchInputRef: focus('search'),
      settingsResizeObserver: {},
      observationScheduled: false
    })
    assert.deepEqual(focused, [expected])
  }
})

test('settings search keys with a modifier keep their browser meaning', () => {
  const focused = []
  const opened = []
  const buttons = [{ focus: () => focused.push(0) }, { focus: () => focused.push(1) }]
  const functions = ['handleSettingsSearchKeydown', 'handleSearchResultKeydown']
    .map(componentFunction).join('\n')
  const api = vm.runInNewContext(`${functions}\n;({ handleSettingsSearchKeydown, handleSearchResultKeydown })`, {
    isComposingKey: () => false,
    settingsSearchResults: { value: [{ section: { type: 'general' }, match: {} }] },
    settingsSearchResultListRef: { value: { querySelector: () => buttons[0], querySelectorAll: () => buttons } },
    settingsSearchInputRef: { value: { focus: () => focused.push('input') } },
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
