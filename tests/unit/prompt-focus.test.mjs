import assert from 'node:assert/strict'
import test from 'node:test'

import { initialPromptFocusIndex, shouldTrapPromptTab } from '../../src/renderer/components/FtPrompt/promptFocus.js'

test('a prompt does not focus a leading destructive option when it opens', () => {
  // Delete / Cancel, and Move to trash / Delete permanently / Cancel
  assert.equal(initialPromptFocusIndex(2, 1), 1)
  assert.equal(initialPromptFocusIndex(3, 2), 2)
  // Ordinary prompts still focus their first option
  assert.equal(initialPromptFocusIndex(2, 0), 0)
  assert.equal(initialPromptFocusIndex(0, 1), 0)
  // No safe option: the prompt itself takes the focus instead
  assert.equal(initialPromptFocusIndex(1, 1), -1)
  assert.equal(initialPromptFocusIndex(2, 2), -1)
})

test('Tab stays in the topmost prompt instead of reaching the page behind it', () => {
  const inside = { inert: false, topmost: true, activeInside: true, activeIsBody: false, activeInToast: false, modalAbove: false }
  assert.equal(shouldTrapPromptTab(inside), true)
  // Focus lost to the body, or on a toast above the prompt, comes back in
  assert.equal(shouldTrapPromptTab({ ...inside, activeInside: false, activeIsBody: true }), true)
  assert.equal(shouldTrapPromptTab({ ...inside, activeInside: false, activeInToast: true }), true)
  // A layer above the prompt, such as a select list or a sheet, keeps its Tab
  assert.equal(shouldTrapPromptTab({ ...inside, activeInside: false }), false)
  // A covered prompt and a prompt under another one do not trap
  assert.equal(shouldTrapPromptTab({ ...inside, inert: true }), false)
  assert.equal(shouldTrapPromptTab({ ...inside, topmost: false }), false)
  // A modal dialog above the prompt keeps its Tab, even from the body
  assert.equal(shouldTrapPromptTab({ ...inside, activeInside: false, activeIsBody: true, modalAbove: true }), false)
})
