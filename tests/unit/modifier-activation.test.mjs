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
  'src/renderer/views/SearchPage/SearchPage.vue',
  'src/renderer/views/Hashtag/Hashtag.vue',
  'src/renderer/views/Channel/Channel.vue',
  // Round 64: platform tabs and fetch-more rows, dropdowns and other
  // role controls that still took modified Enter/Space.
  'src/renderer/components/AllPlatformsSearchResults/AllPlatformsSearchResults.vue',
  'src/renderer/components/PlatformSearchResults/PlatformSearchResults.vue',
  'src/renderer/components/FtProfileEdit/FtProfileEdit.vue',
  'src/renderer/components/FtSelect/FtSelect.vue',
  'src/renderer/components/WatchVideoLiveChat/WatchVideoLiveChat.vue',
  'src/renderer/views/ExternalCategory/ExternalCategory.vue',
  'src/renderer/views/ExternalChannel/ExternalChannel.vue',
  'src/renderer/views/ExternalMedia/TwitchChat.vue',
  'src/renderer/views/ExternalPlaylist/ExternalPlaylist.vue',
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

  for (const modifiers of MODIFIERS) {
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
  const searchCode = source.slice(source.indexOf('function handleSearchKeydown'), source.indexOf('\nfunction removeDropdownListeners'))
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

  // Plain keys still work: arrows move, Escape closes and restores focus.
  assert.equal(press('ArrowDown').defaultPrevented, true)
  press('Escape')
  assert.deepEqual(calls, ['focus-first', 'close', 'restore'])
})

test('bottom sheet close handle is a 48px touch target on coarse pointers', () => {
  const css = read('src/renderer/components/FtBottomSheet/FtBottomSheet.css')
  assert.match(css, /@media \(any-pointer: coarse\) \{\s*\.bottomSheetHandle \{\s*flex-basis: 48px;/)
})
