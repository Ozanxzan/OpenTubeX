import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

const keyEvent = (key, modifiers = {}) => ({
  key,
  defaultPrevented: false,
  stopped: false,
  preventDefault() { this.defaultPrevented = true },
  stopPropagation() { this.stopped = true },
  ...modifiers,
})

// The command palette and find bar search fields are raw inputs, unlike
// FtInput. Enter confirms an IME composition, arrows pick a candidate and
// Escape cancels it, so those keys must not run a command, move the
// selection, find a match or close the surface while composing. A template
// `.prevent` would steal the key before any handler guard could run.
test('command palette leaves IME composition keys to the input method', () => {
  const source = read('src/renderer/components/FtCommandPalette/FtCommandPalette.vue')
  for (const handler of source.match(/@keydown\.(?:down|up|page-down|page-up|enter)[^=\s]*="(?:moveSelection|runSelectedCommand)[^"]*"/g) ?? []) {
    assert.ok(!handler.includes('.prevent'), handler)
  }
  assert.doesNotMatch(source, /@keydown\.esc[^=\s]*\.prevent/)

  const code = source.slice(
    source.indexOf('function handleBackdropEscape'),
    source.indexOf('</script>')
  )
  const calls = []
  const api = vm.runInNewContext(
    `${code}\n;({ handleBackdropEscape, handleDialogKeydown, moveSelection, moveSelectionByPage, runSelectedCommand, selectBoundaryByKey })`,
    {
      isComposingKey: event => event.isComposing === true,
      close: () => calls.push('close'),
      displayedCommands: { value: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] },
      selectedIndex: { value: 0 },
      selectedCommand: { value: { id: 'a', run: () => calls.push('run') } },
      revealSelection: () => {},
      resultsRef: { value: { clientHeight: 520 } },
      rowExtent: { value: 52 },
      inputRef: { value: null },
      closeButtonRef: { value: null },
      document: { activeElement: null },
    }
  )

  for (const press of [
    event => api.runSelectedCommand(event),
    event => api.moveSelection(1, event),
    event => api.moveSelectionByPage(1, event),
    event => api.handleDialogKeydown(event),
    event => api.handleBackdropEscape(event),
    event => api.selectBoundaryByKey(event, 0),
  ]) {
    const event = keyEvent('Enter', { isComposing: true })
    press(event)
    assert.equal(event.defaultPrevented, false)
    assert.equal(event.stopped, false)
  }
  assert.deepEqual(calls, [])

  // Ctrl+Home selects the first result, but not mid-composition
  const composingHome = keyEvent('Home', { ctrlKey: true, isComposing: true })
  api.selectBoundaryByKey(composingHome, 0)
  assert.equal(composingHome.defaultPrevented, false)

  const enter = keyEvent('Enter')
  api.runSelectedCommand(enter)
  assert.equal(enter.defaultPrevented, true)
  assert.deepEqual(calls, ['close', 'run'])

  const down = keyEvent('ArrowDown')
  api.moveSelection(1, down)
  assert.equal(down.defaultPrevented, true)

  const escape = keyEvent('Escape')
  api.handleDialogKeydown(escape)
  assert.equal(escape.defaultPrevented, true)
  assert.deepEqual(calls, ['close', 'run', 'close'])
})

test('find bar leaves IME composition keys to the input method', () => {
  const source = read('src/renderer/components/FtFindBar/FtFindBar.vue')
  assert.doesNotMatch(source, /@keydown\.esc[^=\s]*\.prevent/)

  const code = source.slice(
    source.indexOf('function handleFindbarEnter'),
    source.indexOf('function openFindbar')
  )
  const calls = []
  const api = vm.runInNewContext(
    `${code}\n;({ handleFindbarEnter, handleFindbarEscape })`,
    {
      isComposingKey: event => event.isComposing === true,
      findInPage: backwards => calls.push(['find', backwards]),
      closeFindbar: () => calls.push(['close']),
    }
  )

  for (const press of [api.handleFindbarEnter, api.handleFindbarEscape]) {
    const event = keyEvent('Enter', { isComposing: true })
    press(event)
    assert.equal(event.defaultPrevented, false)
  }
  assert.deepEqual(calls, [])

  const enter = keyEvent('Enter', { shiftKey: false })
  api.handleFindbarEnter(enter)
  assert.equal(enter.defaultPrevented, true)

  const escape = keyEvent('Escape')
  api.handleFindbarEscape(escape)
  assert.equal(escape.defaultPrevented, true)
  assert.deepEqual(calls, [['find', false], ['close']])
})

