// @ts-check

/**
 * Menu buttons bind `aria-expanded` to their own popover, which the shared
 * context menu replaces, so report the menu's state on the button that
 * opened it while it is open, as the mobile sheet already does. Buttons
 * without menu semantics are left alone.
 * @param {HTMLElement | null} reported the trigger last reported expanded
 * @param {HTMLElement | null} [trigger] the trigger to report expanded now,
 *   or null when the menu closes
 * @returns {HTMLElement | null} the trigger now reported expanded
 */
export function reportMenuTriggerExpanded(reported, trigger = null) {
  if (reported && reported !== trigger) {
    reported.setAttribute('aria-expanded', 'false')
  }
  if (trigger?.matches('[aria-expanded], [aria-haspopup]')) {
    trigger.setAttribute('aria-expanded', 'true')
    return trigger
  }
  return null
}
