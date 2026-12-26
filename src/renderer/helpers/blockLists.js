// The block lists are JSON string settings (`channelsHidden`, `videosHidden`
// and `forbiddenTitles`). An imported or synced value can hold anything, and
// the parsed lists feed every video list and the Focus settings page itself,
// so a value that is not a list of usable entries shows as the entries that
// are usable instead of throwing where nothing could repair it. The saved
// value stays as it is until an edit rewrites it from these entries.

/**
 * The entries of a saved block list, or none when it holds no list.
 * @param {unknown} value the saved setting, a JSON string or the list itself
 * @returns {unknown[]}
 */
function blockListEntries(value) {
  if (Array.isArray(value)) return value
  if (typeof value !== 'string') return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isEntry(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * The hidden channels, each once. Legacy entries are the channel's name
 * alone; the fields the tag list shows are text, and only a confirmed
 * invalid channel skips its lookup.
 * @param {unknown} value the saved `channelsHidden` setting
 * @returns {{ name: string, preferredName: string, icon: string, iconHref?: string, invalid?: boolean }[]}
 */
export function normalizeChannelsHidden(value) {
  const channels = []
  const seen = new Set()
  for (const entry of blockListEntries(value)) {
    const channel = typeof entry === 'string'
      ? { name: entry, preferredName: '', icon: '' }
      : isEntry(entry) && typeof entry.name === 'string'
        ? {
            ...entry,
            name: entry.name,
            preferredName: typeof entry.preferredName === 'string' ? entry.preferredName : '',
            icon: typeof entry.icon === 'string' ? entry.icon : '',
          }
        : null
    if (channel === null || channel.name === '' || seen.has(channel.name)) continue
    if (typeof channel.iconHref !== 'string') delete channel.iconHref
    if (channel.invalid !== true) delete channel.invalid
    seen.add(channel.name)
    channels.push(channel)
  }
  return channels
}

/**
 * The saved entry for a hidden channel after its lookup answered, or null
 * when the lookup failed and the saved entry must stay as it is: a
 * transient failure answers with empty fields, and writing those would
 * erase the saved name and icon. Empty answer fields likewise keep the
 * saved ones, as an Invidious answer carries no `iconHref` and a channel
 * without thumbnails carries no icon.
 * @param {{ name: string, preferredName: string, icon: string, iconHref?: string }} tag the saved entry
 * @param {{ preferredName?: string, icon?: string, iconHref?: string, invalidId?: boolean, err?: unknown }} result the lookup answer
 * @returns {{ name: string, preferredName?: string, icon?: string, iconHref?: string, invalid?: boolean } | null}
 */
export function mergeVerifiedChannelTag(tag, result) {
  if (result.err) return null
  if (result.invalidId) return { name: tag.name, invalid: result.invalidId }
  const iconHref = result.iconHref || tag.iconHref
  return {
    name: tag.name,
    preferredName: result.preferredName || tag.preferredName || '',
    icon: result.icon || tag.icon || '',
    ...(iconHref ? { iconHref } : {})
  }
}

/**
 * The hidden videos, each once, with the text the tag list shows.
 * @param {unknown} value the saved `videosHidden` setting
 * @returns {{ videoId: string, title: string, author: string, hiddenAt?: number }[]}
 */
export function normalizeVideosHidden(value) {
  const videos = []
  const seen = new Set()
  for (const entry of blockListEntries(value)) {
    if (!isEntry(entry) || typeof entry.videoId !== 'string' || entry.videoId === '' || seen.has(entry.videoId)) continue
    const video = {
      ...entry,
      videoId: entry.videoId,
      title: typeof entry.title === 'string' ? entry.title : '',
      author: typeof entry.author === 'string' ? entry.author : '',
    }
    if (!Number.isFinite(video.hiddenAt)) delete video.hiddenAt
    seen.add(video.videoId)
    videos.push(video)
  }
  return videos
}

/**
 * The texts that hide what contains them, as the tag input saves them:
 * trimmed and non-empty. An empty text is contained in every title, so it
 * would hide everything.
 * @param {unknown} value the saved `forbiddenTitles` setting
 * @returns {string[]}
 */
export function normalizeForbiddenTitles(value) {
  const titles = []
  const seen = new Set()
  for (const entry of blockListEntries(value)) {
    if (typeof entry !== 'string') continue
    const title = entry.trim()
    if (title === '' || seen.has(title)) continue
    seen.add(title)
    titles.push(title)
  }
  return titles
}
