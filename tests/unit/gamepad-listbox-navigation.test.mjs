import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { importWithStubs, sourceUrl } from '../helpers/module-stubs.mjs'

const { window } = new JSDOM('<!doctype html><body></body>')
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Node', 'KeyboardEvent', 'getComputedStyle']) {
  globalThis[name] = name === 'window' ? window : window[name]
}

// jsdom has no fullscreen element property; browsers report null
Object.defineProperty(document, 'fullscreenElement', { value: null })
Object.defineProperty(document, 'scrollingElement', { value: document.documentElement })
globalThis.DOMRect ??= class {
  constructor(x = 0, y = 0, width = 0, height = 0) {
    Object.assign(this, { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height })
  }
}

const [{ moveGamepadFocus }] = await importWithStubs(
  [sourceUrl('src/renderer/helpers/gamepadNavigation.js')],
  {
    [sourceUrl('src/renderer/helpers/gamepadInput.js')]: {
      gamepadInputLast: { value: false },
      remoteNavigation: { active: false },
      stopKeyExceptRemoteNavigation: () => {},
    },
    [sourceUrl('src/renderer/helpers/focusWithRemote.js')]: {
      focusWithRemote: () => {},
      isTextField: () => false,
    },
    [sourceUrl('src/renderer/helpers/player/fullWindowPage.js')]: { isCovered: () => false },
    [sourceUrl('src/renderer/helpers/rendered.js')]: { isRendered: () => true },
    [sourceUrl('src/renderer/helpers/tvRowScroll.js')]: { finishTvRowGlides: () => {} },
  }
)

test('gamepad up/down in a listbox moves between options without reaching page shortcuts', () => {
  document.body.innerHTML = `
    <div role="listbox">
      <button role="option">First</button>
      <button role="option">Second</button>
    </div>`
  const [first, second] = document.querySelectorAll('[role="option"]')
  document.querySelector('[role="listbox"]').addEventListener('keydown', event => {
    event.preventDefault()
    second.focus()
  })
  // The player's volume shortcut listens on the document for ArrowUp/Down
  const pageKeys = []
  document.addEventListener('keydown', event => pageKeys.push(event.key))

  first.focus()
  assert.equal(moveGamepadFocus('down'), true)
  assert.equal(document.activeElement, second)
  assert.deepEqual(pageKeys, [])
})

test('an option whose list takes no arrow keys still keeps the gamepad key from page shortcuts', () => {
  document.body.innerHTML = `
    <div role="listbox">
      <button role="option">Only</button>
    </div>`
  const pageKeys = []
  document.addEventListener('keydown', event => pageKeys.push(event.key))

  document.querySelector('[role="option"]').focus()
  moveGamepadFocus('down')
  assert.deepEqual(pageKeys, [])
})

test('gamepad left/right on a slider adjusts it without reaching page shortcuts', () => {
  document.body.innerHTML = '<div role="slider" tabindex="0"></div>'
  const slider = document.querySelector('[role="slider"]')
  const sliderKeys = []
  // A slider that takes the key without preventDefault, so only containment
  // keeps the player's seek shortcut on the document from taking it too
  slider.addEventListener('keydown', event => sliderKeys.push(event.key))
  const pageKeys = []
  document.addEventListener('keydown', event => pageKeys.push(event.key))

  slider.focus()
  assert.equal(moveGamepadFocus('right'), true)
  assert.equal(moveGamepadFocus('left'), true)
  assert.deepEqual(sliderKeys, ['ArrowRight', 'ArrowLeft'])
  assert.deepEqual(pageKeys, [])
})

test('gamepad up/down on an open combobox moves its list without reaching page shortcuts', () => {
  document.body.innerHTML = '<button role="combobox" aria-expanded="true"></button>'
  const combobox = document.querySelector('[role="combobox"]')
  const comboboxKeys = []
  combobox.addEventListener('keydown', event => comboboxKeys.push(event.key))
  const pageKeys = []
  document.addEventListener('keydown', event => pageKeys.push(event.key))

  combobox.focus()
  assert.equal(moveGamepadFocus('down'), true)
  assert.equal(moveGamepadFocus('up'), true)
  assert.deepEqual(comboboxKeys, ['ArrowDown', 'ArrowUp'])
  assert.deepEqual(pageKeys, [])
})
