// @ts-check

/**
 * The row a listbox key moves focus to, wrapping at both ends like the
 * dropdown options in FtIconButton. Modified keys keep their browser
 * meaning (Alt+arrows navigate history, Ctrl+Home/End scroll the page),
 * so they and every other key return -1 for "not handled". The arrows
 * across the list's direction are left to spatial navigation, so a
 * remote or gamepad can still move the focus out of the list.
 * @param {{ key: string, altKey?: boolean, ctrlKey?: boolean, metaKey?: boolean }} event
 * @param {number} currentIndex index of the focused option, or -1 when none is
 * @param {number} rowCount options currently rendered
 * @param {{ horizontal?: boolean, rtl?: boolean }} [options] a horizontal
 *   list moves with left/right instead of up/down, reversed in a
 *   right-to-left row
 * @returns {number} index to focus, or -1 when the key is not handled
 */
export function nextListboxOptionIndex(event, currentIndex, rowCount, { horizontal = false, rtl = false } = {}) {
  if (rowCount <= 0 || event.altKey || event.ctrlKey || event.metaKey) return -1
  const forwardKey = horizontal ? (rtl ? 'ArrowLeft' : 'ArrowRight') : 'ArrowDown'
  const backwardKey = horizontal ? (rtl ? 'ArrowRight' : 'ArrowLeft') : 'ArrowUp'
  switch (event.key) {
    case 'Home':
      return 0
    case 'End':
      return rowCount - 1
    case forwardKey:
      return currentIndex === -1 ? 0 : (currentIndex + 1) % rowCount
    case backwardKey:
      return currentIndex === -1 ? rowCount - 1 : (currentIndex - 1 + rowCount) % rowCount
    default:
      return -1
  }
}
