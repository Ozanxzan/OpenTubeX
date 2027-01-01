import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

// Divs acting as buttons, checkboxes and tabs: Vue key modifiers alone fire
// with Ctrl/Alt/Meta held, so Ctrl+Enter toggled the control and swallowed
// the shortcut. `.exact` keeps activation to the plain key.
const ACTIVATION_FILES = [
  'src/renderer/components/FtChannelBubble/FtChannelBubble.vue',
  'src/renderer/components/FtProfileBubble/FtProfileBubble.vue',
  'src/renderer/components/FtPlaylistSelector/FtPlaylistSelector.vue',
  'src/renderer/components/SideNavMoreOptions/SideNavMoreOptions.vue',
  'src/renderer/components/FtCommunityPoll/FtCommunityPoll.vue',
  'src/renderer/components/ChannelDetails/ChannelDetails.vue',
  'src/renderer/views/Hashtag/Hashtag.vue',
  // Round 64: platform tabs and fetch-more rows, dropdowns and other
  // role controls that still took modified Enter/Space.
  'src/renderer/components/FtProfileEdit/FtProfileEdit.vue',
  'src/renderer/components/FtSelect/FtSelect.vue',
  'src/renderer/views/ExternalCategory/ExternalCategory.vue',
  'src/renderer/views/ExternalChannel/ExternalChannel.vue',
  'src/renderer/views/ExternalMedia/TwitchChat.vue',
  'src/renderer/views/Subscriptions/Subscriptions.vue',
  'src/renderer/views/Trending/Trending.vue',
  'src/renderer/views/TwitchPage/TwitchPage.vue',
]

// The same controls with separate Enter and Space handlers, named by the
// action they run so text-field Enter handlers in the same file stay out.
const SEPARATE_ACTIVATION_HANDLERS = [
  ['src/renderer/components/FtAddToPlaylistDropdown/FtAddToPlaylistDropdown.vue', 'togglePlaylist'],
  ['src/renderer/components/FtIconButton/FtIconButton.vue', 'handleDropdownClick'],
  ['src/renderer/components/FtInput/FtInput.vue', 'handlePreviewClick'],
  ['src/renderer/components/FtInput/FtInput.vue', 'handleOptionKey'],
  ['src/renderer/components/FtCommandPalette/FtCommandPalette.vue', 'runCommand'],
  ['src/renderer/components/FtCommandPalette/FtCommandPalette.vue', 'runSelectedCommand'],
  ['src/renderer/components/FtToast/FtToastItem.vue', 'performAction'],
  ['src/renderer/components/FtPrompt/FtPrompt.vue', 'hide'],
]

test('div controls do not activate on Ctrl/Alt/Meta+Enter or Space', () => {
  for (const file of ACTIVATION_FILES) {
    const handlers = read(file).match(/@keydown\.(?:enter\.space|space\.enter)[^=\s]*/g) ?? []
    assert.ok(handlers.length > 0, file)
    for (const handler of handlers) {
      assert.ok(handler.includes('.exact'), `${file}: ${handler}`)
    }
  }
  // The fetch-more rows of SearchPage, Channel, the platform search
  // results and ExternalPlaylist are the native button of
  // FtAutoLoadNextPageWrapper now; the shared helper keeps modified
  // Enter/Space from clicking it.
  const wrapper = read('src/renderer/components/FtAutoLoadNextPageWrapper.vue')
  assert.match(wrapper, /@keydown\.enter\.space="stopPlainActivationKey"/)
  assert.match(wrapper, /@keyup\.space="stopPlainActivationKey"/)
})

test('separate Enter and Space handlers on role controls are exact too', () => {
  for (const [file, action] of SEPARATE_ACTIVATION_HANDLERS) {
    const handlers = read(file).match(new RegExp(`@keydown\\.(?:enter|space)[^=\\s]*="[^"]*${action}[^"]*"`, 'g')) ?? []
    assert.ok(handlers.length > 0, `${file}: ${action}`)
    for (const handler of handlers) {
      assert.ok(handler.includes('.exact'), `${file}: ${handler}`)
    }
  }
})

const keyEvent = (key, modifiers = {}) => ({
  key,
  defaultPrevented: false,
  stopped: false,
  preventDefault() { this.defaultPrevented = true },
  stopPropagation() { this.stopped = true },
  ...modifiers,
})
const MODIFIERS = [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]

test('select button does not open or choose on modified Enter or Space', () => {
  const source = read('src/renderer/components/FtSelect/FtSelect.vue')
  const code = source.slice(source.indexOf('function handleButtonKeydown'), source.indexOf('\nfunction handleTypeahead'))
  const calls = []
  const api = vm.runInNewContext(`${code}\n;({ handleButtonKeydown })`, {
    settingsOverlayActive: { value: true },
    dropdownShown: { value: true },
    activeIndex: { value: 2 },
    selectOption: index => calls.push(['select', index]),
    openDropdown: () => calls.push(['open']),
    closeDropdown: () => calls.push(['close']),
  })

  // Round 72: Shift+Enter and Shift+Space are modified activation here
  // too, as in the search field below, not a choice or an opening.
  for (const modifiers of [...MODIFIERS, { shiftKey: true }]) {
    for (const key of ['Enter', ' ']) {
      // Prevented so the native button click cannot activate it either.
      const event = keyEvent(key, modifiers)
      api.handleButtonKeydown(event)
      assert.equal(event.defaultPrevented, true)
    }
  }
  assert.deepEqual(calls, [])

  // Plain and synthetic gamepad/remote Enter (no modifiers) still choose.
  api.handleButtonKeydown(keyEvent('Enter'))
  api.handleButtonKeydown(keyEvent(' '))
  assert.deepEqual(calls, [['select', 2], ['select', 2]])

  // The search field of a searchable list chooses on Enter too, so a
  // modified Enter there is a shortcut, not a choice either.
  const searchCode = source.slice(source.indexOf('function handleSearchKeydown'), source.indexOf('\n</script>'))
  const searchCalls = []
  const searchApi = vm.runInNewContext(`${searchCode}\n;({ handleSearchKeydown })`, {
    searchPanel: { value: true },
    isComposingKey: () => false,
    activeDescendant: { value: 'option-2' },
    activeIndex: { value: 2 },
    selectOption: index => searchCalls.push(index),
    moveActiveIndex: () => {},
    closeDropdown: () => {},
    selectButton: { value: null },
  })
  for (const modifiers of MODIFIERS) {
    const event = keyEvent('Enter', modifiers)
    searchApi.handleSearchKeydown(event)
    assert.equal(event.defaultPrevented, false)
  }
  assert.deepEqual(searchCalls, [])
  searchApi.handleSearchKeydown(keyEvent('Enter'))
  assert.deepEqual(searchCalls, [2])
})

test('playlist progress bar and path picker leave modified activation keys alone', () => {
  const playlist = read('src/renderer/components/WatchVideoPlaylist/WatchVideoPlaylist.vue')
  const playlistCode = playlist.slice(
    playlist.indexOf('function handleProgressBarKeydown'),
    playlist.indexOf('\n/**\n * @param {PointerEvent}')
  )
  const jumps = []
  const playlistApi = vm.runInNewContext(`${playlistCode}\n;({ handleProgressBarKeydown })`, {
    previewVideoIndex: { value: 3 },
    playlistVideoCount: { value: 9 },
    jumpToPlaylistVideo: index => jumps.push(index),
    positionProgressBarPreview: () => {},
  })
  for (const modifiers of [...MODIFIERS, { shiftKey: true }]) {
    for (const key of ['Enter', ' ']) {
      const event = keyEvent(key, modifiers)
      playlistApi.handleProgressBarKeydown(event)
      assert.equal(event.defaultPrevented, false)
    }
  }
  assert.deepEqual(jumps, [])
  playlistApi.handleProgressBarKeydown(keyEvent('Enter'))
  assert.deepEqual(jumps, [3])

  const picker = read('src/renderer/components/FtPathPicker/FtPathPicker.vue')
  const pickerCode = picker.slice(picker.indexOf('function handleKeyDown'), picker.indexOf('\n</script>'))
  const emitted = []
  const pickerApi = vm.runInNewContext(`${pickerCode}\n;({ handleKeyDown })`, {
    emit: name => emitted.push(name),
  })
  for (const modifiers of MODIFIERS) {
    const event = keyEvent(' ', modifiers)
    pickerApi.handleKeyDown(event)
    assert.equal(event.defaultPrevented, false)
  }
  assert.deepEqual(emitted, [])
  pickerApi.handleKeyDown(keyEvent(' '))
  assert.deepEqual(emitted, ['browse'])
})

