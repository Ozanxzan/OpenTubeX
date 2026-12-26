// @ts-check

const CROP_CANVAS_SIZE = 320
const CROP_ARROW_STEP = 4
const CROP_ARROW_LARGE_STEP = 32

/**
 * How far an arrow key moves the image in the crop canvas, in canvas pixels.
 * The image moves the way the key points, as it does when dragged. Shift
 * moves it further; Ctrl, Alt and Meta combinations keep their shortcuts.
 * @param {{ key: string, shiftKey?: boolean, ctrlKey?: boolean, altKey?: boolean, metaKey?: boolean }} event
 * @param {'x' | 'y'} [axis] the axis of the slider the key reached; a slider
 *   reports one value, so the crop has one per axis and each takes only its
 *   own arrows. Without an axis, as in gamepad panning, every arrow moves.
 * @returns {{ x: number, y: number } | null} null when the key is not a plain arrow key for the axis
 */
export function cropArrowDelta({ key, shiftKey, ctrlKey, altKey, metaKey }, axis) {
  if (ctrlKey || altKey || metaKey) return null
  if (axis === 'x' && (key === 'ArrowUp' || key === 'ArrowDown')) return null
  if (axis === 'y' && (key === 'ArrowLeft' || key === 'ArrowRight')) return null

  const step = shiftKey ? CROP_ARROW_LARGE_STEP : CROP_ARROW_STEP
  switch (key) {
    case 'ArrowLeft': return { x: -step, y: 0 }
    case 'ArrowRight': return { x: step, y: 0 }
    case 'ArrowUp': return { x: 0, y: -step }
    case 'ArrowDown': return { x: 0, y: step }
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
