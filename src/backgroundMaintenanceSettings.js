// @ts-check

/**
 * The removed-video and scheduled-backup choices, shared by the settings
 * pickers and the main process that acts on them. Imported or synced values
 * aren't checked against the pickers, so both sides normalize the same way:
 * a value no picker offers acts and shows as the default instead of, say,
 * deleting removed videos after a day or never backing up at all. A number
 * above the default rounds up to the next choice instead, so normalizing
 * never deletes, checks, or backs up sooner than the saved value asked;
 * past the largest retention choice that is keeping removed videos forever.
 * @param {unknown} value
 * @param {number[]} choices in ascending order
 * @param {number} fallback
 * @param {number} [beyondLargest] choice for a number past the largest one
 * @returns {number}
 */
function maintenanceChoice(value, choices, fallback, beyondLargest = choices.at(-1) ?? fallback) {
  const number = typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')
    ? Number(value)
    : NaN
  if (choices.includes(number)) return number
  return number > fallback
    ? choices.find(choice => choice >= number) ?? beyondLargest
    : fallback
}

/**
 * @param {unknown} value
 * @returns {number} days removed videos are kept, 0 keeps them forever
 */
export function normalizeRemovedVideoRetentionDays(value) {
  return maintenanceChoice(value, [0, 30, 90, 365], 90, 0)
}

/**
 * @param {unknown} value
 * @returns {number} hours between removed-video checks, 0 turns them off
 */
export function normalizeRemovedVideoCheckIntervalHours(value) {
  return maintenanceChoice(value, [0, 6, 12, 24, 72, 168], 24)
}

/**
 * @param {unknown} value
 * @returns {number} days between scheduled backups
 */
export function normalizeScheduledBackupInterval(value) {
  return maintenanceChoice(value, [1, 7, 30], 7)
}

/**
 * A count outside the picker's choices stays while the main process accepts
 * it, so normalizing never deletes more backups than the saved count kept.
 * @param {unknown} value
 * @returns {number} scheduled backups to keep
 */
export function normalizeScheduledBackupKeepCount(value) {
  const number = typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')
    ? Number(value)
    : NaN
  if (number > 5) return Math.min(100, Math.ceil(number))
  return Number.isInteger(number) && number >= 1 ? number : 5
}
