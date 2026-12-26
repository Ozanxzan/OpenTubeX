import assert from 'node:assert/strict'
import test from 'node:test'

import { getPaidPromotionDurationMs } from '../../src/renderer/helpers/player/paidPromotion.js'

test('reads the paid-promotion duration from YouTube player metadata', () => {
  const response = {
    videoDetails: { videoId: 'E6O3dOjQX3c' },
    playerOverlayLayerRenderers: [{
      playerOverlayLayerRenderer: {
        featurePlayerOverlayRenderers: [{
          featurePlayerOverlayRenderer: {
            content: {
              elementRenderer: {
                compatibilityOptions: {
                  paidContentOverlayElementRendererOptions: {
                    durationMs: '10000'
                  }
                }
              }
            }
          }
        }]
      }
    }]
  }

  assert.equal(getPaidPromotionDurationMs(response), 10000)
})

test('falls back to ten seconds when YouTube omits the duration', () => {
  assert.equal(getPaidPromotionDurationMs({
    paidContentOverlay: { paidContentOverlayRenderer: {} }
  }), 10000)
})

test('keeps an absurd duration inside the range setTimeout accepts', () => {
  assert.equal(getPaidPromotionDurationMs({
    paidContentOverlay: { paidContentOverlayRenderer: { durationMs: 1e15 } }
  }), 2_147_483_647)
})

test('does not mark videos without the paid-content overlay', () => {
  assert.equal(getPaidPromotionDurationMs({}), null)
})

test('skips malformed overlay entries instead of failing the video load', () => {
  const validLayer = {
    playerOverlayLayerRenderer: {
      featurePlayerOverlayRenderers: [null, {
        featurePlayerOverlayRenderer: {
          content: {
            elementRenderer: {
              compatibilityOptions: {
                paidContentOverlayElementRendererOptions: { durationMs: 5000 }
              }
            }
          }
        }
      }]
    }
  }

  assert.equal(getPaidPromotionDurationMs(null), null)
  assert.equal(getPaidPromotionDurationMs({ playerOverlayLayerRenderers: {} }), null)
  assert.equal(getPaidPromotionDurationMs({
    playerOverlayLayerRenderers: [null, { playerOverlayLayerRenderer: { featurePlayerOverlayRenderers: {} } }, validLayer]
  }), 5000)
  assert.equal(getPaidPromotionDurationMs({
    paidContentOverlay: { paidContentOverlayRenderer: 'x' },
    playerOverlayLayerRenderers: [validLayer]
  }), 5000)
  assert.equal(getPaidPromotionDurationMs({
    paidContentOverlay: { paidContentOverlayRenderer: true }
  }), null)
  assert.equal(getPaidPromotionDurationMs({
    paidContentOverlay: { paidContentOverlayRenderer: { durationMs: true } }
  }), 10000)
  // A hex string is malformed, not a 16 ms disclosure.
  assert.equal(getPaidPromotionDurationMs({
    paidContentOverlay: { paidContentOverlayRenderer: { durationMs: '0x10' } }
  }), 10000)
})

test('stops reading overlay layers at the first disclosure', () => {
  const unread = {
    get playerOverlayLayerRenderer() {
      throw new Error('must not be read')
    }
  }
  const validLayer = {
    playerOverlayLayerRenderer: {
      featurePlayerOverlayRenderers: [{
        featurePlayerOverlayRenderer: {
          content: {
            elementRenderer: {
              compatibilityOptions: {
                paidContentOverlayElementRendererOptions: { durationMs: 5000 }
              }
            }
          }
        }
      }]
    }
  }

  assert.equal(getPaidPromotionDurationMs({
    playerOverlayLayerRenderers: [validLayer, unread]
  }), 5000)
  assert.equal(getPaidPromotionDurationMs({
    paidContentOverlay: { paidContentOverlayRenderer: { durationMs: 7000 } },
    get playerOverlayLayerRenderers() {
      throw new Error('must not be read')
    }
  }), 7000)
})
