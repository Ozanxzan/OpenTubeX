// @ts-check

/**
 * The concurrent downloads a saved value names, clamped to the range the
 * download queue runs. The settings picker shows it this way, so a synced
 * 7 or 99 does not leave the picker empty while the queue runs another
 * count, and a broken value runs the default.
 * @param {unknown} value
 * @returns {number}
 */
export function normalizeDownloadConcurrency(value) {
  const parsed = Number.parseInt(/** @type {string} */ (value), 10)
  return Number.isInteger(parsed) ? Math.min(Math.max(parsed, 1), 10) : 2
}

/**
 * The bandwidth limit in KB/s a saved value names, clamped the same way:
 * 0 is unlimited, and a broken value is unlimited rather than a limit the
 * field does not show.
 * @param {unknown} value
 * @returns {number}
 */
export function normalizeDownloadBandwidth(value) {
  const parsed = Number.parseInt(/** @type {string} */ (value), 10)
  return Number.isInteger(parsed) ? Math.min(Math.max(parsed, 0), 10_000_000) : 0
}
