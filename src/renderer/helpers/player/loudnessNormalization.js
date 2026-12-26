import { getDashAudioFormatId, getSabrFormatId } from './formatIds.js'

/**
 * YouTube reports how many decibels a video is louder than its playback
 * target. Like YouTube's player, this only turns loud videos down, because
 * raising quiet ones would clip without a limiter.
 *
 * @param {number | null | undefined} loudnessDb
 * @returns {number}
 */
export function getLoudnessNormalizationGain(loudnessDb) {
  return Number.isFinite(loudnessDb) && loudnessDb > 0 ? 10 ** (-loudnessDb / 20) : 1
}

/**
 * Dubbed and Stable Volume tracks have their own loudness, which YouTube's
 * player uses instead of the video's when `enablePerFormatLoudness` is set.
 * The keys are the IDs Shaka reports as `originalAudioId` for the DASH and
 * SABR manifests, plus the DASH ID without its itag for each audio track,
 * which is empty for the only track of a video without labeled tracks.
 *
 * @param {import('youtubei.js').Misc.Format[]} formats
 * @param {boolean | undefined} enablePerFormatLoudness
 * @returns {Record<string, number>}
 */
export function getAudioFormatLoudness(formats, enablePerFormatLoudness) {
  /** @type {Record<string, number>} */
  const loudness = {}
  if (!enablePerFormatLoudness) return loudness

  for (const format of formats) {
    if (!format.has_audio || !Number.isFinite(format.loudness_db)) continue

    const dashId = getDashAudioFormatId(format)
    setLoudness(loudness, dashId, format.loudness_db)
    setLoudness(loudness, getSabrFormatId({ itag: format.itag, lastModified: format.last_modified_ms, xtags: format.xtags }), format.loudness_db)
    const trackId = getAudioTrackId(dashId)
    if (!Object.hasOwn(loudness, trackId)) setLoudness(loudness, trackId, format.loudness_db)
  }

  return loudness
}

/**
 * yt-dlp can list itags of a track that the Local API response left out, so
 * those use the loudness of the track's other formats.
 *
 * @param {Record<string, number>} audioFormatLoudness from {@link getAudioFormatLoudness}
 * @param {string} audioId Shaka's `originalAudioId`
 * @returns {number | undefined}
 */
export function getActiveAudioLoudnessDb(audioFormatLoudness, audioId) {
  // Track IDs come from the response, so `__proto__` and the like must not
  // read inherited properties instead of falling back to the video's loudness.
  if (Object.hasOwn(audioFormatLoudness, audioId)) return audioFormatLoudness[audioId]
  const trackId = getAudioTrackId(audioId)
  return Object.hasOwn(audioFormatLoudness, trackId) ? audioFormatLoudness[trackId] : undefined
}

/**
 * @param {Record<string, number>} loudness
 * @param {string} id
 * @param {number} value
 */
function setLoudness(loudness, id, value) {
  // Assigning `__proto__` would set the prototype and lose the value.
  if (id === '__proto__') {
    Object.defineProperty(loudness, id, { value, enumerable: true, writable: true, configurable: true })
  } else {
    loudness[id] = value
  }
}

/**
 * @param {string} dashId
 */
function getAudioTrackId(dashId) {
  return dashId.replace(/^\d+-?/, '')
}
