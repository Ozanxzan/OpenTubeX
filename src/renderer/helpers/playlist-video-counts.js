import { toRaw } from 'vue'

/**
 * How many playlists each video id appears in, kept up to date by the playlist
 * mutations. Every list item asks whether its video is saved, and `has()` on a
 * reactive map only subscribes to the one video id that was looked up.
 *
 * @typedef {Map<string, number>} PlaylistVideoCounts
 */

/**
 * A corrupt playlist record (from a backup, sync, or import) must not crash
 * the counts or mark a blank ID as saved.
 * @param {unknown} videoId
 * @returns {videoId is string}
 */
function isCountableVideoId(videoId) {
  return typeof videoId === 'string' && videoId.trim() !== ''
}

/**
 * @param {PlaylistVideoCounts} counts
 * @param {{ videoId?: string }[] | null | undefined} videos
 */
export function incrementPlaylistVideoCounts(counts, videos) {
  const rawVideos = toRaw(videos)
  if (!Array.isArray(rawVideos)) {
    return
  }

  for (let i = 0; i < rawVideos.length; i++) {
    const videoId = rawVideos[i]?.videoId
    if (!isCountableVideoId(videoId)) {
      continue
    }

    counts.set(videoId, (counts.get(videoId) ?? 0) + 1)
  }
}

/**
 * @param {PlaylistVideoCounts} counts
 * @param {{ videoId?: string }[] | null | undefined} videos
 */
export function decrementPlaylistVideoCounts(counts, videos) {
  const rawVideos = toRaw(videos)
  if (!Array.isArray(rawVideos)) {
    return
  }

  for (let i = 0; i < rawVideos.length; i++) {
    const videoId = rawVideos[i]?.videoId
    if (!isCountableVideoId(videoId)) {
      continue
    }
    const count = counts.get(videoId)

    if (count === undefined) {
      continue
    }

    if (count > 1) {
      counts.set(videoId, count - 1)
    } else {
      counts.delete(videoId)
    }
  }
}

/**
 * Rebuilds the counts in place, so the map identity that consumers already
 * track survives a bulk replacement of the playlists.
 *
 * @param {PlaylistVideoCounts} counts
 * @param {{ videos?: { videoId?: string }[] }[] | null | undefined} playlists
 */
export function resetPlaylistVideoCounts(counts, playlists) {
  counts.clear()

  const rawPlaylists = toRaw(playlists)
  if (!Array.isArray(rawPlaylists)) {
    return
  }

  for (let i = 0; i < rawPlaylists.length; i++) {
    incrementPlaylistVideoCounts(counts, rawPlaylists[i]?.videos)
  }
}

/**
 * The saved videos that a "Hide saved videos" scope leaves out, or null when
 * it leaves out none. Favorites and Watch Later replace their video lists, so
 * reading a list tracks it without a proxy per video, and its length notices
 * edits in place.
 *
 * @param {object} getters the store getters
 * @param {string} scope `off`, `favoritesAndWatchLater`, or `allPlaylists`
 * @returns {{ has: (videoId: string) => boolean } | null}
 */
export function getSavedVideoIds(getters, scope) {
  if (scope === 'allPlaylists') return getters.getPlaylistVideoCounts
  if (scope !== 'favoritesAndWatchLater') return null
  const ids = new Set()
  for (const playlistId of ['favorites', 'watchLater']) {
    const videos = getters.getPlaylist(playlistId)?.videos
    if (!Array.isArray(videos) || videos.length === 0) continue
    for (const video of toRaw(videos)) {
      if (isCountableVideoId(video?.videoId)) ids.add(video.videoId)
    }
  }
  return ids
}
