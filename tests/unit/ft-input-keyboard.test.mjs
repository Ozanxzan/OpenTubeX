import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { ref } from 'vue'

const source = readFileSync(new URL('../../src/renderer/components/FtInput/FtInput.vue', import.meta.url), 'utf8')
const code = source.slice(source.indexOf('function handleOptionClick'), source.indexOf('function handleOutsideTouch'))

function field({ removeable = true, rtl = false, ...props } = {}) {
  const calls = []
  const emitted = []
  const values = ['suggestion', 'other']
  const searchState = { showOptions: false, selectedOption: 0, isPointerInList: false, keyboardSelectedOptionIndex: 0 }
  const removeButtonSelectedIndex = ref(-1)
  const api = vm.runInNewContext(
    `${code}\n;({ handleKeyDown, handleOptionClick, handleOptionHover: typeof handleOptionHover === 'function' ? handleOptionHover : null })`,
    {
      props: {
        multiline: false,
        dataListProperties: values.map((_, index) => ({
          isRemoveable: Array.isArray(removeable) ? removeable[index] : removeable
        })),
        ...props
      },
      emit: (name, event) => {
        if (name === 'remove') calls.push(['remove', values.indexOf(event)])
        else if (name === 'keydown') emitted.push([name, event?.key])
      },
      removeButtonSelectedIndex,
      removalMade: ref(false),
      searchState,
      inputData: ref(''),
      inputRef: ref({ focus() {} }),
      optionsList: ref(null),
      visibleDataList: ref(values),
      visibleDataListIndexes: ref([0, 1]),
      television: ref(false),
      renderedRowCount: ref(40),
      searchStateKeyboardSelectedOptionValue: {
        get value() { return values[searchState.keyboardSelectedOptionIndex] ?? null }
      },
      isComposingKey: event => event.isComposing === true,
      isNullOrEmpty: value => value == null || value === '',
      isKeyboardEventKeyPrintableChar: key => key.length === 1,
      getComputedStyle: () => ({ direction: rtl ? 'rtl' : 'ltr' }),
      handleClick: (event, index) => calls.push(['option', index, event?.ctrlKey === true, event?.shiftKey === true]),
      handleInput: value => calls.push(['input', value]),
      focusedWithoutOptions: false,
      openOptions: () => { searchState.showOptions = true },
    }
  )
  const press = (key, modifiers = {}) => {
    const event = {
      key,
      currentTarget: {},
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true },
      ...modifiers,
    }
    api.handleKeyDown(event)
    return event
  }
  // Before the hover handler existed the template only moved the highlight
  const hover = index => api.handleOptionHover ? api.handleOptionHover(index) : (searchState.selectedOption = index)
  return { calls, emitted, press, hover, click: api.handleOptionClick, searchState, removeButtonSelectedIndex }
}

test('shortcuts, IME keys and lone modifiers do not hijack the suggestion list', () => {
  const f = field()

  // Ctrl+V pastes instead of appending "v" to the highlighted suggestion
  assert.equal(f.press('v', { ctrlKey: true }).defaultPrevented, false)
  assert.equal(f.press('a', { metaKey: true }).defaultPrevented, false)
  // Shift alone does not reopen a dismissed list
  f.press('Shift', { shiftKey: true })
  f.press('Control', { ctrlKey: true })
  assert.equal(f.searchState.showOptions, false)
  // Shift+arrows select text; they neither move the highlight nor arm Remove
  assert.equal(f.press('ArrowDown', { shiftKey: true }).defaultPrevented, false)
  f.press('Home', { shiftKey: true })
  assert.equal(f.searchState.showOptions, false)
  f.press('ArrowRight', { shiftKey: true })
  assert.equal(f.removeButtonSelectedIndex.value, -1)
  assert.equal(f.searchState.selectedOption, 0)
  // ArrowDown picks an IME candidate instead of the next suggestion
  assert.equal(f.press('ArrowDown', { isComposing: true }).defaultPrevented, false)
  assert.equal(f.searchState.selectedOption, 0)
  assert.deepEqual(f.calls, [])
})

test('plain arrows and typing still drive the suggestion list', () => {
  const f = field()

  f.press('ArrowDown')
  assert.equal(f.searchState.selectedOption, 1)
  assert.equal(f.searchState.showOptions, true)
  // Typing continues from the keyboard-selected suggestion, capitals included
  f.press('X', { shiftKey: true })
  assert.deepEqual(f.calls, [['input', 'otherX']])
  // AltGraph characters are typing, although Windows reports Ctrl+Alt
  f.press('€', { ctrlKey: true, altKey: true, getModifierState: key => key === 'AltGraph' })
  assert.deepEqual(f.calls, [['input', 'otherX'], ['input', 'other€']])
})

