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

// A picked raster icon is decoded whole, yet it is only cropped in a 320px
// canvas and stored as a 256px icon. Camera photos legitimately run far
// larger than the SVG cap above or a downloaded avatar, so the file cap is
// looser, and a decoded image past the dimension caps is scaled down
// instead of rejected: a 50-108 megapixel photo still loads, but the crop
// editor never retains more than about 67 MB of pixels for it.
export const MAX_ICON_RASTER_FILE_SIZE = 32 * 1024 * 1024
export const MAX_ICON_RASTER_DIMENSION = 8192
export const MAX_ICON_RASTER_PIXELS = 4096 * 4096

/**
 * The bitmap of a picked raster icon, rejected before it is decoded when
 * the file is oversized, and scaled down to the dimension caps above when
 * the decoded image exceeds them. The original bitmap is closed either
 * way once it has been scaled or found unusable.
 * @param {File} file
 * @param {(file: File) => Promise<ImageBitmap>} [decode]
 * @param {() => HTMLCanvasElement} [createCanvas]
 * @returns {Promise<ImageBitmap | HTMLCanvasElement>}
 */
export async function loadIconRasterBitmap(
  file,
  decode = picked => createImageBitmap(picked),
  createCanvas = () => document.createElement('canvas')
) {
  if (file.size > MAX_ICON_RASTER_FILE_SIZE) throw new Error('Image file is too large')

  const bitmap = await decode(file)
  const { width, height } = bitmap
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    bitmap.close?.()
    throw new Error('Image has no dimensions')
  }

  const scale = Math.min(
    1,
    MAX_ICON_RASTER_DIMENSION / Math.max(width, height),
    Math.sqrt(MAX_ICON_RASTER_PIXELS / (width * height))
  )
  if (scale === 1) return bitmap

  try {
    const canvas = createCanvas()
    // Round, not floor: flooring a thin strip just past the dimension cap
    // (8193x5) would drop a whole pixel of its 5px side and squash it.
    canvas.width = Math.min(MAX_ICON_RASTER_DIMENSION, Math.max(1, Math.round(width * scale)))
    canvas.height = Math.min(MAX_ICON_RASTER_DIMENSION, Math.max(1, Math.round(height * scale)))
    // Rounding both sides up can pass the pixel cap by a hair
    while (canvas.width * canvas.height > MAX_ICON_RASTER_PIXELS) {
      if (canvas.width >= canvas.height) canvas.width--
      else canvas.height--
    }
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Image could not be scaled down')
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    bitmap.close?.()
  }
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
