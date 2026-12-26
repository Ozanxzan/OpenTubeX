import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { ref } from 'vue'

const source = readFileSync(new URL('../../src/renderer/components/FtColorPicker/FtColorPicker.vue', import.meta.url), 'utf8')

function colorPicker() {
  const saturation = ref(40)
  const value = ref(70)
  const remoteNavigation = { active: false }
  const calls = { colors: 0, changes: 0 }
  const methods = source.slice(source.indexOf('function adjustSaturationValue('), source.indexOf('function commitHexInput('))
  const api = vm.runInNewContext(`${methods}\n({ adjustSaturationValue })`, {
    saturation,
    value,
    remoteNavigation,
    clamp: (number, min, max) => Math.min(max, Math.max(min, number)),
    emitCurrentColor() { calls.colors++ },
    emit() { calls.changes++ },
  })
  const press = (key, axis, { panning = false, ...modifiers } = {}) => {
    const event = {
      key,
      ...modifiers,
      currentTarget: { hasAttribute: name => panning && name === 'data-gamepad-active' },
      prevented: false,
      preventDefault() { this.prevented = true },
    }
    api.adjustSaturationValue(event, axis)
    return event
  }
  return { saturation, value, remoteNavigation, calls, press }
}

test('saturation and brightness are separate sliders reporting their own value', () => {
  const template = source.slice(0, source.indexOf('<script'))
  const sliders = template.match(/<div[^>]*role="slider"[^>]*>/g) ?? []
  assert.equal(sliders.length, 2)
  assert.match(sliders[0], /data-pan-control/)
  assert.match(sliders[0], /:aria-valuenow="Math\.round\(saturation\)"/)
  assert.match(sliders[1], /data-pan-control/)
  assert.match(sliders[1], /aria-orientation="vertical"/)
  assert.match(sliders[1], /:aria-valuenow="Math\.round\(value\)"/)
  // Dragging still reaches the saturation slider under the brightness one
  assert.match(source, /\.brightnessSlider \{\n {2}pointer-events: none;\n\}/)
})

test('each color slider takes only its own axis', () => {
  const { saturation, value, calls, press } = colorPicker()

  press('ArrowRight', 'saturation')
  press('ArrowLeft', 'saturation', { shiftKey: true })
  assert.equal(saturation.value, 31)
  assert.equal(value.value, 70)

  // The other axis's arrows change nothing and do not scroll the picker
  assert.equal(press('ArrowUp', 'saturation').prevented, true)
  assert.equal(press('ArrowRight', 'value').prevented, true)
  assert.equal(saturation.value, 31)
  assert.equal(value.value, 70)
  assert.deepEqual(calls, { colors: 2, changes: 2 })

  press('ArrowUp', 'value')
  press('ArrowDown', 'value', { shiftKey: true })
  assert.equal(saturation.value, 31)
  assert.equal(value.value, 61)
})

test('a remote D-pad can leave a color slider along the other axis', () => {
  const { saturation, value, remoteNavigation, press } = colorPicker()
  remoteNavigation.active = true

  // Not prevented, so remote navigation moves the focus on instead
  assert.equal(press('ArrowDown', 'saturation').prevented, false)
  assert.equal(press('ArrowLeft', 'value').prevented, false)
  assert.equal(saturation.value, 40)
  assert.equal(value.value, 70)

  // Its own axis still adjusts
  assert.equal(press('ArrowDown', 'value').prevented, true)
  assert.equal(value.value, 69)
})

test('activated gamepad or remote panning moves both color axes', () => {
  const { saturation, value, press } = colorPicker()

  for (const axis of ['saturation', 'value']) {
    press('ArrowRight', axis, { panning: true })
    press('ArrowUp', axis, { panning: true })
  }
  assert.equal(saturation.value, 42)
  assert.equal(value.value, 72)
})

test('modified arrows keep their shortcuts and values clamp', () => {
  const { saturation, value, calls, press } = colorPicker()

  for (const modifier of ['ctrlKey', 'altKey', 'metaKey']) {
    assert.equal(press('ArrowRight', 'saturation', { [modifier]: true }).prevented, false)
    assert.equal(press('ArrowUp', 'value', { [modifier]: true, panning: true }).prevented, false)
  }
  assert.equal(saturation.value, 40)
  assert.equal(value.value, 70)
  assert.deepEqual(calls, { colors: 0, changes: 0 })

  saturation.value = 100
  value.value = 0
  press('ArrowRight', 'saturation', { shiftKey: true })
  press('ArrowDown', 'value', { shiftKey: true })
  assert.equal(saturation.value, 100)
  assert.equal(value.value, 0)
})
