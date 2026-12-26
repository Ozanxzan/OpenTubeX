import assert from 'node:assert/strict'
import test from 'node:test'
import { YTNodes } from 'youtubei.js'
import { createPopularityPath, getVideoPopularity, isMostReplayed, normalizeVideoPopularityResponse } from '../../src/renderer/helpers/player/videoPopularity.js'

const rawMarkers = [0.2, 1, 0.4].map((intensity, i) => ({
  startMillis: String(i * 1000), durationMillis: '1000', intensityScoreNormalized: intensity
}))

test('popularity reads current YouTube entities and player overlay heatmaps', () => {
  const entity = new YTNodes.MacroMarkersListEntity({
    key: 'heatmap',
    externalVideoId: 'test',
    markersList: { markerType: 'MARKER_TYPE_HEATMAP', markers: rawMarkers }
  })
  const rawPlayerBar = {
    markersMap: [{
      key: 'HEATSEEKER',
      value: {
        heatmap: {
          heatmapRenderer: {
            heatMarkers: rawMarkers.map(marker => ({
              heatMarkerRenderer: {
                timeRangeStartMillis: Number(marker.startMillis),
                markerDurationMillis: Number(marker.durationMillis),
                heatMarkerIntensityScoreNormalized: marker.intensityScoreNormalized
              }
            }))
          }
        }
      }
    }]
  }
  normalizeVideoPopularityResponse({
    playerOverlays: {
      playerOverlayRenderer: {
        decoratedPlayerBarRenderer: { decoratedPlayerBarRenderer: { playerBar: { multiMarkersPlayerBarRenderer: rawPlayerBar } } }
      }
    }
  })
  const playerBar = new YTNodes.MultiMarkersPlayerBar(rawPlayerBar)
  const expected = rawMarkers.map((marker, i) => ({ startSeconds: i, endSeconds: i + 1, intensity: marker.intensityScoreNormalized }))
  assert.deepEqual(getVideoPopularity({ heat_map: entity.toHeatmap() }), expected)
  assert.deepEqual(getVideoPopularity({ player_overlays: { decorated_player_bar: { player_bar: playerBar } } }), expected)
  assert.deepEqual(getVideoPopularity({}), [])
})

test('invalid optional samples are discarded and intensities are clamped', () => {
  const marker = (start, duration, intensity) => ({
    time_range_start_millis: start, marker_duration_millis: duration, heat_marker_intensity_score_normalized: intensity
  })
  const result = getVideoPopularity({
    heat_map: {
      heat_markers: [
        marker(1000, 1000, 2), marker(0, 1000, -1), marker(NaN, 1000, 1),
        marker(-1000, 1000, 1), marker(0, 0, 1), marker(0, Infinity, 1), marker(0, 1000, NaN)
      ]
    }
  })
  assert.deepEqual(result, [
    { startSeconds: 0, endSeconds: 1, intensity: 0 },
    { startSeconds: 1, endSeconds: 2, intensity: 1 }
  ])
})

test('an oversized heatmap is capped before it reaches the seek bar', () => {
  // A real heatmap carries about a hundred samples. Past that, the samples
  // only grow the SVG path and the most-replayed scan without bound; enough
  // of them fit under the response cap to overflow a spread call.
  const markers = Array.from({ length: 5000 }, (_, i) => ({
    time_range_start_millis: i * 1000,
    marker_duration_millis: 1000,
    heat_marker_intensity_score_normalized: i === 999 ? 1 : 0.5
  }))
  const result = getVideoPopularity({ heat_map: { heat_markers: markers } })
  assert.equal(result.length, 1000)
  assert.equal(result.at(-1).startSeconds, 999)
  assert.equal(isMostReplayed(result, 999.5), true)
  assert.ok(createPopularityPath(result, { start: 0, end: 1000 }).length < 50_000)

  // The overlay shape is cut before youtubei.js parses it whole
  const heatMarkers = markers.map(marker => ({
    heatMarkerRenderer: {
      timeRangeStartMillis: marker.time_range_start_millis,
      markerDurationMillis: 1000,
      heatMarkerIntensityScoreNormalized: 0.5
    }
  }))
  normalizeVideoPopularityResponse({
    playerOverlays: {
      playerOverlayRenderer: {
        decoratedPlayerBarRenderer: {
          decoratedPlayerBarRenderer: {
            playerBar: {
              multiMarkersPlayerBarRenderer: {
                markersMap: [{ key: 'HEATSEEKER', value: { heatmap: { heatmapRenderer: { heatMarkers } } } }]
              }
            }
          }
        }
      }
    }
  })
  assert.equal(heatMarkers.length, 1000)
  assert.equal(heatMarkers[0].heatMarkerRenderer.startMillis, 0)
})

test('the most-replayed scan does not spread its markers into one call', () => {
  const markers = Array.from({ length: 200_000 }, (_, i) => ({
    startSeconds: i, endSeconds: i + 1, intensity: i === 199_999 ? 1 : 0.5
  }))
  assert.equal(isMostReplayed(markers, 199_999.5), true)
  assert.equal(isMostReplayed(markers, 0.5), false)
})

test('malformed heatmap entries do not break watch loading', () => {
  const heatMarkers = [null, 42, { heatMarkerRenderer: null }]
  normalizeVideoPopularityResponse({
    playerOverlays: {
      playerOverlayRenderer: {
        decoratedPlayerBarRenderer: {
          decoratedPlayerBarRenderer: {
            playerBar: {
              multiMarkersPlayerBarRenderer: {
                markersMap: [{ key: 'HEATSEEKER', value: { heatmap: { heatmapRenderer: { heatMarkers } } } }]
              }
            }
          }
        }
      }
    }
  })
})
