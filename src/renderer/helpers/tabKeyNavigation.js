/**
 * The tab index a horizontal tablist key moves to, wrapping at both ends.
 * Arrow keys follow the visual direction, so they reverse in RTL layouts.
 * @param {string} key
 * @param {number} index index of the focused tab, -1 when it is not in the list
 * @param {number} length number of tabs
 * @param {boolean} [rtl]
 * @returns {number | null} null when the key does not move between tabs
 */
export function getTabIndexForKey(key, index, length, rtl = false) {
  if (length <= 0) return null
  if (key === 'Home') return 0
  if (key === 'End') return length - 1
  if (key !== 'ArrowLeft' && key !== 'ArrowRight') return null

  const back = (key === 'ArrowLeft') !== rtl
  if (index < 0) return back ? length - 1 : 0
  return (index + (back ? -1 : 1) + length) % length
}
