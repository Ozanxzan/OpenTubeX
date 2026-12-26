import { ref } from 'vue'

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
