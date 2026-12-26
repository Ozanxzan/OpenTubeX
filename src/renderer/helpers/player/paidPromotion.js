const DEFAULT_PAID_PROMOTION_DURATION_MS = 10000

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Reads YouTube's paid-content disclosure from a raw player response.
 * The response is external data, so malformed overlay entries are skipped
 * rather than failing the video load over a disclosure badge.
 *
 * @param {object} playerResponse
 * @returns {number | null} the overlay duration, or null when there is no disclosure
 */
export function getPaidPromotionDurationMs(playerResponse) {
  const legacyOverlay = playerResponse?.paidContentOverlay?.paidContentOverlayRenderer
  // Stop at the first disclosure found: later layers are never read, so a
  // huge or malformed tail cannot slow or break the load.
  let overlay = isRecord(legacyOverlay) ? legacyOverlay : null
  const layers = overlay === null ? playerResponse?.playerOverlayLayerRenderers : null
  if (Array.isArray(layers)) {
    for (const layer of layers) {
      const features = layer?.playerOverlayLayerRenderer?.featurePlayerOverlayRenderers
      if (!Array.isArray(features)) continue
      for (const feature of features) {
        const options = feature?.featurePlayerOverlayRenderer?.content?.elementRenderer
          ?.compatibilityOptions?.paidContentOverlayElementRendererOptions
        if (isRecord(options)) {
          overlay = options
          break
        }
      }
      if (overlay !== null) break
    }
  }
  if (!overlay) {
    return null
  }

  // YouTube sends a plain decimal string; other Number() forms such as
  // "0x10" are malformed, not a 16 ms disclosure.
  const durationMs = typeof overlay.durationMs === 'number'
    ? overlay.durationMs
    : typeof overlay.durationMs === 'string' && /^\d+(\.\d+)?$/.test(overlay.durationMs.trim())
      ? Number(overlay.durationMs)
      : NaN
  // A longer delay overflows setTimeout's signed 32-bit range and fires at once.
  return Number.isFinite(durationMs) && durationMs > 0
    ? Math.min(durationMs, 2_147_483_647)
    : DEFAULT_PAID_PROMOTION_DURATION_MS
}
