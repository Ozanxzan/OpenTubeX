// @ts-check

// An icon SVG is read whole into memory, copied to recolor it, and decoded,
// yet it is only rendered at up to 1024px and stored as a 256px icon, so a
// source past this size is rejected before it is read.
export const MAX_ICON_SVG_FILE_SIZE = 8 * 1024 * 1024

/**
 * The text of a picked icon SVG, rejected before it is read when oversized.
 * @param {File} file
 * @returns {Promise<string>}
 */
export async function readIconSvgText(file) {
  if (file.size > MAX_ICON_SVG_FILE_SIZE) throw new Error('SVG file is too large')
  return file.text()
}

const CROP_CANVAS_SIZE = 320
const CROP_ARROW_STEP = 4
const CROP_ARROW_LARGE_STEP = 32
const CROP_PAGE_STEP = 40

/**
 * How far a slider key moves the image in the crop canvas, in canvas pixels.
 * The image moves the way the key points, as it does when dragged. Shift
 * moves an arrow further; Ctrl, Alt and Meta combinations keep their
 * shortcuts. Home and End go to the slider's first and last value, PageUp
 * and PageDown move by more than an arrow, as in the APG slider pattern:
 * on X PageUp increases the value, on Y it moves the image up like
 * ArrowUp, so the page keys pair with that axis's arrows. Home and End
 * return a delta past the edge, which the caller's offset clamp turns
 * into the edge itself, whatever the image size and zoom.
 * @param {{ key: string, shiftKey?: boolean, ctrlKey?: boolean, altKey?: boolean, metaKey?: boolean }} event
 * @param {'x' | 'y'} [axis] the axis of the slider the key reached; a slider
 *   reports one value, so the crop has one per axis and each takes only its
 *   own arrows. Without an axis, as in gamepad panning, every arrow moves,
 *   but Home, End and the page keys still belong to one slider, so they
 *   need the axis of the slider that has focus.
 * @returns {{ x: number, y: number } | null} null when the key is not a plain slider key for the axis
 */
export function cropKeyDelta({ key, shiftKey, ctrlKey, altKey, metaKey }, axis) {
  if (ctrlKey || altKey || metaKey) return null
  if (axis === 'x' && (key === 'ArrowUp' || key === 'ArrowDown')) return null
  if (axis === 'y' && (key === 'ArrowLeft' || key === 'ArrowRight')) return null

  const step = shiftKey ? CROP_ARROW_LARGE_STEP : CROP_ARROW_STEP
  switch (key) {
    case 'ArrowLeft': return { x: -step, y: 0 }
    case 'ArrowRight': return { x: step, y: 0 }
    case 'ArrowUp': return { x: 0, y: -step }
    case 'ArrowDown': return { x: 0, y: step }
    case 'Home': return axis === 'x' ? { x: -Infinity, y: 0 } : axis === 'y' ? { x: 0, y: -Infinity } : null
    case 'End': return axis === 'x' ? { x: Infinity, y: 0 } : axis === 'y' ? { x: 0, y: Infinity } : null
    case 'PageUp': return axis === 'x' ? { x: CROP_PAGE_STEP, y: 0 } : axis === 'y' ? { x: 0, y: -CROP_PAGE_STEP } : null
    case 'PageDown': return axis === 'x' ? { x: -CROP_PAGE_STEP, y: 0 } : axis === 'y' ? { x: 0, y: CROP_PAGE_STEP } : null
    default: return null
  }
}

/**
 * Where the image sits in the crop canvas, as a percentage of how far it can
 * move in each direction: 0 against one edge, 50 centered, 100 against the
 * other. An axis the image exactly fills stays at 50.
 * @param {{ x: number, y: number }} offset image offset in canvas pixels
 * @param {{ width: number, height: number } | null} imageSize
 * @param {number} zoom
 * @returns {{ x: number, y: number }}
 */
export function cropPositionPercents(offset, imageSize, zoom) {
  if (!imageSize || imageSize.width <= 0 || imageSize.height <= 0) return { x: 50, y: 50 }

  const scale = Math.max(CROP_CANVAS_SIZE / imageSize.width, CROP_CANVAS_SIZE / imageSize.height) * zoom
  const percent = (/** @type {number} */ value, /** @type {number} */ size) => {
    const max = Math.max(0, (size * scale - CROP_CANVAS_SIZE) / 2)
    return max === 0 ? 50 : Math.min(100, Math.max(0, ((value + max) / (2 * max)) * 100))
  }
  return { x: percent(offset.x, imageSize.width), y: percent(offset.y, imageSize.height) }
}
