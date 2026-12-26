// @ts-check

/** Spacing factor of each UI Density option, applied as `--ui-density`. */
export const UI_DENSITY_SCALES = Object.freeze({ compact: 0.5, default: 1, comfortable: 1.5 })

/**
 * @param {string} density
 * @returns {number}
 */
export function getUiDensityScale(density) {
  // A saved `__proto__` or `constructor` would otherwise name an inherited
  // property instead of a spacing factor.
  const name = typeof density === 'string' ? density.trim().toLowerCase() : ''
  return Object.hasOwn(UI_DENSITY_SCALES, name) ? UI_DENSITY_SCALES[name] : 1
}
