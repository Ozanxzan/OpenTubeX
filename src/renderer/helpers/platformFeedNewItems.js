// @ts-check

/** Older items are announced late, as a clip that only now became one of the channel's top clips. */
const MAXIMUM_AGE_MS = 7 * 86_400_000

/** A date-only publication time or a platform clock can be a little ahead. */
const MAXIMUM_FUTURE_MS = 86_400_000

/** A refresh announces at most this many videos and as many clips of a channel. */
const LIMIT_PER_CHANNEL = 3

/**
 * The videos or clips of a freshly loaded channel to announce: those that
 * appeared since its previous load. A channel that never loaded them has
 * nothing to compare to, so it announces nothing. Scheduled videos are only
 * announced by the first load after their release.
 * @template {{ id: string, published?: number | null, isUpcoming?: boolean }} T
 * @param {T[]} items the loaded videos or clips of the channel
 * @param {T[]} previousItems the cached ones of its previous load
 * @param {ReadonlySet<string> | null} knownIds the IDs of the ones it listed
 * before, `null` when it never loaded them
 * @param {object} [options]
 * @param {boolean} [options.newerOnly] announces only those published after
 * the newest previous one, for lists ordered by time, where older ones only
 * return when a newer one is deleted
 * @param {(item: T) => boolean} [options.isMarked] whether the user marked the
 * item seen or unseen, which they can do on another device before it loads here
 * @param {number} [options.now]
 * @returns {T[]} newest first
 */
export function findAnnouncedPlatformItems(items, previousItems, knownIds, { newerOnly = false, isMarked = () => false, now = Date.now() } = {}) {
  if (knownIds === null) return []
  const released = previousItems.filter(item => !item.isUpcoming)
  const previousIds = new Set(released.map(item => item.id))
  const newestBefore = newerOnly
    ? Math.max(-Infinity, ...released.map(item => typeof item.published === 'number' && Number.isFinite(item.published) ? item.published : -Infinity))
    : -Infinity
  const announcedIds = new Set()
  return items
    .filter(item => {
      const published = item.published
      // A scheduled item is not news yet, and a page can list an item twice.
      if (item.isUpcoming || announcedIds.has(item.id) || previousIds.has(item.id) || knownIds.has(item.id) || isMarked(item) ||
        typeof published !== 'number' || !Number.isFinite(published) || published <= newestBefore ||
        now - published > MAXIMUM_AGE_MS || published - now > MAXIMUM_FUTURE_MS) return false
      announcedIds.add(item.id)
      return true
    })
    .sort((a, b) => (b.published ?? 0) - (a.published ?? 0))
    .slice(0, LIMIT_PER_CHANNEL)
}
