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

/**
 * Whether Tab is kept inside a prompt, which is modal, instead of moving to
 * the page behind it. Only the topmost prompt traps, and only while the
 * focus is in it, lost to the body, or on a toast above it: a layer above
 * the prompt, such as a select list or a sheet, keeps its own Tab.
 * @param {object} state
 * @param {boolean} state.inert the prompt is covered and cannot be used
 * @param {boolean} state.topmost no other prompt is above this one
 * @param {boolean} state.activeInside the focus is in the prompt
 * @param {boolean} state.activeIsBody the focus was lost to the body
 * @param {boolean} state.activeInToast the focus is on a toast above the prompt
 * @param {boolean} state.modalAbove a modal dialog is above the prompt
 * @returns {boolean}
 */
export function shouldTrapPromptTab({ inert, topmost, activeInside, activeIsBody, activeInToast, modalAbove }) {
  return !inert && topmost && !modalAbove && (activeInside || activeIsBody || activeInToast)
}
