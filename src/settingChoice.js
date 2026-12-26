// @ts-check

/**
 * The choice a saved value names, whatever its case, or the fallback when it
 * names none the picker offers. The picker shows it this way, so a process
 * acting on the saved value reads it the same way: an imported `MANAGED`
 * must not show as the managed source while the system one runs.
 * @param {unknown} value
 * @param {string[]} choices
 * @param {string} fallback
 * @returns {string}
 */
export function normalizeSettingChoice(value, choices, fallback) {
  if (typeof value !== 'string') return fallback
  const normalized = value.trim().toLowerCase()
  return choices.find(choice => choice.toLowerCase() === normalized) ?? fallback
}
