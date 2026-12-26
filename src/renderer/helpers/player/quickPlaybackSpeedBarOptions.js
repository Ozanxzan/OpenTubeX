// The quick playback speed bar options are a JSON string setting
// (`quickPlaybackSpeedBarOptions`). An imported or synced value can hold
// anything, and the parsed options become buttons in the player, spans in
// the interface preview, and rows in the settings editor, so every reader
// goes through here: a value that is not a list of usable options shows as
// the options that are usable instead of each reader guessing differently.
// The saved value stays as it is until an edit in the settings rewrites it
// from these options.

/** The most options the settings editor keeps, and so the most any reader shows. */
export const QUICK_PLAYBACK_SPEED_LIMIT = 14

/**
 * The usable quick playback speed options of a saved value, in order, at
 * most {@link QUICK_PLAYBACK_SPEED_LIMIT} of them. Each keeps a unique id
 * for the editor's rows; an option whose id is missing or already taken
 * gets a fresh one instead of sharing another row's.
 * @param {unknown} value the saved setting, a JSON string or the list itself
 * @returns {{ id: string, speed: number, name: string }[]}
 */
export function normalizeQuickPlaybackSpeedBarOptions(value) {
  let parsed = value
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value)
    } catch {
      return []
    }
  }
  if (!Array.isArray(parsed)) return []

  const options = []
  const seenIds = new Set()
  for (const entry of parsed) {
    if (options.length >= QUICK_PLAYBACK_SPEED_LIMIT) break
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) continue
    // A speed the editor could have saved, or its decimal text form from a
    // hand-edited file; `2abc`, `[2]`, and `0x10` name no speed.
    const speed = typeof entry.speed === 'number' ||
      (typeof entry.speed === 'string' &&
        /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(entry.speed.trim()))
      ? Number(entry.speed)
      : NaN
    if (!Number.isFinite(speed) || speed <= 0) continue

    let id = typeof entry.id === 'string' && entry.id !== '' ? entry.id : null
    if (id === null || seenIds.has(id)) {
      id = `speed-${options.length}`
      while (seenIds.has(id)) id = `${id}-`
    }
    seenIds.add(id)
    options.push({
      id,
      speed,
      name: typeof entry.name === 'string' ? entry.name : '',
    })
  }
  return options
}
