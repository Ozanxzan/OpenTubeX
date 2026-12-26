// @ts-check

/**
 * How notifications reach the user: `both` shows them in the app while it is
 * in use and as system notifications otherwise, `inApp` only in the app,
 * `system` only as system notifications, and `off` not at all.
 * @typedef {'both' | 'inApp' | 'system' | 'off'} NotificationMode
 */

/** @type {readonly NotificationMode[]} */
export const NOTIFICATION_MODES = ['both', 'inApp', 'system', 'off']

/**
 * The mode a saved value names, whatever its case, or `both` when it names
 * none. The settings picker shows it the same way, so an imported `OFF`
 * must not keep delivering in the main process.
 * @param {unknown} mode
 * @returns {NotificationMode}
 */
export function normalizeNotificationMode(mode) {
  const name = typeof mode === 'string' ? mode.trim().toLowerCase() : ''
  return NOTIFICATION_MODES.find(candidate => candidate.toLowerCase() === name) ?? 'both'
}

/**
 * Whether the bell keeps notifications, and the app shows them while it is in use.
 * @param {unknown} mode
 */
export function showsInAppNotifications(mode) {
  const normalized = normalizeNotificationMode(mode)
  return normalized === 'both' || normalized === 'inApp'
}

/**
 * Whether notifications can appear as system notifications.
 * @param {unknown} mode
 */
export function showsSystemNotifications(mode) {
  const normalized = normalizeNotificationMode(mode)
  return normalized === 'both' || normalized === 'system'
}
