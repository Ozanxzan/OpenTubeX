// @ts-check
import { createWatchQueueState, watchQueueMutations, PERSISTED_MUTATIONS, WATCH_QUEUE_WRITE_DELAY_MS } from '../watchQueue.js'
import { readJsonState } from './readJsonState.js'
import { writeFileAtomic } from './writeFileAtomic.js'
import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

/** @typedef {{ items: object[], revision: number }} WatchQueueSnapshot */

// All Electron windows share one queue. Main applies every operation in
// order, so delayed renderer updates cannot overwrite changes.
/**
 * @param {{ read: () => Promise<unknown>, write: (items: object[]) => Promise<void> }} storage
 * @returns {(request: any) => Promise<WatchQueueSnapshot>}
 */
export function createSharedWatchQueue(storage) {
  let state
  let revision = 0
  /** Mutations waiting for their shared write, in arrival order */
  const pending = []
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null
  let writing = false

  const snapshot = () => ({ items: state.items.slice(), revision })

  const writePending = async () => {
    if (writing) return
    writing = true
    clearTimeout(timer ?? undefined)
    timer = null
    try {
      // Mutations that arrive during a write have already waited, so the
      // next batch goes right away instead of starting a new delay.
      while (pending.length > 0) {
        const batch = pending.splice(0)
        try {
          if (!state) {
            const restoredState = createWatchQueueState()
            watchQueueMutations.restoreWatchQueue(restoredState, await storage.read())
            state = restoredState
          }
          // Mutations only add, remove and reorder items and never edit one, so
          // the previous order is enough to detect changes and roll them back.
          const previousItems = state.items.slice()
          try {
            for (const { request } of batch) {
              if (PERSISTED_MUTATIONS.has(request.type)) {
                watchQueueMutations[request.type](state, request.payload)
              }
            }
          } catch (error) {
            // A malformed mutation rejects the batch, so the mutations
            // before it must not stay applied and persist with a later one.
            state.items = previousItems
            throw error
          }
          // Every window forwards shared events such as download removals.
          // Only the first one changes the queue, so skip the others.
          if (state.items.length !== previousItems.length || state.items.some((item, index) => item !== previousItems[index])) {
            revision++
            try {
              await storage.write(state.items)
            } catch (error) {
              state.items = previousItems
              console.warn('Could not save the watch queue', error)
            }
          }
          // IPC serializes the reply, so it only needs the current order.
          // Every request in the batch gets the batch's final order.
          const result = snapshot()
          for (const { resolve } of batch) resolve(result)
        } catch (error) {
          for (const { reject } of batch) reject(error)
        }
      }
    } finally {
      writing = false
    }
  }

  return request => new Promise((resolve, reject) => {
    pending.push({ request, resolve, reject })
    if (!PERSISTED_MUTATIONS.has(request.type)) {
      // A read flushes the pending write, so quitting drains the queue by
      // reading it and a new window never sees a stale order.
      writePending()
    } else if (!writing && timer === null) {
      timer = setTimeout(writePending, WATCH_QUEUE_WRITE_DELAY_MS)
      timer.unref?.()
    }
  })
}

/**
 * One queue for the shared data and one for each separate profile, each in
 * its own file in `directory`.
 * @param {string} directory
 * @param {(scope: string) => string} scopeFilePrefix the file name prefix of a separate profile's data
 * @returns {{
 *   update: (request: any, scope?: string | null) => Promise<WatchQueueSnapshot>,
 *   settled: () => Promise<unknown>,
 *   readAll: () => Promise<object[]>,
 *   forget: (scope: string) => Promise<void>,
 * }}
 */
export function createScopedFileWatchQueues(directory, scopeFilePrefix) {
  /** @type {Map<string | null, ReturnType<typeof createFileWatchQueue>>} */
  const queues = new Map()
  const filename = scope => join(directory, scope === null ? 'watch-queue.json' : `${scopeFilePrefix(scope)}-watch-queue.json`)
  const queue = scope => {
    let update = queues.get(scope)
    if (!update) {
      update = createFileWatchQueue(filename(scope))
      queues.set(scope, update)
    }
    return update
  }
  // Queue requests run in order, so a read waits for pending queue writes.
  const settled = () => Promise.all([queue(null), ...queues.values()].map(update => update({})))
  return {
    update: (request, scope = null) => queue(scope)(request),
    settled,
    // Also the items of profiles that no window has shown yet
    async readAll() {
      await settled()
      const names = (await readdir(directory)).filter(name => /(?:^|-)watch-queue\.json$/.test(name))
      return (await Promise.all(names.map(async name => (await readJsonState(join(directory, name), 'watch queue', Array.isArray)) ?? []))).flat()
    },
    async forget(scope) {
      const update = queues.get(scope)
      queues.delete(scope)
      await update?.({})
      await rm(filename(scope), { force: true })
    },
  }
}

export function createFileWatchQueue(filename) {
  return createSharedWatchQueue({
    // Starting empty after corruption keeps every request from retrying the
    // read, which would leave the queue unusable until the file is deleted.
    read: async () => (await readJsonState(filename, 'watch queue', Array.isArray)) ?? [],
    write: items => writeFileAtomic(filename, JSON.stringify(items))
  })
}
