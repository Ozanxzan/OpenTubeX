import { getLocalStorageItem, removeLocalStorageItem, setLocalStorageItem } from './safeLocalStorage.js'

const CHANNEL_THUMBNAIL_CACHE_KEY = 'channelThumbnailCache'
const VIDEO_AVATAR_CACHE_KEY = 'videoAvatarCache'

/** Entries kept per thumbnail cache, in memory and from the legacy storage. */
export const THUMBNAIL_CACHE_LIMIT = 200

function parseLegacyThumbnailCache(key) {
  try {
    const parsed = JSON.parse(getLocalStorageItem(key) ?? '{}')
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function loadLegacyThumbnailCache(key) {
  // A legacy cache can hold far more than the in-memory limit, and values
  // that are not thumbnail URLs. Keep the newest valid entries only, so
  // seeding the store stays bounded however large the saved cache grew.
  const entries = Object.entries(parseLegacyThumbnailCache(key))
    .filter(([id, thumbnail]) => id !== '__proto__' && typeof thumbnail === 'string' && thumbnail !== '')
  return Object.fromEntries(entries.slice(-THUMBNAIL_CACHE_LIMIT))
}

export function loadLegacyChannelThumbnailCache() {
  return loadLegacyThumbnailCache(CHANNEL_THUMBNAIL_CACHE_KEY)
}

export function loadLegacyVideoAvatarCache() {
  return loadLegacyThumbnailCache(VIDEO_AVATAR_CACHE_KEY)
}

export function removeLegacyTabAvatar(route) {
  const path = route?.path ?? ''
  const channelId = path.match(/^\/channel\/([^/]+)/)?.[1]
  const videoId = path.match(/^\/watch\/([^/]+)/)?.[1]
  if (channelId) removeLegacyThumbnail(CHANNEL_THUMBNAIL_CACHE_KEY, channelId)
  if (videoId) removeLegacyThumbnail(VIDEO_AVATAR_CACHE_KEY, videoId)
}

function removeLegacyThumbnail(key, id) {
  // Migration is best-effort; a later page load can populate the file cache.
  const cache = parseLegacyThumbnailCache(key)
  if (!Object.hasOwn(cache, id)) return

  delete cache[id]
  if (Object.keys(cache).length === 0) {
    removeLocalStorageItem(key)
  } else {
    setLocalStorageItem(key, JSON.stringify(cache))
  }
}
