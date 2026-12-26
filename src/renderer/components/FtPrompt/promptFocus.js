// @ts-check

/**
 * The option a prompt focuses when it opens. Leading destructive options are
 * skipped, so a repeated or held Enter or Space from opening the prompt
 * cannot confirm the destructive action before the user reads it.
 * @param {number} optionCount
 * @param {number} destructiveOptionCount leading options that are destructive
 * @returns {number} index into the prompt's option buttons, or -1 when every
 * option is destructive and none of them may take the focus
 */
export function initialPromptFocusIndex(optionCount, destructiveOptionCount) {
  if (optionCount <= 0) return 0
  const index = Math.max(destructiveOptionCount, 0)
  return index < optionCount ? index : -1
}
