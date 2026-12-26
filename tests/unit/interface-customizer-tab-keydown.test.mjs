import assert from 'node:assert/strict'
import test from 'node:test'

import { handleTabKeydown } from '../../src/renderer/components/Settings/Appearance/InterfaceCustomizer/tabKeydown.js'

const items = [{ id: 'a' }, { id: 'b' }]

function fakeEvent(key, modifiers = {}) {
  return {
    key,
    ...modifiers,
    currentTarget: { querySelector: () => null },
    defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true }
  }
}

test('modified arrow and Home/End keys do not switch tabs', async () => {
  globalThis.getComputedStyle = () => ({ direction: 'ltr' })
  for (const modifiers of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
    for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) {
      let selected = null
      const event = fakeEvent(key, modifiers)
      await handleTabKeydown(event, items, 'a', id => { selected = id })
      assert.equal(selected, null, `${key} with ${Object.keys(modifiers)[0]}`)
      assert.equal(event.defaultPrevented, false)
    }
  }
})

test('plain arrow keys still switch tabs', async () => {
  globalThis.getComputedStyle = () => ({ direction: 'ltr' })
  let selected = null
  const event = fakeEvent('ArrowRight')
  await handleTabKeydown(event, items, 'a', id => { selected = id })
  assert.equal(selected, 'b')
  assert.equal(event.defaultPrevented, true)
})
