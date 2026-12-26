import assert from 'node:assert/strict'
import test from 'node:test'

import { focusFirstAvailable, focusWasLost, removalFocusIndex } from '../../src/renderer/components/ActionListCustomizer/actionListFocus.js'

test('removing the focused row focuses the row that slid into its place', () => {
  assert.equal(removalFocusIndex(0, 3), 0)
  assert.equal(removalFocusIndex(1, 2), 1)
  // The last row removed: the new last row takes the focus
  assert.equal(removalFocusIndex(2, 2), 1)
  // The only row removed: no row is left, the controls above take over
  assert.equal(removalFocusIndex(0, 0), -1)
})

function fakeButton({ disabled = false, ariaDisabled = false } = {}) {
  return {
    disabled,
    focused: false,
    getAttribute: name => name === 'aria-disabled' && ariaDisabled ? 'true' : null,
    focus() { this.focused = true }
  }
}

test('focus skips controls that just disabled themselves', () => {
  // Adding the last item disables Add; Reset takes the focus instead
  const add = fakeButton({ disabled: true })
  const reset = fakeButton()
  assert.equal(focusFirstAvailable([add, reset]), true)
  assert.equal(add.focused, false)
  assert.equal(reset.focused, true)

  // A required neighbor row's remove button is aria-disabled, so its
  // move button is the first candidate that can take the focus
  const remove = fakeButton({ ariaDisabled: true })
  const move = fakeButton()
  assert.equal(focusFirstAvailable([remove, move]), true)
  assert.equal(remove.focused, false)
  assert.equal(move.focused, true)

  assert.equal(focusFirstAvailable([null, undefined, fakeButton({ disabled: true })]), false)
})

test('focus is only restored when it was lost, not when the user moved it', () => {
  const body = {}
  // The focused control was removed or disabled: the focus fell to the body
  assert.equal(focusWasLost(body, body), true)
  assert.equal(focusWasLost(null, body), true)
  // The user clicked or tabbed elsewhere while the save was in flight
  assert.equal(focusWasLost(fakeButton(), body), false)
})
