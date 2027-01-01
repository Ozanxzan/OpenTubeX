// @ts-check
/**
 * Mutations arriving within this window share one snapshot write, instead of
 * rewriting the whole queue for each. A read, hiding or closing the page,
 * and quitting all flush the pending write first, so nothing is lost.
 */
export const WATCH_QUEUE_WRITE_DELAY_MS = 250

export const PERSISTED_MUTATIONS = new Set([
  'addVideoToWatchQueue',
  'addVideosToWatchQueue',
  'removeVideoFromWatchQueue',
  'moveVideoInWatchQueue',
  'clearWatchQueue',
  'removeYtDlpDownload'
])

// A queued item keeps its identity across tabs, including while its write is
// pending. Random IDs avoid collisions between independently running stores.
function createQueueItemId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function createWatchQueueState() {
  return {
    items: []
  }
}

/**
 * The usable form of a stored queue snapshot. A corrupt one must not make
 * every later mutation throw, or its revision turn into NaN, which would
 * leave the queue unusable until the stored data is deleted by hand. Valid
 * items keep their identity; one without a usable, distinct ID gets a new
 * one instead of being dropped with its video.
 * @param {unknown} value
 * @returns {{ revision: number, items: object[] }}
 */
export function normalizeWatchQueueSnapshot(value) {
  const snapshot = /** @type {Record<string, any>} */ (
    value !== null && typeof value === 'object' ? value : {}
  )
  const seenIds = new Set()
  const items = (Array.isArray(snapshot.items) ? snapshot.items : [])
    .filter(item => typeof item?.videoId === 'string' && item.videoId.length > 0)
    .map(item => {
      if (typeof item.queueItemId === 'string' && item.queueItemId !== '' && !seenIds.has(item.queueItemId)) {
        seenIds.add(item.queueItemId)
        return item
      }
      const queueItemId = createQueueItemId()
      seenIds.add(queueItemId)
      return { ...item, queueItemId }
    })
  // Past the safe integers a revision no longer increments, so other tabs
  // would ignore every later broadcast as already seen.
  const revision = Number.isFinite(snapshot.revision) && snapshot.revision >= 0 &&
    snapshot.revision < Number.MAX_SAFE_INTEGER
    ? Math.floor(snapshot.revision)
    : 0
  return { revision, items }
}

export const watchQueueGetters = {
  getWatchQueue: state => state.items,
  getWatchQueueLength: state => state.items.length,
  getNextQueuedVideo: state => state.items[0] ?? null
}

export const watchQueueMutations = {
  setWatchQueue(state, items) {
    state.items = items
  },

  restoreWatchQueue(state, items) {
    state.items = (Array.isArray(items) ? items : [])
      .filter(item => typeof item?.videoId === 'string' && item.videoId.length > 0)
      .map(item => ({ ...item, queueItemId: createQueueItemId() }))
  },

  addVideoToWatchQueue(state, { video, playNext = false, queueItemId = createQueueItemId() }) {
    if (state.items.some(item => item.queueItemId === queueItemId)) return
    const item = {
      ...video,
      queueItemId
    }

    if (playNext) {
      state.items.unshift(item)
    } else {
      state.items.push(item)
    }
  },

  // Adds many videos as one persisted operation, e.g. a whole playlist, in
  // place of the items in `replacedItemIds`.
  addVideosToWatchQueue(state, { videos, playNext = false, replacedItemIds = [], queueItemIds = videos.map(() => createQueueItemId()) }) {
    if (replacedItemIds.length > 0) {
      const replaced = new Set(replacedItemIds)
      state.items = state.items.filter(item => !replaced.has(item.queueItemId))
    }
    const existingIds = new Set(state.items.map(item => item.queueItemId))
    const items = videos
      .map((video, index) => ({ ...video, queueItemId: queueItemIds[index] }))
      .filter(item => !existingIds.has(item.queueItemId))
    if (playNext) state.items.unshift(...items)
    else state.items.push(...items)
  },

  removeVideoFromWatchQueue(state, queueItemId) {
    const index = state.items.findIndex(item => item.queueItemId === queueItemId)
    if (index !== -1) {
      state.items.splice(index, 1)
    }
  },

  moveVideoInWatchQueue(state, { queueItemId, targetQueueItemId, after = false }) {
    const index = state.items.findIndex(item => item.queueItemId === queueItemId)
    if (index === -1 || queueItemId === targetQueueItemId || !state.items.some(item => item.queueItemId === targetQueueItemId)) {
      return
    }

    const [item] = state.items.splice(index, 1)
    const targetIndex = state.items.findIndex(item => item.queueItemId === targetQueueItemId) + (after ? 1 : 0)
    state.items.splice(targetIndex, 0, item)
  },

  clearWatchQueue(state) {
    state.items.splice(0)
  },

  // Vuex broadcasts this mutation to both downloads and the watch queue, so
  // clearing history or deleting files also discards their queued copies.
  removeYtDlpDownload(state, id) {
    for (let index = state.items.length - 1; index >= 0; index--) {
      if (state.items[index].route?.query?.downloadId === String(id)) {
        state.items.splice(index, 1)
      }
    }
  }
}
