/**
 * Which row takes the focus after the focused row is removed: the row that
 * slid into its place, or the last row when the removed one was last.
 *
 * @param {number} removedIndex
 * @param {number} remainingCount
 * @returns {number} the row index to focus, or -1 when no rows remain
 */
export function removalFocusIndex(removedIndex, remainingCount) {
  if (remainingCount <= 0) return -1
  return Math.min(Math.max(removedIndex, 0), remainingCount - 1)
}

/**
 * Focuses the first candidate that can take it. A control that just became
 * disabled (native `disabled`, or `aria-disabled` on the icon buttons)
 * cannot, so it is skipped instead of leaving the focus on the body.
 *
 * @param {Array<HTMLElement | null | undefined>} elements
 * @returns {boolean} whether a candidate took the focus
 */
/**
 * Whether the focus was lost to the body, as happens when the focused
 * control is removed or disabled. Restoring it then is safe; when the user
 * already moved the focus elsewhere while a save was in flight, restoring
 * would steal it back.
 *
 * @param {Element | null} activeElement
 * @param {Element | null} body
 * @returns {boolean}
 */
export function focusWasLost(activeElement, body) {
  return activeElement == null || activeElement === body
}

export function focusFirstAvailable(elements) {
  const target = elements.find(element => element != null &&
    !element.disabled && element.getAttribute('aria-disabled') !== 'true')
  target?.focus()
  return target != null
}