test('vim link hints leave modified keys to the browser and stay up', () => {
  const source = read('src/renderer/components/FtVimNavigation/FtVimNavigation.vue')
  const code = source.slice(source.indexOf('function handleHintKeydown'), source.indexOf('\nfunction handlePointerdown'))
  const calls = []
  const hints = { value: [{ label: 'sa', element: 'first' }, { label: 'sd', element: 'second' }] }
  const typedHint = { value: '' }
  const api = vm.runInNewContext(`${code}\n;({ handleHintKeydown })`, {
    MODIFIER_KEYS: new Set(['Alt', 'AltGraph', 'CapsLock', 'Control', 'Fn', 'Meta', 'Shift']),
    consume: event => { event.preventDefault(); event.stopPropagation() },
    hints,
    typedHint,
    hideHints: () => { calls.push('hide'); hints.value = []; typedHint.value = '' },
    LINK_HINT_CHARACTERS: 'sadfjklewcmpgh',
    activateLinkHint: (element, inNewTab) => calls.push(['activate', element, inNewTab]),
    hintsOpenNewTabs: false,
  })

  for (const modifiers of MODIFIERS) {
    for (const key of ['s', 'Escape', 'Backspace']) {
      const event = keyEvent(key, modifiers)
      api.handleHintKeydown(event)
      assert.equal(event.defaultPrevented, false, key)
      assert.equal(event.stopped, false, key)
    }
  }
  assert.deepEqual(calls, [])
  assert.equal(hints.value.length, 2)
  assert.equal(typedHint.value, '')

  // Plain hint keys still type (Shift for the capital), Backspace undoes,
  // a full label activates, and plain Escape puts the hints away.
  api.handleHintKeydown(keyEvent('S', { shiftKey: true }))
  assert.equal(typedHint.value, 's')
  api.handleHintKeydown(keyEvent('Backspace'))
  assert.equal(typedHint.value, '')
  api.handleHintKeydown(keyEvent('s'))
  api.handleHintKeydown(keyEvent('a'))
  assert.deepEqual(calls, ['hide', ['activate', 'first', false]])
  hints.value = [{ label: 'sa', element: 'first' }]
  api.handleHintKeydown(keyEvent('Escape'))
  assert.deepEqual(calls, ['hide', ['activate', 'first', false], 'hide'])
})

test('context menu leaves modified keys to the browser and page', () => {
  const source = read('src/renderer/components/FtContextMenu/FtContextMenu.vue')
  const code = source.slice(source.indexOf('function handleKeydown'), source.indexOf('\nonMounted('))
  const calls = []
  const buttons = ['focus-first', 'focus-second'].map(name => ({ closest: () => null, focus: () => calls.push(name) }))
  const focused = { closest: () => null, getAttribute: () => null }
  const api = vm.runInNewContext(`${code}\n;({ handleKeydown })`, {
    isOpen: { value: true },
    close: () => calls.push('close'),
    restoreFocus: () => calls.push('restore'),
    document: { activeElement: focused, body: { dir: 'ltr' } },
    menuRef: { value: { contains: () => true, querySelectorAll: () => buttons } },
    store: { getters: { getTelevision: false } },
  })
  const press = (key, modifiers = {}) => {
    const event = {
      key,
      defaultPrevented: false,
      stopped: false,
      preventDefault() { this.defaultPrevented = true },
      stopPropagation() { this.stopped = true },
      ...modifiers,
    }
    api.handleKeydown(event)
    return event
  }

  for (const modifiers of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
    assert.equal(press('ArrowDown', modifiers).defaultPrevented, false)
    assert.equal(press('Escape', modifiers).defaultPrevented, false)
    press('Tab', modifiers)
  }
  assert.deepEqual(calls, [])

  // Shift+Home/End extends a text selection or is a shortcut, so the menu
  // leaves it alone; Shift+arrows still move, as on a native select.
  for (const key of ['Home', 'End']) {
    const event = press(key, { shiftKey: true })
    assert.equal(event.defaultPrevented, false, key)
    assert.equal(event.stopped, false, key)
  }
  assert.deepEqual(calls, [])
  assert.equal(press('ArrowDown', { shiftKey: true }).defaultPrevented, true)
  assert.deepEqual(calls, ['focus-first'])
  calls.length = 0

  // Plain keys still work: arrows move, Escape closes and restores focus.
  assert.equal(press('ArrowDown').defaultPrevented, true)
  press('Escape')
  assert.deepEqual(calls, ['focus-first', 'close', 'restore'])
})

test('floating mini player reveal button leaves modified Enter and Space alone', () => {
  const source = read('src/renderer/components/FtShakaVideoPlayer/overlays/FloatingMiniPlayerControls.vue')
  const code = source.slice(source.indexOf('function handleScrollMiniRevealKeydown'), source.indexOf('\n</script>'))
  const calls = []
  const api = vm.runInNewContext(`${code}\n;({ handleScrollMiniRevealKeydown })`, {
    revealScrollMiniPlayerControls: () => calls.push('reveal'),
  })

  for (const modifiers of [...MODIFIERS, { shiftKey: true }]) {
    for (const key of ['Enter', ' ']) {
      const event = keyEvent(key, modifiers)
      api.handleScrollMiniRevealKeydown(event)
      // Prevented so the native button click cannot reveal it either, but
      // not stopped, so the shortcut still reaches the page.
      assert.equal(event.defaultPrevented, true)
      assert.equal(event.stopped, false)
    }
  }
  assert.deepEqual(calls, [])

  // Plain and synthetic gamepad/remote Enter still reveal.
  const event = keyEvent('Enter')
  api.handleScrollMiniRevealKeydown(event)
  assert.equal(event.defaultPrevented, true)
  assert.equal(event.stopped, true)
  assert.deepEqual(calls, ['reveal'])
})

