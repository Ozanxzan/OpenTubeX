import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { ref } from 'vue'

const source = readFileSync(new URL('../../src/renderer/components/FtInput/FtInput.vue', import.meta.url), 'utf8')
const code = source.slice(source.indexOf('function handleKeyDown'), source.indexOf('function handleOutsideTouch'))

function field() {
  const calls = []
  const emitted = []
  const searchState = { showOptions: false, selectedOption: 0, isPointerInList: false, keyboardSelectedOptionIndex: 0 }
  const removeButtonSelectedIndex = ref(-1)
  const api = vm.runInNewContext(`${code}\n;({ handleKeyDown })`, {
    props: { multiline: false },
    emit: (name, event) => emitted.push([name, event.key]),
    removeButtonSelectedIndex,
    searchState,
    visibleDataList: ref(['suggestion', 'other']),
    television: ref(false),
    renderedRowCount: ref(40),
    searchStateKeyboardSelectedOptionValue: {
      get value() { return ['suggestion', 'other'][searchState.keyboardSelectedOptionIndex] ?? null }
    },
    isComposingKey: event => event.isComposing === true,
    isNullOrEmpty: value => value == null || value === '',
    isKeyboardEventKeyPrintableChar: key => key.length === 1,
    handleRemoveClick: index => calls.push(['remove', index]),
    handleOptionClick: index => calls.push(['option', index]),
    handleClick: () => calls.push(['click']),
    handleInput: value => calls.push(['input', value]),
  })
  const press = (key, modifiers = {}) => {
    const event = {
      key,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true },
      ...modifiers,
    }
    api.handleKeyDown(event)
    return event
  }
  return { calls, emitted, press, searchState, removeButtonSelectedIndex }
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
