import { createLocalSearch, defineSearchFields, matchesLocalSearch } from './localSearch.js'

function downloadFiles(download) {
  return Array.isArray(download?.files) ? download.files.filter(file => file && typeof file === 'object') : []
}

export function downloadFormats(download) {
  if (!download || typeof download !== 'object') return []
  const destinations = Array.isArray(download.destinations) ? download.destinations : []
  const paths = destinations.length ? destinations : [download.destination]
  const fileFormats = downloadFiles(download).map(file => file.extension)
  // Android and iOS list the saved chat of a Twitch VOD with the media, also once the file is gone
  const formats = [...fileFormats, ...paths.map(path => typeof path === 'string' ? path.match(/\.([a-z0-9]+)(?:[?#]|$)/i)?.[1] : null)]
    .filter(format => typeof format === 'string')
    .map(format => format.replace(/^\./, '').toLowerCase())
    .filter(format => /^[a-z0-9]+$/.test(format) && format !== 'json')
  return [...new Set(formats)]
}

const DOWNLOAD_SEARCH_FIELDS = defineSearchFields(['title', download => downloadFiles(download).flatMap(file => [file.title, file.author])])

function validSize(download) {
  return Number.isFinite(download?.sizeBytes) && download.sizeBytes >= 0 ? download.sizeBytes : null
}

/**
 * The size a download adds to a total. Saved records keep fields the loader
 * does not validate, so a corrupt size must count as nothing instead of
 * turning the whole total into NaN or shrinking it.
 * @param {object} download
 */
export function downloadSizeBytes(download) {
  return validSize(download) ?? 0
}

function validCompletedAt(download, now) {
  const { completedAt } = download
  // A day of clock skew is plausible; a far-future stamp is a corrupt record,
  // which must not pin itself to the top of every date sort and period filter.
  return Number.isFinite(completedAt) && completedAt >= 0 && completedAt <= now + 86400000 ? completedAt : null
}

export function filterCompletedDownloads(downloads, { query, format, period, sort, locale }, now = Date.now()) {
  const search = createLocalSearch(query, { locale })
  const today = new Date(now)
  const start = new Date(today.getFullYear(), period === 'year' ? 0 : today.getMonth(), period === 'week' ? today.getDate() - ((today.getDay() + 6) % 7) : 1).getTime()
  return downloads.filter(download => {
    if (!download || typeof download !== 'object') return false
    if (search !== null && !matchesLocalSearch(search, download, DOWNLOAD_SEARCH_FIELDS)) return false
    if (format && !downloadFormats(download).includes(format)) return false
    if (period) {
      const completedAt = validCompletedAt(download, now)
      if (completedAt === null || completedAt < start) return false
    }
    return true
  }).sort((a, b) => {
    if (sort === 'size-desc') return (validSize(b) ?? -1) - (validSize(a) ?? -1) || b.id - a.id
    if (sort === 'size-asc') return (validSize(a) ?? Infinity) - (validSize(b) ?? Infinity) || b.id - a.id
    if (sort === 'date-asc') return (validCompletedAt(a, now) ?? Infinity) - (validCompletedAt(b, now) ?? Infinity) || a.id - b.id
    return (validCompletedAt(b, now) ?? -1) - (validCompletedAt(a, now) ?? -1) || b.id - a.id
  })
}