test('select button and search field leave modified navigation keys alone', () => {
  const source = read('src/renderer/components/FtSelect/FtSelect.vue')
  const buttonCode = source.slice(source.indexOf('function handleButtonKeydown'), source.indexOf('\nfunction handleTypeahead'))
  const calls = []
  const buttonApi = vm.runInNewContext(`${buttonCode}\n;({ handleButtonKeydown })`, {
    settingsOverlayActive: { value: true },
    dropdownShown: { value: true },
    activeIndex: { value: 2 },
    store: { getters: { getTelevision: false } },
    props: { selectValues: [0, 1, 2, 3], multiple: false },
    selectOption: index => calls.push(['select', index]),
    selectOffset: offset => calls.push(['offset', offset]),
    moveActiveIndex: offset => calls.push(['move', offset]),
    enabledIndexFrom: index => index,
    scrollActiveOptionIntoView: () => {},
    openDropdown: () => calls.push(['open']),
    closeDropdown: () => calls.push(['close']),
    toggleDropdown: () => calls.push(['close']),
    handleTypeahead: () => {},
  })
  const navigationKeys = ['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp']

  // Alt+Arrow alone is the platform open/close shortcut; every other
  // Ctrl/Alt/Meta navigation press is a shortcut, not a selection move.
  for (const modifiers of [{ ctrlKey: true }, { metaKey: true }, { ctrlKey: true, altKey: true }, { metaKey: true, altKey: true }]) {
    for (const key of navigationKeys) {
      const event = keyEvent(key, modifiers)
      buttonApi.handleButtonKeydown(event)
      assert.equal(event.defaultPrevented, false, key)
    }
  }
  for (const key of ['Home', 'End', 'PageDown', 'PageUp']) {
    const event = keyEvent(key, { altKey: true })
    buttonApi.handleButtonKeydown(event)
    assert.equal(event.defaultPrevented, false, key)
  }
  // Shift+Home/End extends a text selection or is a shortcut, so the
  // button leaves it alone; Shift+Arrow/Page still moves, as on a
  // native select.
  for (const key of ['Home', 'End']) {
    const event = keyEvent(key, { shiftKey: true })
    buttonApi.handleButtonKeydown(event)
    assert.equal(event.defaultPrevented, false, key)
  }
  // Shift+Alt+Arrow is a different shortcut from Alt+Arrow alone.
  for (const key of ['ArrowDown', 'ArrowUp']) {
    const event = keyEvent(key, { shiftKey: true, altKey: true })
    buttonApi.handleButtonKeydown(event)
    assert.equal(event.defaultPrevented, false, key)
  }
  assert.deepEqual(calls, [])

  buttonApi.handleButtonKeydown(keyEvent('ArrowDown', { altKey: true }))
  buttonApi.handleButtonKeydown(keyEvent('ArrowDown'))
  buttonApi.handleButtonKeydown(keyEvent('ArrowDown', { shiftKey: true }))
  buttonApi.handleButtonKeydown(keyEvent('Home'))
  buttonApi.handleButtonKeydown(keyEvent('PageDown'))
  assert.deepEqual(calls, [['close'], ['move', 1], ['move', 1], ['move', 10]])

  const searchCode = source.slice(source.indexOf('function handleSearchKeydown'), source.indexOf('\n</script>'))
  const searchCalls = []
  const searchApi = vm.runInNewContext(`${searchCode}\n;({ handleSearchKeydown })`, {
    searchPanel: { value: true },
    isComposingKey: () => false,
    activeDescendant: { value: 'option-2' },
    activeIndex: { value: 2 },
    selectOption: index => searchCalls.push(['select', index]),
    moveActiveIndex: offset => searchCalls.push(['move', offset]),
    closeDropdown: () => searchCalls.push(['close']),
    selectButton: { value: { focus: () => searchCalls.push(['focus']) } },
  })

  for (const modifiers of [{ ctrlKey: true }, { metaKey: true }, { ctrlKey: true, altKey: true }, { metaKey: true, altKey: true }]) {
    for (const key of navigationKeys) {
      const event = keyEvent(key, modifiers)
      searchApi.handleSearchKeydown(event)
      assert.equal(event.defaultPrevented, false, key)
    }
  }
  for (const key of ['PageDown', 'PageUp', 'Home', 'End']) {
    const event = keyEvent(key, { altKey: true })
    searchApi.handleSearchKeydown(event)
    assert.equal(event.defaultPrevented, false, key)
  }
  // Plain Home/End move the text cursor, so they stay unhandled too.
  for (const key of ['Home', 'End']) {
    const event = keyEvent(key)
    searchApi.handleSearchKeydown(event)
    assert.equal(event.defaultPrevented, false, key)
  }
  // Shift with a navigation key extends the text selection in the
  // search field instead of moving the highlighted option, and
  // Shift+Alt+Arrow selects a word rather than closing the list.
  for (const key of navigationKeys) {
    const event = keyEvent(key, { shiftKey: true })
    searchApi.handleSearchKeydown(event)
    assert.equal(event.defaultPrevented, false, key)
  }
  for (const key of ['ArrowDown', 'ArrowUp']) {
    const event = keyEvent(key, { shiftKey: true, altKey: true })
    searchApi.handleSearchKeydown(event)
    assert.equal(event.defaultPrevented, false, key)
  }
  assert.deepEqual(searchCalls, [])

  // Shift+Enter is modified activation: Shift belongs to text selection in
  // the search field, so it chooses nothing, like Ctrl/Alt/Meta+Enter.
  for (const modifiers of [{ shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
    const event = keyEvent('Enter', modifiers)
    searchApi.handleSearchKeydown(event)
    assert.equal(event.defaultPrevented, false)
  }
  assert.deepEqual(searchCalls, [])

  searchApi.handleSearchKeydown(keyEvent('Enter'))
  searchApi.handleSearchKeydown(keyEvent('ArrowDown', { altKey: true }))
  searchApi.handleSearchKeydown(keyEvent('ArrowDown'))
  searchApi.handleSearchKeydown(keyEvent('PageUp'))
  assert.deepEqual(searchCalls, [['select', 2], ['close'], ['focus'], ['move', 1], ['move', -10]])
})

test('phone picker leaves Shift+Home and Shift+End alone', () => {
  const source = read('src/renderer/components/FtSelect/FtSelect.vue')
  const code = source.slice(source.indexOf('function handlePickerKeydown'), source.indexOf('\nfunction handleDropdownPointerDown'))
  const calls = []
  const activeIndex = { value: 1 }
  const api = vm.runInNewContext(`${code}\n;({ handlePickerKeydown })`, {
    phoneLayout: { value: true },
    filteredOptions: { value: [{ index: 0 }, { index: 1 }, { index: 2 }] },
    activeIndex,
    document: { activeElement: { id: 'option-1' } },
    getOptionId: index => `option-${index}`,
    renderOptionAt: () => {},
    findOptionElement: index => ({ focus: () => calls.push(index) }),
    nextTick: callback => callback(),
    stopKeyExceptRemoteNavigation: () => {},
  })

  for (const key of ['Home', 'End']) {
    const event = keyEvent(key, { shiftKey: true })
    api.handlePickerKeydown(event)
    assert.equal(event.defaultPrevented, false, key)
    assert.equal(event.stopped, false, key)
  }
  assert.equal(activeIndex.value, 1)
  assert.deepEqual(calls, [])

  api.handlePickerKeydown(keyEvent('End'))
  assert.equal(activeIndex.value, 2)
  assert.deepEqual(calls, [2])
})

test('command palette arrows and pages do not move on modified keys', () => {
  const source = read('src/renderer/components/FtCommandPalette/FtCommandPalette.vue')
  // `.exact` keeps modified keys out; preventing the plain key happens in
  // the handler, after the IME composition guard.
  for (const key of ['down', 'up', 'page-down', 'page-up']) {
    assert.match(source, new RegExp(`@keydown\\.${key}\\.exact=`), key)
  }

  // Ctrl/Cmd+Home/End select the boundary on purpose, but adding Alt makes
  // it a different shortcut again, and adding Shift extends the text
  // selection in the search field instead.
  const code = source.slice(source.indexOf('function selectBoundaryByKey'), source.indexOf('\nfunction selectCommand'))
  const calls = []
  const selectedIndex = { value: -1 }
  const api = vm.runInNewContext(`${code}\n;({ selectBoundaryByKey })`, {
    isComposingKey: () => false,
    displayedCommands: { value: [{}, {}, {}, {}, {}] },
    selectedIndex,
    revealSelection: () => calls.push(selectedIndex.value),
  })
  for (const modifiers of [{ altKey: true }, { ctrlKey: true, altKey: true }, { metaKey: true, altKey: true },
    { shiftKey: true }, { ctrlKey: true, shiftKey: true }, { metaKey: true, shiftKey: true }, {}]) {
    const event = keyEvent('Home', modifiers)
    api.selectBoundaryByKey(event, 0)
    assert.equal(event.defaultPrevented, false)
  }
  assert.deepEqual(calls, [])
  api.selectBoundaryByKey(keyEvent('Home', { ctrlKey: true }), 0)
  api.selectBoundaryByKey(keyEvent('End', { metaKey: true }), 4)
  assert.deepEqual(calls, [0, 4])
})

test('playlist progress slider leaves modified navigation keys alone', () => {
  const source = read('src/renderer/components/WatchVideoPlaylist/WatchVideoPlaylist.vue')
  const code = source.slice(
    source.indexOf('function handleProgressBarKeydown'),
    source.indexOf('\n/**\n * @param {PointerEvent}')
  )
  const previewVideoIndex = { value: 3 }
  const api = vm.runInNewContext(`${code}\n;({ handleProgressBarKeydown })`, {
    previewVideoIndex,
    playlistVideoCount: { value: 20 },
    jumpToPlaylistVideo: () => {},
    positionProgressBarPreview: () => {},
  })

  for (const modifiers of MODIFIERS) {
    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']) {
      const event = keyEvent(key, modifiers)
      api.handleProgressBarKeydown(event)
      assert.equal(event.defaultPrevented, false, key)
      assert.equal(previewVideoIndex.value, 3, key)
    }
  }

  // Shift+Home/End extends a text selection or is a shortcut, so the
  // slider leaves it alone; Shift+Arrow still steps, as on other sliders.
  for (const key of ['Home', 'End']) {
    const event = keyEvent(key, { shiftKey: true })
    api.handleProgressBarKeydown(event)
    assert.equal(event.defaultPrevented, false, key)
    assert.equal(previewVideoIndex.value, 3, key)
  }

  api.handleProgressBarKeydown(keyEvent('ArrowRight', { shiftKey: true }))
  assert.equal(previewVideoIndex.value, 4)
  api.handleProgressBarKeydown(keyEvent('ArrowRight'))
  assert.equal(previewVideoIndex.value, 5)
  api.handleProgressBarKeydown(keyEvent('PageUp'))
  assert.equal(previewVideoIndex.value, 15)
  api.handleProgressBarKeydown(keyEvent('Home'))
  assert.equal(previewVideoIndex.value, 1)
  api.handleProgressBarKeydown(keyEvent('End'))
  assert.equal(previewVideoIndex.value, 20)
})

test('bottom sheet close handle is a 48px touch target on coarse pointers', () => {
  const css = read('src/renderer/components/FtBottomSheet/FtBottomSheet.css')
  assert.match(css, /@media \(any-pointer: coarse\) \{\s*\.bottomSheetHandle \{\s*flex-basis: 48px;/)
})

test('icon dropdown and tabs leave Shift+Home and Shift+End alone', () => {
  // FtIconButton dropdown: Shift+Home/End is a shortcut or text selection,
  // Shift+arrows still move between options, as on a native select.
  const iconSource = read('src/renderer/components/FtIconButton/FtIconButton.vue')
  const iconCode = iconSource.slice(iconSource.indexOf('function handleDropdownKeydown'), iconSource.indexOf('\nfunction handleDropdownFocusOut'))
  const focused = []
  const options = [0, 1, 2].map(index => ({ focus: () => focused.push(index) }))
  class FakeElement {}
  const currentTarget = Object.assign(new FakeElement(), {
    classList: { contains: () => true },
    querySelectorAll: () => options,
    closest: () => null,
  })
  const iconApi = vm.runInNewContext(`${iconCode}\n;({ handleDropdownKeydown })`, {
    Element: FakeElement,
    stopKeyExceptRemoteNavigation: event => { event.stopped = true },
  })
  const pressDropdown = (key, modifiers = {}) => {
    const event = { ...keyEvent(key, modifiers), target: currentTarget, currentTarget }
    iconApi.handleDropdownKeydown(event)
    return event
  }
  for (const key of ['Home', 'End']) {
    const event = pressDropdown(key, { shiftKey: true })
    assert.equal(event.defaultPrevented, false, key)
    assert.equal(event.stopped, false, key)
  }
  assert.deepEqual(focused, [])
  pressDropdown('ArrowDown', { shiftKey: true })
  pressDropdown('End')
  assert.deepEqual(focused, [0, 2])

  // FtTabs only marks deliberate selections; a modified navigation key is
  // a shortcut, so it must not mark one.
  const tabsSource = read('src/renderer/components/FtTabs/FtTabs.vue')
  const tabsCode = tabsSource.slice(tabsSource.indexOf('function markUserSelection'), tabsSource.indexOf('\nfunction updateSelection'))
  const tab = {}
  const tabsApi = vm.runInNewContext(
    `let userSelection\nlet selectionResetTimer\n${tabsCode}\n;({ markUserSelection, get marked() { return userSelection } })`,
    {
      root: { value: { contains: element => element === tab } },
      Element: FakeElement,
      clearTimeout: () => {},
      setTimeout: () => 0,
    }
  )
  const tabEvent = (key, modifiers = {}) => ({
    type: 'keydown',
    key,
    target: Object.assign(new FakeElement(), { closest: () => tab }),
    ...modifiers,
  })
  for (const modifiers of [{ shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
    for (const key of ['Home', 'End']) {
      tabsApi.markUserSelection(tabEvent(key, modifiers))
      assert.equal(tabsApi.marked, undefined, `${key} ${JSON.stringify(modifiers)}`)
    }
  }
  tabsApi.markUserSelection(tabEvent('Home', { shiftKey: true }))
  assert.equal(tabsApi.marked, undefined)
  tabsApi.markUserSelection(tabEvent('ArrowRight', { shiftKey: true }))
  assert.notEqual(tabsApi.marked, undefined)

  // The tab handlers themselves carry the same guard, so Shift+Home/End
  // reaches the page instead of jumping to the first or last tab.
  const tabFiles = [
    'src/renderer/components/ChannelDetails/ChannelDetails.vue',
    'src/renderer/components/FtGroupBar/FtGroupBar.vue',
    'src/renderer/components/Settings/Appearance/InterfaceCustomizer/tabKeydown.js',
    'src/renderer/components/Settings/Sync/SyncSettings.vue',
    'src/renderer/components/TabBar/CapacitorTabletTabBar.vue',
    'src/renderer/views/ExternalCategory/ExternalCategory.vue',
    'src/renderer/views/ExternalChannel/ExternalChannel.vue',
    'src/renderer/views/Hashtag/Hashtag.vue',
    'src/renderer/views/Home/Home.vue',
    'src/renderer/views/ProfileSettings/ProfileSettings.vue',
    'src/renderer/views/Settings/Settings.vue',
    'src/renderer/views/Stats/StatsBreakdown.vue',
    'src/renderer/views/Subscriptions/Subscriptions.vue',
    'src/renderer/views/Trending/Trending.vue',
    'src/renderer/views/TwitchPage/TwitchPage.vue',
  ]
  const guard = /event\.altKey \|\| event\.ctrlKey \|\| event\.metaKey \|\|\s*\(event\.shiftKey && \(event\.key === 'Home' \|\| event\.key === 'End'\)\)/
  // Files that delegate to the shared handler carry the guard there instead.
  assert.match(read('src/renderer/helpers/tabKeys.js'), guard, 'tabKeys.js')
  for (const file of tabFiles) {
    const source = read(file)
    assert.ok(guard.test(source) || source.includes("from '../../helpers/tabKeys'") ||
      source.includes("from '../../../../helpers/tabKeys'"), file)
  }
})

test('settings search leaves Shift+Enter to text selection', () => {
  const source = read('src/renderer/views/Settings/Settings.vue')
  const code = source.slice(
    source.indexOf('function handleSettingsSearchKeydown'),
    source.indexOf('\n/**', source.indexOf('function handleSettingsSearchKeydown'))
  )
  const opened = []
  const api = vm.runInNewContext(`${code}\n;({ handleSettingsSearchKeydown })`, {
    isComposingKey: () => false,
    settingsSearchResults: { value: [{ section: { type: 'general' }, match: 'theme' }] },
    settingsSearchResultListRef: { value: null },
    openSearchResult: (type, match) => opened.push([type, match]),
  })
  const press = (key, modifiers = {}) => {
    const event = { key, preventDefault() { this.defaultPrevented = true }, ...modifiers }
    api.handleSettingsSearchKeydown(event)
    return event
  }
  assert.equal(press('Enter', { shiftKey: true }).defaultPrevented, undefined)
  assert.deepEqual(opened, [])
  assert.equal(press('Enter').defaultPrevented, true)
  assert.deepEqual(opened, [['general', 'theme']])
})

test('emote picker grid and search leave modified keys alone', () => {
  const source = read('src/renderer/components/FtEmotePicker/FtEmotePicker.vue')
  const gridCode = source.slice(source.indexOf('function handleGridKeydown'), source.indexOf('\n/**', source.indexOf('function handleGridKeydown')))
  const focused = []
  const buttons = [0, 1, 2].map(index => ({
    index,
    getBoundingClientRect: () => ({ top: 0, left: index * 40, width: 40 }),
  }))
  const gridApi = vm.runInNewContext(`${gridCode}\n;({ handleGridKeydown })`, {
    emoteButtons: () => buttons,
    getComputedStyle: () => ({ direction: 'ltr' }),
    focusButton: button => focused.push(button?.index),
    searchInput: { value: { focus: () => focused.push('search') } },
  })
  const pressGrid = (key, modifiers = {}) => {
    const event = { ...keyEvent(key, modifiers), target: buttons[1] }
    gridApi.handleGridKeydown(event)
    return event
  }
  for (const modifiers of MODIFIERS) {
    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End']) {
      assert.equal(pressGrid(key, modifiers).defaultPrevented, false, key)
    }
  }
  // Shift+Home/End extends a text selection or is a shortcut, so the grid
  // leaves it alone; Shift+arrows still move, as on a native select.
  for (const key of ['Home', 'End']) {
    assert.equal(pressGrid(key, { shiftKey: true }).defaultPrevented, false, key)
  }
  assert.deepEqual(focused, [])
  pressGrid('ArrowRight', { shiftKey: true })
  pressGrid('Home')
  pressGrid('End')
  assert.deepEqual(focused, [2, 0, 2])

  const searchCode = source.slice(source.indexOf('function handleSearchKeydown'), source.indexOf('\ndefineExpose'))
  const chosen = []
  const searchApi = vm.runInNewContext(`${searchCode}\n;({ handleSearchKeydown })`, {
    isComposingKey: () => false,
    emoteButtons: () => buttons,
    focusButton: button => chosen.push(['focus', button?.index]),
    visibleSections: { value: [{ emotes: [{ emote: { locked: false }, source: 'section' }] }] },
    props: { selectLocked: false },
    choose: (emote, section) => chosen.push(['choose', section]),
  })
  // Shift+Down/Enter belong to text selection in the search field, as in
  // the FtSelect search field; Ctrl/Alt/Meta presses are shortcuts.
  for (const modifiers of [...MODIFIERS, { shiftKey: true }]) {
    for (const key of ['ArrowDown', 'Enter']) {
      const event = keyEvent(key, modifiers)
      searchApi.handleSearchKeydown(event)
      assert.equal(event.defaultPrevented, false, key)
    }
  }
  assert.deepEqual(chosen, [])
  searchApi.handleSearchKeydown(keyEvent('ArrowDown'))
  searchApi.handleSearchKeydown(keyEvent('Enter'))
  assert.deepEqual(chosen, [['focus', 0], ['choose', 'section']])
})

test('date picker trigger and grid leave modified keys alone', () => {
  const source = read('src/renderer/components/FtDatePicker/FtDatePicker.vue')
  const triggerCode = source.slice(source.indexOf('function handleTriggerKeydown'), source.indexOf('\n/**', source.indexOf('function handleTriggerKeydown')))
  const opened = []
  const triggerApi = vm.runInNewContext(`${triggerCode}\n;({ handleTriggerKeydown })`, {
    open: { value: false },
    openPicker: () => opened.push('open'),
  })
  // Alt+Arrow alone opens the calendar, as it does a select; adding
  // Ctrl, Meta or Shift makes it a different shortcut.
  for (const modifiers of [{ altKey: true, ctrlKey: true }, { altKey: true, metaKey: true },
    { altKey: true, shiftKey: true }, { ctrlKey: true }, { shiftKey: true }, {}]) {
    const event = keyEvent('ArrowDown', modifiers)
    triggerApi.handleTriggerKeydown(event)
    assert.equal(event.defaultPrevented, false)
  }
  assert.deepEqual(opened, [])
  triggerApi.handleTriggerKeydown(keyEvent('ArrowDown', { altKey: true }))
  assert.deepEqual(opened, ['open'])

  const gridCode = source.slice(source.indexOf('function handleGridKeydown'), source.indexOf('\nlet stopOutsidePress'))
  const shown = []
  const addDays = (date, days) => new Date(date.getTime() + days * 86400000)
  const gridApi = vm.runInNewContext(`${gridCode}\n;({ handleGridKeydown })`, {
    parseDateKey: () => new Date(2026, 0, 15),
    focusedKey: { value: '2026-01-15' },
    getComputedStyle: () => ({ direction: 'ltr' }),
    weekStart: { value: 0 },
    startOfWeek: date => addDays(date, -3),
    addDays,
    moveInMonth: (date, month) => month,
    makeDate: (year, month, day) => new Date(year, month, day),
    showMonth: date => shown.push(
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`),
  })
  const pressGrid = (key, modifiers = {}) => {
    const event = { ...keyEvent(key, modifiers), currentTarget: {} }
    gridApi.handleGridKeydown(event)
    return event
  }
  for (const modifiers of MODIFIERS) {
    for (const key of ['ArrowRight', 'Home', 'End', 'PageDown']) {
      assert.equal(pressGrid(key, modifiers).defaultPrevented, false, key)
    }
  }
  // Shift+Home/End extends a text selection or is a shortcut, so the
  // calendar leaves it alone; Shift+arrows and Shift+PageDown (a year,
  // as in the APG date picker pattern) still move.
  for (const key of ['Home', 'End']) {
    assert.equal(pressGrid(key, { shiftKey: true }).defaultPrevented, false, key)
  }
  assert.deepEqual(shown, [])
  pressGrid('ArrowRight', { shiftKey: true })
  pressGrid('PageDown', { shiftKey: true })
  pressGrid('Home')
  pressGrid('End')
  assert.deepEqual(shown, ['2026-01-16', '2027-01-01', '2026-01-12', '2026-01-18'])
})

test('mobile context menu leaves modified keys to the browser and page', () => {
  const source = read('src/renderer/components/FtMobileContextMenu/FtMobileContextMenu.vue')
  const code = source.slice(source.indexOf('function handleMobileContextKeydown'), source.indexOf('\nasync function backMobileContextMenu'))
  const focused = []
  const dispatched = []
  class FakeElement {}
  const buttons = [0, 1, 2].map(index => Object.assign(new FakeElement(), {
    closest: () => null,
    getAttribute: () => null,
    focus: () => focused.push(index),
  }))
  const sheet = {
    contains: () => true,
    querySelectorAll: () => buttons,
  }
  const api = vm.runInNewContext(`${code}\n;({ handleMobileContextKeydown })`, {
    mobileLinkActionsRef: { value: sheet },
    store: { dispatch: name => dispatched.push(name) },
    document: { activeElement: buttons[1], body: { dir: 'ltr' } },
    HTMLElement: FakeElement,
    mobileContextMenuRows: { value: [] },
    mobileContextMenuStack: { value: [{}] },
    runMobileContextAction: () => {},
    backMobileContextMenu: () => {},
  })
  const press = (key, modifiers = {}) => {
    const event = keyEvent(key, modifiers)
    api.handleMobileContextKeydown(event)
    return event
  }
  for (const modifiers of MODIFIERS) {
    for (const key of ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End']) {
      assert.equal(press(key, modifiers).defaultPrevented, false, key)
    }
  }
  // Shift+Home/End extends a text selection or is a shortcut, so the
  // sheet leaves it alone; Shift+arrows still move, as in FtContextMenu.
  for (const key of ['Home', 'End']) {
    assert.equal(press(key, { shiftKey: true }).defaultPrevented, false, key)
  }
  assert.deepEqual(focused, [])
  assert.deepEqual(dispatched, [])
  press('ArrowDown', { shiftKey: true })
  press('Home')
  press('End')
  assert.deepEqual(focused, [2, 0, 2])
})

// Round 69: template Escape handlers closed menus and dialogs on
// Ctrl/Alt/Meta+Escape and, with .stop/.prevent, swallowed the shortcut.
// .exact keeps closing to plain Escape (Shift+Escape is a browser
// shortcut too).
const ESCAPE_FILES = [
  'src/renderer/components/ActionListCustomizer/ActionListCustomizer.vue',
  'src/renderer/components/CommentSection/CommentFilterMenu.vue',
  'src/renderer/components/CommentSection/CommentSection.vue',
  'src/renderer/components/FtBottomSheet/FtBottomSheet.vue',
  'src/renderer/components/FtColorPicker/FtColorPicker.vue',
  'src/renderer/components/FtCommandPalette/FtCommandPalette.vue',
  'src/renderer/components/FtDatePicker/FtDatePicker.vue',
  'src/renderer/components/FtFindBar/FtFindBar.vue',
  'src/renderer/components/FtIconButton/FtIconButton.vue',
  'src/renderer/components/FtInput/FtInput.vue',
  'src/renderer/components/FtLibraryHeader.vue',
  'src/renderer/components/FtMobileSheet/FtMobileSheet.vue',
  'src/renderer/components/FtQuickSettingsMenu/FtQuickSettingsMenu.vue',
  'src/renderer/components/FtQuickSettingsMenu/FtQuickSettingsMenuPanel.vue',
  'src/renderer/components/FtSubscribeButton/FtSubscribeButton.vue',
  'src/renderer/components/PlatformFollowButton/PlatformFollowButton.vue',
  'src/renderer/components/Settings/Appearance/InterfaceCustomizer/QuickSettingsCustomizer.vue',
  'src/renderer/components/TabBar/CapacitorPhoneTabMenu.vue',
  'src/renderer/components/TabBar/CapacitorTabSelectionControls.vue',
  'src/renderer/components/TabOrganizer/TabOrganizer.vue',
  'src/renderer/components/TopNav/TopNav.vue',
  'src/renderer/views/ExternalMedia/TwitchRewards.vue',
  'src/renderer/views/ExternalMedia/TwitchUserCard.vue',
  'src/renderer/views/ExternalMedia/TwitchChat.vue',
  'src/renderer/views/Settings/Settings.vue',
  // Round 70: Watch panels and menus that still closed on modified Escape.
  'src/renderer/components/FtShakaVideoPlayer/overlays/FullscreenPanels.vue',
  'src/renderer/components/WatchVideoTranscript/WatchVideoTranscript.vue',
]

test('template Escape handlers only close on plain Escape', () => {
  for (const file of ESCAPE_FILES) {
    const handlers = read(file).match(/@keydown\.esc[^=\s]*/g) ?? []
    assert.ok(handlers.length > 0, file)
    for (const handler of handlers) {
      assert.ok(handler.includes('.exact'), `${file}: ${handler}`)
    }
  }
})

// Round 69: bare @keydown.space.stop on native buttons swallowed
// Ctrl/Alt/Meta+Space and the button still clicked on keyup. The shared
// helper keeps plain (and Shift) Space/Enter contained, lets modified
// presses propagate as shortcuts, and prevents the native click.
const PLAIN_ACTIVATION_FILES = [
  'src/renderer/components/CommentSection/CommentReply.vue',
  'src/renderer/components/CommentSection/CommentThread.vue',
  'src/renderer/components/CommentSection/CommentSection.vue',
  'src/renderer/components/FtBlockedItem/FtBlockedItem.vue',
  'src/renderer/components/FtIconButton/FtIconButton.vue',
  'src/renderer/components/FtListVideo/FtListVideo.vue',
  'src/renderer/components/FtMobileContextMenu/FtMobileContextMenu.vue',
  'src/renderer/components/FtPaidPromotionBadge/FtPaidPromotionBadge.vue',
  'src/renderer/components/FtPrompt/FtPrompt.vue',
  'src/renderer/components/PhoneCommentsButton/PhoneCommentsButton.vue',
  'src/renderer/components/PhoneDescriptionButton/PhoneDescriptionButton.vue',
  'src/renderer/components/PhonePanelButton/PhonePanelButton.vue',
  'src/renderer/components/PhoneQueueButton/PhoneQueueButton.vue',
  // Round 70: Watch description, info, summary and panel sync controls.
  'src/renderer/components/WatchPanelSyncButton/WatchPanelSyncButton.vue',
  'src/renderer/components/WatchVideoDescription/WatchVideoDescription.vue',
  'src/renderer/components/WatchVideoInfo/WatchVideoInfo.vue',
  'src/renderer/components/WatchVideoSummary/WatchVideoSummary.vue',
]

test('contained Space and Enter leave modified presses to shortcuts', () => {
  for (const file of PLAIN_ACTIVATION_FILES) {
    const source = read(file)
    assert.match(source, /stopPlainActivationKey/, file)
    assert.doesNotMatch(source, /@key(?:down|up)\.(?:space|enter\.space|space\.enter)\.stop\b/, file)
  }

  const source = read('src/renderer/helpers/gamepadInput.js')
  const code = source.slice(source.indexOf('export function stopPlainActivationKey'))
  const api = vm.runInNewContext(`${code.replaceAll('export ', '')}\n;({ stopPlainActivationKey })`)
  const buttonTarget = { closest: selector => (selector.includes('button') ? {} : null) }
  const textTarget = { closest: () => null }
  const press = (key, modifiers = {}, target = buttonTarget) => {
    const event = { ...keyEvent(key, modifiers), target }
    api.stopPlainActivationKey(event)
    return event
  }

  // Plain and Shift presses stay contained and still activate natively,
  // as do synthetic gamepad/remote presses without modifiers.
  for (const modifiers of [{}, { shiftKey: true }]) {
    for (const key of [' ', 'Enter']) {
      const event = press(key, modifiers)
      assert.equal(event.stopped, true, key)
      assert.equal(event.defaultPrevented, false, key)
    }
  }

  // Modified presses propagate as shortcuts but cannot click the button.
  for (const modifiers of [...MODIFIERS, { ctrlKey: true, shiftKey: true }]) {
    for (const key of [' ', 'Enter']) {
      const event = press(key, modifiers)
      assert.equal(event.stopped, false, key)
      assert.equal(event.defaultPrevented, true, key)
    }
  }

  // In a text field inside a containing prompt or menu, a modified Space
  // keeps its default (such as an input method toggle) as well.
  const event = press(' ', { ctrlKey: true }, textTarget)
  assert.equal(event.stopped, false)
  assert.equal(event.defaultPrevented, false)
})

// Round 70: the TabOrganizer dialog closed on Ctrl/Alt/Meta/Shift+Escape
// from its JS handler, where template handlers already use .exact.
test('tab organizer dialog only closes on plain Escape', () => {
  const source = read('src/renderer/components/TabOrganizer/TabOrganizer.vue')
  // handleKeydown is the last function in the component now that group
  // creation moved to CreateTabGroupPrompt.vue.
  const code = source.slice(
    source.indexOf('function handleKeydown'),
    source.indexOf('</script>')
  )
  const calls = []
  const api = vm.runInNewContext(`${code}\n;({ handleKeydown })`, {
    close: () => calls.push('close'),
    trapTabKey: event => calls.push(`trap:${event.key}`),
    dialogRef: { value: null },
  })
  const press = (key, modifiers = {}) => {
    const event = keyEvent(key, modifiers)
    api.handleKeydown(event)
    return event
  }

  assert.equal(press('Escape').defaultPrevented, true)
  assert.deepEqual(calls, ['close'])

  // Modified Escape is a shortcut: no close, no preventDefault.
  for (const modifiers of [...MODIFIERS, { shiftKey: true }]) {
    calls.length = 0
    assert.equal(press('Escape', modifiers).defaultPrevented, false)
    assert.deepEqual(calls, ['trap:Escape'])
  }

  // An IME still cancels its composition, and Tab still traps.
  calls.length = 0
  press('Escape', { isComposing: true })
  press('Tab')
  press('Tab', { shiftKey: true })
  assert.deepEqual(calls, ['trap:Escape', 'trap:Tab', 'trap:Tab'])
})

// Round 70: the tab playback toggle stopped modified Space/Enter in JS and
// the native button still clicked. It now shares the plain-activation
// helper, including the Space keyup.
test('tab playback toggle leaves modified Space and Enter to shortcuts', () => {
  const source = read('src/renderer/components/TabBar/SortableTab.vue')
  assert.match(source, /onKeydown: stopActivationKeys/)
  assert.match(source, /onKeyup: stopSpaceKeyup/)

  const helper = read('src/renderer/helpers/gamepadInput.js')
  const helperCode = helper.slice(helper.indexOf('export function stopPlainActivationKey'))
  const code = source.slice(
    source.indexOf('function stopActivationKeys'),
    source.indexOf('\n/**\n * Like browsers')
  )
  const api = vm.runInNewContext(
    `${helperCode.replaceAll('export ', '')}\n${code}\n;({ stopActivationKeys, stopSpaceKeyup })`
  )
  const buttonTarget = { closest: selector => (selector.includes('button') ? {} : null) }
  const press = (handler, key, modifiers = {}) => {
    const event = { ...keyEvent(key, modifiers), target: buttonTarget }
    api[handler](event)
    return event
  }

  for (const modifiers of [{}, { shiftKey: true }]) {
    for (const key of [' ', 'Enter']) {
      const event = press('stopActivationKeys', key, modifiers)
      assert.equal(event.stopped, true, key)
      assert.equal(event.defaultPrevented, false, key)
    }
  }
  for (const modifiers of MODIFIERS) {
    for (const key of [' ', 'Enter']) {
      const event = press('stopActivationKeys', key, modifiers)
      assert.equal(event.stopped, false, key)
      assert.equal(event.defaultPrevented, true, key)
    }
  }

  // Plain Space, then Ctrl before the keyup: no click, keyup propagates.
  const keyup = press('stopSpaceKeyup', ' ', { ctrlKey: true })
  assert.equal(keyup.stopped, false)
  assert.equal(keyup.defaultPrevented, true)
  assert.equal(press('stopSpaceKeyup', ' ').stopped, true)
  assert.equal(press('stopSpaceKeyup', 'Enter').stopped, false)
  assert.equal(press('stopActivationKeys', 'a').stopped, false)
})

// Round 70: these buttons and containers only guarded the Space keydown, so
// plain Space followed by Ctrl before the keyup still fired the native
// click. Each keydown site now pairs with the same helper on keyup, like
// the comment and phone buttons already did.
const KEYUP_ACTIVATION_FILES = [
  'src/renderer/components/FtBlockedItem/FtBlockedItem.vue',
  'src/renderer/components/FtPaidPromotionBadge/FtPaidPromotionBadge.vue',
  'src/renderer/components/FtListVideo/FtListVideo.vue',
  'src/renderer/components/FtIconButton/FtIconButton.vue',
  'src/renderer/components/FtMobileContextMenu/FtMobileContextMenu.vue',
  'src/renderer/components/FtPrompt/FtPrompt.vue',
  // Reviewer: the two Watch buttons converted this round had no keyup yet.
  'src/renderer/components/WatchPanelSyncButton/WatchPanelSyncButton.vue',
  'src/renderer/components/WatchVideoInfo/WatchVideoInfo.vue',
]

test('contained Space buttons also guard the Space keyup', () => {
  for (const file of KEYUP_ACTIVATION_FILES) {
    const source = read(file)
    const keydowns = source.match(/@keydown\.(?:space|enter\.space|space\.enter)="stopPlainActivationKey"/g) ?? []
    const keyups = source.match(/@keyup\.space="stopPlainActivationKey"/g) ?? []
    assert.ok(keydowns.length > 0, file)
    assert.equal(keyups.length, keydowns.length, file)
  }
})

// Round 71: renaming a tab group finished on Ctrl/Alt/Meta/Shift+Enter
// and cancelled on modified Escape, swallowing the shortcut, and the
// create-group field submitted on modified Enter through FtInput.
test('tab group rename and creation leave modified Enter and Escape alone', () => {
  const source = read('src/renderer/components/TabOrganizer/TabOrganizer.vue')
  const renameCode = source.slice(
    source.indexOf('function handleGroupRenameKeydown'),
    source.indexOf('function cancelGroupRename')
  )
  const calls = []
  const renameApi = vm.runInNewContext(`${renameCode}\n;({ handleGroupRenameKeydown })`, {
    finishGroupRename: groupId => calls.push(['finish', groupId]),
    cancelGroupRename: () => calls.push(['cancel']),
  })
  const pressRename = (key, modifiers = {}) => {
    const event = keyEvent(key, modifiers)
    renameApi.handleGroupRenameKeydown(event, 'group-1')
    return event
  }

  for (const modifiers of [...MODIFIERS, { shiftKey: true }]) {
    for (const key of ['Enter', 'Escape']) {
      const event = pressRename(key, modifiers)
      assert.equal(event.defaultPrevented, false, key)
      assert.equal(event.stopped, false, key)
    }
  }
  assert.deepEqual(calls, [])

  // An IME still confirms or cancels its composition itself.
  pressRename('Enter', { isComposing: true })
  pressRename('Escape', { isComposing: true })
  assert.deepEqual(calls, [])

  // Plain Enter finishes and plain Escape cancels, as before.
  assert.equal(pressRename('Enter').defaultPrevented, true)
  const escape = pressRename('Escape')
  assert.equal(escape.defaultPrevented, true)
  assert.equal(escape.stopped, true)
  assert.deepEqual(calls, [['finish', 'group-1'], ['cancel']])

  // The create-group field hears every keydown FtInput emits, so a
  // modified Enter can be prevented before FtInput submits it, while
  // Tab still traps and plain Enter still submits. Creation lives in
  // its own prompt component now; the guard moved with it. Its Escape
  // goes through FtPrompt, covered by the prompt test below.
  const promptSource = read('src/renderer/components/TabOrganizer/CreateTabGroupPrompt.vue')
  assert.match(promptSource, /@keydown="handleCreateGroupKeydown"/)
  const createCode = promptSource.slice(
    promptSource.indexOf('function handleCreateGroupKeydown'),
    promptSource.indexOf('</script>')
  )
  const trapped = []
  const createApi = vm.runInNewContext(`${createCode}\n;({ handleCreateGroupKeydown })`, {
    trapTabKey: event => trapped.push(event.key),
    nameInput: { value: { $el: { closest: () => null } } },
  })
  const pressCreate = (key, modifiers = {}) => {
    const event = keyEvent(key, modifiers)
    createApi.handleCreateGroupKeydown(event)
    return event
  }

  for (const modifiers of [...MODIFIERS, { shiftKey: true }]) {
    const event = pressCreate('Enter', modifiers)
    // Prevented so FtInput does not create the group, but not stopped,
    // so the shortcut still reaches the page.
    assert.equal(event.defaultPrevented, true)
    assert.equal(event.stopped, false)
  }
  assert.deepEqual(trapped, [])
  assert.equal(pressCreate('Enter').defaultPrevented, false)
  pressCreate('Tab')
  pressCreate('Tab', { shiftKey: true })
  assert.deepEqual(trapped, ['Enter', 'Tab', 'Tab'])
})

// Round 71: JS Escape handlers (unlike the template ones fixed in rounds
// 69-70) closed menus, dialogs and sheets on Ctrl/Alt/Meta/Shift+Escape
// and, with preventDefault/stopPropagation, swallowed the shortcut. Every
// condition on the Escape key now also requires no modifier, so only plain
// Escape (including synthetic gamepad/Android-back presses) closes.
const JS_ESCAPE_FILES = [
  'src/renderer/App.vue',
  'src/renderer/components/CommentSection/CommentComposer.vue',
  'src/renderer/components/FtContextMenu/FtContextMenu.vue',
  'src/renderer/components/FtKeyboardShortcutPrompt/FtKeyboardShortcutPrompt.vue',
  'src/renderer/components/FtPrompt/FtPrompt.vue',
  'src/renderer/components/FtSelect/FtSelect.vue',
  'src/renderer/components/FtShakaVideoPlayer/opentubex/useKeyboardShortcuts.js',
  'src/renderer/components/FtShakaVideoPlayer/opentubex/useTouchControlsLock.js',
  'src/renderer/components/FtShakaVideoPlayer/player-components/SeekPreviewBar.js',
  'src/renderer/components/FtStreamTogetherPopover/FtStreamTogetherPopover.vue',
  'src/renderer/components/FtToast/FtToastItem.vue',
  'src/renderer/components/FtTutorialOverlay/FtTutorialOverlay.vue',
  'src/renderer/components/Settings/General/ContextMenuSearchSettings.vue',
  'src/renderer/components/Settings/Subscriptions/RssFeedRow.vue',
  'src/renderer/components/TabBar/CapacitorPhoneTabSwitcher.vue',
  'src/renderer/components/TabBar/TabTooltipOverlay.vue',
  'src/renderer/composables/useGridReorder.js',
  'src/renderer/composables/useOrderedItemReorder.js',
  'src/renderer/helpers/player/fullWindowPage.js',
  'src/renderer/helpers/player/phoneOptionsMenu.js',
  'src/renderer/views/ExternalMedia/TwitchChat.vue',
]

test('JS Escape handlers only close on plain Escape', () => {
  for (const file of JS_ESCAPE_FILES) {
    const lines = read(file).split('\n')
      .filter(line => /key (?:===|!==) 'Escape'|toLowerCase\(\) === 'escape'/.test(line))
    assert.ok(lines.length > 0, file)
    for (const line of lines) {
      // FtContextMenu returns early on Ctrl/Alt/Meta, so its Escape branch
      // only adds Shift; the tutorial's subpage branch sits behind an
      // early return for modified Escape.
      if (file.endsWith('FtContextMenu.vue')) {
        assert.match(line, /!event\.shiftKey/, `${file}: ${line}`)
        continue
      }
      if (line.includes('currentSubpage')) continue
      for (const modifier of ['ctrlKey', 'altKey', 'metaKey', 'shiftKey']) {
        assert.ok(line.includes(modifier), `${file}: ${line}`)
      }
    }
  }
  assert.match(
    read('src/renderer/components/FtContextMenu/FtContextMenu.vue'),
    /event\.ctrlKey \|\| event\.altKey \|\| event\.metaKey\) return/
  )
  assert.match(
    read('src/renderer/components/FtTutorialOverlay/FtTutorialOverlay.vue'),
    /event\.key === 'Escape' && \(event\.ctrlKey \|\| event\.altKey \|\| event\.metaKey \|\| event\.shiftKey\)\) return/
  )
  // closeOnEscape is only called from .esc.exact templates, but guards
  // itself too so a future caller cannot swallow a shortcut.
  assert.match(
    read('src/renderer/components/FtShakaVideoPlayer/opentubex/useFullscreenPanels.js'),
    /isComposingKey\(event\) \|\| event\.ctrlKey \|\| event\.altKey \|\| event\.metaKey \|\| event\.shiftKey/
  )
  // In the shortcut recorder a modified Escape falls through and is
  // recorded as that shortcut instead of cancelling the recording.
  const recorder = read('src/renderer/components/FtKeyboardShortcutPrompt/FtKeyboardShortcutPrompt.vue')
  assert.ok(recorder.indexOf("event.key === 'Escape'") < recorder.indexOf('keyboardShortcutFromEvent(event)'))
})

test('command palette, prompt, phone switcher and tutorial leave modified Escape alone', () => {
  const allModifiers = [...MODIFIERS, { shiftKey: true }]

  const paletteSource = read('src/renderer/components/FtCommandPalette/FtCommandPalette.vue')
  // Modified Escape never reaches the handler: both Escape bindings are
  // .exact, and the handler itself only closes for a plain press.
  for (const handler of paletteSource.match(/@keydown\.esc[^=\s]*/g) ?? []) {
    assert.ok(handler.includes('.exact'), handler)
  }
  const paletteCalls = []
  const palette = vm.runInNewContext(
    `${paletteSource.slice(paletteSource.indexOf('function handleBackdropEscape'), paletteSource.indexOf('function moveSelection'))}\n;({ handleBackdropEscape })`,
    {
      isComposingKey: event => event.isComposing === true,
      close: () => paletteCalls.push('close'),
    }
  )
  const plainEscape = keyEvent('Escape')
  palette.handleBackdropEscape(plainEscape)
  assert.deepEqual(paletteCalls, ['close'])
  assert.equal(plainEscape.defaultPrevented, true)
  paletteCalls.length = 0
  const composingEscape = keyEvent('Escape', { isComposing: true })
  palette.handleBackdropEscape(composingEscape)
  assert.deepEqual(paletteCalls, [])
  assert.equal(composingEscape.defaultPrevented, false)

  const promptSource = read('src/renderer/components/FtPrompt/FtPrompt.vue')
  const promptCalls = []
  const prompt = vm.runInNewContext(
    `${promptSource.slice(promptSource.indexOf('function handleEscape'), promptSource.indexOf('function handleTabKey'))}\n;({ handleEscape })`,
    {
      Element: class {},
      props: { inert: false },
      isTopmostPrompt: () => true,
      hide: () => promptCalls.push('hide'),
    }
  )
  prompt.handleEscape({ ...keyEvent('Escape'), target: {} })
  assert.deepEqual(promptCalls, ['hide'])
  for (const modifiers of allModifiers) {
    promptCalls.length = 0
    const event = { ...keyEvent('Escape', modifiers), target: {} }
    prompt.handleEscape(event)
    assert.deepEqual(promptCalls, [])
    assert.equal(event.defaultPrevented, false)
  }

  const switcherSource = read('src/renderer/components/TabBar/CapacitorPhoneTabSwitcher.vue')
  const switcherCalls = []
  // The search field always shows now; searching means a query is
  // typed, and plain Escape clears it before closing the switcher.
  const searching = { value: false }
  const switcher = vm.runInNewContext(
    `${switcherSource.slice(switcherSource.indexOf('function handleDialogKeydown'), switcherSource.indexOf('watch(open,'))}\n;({ handleDialogKeydown })`,
    {
      activeView: { value: 'open' },
      selecting: { value: false },
      searching,
      selectView: () => switcherCalls.push('view'),
      cancelSelection: () => switcherCalls.push('cancel'),
      clearSearch: () => switcherCalls.push('search'),
      closeSwitcher: () => switcherCalls.push('close'),
      isComposingKey: event => event.isComposing === true,
      trapTabKey: event => switcherCalls.push(`trap:${event.key}`),
      dialogRef: { value: null },
    }
  )
  switcher.handleDialogKeydown(keyEvent('Escape'))
  assert.deepEqual(switcherCalls, ['close'])
  for (const modifiers of allModifiers) {
    switcherCalls.length = 0
    const event = keyEvent('Escape', modifiers)
    switcher.handleDialogKeydown(event)
    assert.deepEqual(switcherCalls, ['trap:Escape'])
    assert.equal(event.defaultPrevented, false)
    assert.equal(event.stopped, false)
  }
  // With a query typed, plain Escape clears the search instead of
  // closing, and an IME composition Escape is left to the input method:
  // stopped so no layer behind closes, but not prevented or acted on.
  searching.value = true
  switcherCalls.length = 0
  switcher.handleDialogKeydown(keyEvent('Escape'))
  assert.deepEqual(switcherCalls, ['search'])
  switcherCalls.length = 0
  const composing = keyEvent('Escape', { isComposing: true })
  switcher.handleDialogKeydown(composing)
  assert.deepEqual(switcherCalls, [])
  assert.equal(composing.defaultPrevented, false)
  assert.equal(composing.stopped, true)

  const tutorialSource = read('src/renderer/components/FtTutorialOverlay/FtTutorialOverlay.vue')
  const tutorialCalls = []
  const tutorial = vm.runInNewContext(
    `${tutorialSource.slice(tutorialSource.indexOf('function handleKeydown'), tutorialSource.indexOf('\n/**', tutorialSource.indexOf('function handleKeydown')))}\n;({ handleKeydown })`,
    {
      currentSubpage: { value: 'page' },
      subpageStack: { value: ['page'] },
      closeSubpagesFrom: index => tutorialCalls.push(`close:${index}`),
      moveTabFocus: () => tutorialCalls.push('tab'),
    }
  )
  const plain = { ...keyEvent('Escape'), target: { closest: () => null } }
  tutorial.handleKeydown(plain)
  assert.deepEqual(tutorialCalls, ['close:0'])
  assert.equal(plain.stopped, true)
  for (const modifiers of allModifiers) {
    tutorialCalls.length = 0
    const event = { ...keyEvent('Escape', modifiers), target: { closest: () => null } }
    tutorial.handleKeydown(event)
    assert.deepEqual(tutorialCalls, [])
    assert.equal(event.defaultPrevented, false)
    assert.equal(event.stopped, false)
  }
})

// Round 72: Enter handlers that finish an edit or run an action took a
// modified Enter as well, so Ctrl/Alt/Meta/Shift+Enter saved, sent,
// authenticated or deleted instead of reaching its shortcut. The template
// handlers now use .exact like the role controls above, and the JS
// handlers require no modifier like their Escape branches already did.
// Deliberate modified Enter stays: Ctrl/Cmd+Enter sends a comment, the
// search bar opens a new tab or window (see ft-input-keyboard tests), and
// Shift+Enter finds the previous match.
const ENTER_ACTION_FILES = [
  'src/renderer/components/FtColorPicker/FtColorPicker.vue',
  'src/renderer/components/FtProfileEdit/FtProfileEdit.vue',
  'src/renderer/components/PasswordDialog/PasswordDialog.vue',
  'src/renderer/components/PlaylistInfo/PlaylistInfo.vue',
  'src/renderer/components/WatchVideoDownloadPrompt/WatchVideoDownloadPrompt.vue',
  'src/renderer/components/Settings/Advanced/ProxySettings.vue',
  'src/renderer/components/Settings/Advanced/AlternativeProvidersSettings.vue',
  'src/renderer/components/Settings/General/ContextMenuSearchSettings.vue',
  'src/renderer/components/Settings/Privacy/PasswordSettings.vue',
  'src/renderer/components/Settings/Sync/SyncAccountManagement.vue',
  'src/renderer/components/Settings/Sync/SyncSettings.vue',
  'src/renderer/components/Settings/Sync/SyncPairing.vue',
  'src/renderer/views/Downloads/Downloads.vue',
  'src/renderer/views/TimestampNotes/TimestampNotes.vue',
]

test('text-field Enter actions only run on plain Enter', () => {
  let total = 0
  for (const file of ENTER_ACTION_FILES) {
    const handlers = read(file).match(/@keydown\.enter(?!\.space)[^=\s]*/g) ?? []
    assert.ok(handlers.length > 0, file)
    total += handlers.length
    for (const handler of handlers) {
      assert.ok(handler.includes('.exact'), `${file}: ${handler}`)
    }
  }
  assert.equal(total, 26)
})

test('search-engine and RSS feed edits only finish on plain Enter', () => {
  const allModifiers = [...MODIFIERS, { shiftKey: true }]

  const engineSource = read('src/renderer/components/Settings/General/ContextMenuSearchSettings.vue')
  const engineCalls = []
  const engine = vm.runInNewContext(
    `${engineSource.slice(engineSource.indexOf('function handleEditKeydown'), engineSource.indexOf('function addCustomEngine'))}\n;({ handleEditKeydown })`,
    {
      finishEdit: (id, field) => engineCalls.push(['finish', id, field]),
      cancelEdit: (id, field) => engineCalls.push(['cancel', id, field]),
    }
  )
  for (const modifiers of allModifiers) {
    const event = keyEvent('Enter', modifiers)
    engine.handleEditKeydown(event, 'engine-1', 'name')
    assert.equal(event.defaultPrevented, false)
  }
  assert.deepEqual(engineCalls, [])
  engine.handleEditKeydown(keyEvent('Enter', { isComposing: true }), 'engine-1', 'name')
  assert.deepEqual(engineCalls, [])
  const plainEngine = keyEvent('Enter')
  engine.handleEditKeydown(plainEngine, 'engine-1', 'name')
  assert.equal(plainEngine.defaultPrevented, true)
  assert.deepEqual(engineCalls, [['finish', 'engine-1', 'name']])

  const rssSource = read('src/renderer/components/Settings/Subscriptions/RssFeedRow.vue')
  const rssCalls = []
  const rss = vm.runInNewContext(
    `${rssSource.slice(rssSource.indexOf('function handleRenameKeydown'), rssSource.indexOf('</script>'))}\n;({ handleRenameKeydown })`,
    {
      finishRename: keepFocus => rssCalls.push(['finish', keepFocus]),
      stopRename: keepFocus => rssCalls.push(['stop', keepFocus]),
    }
  )
  for (const modifiers of allModifiers) {
    const event = keyEvent('Enter', modifiers)
    rss.handleRenameKeydown(event)
    assert.equal(event.defaultPrevented, false)
    assert.equal(event.stopped, false)
  }
  assert.deepEqual(rssCalls, [])
  rss.handleRenameKeydown(keyEvent('Enter', { isComposing: true }))
  assert.deepEqual(rssCalls, [])
  const plainRss = keyEvent('Enter')
  rss.handleRenameKeydown(plainRss)
  assert.equal(plainRss.defaultPrevented, true)
  assert.deepEqual(rssCalls, [['finish', true]])
})

test('other JS Enter actions require plain Enter too', () => {
  const plainEnter = /event\.key === 'Enter' && !event\.ctrlKey && !event\.altKey && !event\.metaKey && !event\.shiftKey/
  // Mention and suggestion insertion also took modified Tab.
  for (const file of [
    'src/renderer/components/CommentSection/CommentComposer.vue',
    'src/renderer/views/ExternalMedia/TwitchChat.vue',
  ]) {
    assert.match(
      read(file),
      /\(event\.key === 'Enter' \|\| event\.key === 'Tab'\) &&\s*!event\.ctrlKey && !event\.altKey && !event\.metaKey && !event\.shiftKey/,
      file
    )
  }
  // Sending a Twitch chat message, ending a recorded shortcut sequence
  // (a modified Enter is recorded instead), the SponsorBlock skip toggle
  // and the TV remote's play/pause.
  assert.match(read('src/renderer/views/ExternalMedia/TwitchChat.vue'), plainEnter)
  assert.match(
    read('src/renderer/components/FtKeyboardShortcutPrompt/FtKeyboardShortcutPrompt.vue'),
    plainEnter
  )
  const player = read('src/renderer/components/FtShakaVideoPlayer/opentubex/useKeyboardShortcuts.js')
  assert.equal(player.match(new RegExp(plainEnter, 'g'))?.length, 2)
  // The find bar keeps Shift+Enter for the previous match, in its field
  // and globally, but Ctrl/Alt/Meta+Enter find nothing.
  assert.match(
    read('src/renderer/App.vue'),
    /event\.key === 'Enter' && !event\.ctrlKey && !event\.altKey && !event\.metaKey/
  )
  const findBar = read('src/renderer/components/FtFindBar/FtFindBar.vue')
  assert.match(findBar, /@keydown\.enter="handleFindbarEnter"/)
  const findCalls = []
  const find = vm.runInNewContext(
    `${findBar.slice(findBar.indexOf('function handleFindbarEnter'), findBar.indexOf('function openFindbar'))}\n;({ handleFindbarEnter })`,
    { isComposingKey: () => false, findInPage: backwards => findCalls.push(backwards === true) }
  )
  for (const modifiers of MODIFIERS) {
    const event = keyEvent('Enter', modifiers)
    find.handleFindbarEnter(event)
    assert.equal(event.defaultPrevented, false)
  }
  assert.deepEqual(findCalls, [])
  find.handleFindbarEnter(keyEvent('Enter'))
  find.handleFindbarEnter(keyEvent('Enter', { shiftKey: true }))
  assert.deepEqual(findCalls, [false, true])
  // A held remote Enter opens the menu only without modifiers.
  assert.match(
    read('src/renderer/helpers/gamepadNavigation.js'),
    /event\.key !== 'Enter' \|\| !event\.repeat \|\|\s*event\.ctrlKey \|\| event\.altKey \|\| event\.metaKey \|\| event\.shiftKey/
  )
})

test('stats chart points and the panel resize handle keep modified arrows and Home/End', () => {
  const stats = read('src/renderer/views/Stats/Stats.vue')
  const focused = []
  const points = [0, 1, 2].map(index => ({ focus: () => focused.push(index) }))
  const chart = vm.runInNewContext(
    `${stats.slice(stats.indexOf('function handlePointKeydown'), stats.indexOf('/**\n * Draws a monotone'))}\n;({ handlePointKeydown })`,
    {
      periodChart: { value: { data: points } },
      focusedPointIndex: { value: 1 },
      getComputedStyle: () => ({ direction: 'ltr' }),
    }
  )
  const chartEvent = (key, modifiers = {}) => ({
    ...keyEvent(key, modifiers),
    currentTarget: { parentElement: { querySelectorAll: () => points } },
  })
  // Alt/Cmd+arrows navigate back and forward, Ctrl/Shift+Home/End scroll
  // the page or extend a selection, as on the tab lists.
  for (const modifiers of MODIFIERS) {
    for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) {
      const event = chartEvent(key, modifiers)
      chart.handlePointKeydown(event, 1)
      assert.equal(event.defaultPrevented, false, `${key} ${JSON.stringify(modifiers)}`)
    }
  }
  for (const key of ['Home', 'End']) {
    const event = chartEvent(key, { shiftKey: true })
    chart.handlePointKeydown(event, 1)
    assert.equal(event.defaultPrevented, false, `Shift+${key}`)
  }
  assert.deepEqual(focused, [])
  chart.handlePointKeydown(chartEvent('ArrowRight'), 1)
  chart.handlePointKeydown(chartEvent('Home'), 1)
  // Shift only guards Home/End above; Shift+arrows still move between points
  chart.handlePointKeydown(chartEvent('ArrowRight', { shiftKey: true }), 0)
  chart.handlePointKeydown(chartEvent('ArrowLeft', { shiftKey: true }), 1)
  assert.deepEqual(focused, [2, 0, 1, 0])

  const handle = read('src/renderer/components/FtPanelResizeHandle/FtPanelResizeHandle.vue')
  const size = { value: 200 }
  const resize = vm.runInNewContext(
    `${handle.slice(handle.indexOf('function handleKeydown'), handle.indexOf('\nwatch(active'))}\n;({ handleKeydown })`,
    {
      props: { target: {} },
      session: null,
      size,
      measure: () => 200,
      clamp: height => height,
      KEYBOARD_STEP: 20,
    }
  )
  for (const modifiers of MODIFIERS) {
    for (const key of ['ArrowUp', 'ArrowDown']) {
      const event = keyEvent(key, modifiers)
      resize.handleKeydown(event)
      assert.equal(event.defaultPrevented, false, `${key} ${JSON.stringify(modifiers)}`)
      assert.equal(size.value, 200)
    }
  }
  // Plain and Shift+arrows still step, as on other sliders.
  resize.handleKeydown(keyEvent('ArrowDown'))
  assert.equal(size.value, 220)
  resize.handleKeydown(keyEvent('ArrowUp', { shiftKey: true }))
  assert.equal(size.value, 200)
})
