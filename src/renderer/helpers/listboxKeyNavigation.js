// @ts-check

/**
 * The row a listbox key moves focus to, wrapping at both ends like the
 * dropdown options in FtIconButton. Modified keys keep their browser
 * meaning (Alt+arrows navigate history, Ctrl+Home/End scroll the page),
 * so they and every other key return -1 for "not handled".
 * @param {{ key: string, altKey?: boolean, ctrlKey?: boolean, metaKey?: boolean }} event
 * @param {number} currentIndex index of the focused option, or -1 when none is
 * @param {number} rowCount options currently rendered
 * @returns {number} index to focus, or -1 when the key is not handled
 */
export function nextListboxOptionIndex(event, currentIndex, rowCount) {
  if (rowCount <= 0 || event.altKey || event.ctrlKey || event.metaKey) return -1
  switch (event.key) {
    case 'Home':
      return 0
    case 'End':
      return rowCount - 1
    case 'ArrowDown':
      return currentIndex === -1 ? 0 : (currentIndex + 1) % rowCount
    case 'ArrowUp':
      return currentIndex === -1 ? rowCount - 1 : (currentIndex - 1 + rowCount) % rowCount
    default:
      return -1
  }
}
