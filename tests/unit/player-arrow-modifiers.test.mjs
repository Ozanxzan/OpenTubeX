import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

function extract(path, start, end) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
  return source.slice(source.indexOf(start), source.indexOf(end))
}

function press(handler, key, modifiers = {}) {
  const event = {
    key,
    currentTarget: {},
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() { this.defaultPrevented = true },
    stopPropagation() { this.propagationStopped = true },
    ...modifiers,
  }
  handler(event)
  return event
}

const MODIFIERS = [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]

test('A-B repeat marker leaves Ctrl/Alt/Meta arrows to their shortcuts', () => {
  const moved = []
  const code = extract(
    '../../src/renderer/components/FtShakaVideoPlayer/opentubex/useAbRepeat.js',
    'function handleAbRepeatMarkerKeydown',
    'function getAbRepeatDuration'
  )
  const { handleAbRepeatMarkerKeydown } = vm.runInNewContext(`${code}\n;({ handleAbRepeatMarkerKeydown })`, {
    abRepeatStart: { value: 10 },
    abRepeatEnd: { value: 20 },
    clampAbRepeatBoundary: (_point, value) => value,
    setAbRepeatBoundary: (point, value) => moved.push([point, value]),
    container: { value: null },
    requestAnimationFrame: () => {},
  })

  for (const modifiers of MODIFIERS) {
    for (const key of ['ArrowLeft', 'ArrowRight']) {
      const event = press(e => handleAbRepeatMarkerKeydown('start', e), key, modifiers)
      assert.equal(event.defaultPrevented, false, `${key} ${JSON.stringify(modifiers)}`)
      assert.equal(event.propagationStopped, false)
    }
  }
  assert.deepEqual(moved, [])

  // Plain and Shift arrows still adjust the point, Shift by the larger step
  press(e => handleAbRepeatMarkerKeydown('start', e), 'ArrowRight')
  press(e => handleAbRepeatMarkerKeydown('end', e), 'ArrowLeft', { shiftKey: true })
  assert.deepEqual(moved, [['start', 10.1], ['end', 19]])
})

test('fullscreen dock resize handles leave Ctrl/Alt/Meta arrows alone', () => {
  const widths = []
  const boundaries = []
  const unsavedWidth = { value: null }
  const path = '../../src/renderer/components/FtShakaVideoPlayer/opentubex/useFullscreenDocks.js'
  const widthCode = extract(path, 'function handleFullscreenDockWidthKeydown', 'function resetFullscreenDockWidth')
  const resizeCode = extract(path, 'function handleFullscreenDockResizeKeydown', 'let reorderingFullscreenDock')
  const api = vm.runInNewContext(
    `${widthCode}\n${resizeCode}\n;({ handleFullscreenDockWidthKeydown, handleFullscreenDockResizeKeydown })`,
    {
      unsavedFullscreenDockWidth: unsavedWidth,
      getFullscreenDockWidthBounds: () => ({ rtl: false, maximumWidth: 800 }),
      clampFullscreenDockWidth: width => width,
      getRenderedFullscreenDockWidth: () => 400,
      store: {
        commit: (_name, width) => widths.push(width),
        dispatch: () => {},
      },
      getFullscreenOpenDocks: () => ['chapters', 'comments'],
      fullscreenDockWeights: { chapters: 1, comments: 1 },
      getFullscreenDockBounds: () => ({ height: 1000 }),
      setFullscreenDockBoundary: (dock, weight) => boundaries.push([dock, weight]),
    }
  )

  for (const modifiers of MODIFIERS) {
    for (const key of ['ArrowLeft', 'ArrowRight']) {
      assert.equal(press(api.handleFullscreenDockWidthKeydown, key, modifiers).defaultPrevented, false)
    }
    for (const key of ['ArrowUp', 'ArrowDown']) {
      const event = press(e => api.handleFullscreenDockResizeKeydown(e, 'chapters'), key, modifiers)
      assert.equal(event.defaultPrevented, false)
    }
  }
  assert.deepEqual(widths, [])
  assert.deepEqual(boundaries, [])

  press(api.handleFullscreenDockWidthKeydown, 'ArrowLeft')
  widths.push(unsavedWidth.value.width)
  press(e => api.handleFullscreenDockResizeKeydown(e, 'chapters'), 'ArrowDown')
  // Shift alone still resizes, by the same step as a plain arrow
  press(api.handleFullscreenDockWidthKeydown, 'ArrowLeft', { shiftKey: true })
  widths.push(unsavedWidth.value.width)
  press(e => api.handleFullscreenDockResizeKeydown(e, 'chapters'), 'ArrowDown', { shiftKey: true })
  assert.deepEqual(widths, [420, 420])
  assert.deepEqual(boundaries, [['chapters', 1.04], ['chapters', 1.04]])
})

test('fullscreen title leaves Ctrl/Alt/Meta Enter and Space to their shortcuts', () => {
  let toggles = 0
  const handlers = {}
  const code = extract(
    '../../src/renderer/components/FtShakaVideoPlayer/opentubex/useControlsSetup.js',
    "fullscreenTitle.getFullscreenTitleOverlay().addEventListener('click'",
    '\n    }\n    controlsContainer.appendChild(fullscreenTitle.getFullscreenTitleOverlay())'
  )
  vm.runInNewContext(code, {
    fullscreenTitle: {
      getFullscreenTitleOverlay: () => ({
        addEventListener: (type, listener) => { handlers[type] = listener },
      }),
    },
    toggleFullscreenMetadata: () => { toggles++ },
  })

  for (const modifiers of MODIFIERS) {
    for (const key of ['Enter', ' ']) {
      assert.equal(press(handlers.keydown, key, modifiers).defaultPrevented, false, `${key} ${JSON.stringify(modifiers)}`)
    }
  }
  assert.equal(toggles, 0)

  // Plain and Shift Enter/Space, and clicking, still toggle the metadata panel
  press(handlers.keydown, 'Enter')
  press(handlers.keydown, ' ', { shiftKey: true })
  press(handlers.keydown, ' ')
  press(handlers.keydown, 'Enter', { shiftKey: true })
  handlers.click({})
  assert.equal(toggles, 5)
})
