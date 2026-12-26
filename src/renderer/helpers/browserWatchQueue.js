import { normalizeWatchQueueSnapshot, watchQueueMutations, PERSISTED_MUTATIONS, WATCH_QUEUE_WRITE_DELAY_MS } from '../../watchQueue.js'

export function createBrowserWatchQueue() {
  const channel = new BroadcastChannel('opentubex-watch-queue')
  let ready
  let database
  const openDatabase = () => {
    ready ??= new Promise((resolve, reject) => {
      const request = indexedDB.open('opentubex-watch-queue', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('state')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        database = request.result
        request.result.onversionchange = () => {
          request.result.close()
          database = undefined
          ready = undefined
        }
        resolve(request.result)
      }
    }).catch(error => {
      ready = undefined
      throw error
    })
    return ready
  }

  // Each separate profile has its own queue.
  const key = scope => scope === null ? 'queue' : `queue:${scope}`

  /**
   * Mutations waiting for their shared write, per profile. A burst shares
   * one transaction and one snapshot instead of rewriting the whole queue
   * for each mutation.
   * @type {Map<string | null, { pending: object[], timer: ReturnType<typeof setTimeout> | null, writing: Promise<void> | null }>}
   */
  const queues = new Map()
  const queueFor = scope => {
    let queue = queues.get(scope)
    if (!queue) {
      queue = { pending: [], timer: null, writing: null }
      queues.set(scope, queue)
    }
    return queue
  }

  const writeBatch = async (scope, batch) => {
    // With the database already open, the transaction starts synchronously,
    // so a flush during pagehide reaches IndexedDB before the page goes.
    const db = database ?? await openDatabase()
    const changesQueue = batch.some(({ request }) => PERSISTED_MUTATIONS.has(request.type))
    return new Promise((resolve, reject) => {
      // Read and apply the operations within one transaction. IndexedDB
      // serializes writes to this store across every tab of the origin.
      const tx = db.transaction('state', changesQueue ? 'readwrite' : 'readonly')
      const records = tx.objectStore('state')
      const read = records.get(key(scope))
      let snapshot
      let changed = false
      let failure
      read.onsuccess = () => {
        try {
          const stored = read.result
          snapshot = normalizeWatchQueueSnapshot(stored)
          if (changesQueue) {
            // A repaired snapshot is written back even when the mutation
            // itself changes nothing, so the corruption does not stay stored.
            const repaired = stored != null && (snapshot.revision !== stored.revision ||
              !Array.isArray(stored.items) || snapshot.items.length !== stored.items.length ||
              snapshot.items.some((item, index) => item !== stored.items[index]))
            const previousItems = snapshot.items.slice()
            for (const { request } of batch) {
              if (PERSISTED_MUTATIONS.has(request.type)) {
                watchQueueMutations[request.type](snapshot, request.payload)
              }
            }
            changed = repaired || snapshot.items.length !== previousItems.length ||
              snapshot.items.some((item, index) => item !== previousItems[index])
            if (changed) {
              snapshot.revision++
              records.put(snapshot, key(scope))
            }
          }
          snapshot = { ...snapshot, scope }
        } catch (error) {
          failure = error
          tx.abort()
        }
      }
      tx.onabort = () => reject(failure ?? tx.error)
      tx.oncomplete = () => {
        resolve(snapshot)
        if (changed) {
          try { channel.postMessage(snapshot) } catch (error) {
            console.warn('Could not broadcast the watch queue', error)
          }
        }
      }
    })
  }

  const writePending = scope => {
    const queue = queueFor(scope)
    if (queue.writing) return queue.writing
    // Flushing with nothing pending (every pagehide) must not start a
    // write: its finally would run before the assignment below, leaving
    // a settled promise in `writing` that blocks every later mutation.
    if (queue.pending.length === 0) return Promise.resolve()
    clearTimeout(queue.timer)
    queue.timer = null
    queue.writing = (async () => {
      try {
        // Mutations that arrive during a write have already waited, so the
        // next batch goes right away instead of starting a new delay.
        while (queue.pending.length > 0) {
          const batch = queue.pending.splice(0)
          try {
            const snapshot = await writeBatch(scope, batch)
            for (const { resolve } of batch) resolve(snapshot)
          } catch (error) {
            for (const { reject } of batch) reject(error)
          }
        }
      } finally {
        queue.writing = null
      }
    })()
    return queue.writing
  }

  return {
    update(request, scope = null) {
      const queue = queueFor(scope)
      return new Promise((resolve, reject) => {
        queue.pending.push({ request, resolve, reject })
        if (!PERSISTED_MUTATIONS.has(request.type)) {
          // A read flushes the pending write, so a new tab never sees a
          // stale order.
          writePending(scope)
        } else if (!queue.writing && queue.timer === null) {
          queue.timer = setTimeout(() => writePending(scope), WATCH_QUEUE_WRITE_DELAY_MS)
        }
      })
    },
    /** Writes every pending mutation now, e.g. when the page is closing. */
    flush() {
      return Promise.all([...queues.keys()].map(scope => writePending(scope)))
    },
    async forget(scope) {
      // Pending mutations write first, so the delete cannot be undone by
      // a write that was still waiting out its delay.
      await writePending(scope)
      const database = await openDatabase()
      await new Promise((resolve, reject) => {
        const tx = database.transaction('state', 'readwrite')
        tx.objectStore('state').delete(key(scope))
        tx.oncomplete = resolve
        tx.onabort = () => reject(tx.error)
      })
    },
    onUpdated(handler) {
      const listener = event => handler(event.data)
      channel.addEventListener('message', listener)
      return () => channel.removeEventListener('message', listener)
    }
  }
}
