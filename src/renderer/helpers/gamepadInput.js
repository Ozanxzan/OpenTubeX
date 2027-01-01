import { ref } from 'vue'

import store from '../store/index'

// Shared with hints without loading gamepad navigation before it is needed.
export const gamepadInputLast = ref(false)

/**
 * Whether a TV remote's D-pad navigation is running, set by
 * gamepadNavigation.js. Kept here so controls that contain their keys
 * do not load that module before it is needed.
 */
export const remoteNavigation = { active: false }

const ARROW_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

/**
 * For controls that keep their keys from the page's shortcuts. A TV remote's
 * D-pad still has to move the focus out of them.
 * @param {KeyboardEvent} event
 */
export function stopKeyExceptRemoteNavigation(event) {
  if (!remoteNavigation.active || !ARROW_KEYS.has(event.key)) {
    event.stopPropagation()
  }
}

/**
 * For controls that keep plain Enter/Space from the page's shortcuts, such
 * as the player's Space, while the native button still activates. A
 * Ctrl/Alt/Meta press is a shortcut, so it keeps propagating; preventing
 * its default stops the native click that modified Space would otherwise
 * fire on the button (or summary or toggle input) under the target.
 * @param {KeyboardEvent} event
 */
export function stopPlainActivationKey(event) {
  if (!event.ctrlKey && !event.altKey && !event.metaKey) {
    event.stopPropagation()
  } else if (event.target?.closest?.(
    'button, summary, select, input[type="button"], input[type="checkbox"], input[type="radio"], input[type="reset"], input[type="submit"]'
  )) {
    event.preventDefault()
  }
}

/**
 * Whether the arrow keys come from a TV remote or gamepad, which have no Tab
 * key to leave a group with that the arrow keys move in.
 */
export function movesWithoutTab() {
  return store.getters.getTelevision || gamepadInputLast.value
}