// The phone tab switcher search field is a raw input whose Escape bubbles
// to the dialog handler, which closed the search (clearing the query) or
// the switcher and prevented the IME from cancelling its composition.
test('phone tab switcher leaves IME composition Escape to the input method', () => {
  const source = read('src/renderer/components/TabBar/CapacitorPhoneTabSwitcher.vue')
  const code = source.slice(
    source.indexOf('function handleDialogKeydown'),
    source.indexOf('watch(open,')
  )
  const calls = []
  const searchOpen = { value: true }
  const api = vm.runInNewContext(`${code}\n;({ handleDialogKeydown })`, {
    isComposingKey: event => event.isComposing === true,
    activeView: { value: 'open' },
    selecting: { value: false },
    searchOpen,
    selectView: () => calls.push('view'),
    cancelSelection: () => calls.push('cancel'),
    closeSearch: () => calls.push('search'),
    closeSwitcher: () => calls.push('close'),
    trapTabKey: event => calls.push(`trap:${event.key}`),
    dialogRef: { value: null },
  })

  const composing = keyEvent('Escape', { isComposing: true })
  api.handleDialogKeydown(composing)
  assert.equal(composing.defaultPrevented, false)
  // It still stops here, so it cannot close a layer behind the switcher
  assert.equal(composing.stopped, true)
  assert.deepEqual(calls, [])

  // The Tab trap is unchanged while composing
  api.handleDialogKeydown(keyEvent('Tab', { isComposing: true }))
  assert.deepEqual(calls, ['trap:Tab'])

  const escape = keyEvent('Escape')
  api.handleDialogKeydown(escape)
  assert.equal(escape.defaultPrevented, true)
  assert.equal(escape.stopped, true)
  assert.deepEqual(calls, ['trap:Tab', 'search'])

  searchOpen.value = false
  api.handleDialogKeydown(keyEvent('Escape', { isComposing: true }))
  assert.deepEqual(calls, ['trap:Tab', 'search'])
  api.handleDialogKeydown(keyEvent('Escape'))
  assert.deepEqual(calls, ['trap:Tab', 'search', 'close'])
})

// The color picker hex field is a raw input: a composing Enter committed
// the half-typed hex (a template .prevent stole the key first) and a
// composing Escape bubbled to the popover and closed the picker, resetting
// the color. The .stop stays, so Escape still cannot close what is behind.
test('color picker leaves IME composition keys in the hex field to the input method', () => {
  const source = read('src/renderer/components/FtColorPicker/FtColorPicker.vue')
  assert.doesNotMatch(source, /@keydown\.enter[^=\s]*\.prevent/)
  assert.match(source, /@keydown\.esc\.exact\.stop="handlePickerEscape"/)
  assert.match(source, /@keydown\.enter\.exact="handleHexEnter"/)

  const calls = []
  const escapeApi = vm.runInNewContext(
    `${source.slice(source.indexOf('function handlePickerEscape'), source.indexOf('function emitCurrentColor'))}\n;({ handlePickerEscape })`,
    {
      isComposingKey: event => event.isComposing === true,
      closePicker: () => calls.push('close'),
    }
  )
  const enterApi = vm.runInNewContext(
    `${source.slice(source.indexOf('function handleHexEnter'), source.indexOf('function commitHexInput'))}\n;({ handleHexEnter })`,
    {
      isComposingKey: event => event.isComposing === true,
      commitHexInput: () => calls.push('commit'),
    }
  )

  const composingEnter = keyEvent('Enter', { isComposing: true })
  enterApi.handleHexEnter(composingEnter)
  assert.equal(composingEnter.defaultPrevented, false)

  const composingEscape = keyEvent('Escape', { isComposing: true })
  escapeApi.handlePickerEscape(composingEscape)
  assert.equal(composingEscape.defaultPrevented, false)
  assert.deepEqual(calls, [])

  const enter = keyEvent('Enter')
  enterApi.handleHexEnter(enter)
  assert.equal(enter.defaultPrevented, true)

  escapeApi.handlePickerEscape(keyEvent('Escape'))
  assert.deepEqual(calls, ['commit', 'close'])
})