test('the suggestion Remove control is a real button naming its entry', () => {
  // It was an <a href="javascript:void(0)" role="button">: Tab reached it
  // and a screen reader announced a button, but Space scrolled instead of
  // activating it, and every entry's control was announced as just
  // "Remove". A native button activates on Enter and Space alike.
  const tag = source.match(/<(\w+)[^>]*class="removeButton"[^>]*>/)?.[0] ?? ''
  assert.match(tag, /^<button/)
  assert.match(tag, /type="button"/)
  assert.doesNotMatch(tag, /javascript:/)
  assert.match(tag, /aria-label.*displayText \?\? entry/)
})

test('IME composition keys are not emitted to the parent', () => {
  const f = field()

  // Enter confirming a conversion must not reach a parent's @keydown.enter
  // handler, which would submit the unfinished text (a settings password,
  // a sync delete confirmation), and Space picking a candidate must not
  // reach FtPathPicker's browse shortcut.
  f.press('Enter', { isComposing: true })
  f.press(' ', { isComposing: true })
  assert.deepEqual(f.emitted, [])
  assert.deepEqual(f.calls, [])

  f.press('Enter')
  assert.deepEqual(f.emitted, [['keydown', 'Enter']])
})

test('a modified Enter is a shortcut, not a submission', () => {
  const f = field()
  for (const modifiers of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { shiftKey: true }]) {
    // The parent still hears the keydown, so its own shortcut can run,
    // but neither the highlighted option nor the action button fires.
    assert.equal(f.press('Enter', modifiers).defaultPrevented, false)
  }
  assert.deepEqual(f.calls, [])
  assert.equal(f.emitted.length, 4)
  assert.equal(f.searchState.showOptions, false)

  // Plain Enter still picks the highlighted option.
  f.press('Enter')
  assert.deepEqual(f.calls, [['option', 0, false, false]])
})

test('the search bar still submits Ctrl/Cmd and Shift Enter, never Alt or Remove', () => {
  const f = field({ modifiedEnterSubmits: true })
  // Alt+Enter is no search shortcut here, so it submits nothing.
  assert.equal(f.press('Enter', { altKey: true }).defaultPrevented, false)
  assert.deepEqual(f.calls, [])

  // Ctrl+Enter searches the highlighted suggestion in a new tab and
  // Shift+Enter in a new window; the event reaches the search handler.
  f.press('Enter', { ctrlKey: true })
  f.press('Enter', { shiftKey: true })
  assert.deepEqual(f.calls, [['option', 0, true, false], ['option', 0, false, true]])

  // With the suggestion's Remove control highlighted, a modified Enter
  // searches instead of removing the entry; plain Enter still removes.
  f.removeButtonSelectedIndex.value = 0
  f.press('Enter', { ctrlKey: true })
  assert.deepEqual(f.calls.at(-1), ['option', 0, true, false])
  assert.equal(f.removeButtonSelectedIndex.value, -1)
  f.removeButtonSelectedIndex.value = 0
  f.press('Enter')
  assert.deepEqual(f.calls.at(-1), ['remove', 0])
})

test('Enter still picks a suggestion that has no Remove control', () => {
  // ArrowRight arms Remove on the highlighted row, but a plain search
  // suggestion has no Remove button: Enter must open it, not do nothing.
  const f = field({ removeable: false })
  f.press('ArrowRight')
  f.press('Enter')
  assert.deepEqual(f.calls, [['option', 0, false, false]])
})

test('clicking a suggestion with no Remove control still picks it', () => {
  // The same armed state reached by mouse: ArrowRight on a plain suggestion,
  // then clicking that row must open it, not swallow the click.
  const f = field({ removeable: false })
  f.press('ArrowRight')
  f.click(0, {})
  assert.deepEqual(f.calls, [['option', 0, false, false]])
})

test('hovering another row disarms Remove armed on the previous row', () => {
  // Remove is armed on the first row, then the pointer highlights the
  // second: Enter and click must act on the highlighted row, never remove
  // the first entry or the second one by surprise.
  const f = field()
  f.press('ArrowRight')
  f.hover(1)
  f.press('Enter')
  assert.deepEqual(f.calls, [['option', 1, false, false]])

  const g = field()
  g.press('ArrowRight')
  g.hover(1)
  g.click(1, {})
  assert.deepEqual(g.calls, [['option', 1, false, false]])
})

test('the arrow toward Remove follows the layout direction', () => {
  // Remove sits at the inline end: on the left in RTL, so ArrowLeft arms
  // it there and ArrowRight disarms it, the reverse of LTR.
  const f = field({ rtl: true })
  f.press('ArrowLeft')
  assert.equal(f.removeButtonSelectedIndex.value, 0)
  f.press('ArrowRight')
  assert.equal(f.removeButtonSelectedIndex.value, -1)
})
