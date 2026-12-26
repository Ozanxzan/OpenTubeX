import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { importWithStubs, sourceUrl } from '../helpers/module-stubs.mjs'

const { window } = new JSDOM('<!doctype html><body></body>')
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Node', 'CustomEvent', 'KeyboardEvent', 'getComputedStyle']) {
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

const [{ activateGamepadFocus, deactivateActiveRangeInput, GAMEPAD_ACTION_EVENT, initializeGamepadNavigation, initializeRemoteNavigation, moveGamepadFocus }] = await importWithStubs(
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

test('gamepad up/down on a vertical slider adjusts it without reaching page shortcuts', () => {
  document.body.innerHTML = '<div role="slider" aria-orientation="vertical" tabindex="0"></div>'
  const slider = document.querySelector('[role="slider"]')
  const sliderKeys = []
  slider.addEventListener('keydown', event => {
    sliderKeys.push(event.key)
    event.preventDefault()
  })
  const pageKeys = []
  document.addEventListener('keydown', event => pageKeys.push(event.key))

  slider.focus()
  assert.equal(moveGamepadFocus('down'), true)
  assert.equal(moveGamepadFocus('up'), true)
  assert.deepEqual(sliderKeys, ['ArrowDown', 'ArrowUp'])
  assert.deepEqual(pageKeys, [])
})

test('an activated pan control takes every gamepad direction until released', () => {
  document.body.innerHTML = '<canvas role="slider" data-pan-control tabindex="0"></canvas><button>Apply</button>'
  const canvas = document.querySelector('canvas')
  // jsdom lays nothing out, and activation only takes a visible focus
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, 320, 320)
  const canvasKeys = []
  canvas.addEventListener('keydown', event => {
    canvasKeys.push(event.key)
    event.preventDefault()
  })
  const pageKeys = []
  document.addEventListener('keydown', event => pageKeys.push(event.key))

  canvas.focus()
  // Before activation up/down still move the focus on, as on other sliders
  moveGamepadFocus('down')
  assert.deepEqual(canvasKeys, [])
  canvas.focus()

  // The primary button activates panning, like it activates a range slider
  assert.equal(activateGamepadFocus(), true)
  assert.equal(canvas.hasAttribute('data-gamepad-active'), true)
  for (const direction of ['down', 'up', 'left', 'right']) {
    assert.equal(moveGamepadFocus(direction), true)
    assert.equal(document.activeElement, canvas)
  }
  assert.deepEqual(canvasKeys, ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'])
  assert.deepEqual(pageKeys, [])

  // Back releases panning instead of closing the dialog around it
  assert.equal(deactivateActiveRangeInput(), true)
  assert.equal(canvas.hasAttribute('data-gamepad-active'), false)
  assert.equal(deactivateActiveRangeInput(), false)

  // Activating again and pressing the primary button releases it too
  activateGamepadFocus()
  assert.equal(canvas.hasAttribute('data-gamepad-active'), true)
  activateGamepadFocus()
  assert.equal(canvas.hasAttribute('data-gamepad-active'), false)
})

test('the crop sliders over one rectangle do not trap the gamepad focus', () => {
  document.body.innerHTML = `
    <div role="dialog">
      <canvas id="crop-x" role="slider" data-pan-control tabindex="0"></canvas>
      <div id="crop-y" role="slider" aria-orientation="vertical" data-pan-control tabindex="0"></div>
      <input id="zoom" type="range">
    </div>`
  const [cropX, cropY, zoom] = ['crop-x', 'crop-y', 'zoom'].map(id => document.getElementById(id))
  // jsdom lays nothing out: the two sliders share the canvas rectangle,
  // and the zoom slider lies below it, with nothing beside either.
  const rects = new Map([[cropX, [100, 0, 320, 320]], [cropY, [100, 0, 320, 320]], [zoom, [100, 332, 320, 40]]])
  for (const [element, rect] of rects) {
    element.getBoundingClientRect = () => new DOMRect(...rect)
    element.scrollIntoView = () => {}
  }
  const cropYKeys = []
  cropY.addEventListener('keydown', event => {
    cropYKeys.push(event.key)
    event.preventDefault()
  })

  // Down from the horizontal slider reaches the zoom, not its twin
  cropX.focus()
  assert.equal(moveGamepadFocus('down'), true)
  assert.equal(document.activeElement, zoom)

  // Left and right from the vertical slider have nothing beside them, so
  // they leave through the twin instead of trapping the focus there
  cropY.focus()
  assert.equal(moveGamepadFocus('left'), true)
  assert.equal(document.activeElement, cropX)
  cropY.focus()
  assert.equal(moveGamepadFocus('right'), true)
  assert.equal(document.activeElement, cropX)

  // The primary button activates panning on the vertical slider too
  cropY.focus()
  assert.equal(activateGamepadFocus(), true)
  assert.equal(cropY.hasAttribute('data-gamepad-active'), true)
  for (const direction of ['left', 'right', 'down', 'up']) {
    assert.equal(moveGamepadFocus(direction), true)
    assert.equal(document.activeElement, cropY)
  }
  assert.deepEqual(cropYKeys, ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'])
  assert.equal(deactivateActiveRangeInput(), true)
})

test('activating a page control that removes itself keeps the focus on its neighbor', () => {
  globalThis.requestAnimationFrame = callback => { callback(); return 0 }
  const setup = onRemoveClick => {
    document.body.innerHTML = `
      <div class="tabContent" aria-hidden="false">
        <div class="routerView">
          <button id="first">First</button>
          <button id="remove">Remove</button>
          <button id="last">Last</button>
        </div>
      </div>`
    const buttons = Array.from(document.querySelectorAll('button'))
    buttons.forEach((button, index) => {
      button.getBoundingClientRect = () => new DOMRect(0, index * 48, 200, 40)
      button.scrollIntoView = () => {}
    })
    document.getElementById('remove').addEventListener('click', onRemoveClick)
    document.getElementById('remove').focus()
    return buttons
  }

  // A remove button in a list, activated with the gamepad's primary button:
  // the focus lands on the next control instead of dropping to the body,
  // from where the next D-pad press would jump to the top of the page.
  let [, , last] = setup(event => event.currentTarget.remove())
  assert.equal(activateGamepadFocus(), true)
  assert.equal(document.activeElement, last)

  // Removing the last control falls back to the one before it.
  const [first] = setup(event => {
    event.currentTarget.remove()
    document.getElementById('last').remove()
  })
  assert.equal(activateGamepadFocus(), true)
  assert.equal(document.activeElement, first)

  // A move button reordering its row only moves the control in the DOM,
  // which drops the focus to the body all the same; it takes it back.
  const [, moved] = setup(event => {
    event.currentTarget.parentElement.append(event.currentTarget)
  })
  assert.equal(activateGamepadFocus(), true)
  assert.equal(document.activeElement, moved)

  // A click that focuses something itself keeps that focus.
  setup(event => {
    event.currentTarget.remove()
    document.getElementById('first').focus()
  })
  assert.equal(activateGamepadFocus(), true)
  assert.equal(document.activeElement, document.getElementById('first'))

  // A click that removes itself and opens a layer over the page must not
  // focus a neighbor behind that layer; the next press enters the layer.
  setup(event => {
    event.currentTarget.remove()
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    dialog.innerHTML = '<button>Confirm</button>'
    dialog.getBoundingClientRect = () => new DOMRect(0, 0, 200, 40)
    document.body.append(dialog)
  })
  assert.equal(activateGamepadFocus(), true)
  assert.equal(document.activeElement, document.body)

  // A click that replaces the page, such as following a link, must not
  // steal the focus for a neighbor of the old page.
  setup(() => {
    document.querySelector('.routerView').innerHTML = '<button id="new-page">New page</button>'
    const button = document.getElementById('new-page')
    button.getBoundingClientRect = () => new DOMRect(0, 0, 200, 40)
  })
  assert.equal(activateGamepadFocus(), true)
  assert.equal(document.activeElement, document.body)

  // The remote's center button activates on release and recovers the same
  // way. jsdom events are never trusted, so call the registered handlers
  // with the trusted Enter press a remote sends.
  ;[, , last] = setup(event => event.currentTarget.remove())
  const handlers = new Map()
  const addEventListener = window.addEventListener.bind(window)
  window.addEventListener = (type, handler, options) => {
    handlers.set(type, handler)
    addEventListener(type, handler, options)
  }
  let removeRemoteNavigation
  try {
    removeRemoteNavigation = initializeRemoteNavigation({ onNavigate: () => {} })
  } finally {
    window.addEventListener = addEventListener
  }
  try {
    const remove = document.getElementById('remove')
    handlers.get('keydown')({ isTrusted: true, key: 'Enter', target: remove, preventDefault() {} })
    handlers.get('keyup')({ key: 'Enter' })
    assert.equal(document.activeElement, last)
  } finally {
    removeRemoteNavigation()
  }

  // The older layer recovery still holds: a menu item that removes itself
  // leaves the focus on the next item of the same menu.
  document.body.innerHTML = `
    <div role="menu">
      <button id="menu-first">First</button>
      <button id="menu-remove">Remove</button>
      <button id="menu-last">Last</button>
    </div>`
  document.querySelectorAll('button').forEach((button, index) => {
    button.getBoundingClientRect = () => new DOMRect(0, index * 48, 200, 40)
    button.scrollIntoView = () => {}
  })
  document.querySelector('[role="menu"]').getBoundingClientRect = () => new DOMRect(0, 0, 200, 144)
  document.getElementById('menu-remove').addEventListener('click', event => event.currentTarget.remove())
  document.getElementById('menu-remove').focus()
  assert.equal(activateGamepadFocus(), true)
  assert.equal(document.activeElement, document.getElementById('menu-last'))
})

test('a stick jittering around its threshold presses once, then repeats while held', () => {
  document.body.innerHTML = '<button>Video</button>'
  const button = document.querySelector('button')
  const actions = []
  button.addEventListener(GAMEPAD_ACTION_EVENT, event => {
    event.preventDefault()
    const { action, repeat, released } = event.detail
    actions.push(released === undefined ? [action, repeat] : [action, released])
  })
  button.focus()

  const gamepad = {
    index: 0,
    id: 'test pad',
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
  }
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { getGamepads: () => [gamepad] },
  })
  const requestAnimationFrame = globalThis.requestAnimationFrame
  const cancelAnimationFrame = globalThis.cancelAnimationFrame
  let poll = null
  globalThis.requestAnimationFrame = callback => { poll = callback; return 0 }
  globalThis.cancelAnimationFrame = () => { poll = null }
  // Poll timestamps are supplied by hand, so no wall-clock duration is asserted.
  const frame = (timestamp, horizontal, vertical = 0) => {
    gamepad.axes[0] = horizontal
    gamepad.axes[1] = vertical
    const callback = poll
    poll = null
    callback(timestamp)
  }

  const stop = initializeGamepadNavigation({
    onBack: () => {},
    onNavigate: () => {},
    onPlayPause: () => {},
  })
  try {
    // An axis only counts once it has been centered.
    frame(0, 0)
    // Jitter across the 0.55 threshold within the repeat delay is one press,
    // not a fresh press each time the value crosses back over it.
    frame(16, 0.56)
    frame(32, 0.48)
    frame(48, 0.56)
    frame(64, 0.48)
    frame(80, 0.56)
    assert.deepEqual(actions, [['right', false]])

    // Still tilted past the release threshold once the repeat delay has
    // passed, so the held direction repeats.
    frame(400, 0.48)
    assert.deepEqual(actions, [['right', false], ['right', true]])

    // Letting go stops it, and easing back to just under the threshold
    // does not press again.
    frame(416, 0)
    frame(432, 0.48)
    frame(448, 0.54)
    assert.deepEqual(actions, [['right', false], ['right', true], ['release', 'right']])

    // A full push the other way presses at once instead of waiting out
    // the first direction's repeat delay.
    frame(464, 0.9)
    frame(480, -0.9)
    frame(496, 0)
    assert.deepEqual(actions.slice(3), [
      ['right', false],
      ['left', false],
      ['release', 'right'],
      ['release', 'left'],
    ])

    // The vertical axis holds the same way.
    frame(512, 0, -0.56)
    frame(528, 0, -0.48)
    frame(544, 0, -0.56)
    frame(560, 0, 0)
    assert.deepEqual(actions.slice(7), [['up', false], ['release', 'up']])
  } finally {
    stop()
    globalThis.requestAnimationFrame = requestAnimationFrame
    globalThis.cancelAnimationFrame = cancelAnimationFrame
    if (navigatorDescriptor === undefined) {
      delete globalThis.navigator
    } else {
      Object.defineProperty(globalThis, 'navigator', navigatorDescriptor)
    }
  }
})
