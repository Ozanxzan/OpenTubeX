import { MAIN_PROFILE_ID } from '../../constants.js'
import { PLAYLIST_PREFERENCE_TIMESTAMP_KEYS, stampPlaylistPreferenceEdits } from './playlist-preferences-sync.js'
import { zipSync, strToU8, strFromU8 } from 'fflate'
import { readZipDirectory, readZipEntry } from './zip-reader.js'
import { isValidSeparateProfileId } from '../../datastores/profileDatastoreNames.js'
import { isPlainObject, isRecord } from '../../sharedUtils.js'
import { normalizeImportedPlaylistVideos, playlistTakesVideo } from './externalMediaHistory.js'
import { mergeSourceRead } from './playlist-source.js'
import { isValidDateKey } from './watchStatsPeriods.js'

export const BACKUP_SECTIONS = ['settings', 'profiles', 'playlists', 'history', 'searchHistory', 'watchStats', 'commentPins']
/** The sections of the backups whose manifest does not list them */
const SECTIONS_BEFORE_MANIFEST_LIST = ['settings', 'profiles', 'playlists', 'history', 'searchHistory', 'watchStats']
/**
 * Older versions refuse a backup with sections they don't know, so the ones
 * added later stay out of backups that would hold nothing in them.
 * @param {string} section
 * @param {any} value
 */
const holdsSection = (section, value) => section !== 'commentPins' || !Array.isArray(value) || value.length > 0
/** The sections a separate profile keeps for itself */
export const PROFILE_DATA_SECTIONS = ['playlists', 'history', 'searchHistory', 'watchStats', 'commentPins']
const MAX_ARCHIVE_SIZE = 128 * 1024 * 1024
const MAX_ENTRY_SIZE = 256 * 1024 * 1024
const MAX_TOTAL_SIZE = 256 * 1024 * 1024
// Thumbnails are image addresses, as long as other media addresses get, and
// profile icons are 256-pixel data URLs, far below this. A giant one would
// be stored as-is and carried into every later backup.
const MAX_THUMBNAIL_LENGTH = 8192
const MAX_PROFILE_ICON_LENGTH = 1024 * 1024
// Names and titles are far shorter where they are made: the profile editor
// allows 100 characters, a playlist name 255, and channel names and video
// titles are cut to 200 and 500 as they arrive. Descriptions and comment
// text are longer, a playlist description copied from YouTube up to 5,000
// and a comment up to 10,000, and a timestamp note up to 5,000. A giant one
// would be stored as-is, loaded with the library, and carried into every
// later backup, as a giant thumbnail would.
const MAX_NAME_LENGTH = 1000
const MAX_DESCRIPTION_LENGTH = 20_000
const MAX_NOTE_LENGTH = 5000
// IDs name records and channels, as addresses point at media; both get as
// much room as a thumbnail address, which media from other sites needs as
// its ID.
const MAX_ID_LENGTH = 8192

/**
 * Subscription imports add the channels a profile lacks and may set its icon.
 * The saved name, colors, and channels with their settings stay as they are.
 */
export function mergeImportedProfile(current, imported) {
  if (!current) return withProfileSeparation(imported)
  const subscribedIds = new Set(current.subscriptions.map(channel => channel.id))
  const added = imported.subscriptions.filter(channel => !subscribedIds.has(channel.id) && subscribedIds.add(channel.id))
  return {
    ...current,
    ...(Object.hasOwn(imported, 'icon') ? { icon: imported.icon } : {}),
    subscriptions: [...current.subscriptions, ...added],
  }
}

/**
 * Whether a profile keeps its own data is chosen when it is created. A saved
 * profile keeps that choice, and the main profile never keeps its data apart.
 * @template {{ _id?: string, separate?: boolean }} T
 * @param {T} profile
 * @param {{ separate?: boolean } | null} [current] the saved profile
 * @returns {T}
 */
export function withProfileSeparation(profile, current = null) {
  // Other IDs can't name its datastores, see `isValidSeparateProfileId`.
  // A new profile without an ID gets a short one.
  const separate = profile._id !== MAIN_PROFILE_ID && (profile._id === undefined || isValidSeparateProfileId(profile._id)) &&
    (current ? current.separate === true : profile.separate === true)
  const { separate: _separate, ...rest } = profile
  return /** @type {T} */ (separate ? { ...rest, separate: true } : rest)
}

export function mergeBackupProfile(current, imported) {
  if (!current) return withProfileSeparation(imported)
  const subscriptions = new Map(current.subscriptions.map(channel => [channel.id, channel]))
  for (const channel of imported.subscriptions) subscriptions.set(channel.id, channel)
  return withProfileSeparation({ ...current, ...imported, subscriptions: [...subscriptions.values()] }, current)
}

/**
 * Restored options are a new local edit, so sync keeps them over the server's
 * copy. The backup's own edit time would be older than that copy.
 * @param {object} playlist the merged playlist
 * @param {object} [current]
 */
function withRestoredPreferencesTime(playlist, current) {
  const restored = { ...playlist }
  for (const key of PLAYLIST_PREFERENCE_TIMESTAMP_KEYS) {
    if (current?.[key] !== undefined) restored[key] = current[key]
    else delete restored[key]
  }
  stampPlaylistPreferenceEdits(restored, current)
  return restored
}

export function mergeBackupPlaylist(current, backup) {
  // Media from other sites must be a plain web address, which the media page
  // opens, and playlists synced with YouTube only take YouTube videos.
  const linkedTo = { ...current, ...backup }
  const imported = { ...backup, videos: normalizeImportedPlaylistVideos(backup.videos).filter(video => playlistTakesVideo(linkedTo, video.videoId)) }
  if (!current) return withRestoredPreferencesTime(imported)
  const videos = [...current.videos]
  // Indexed, as comparing every imported video with every saved one takes
  // minutes for playlists with tens of thousands of videos.
  const playlistItemIds = new Set()
  const timesAddedByVideoId = new Map()
  const add = (video) => {
    if (video.playlistItemId != null) playlistItemIds.add(video.playlistItemId)
    const timesAdded = timesAddedByVideoId.get(video.videoId)
    if (timesAdded) timesAdded.add(video.timeAdded)
    else timesAddedByVideoId.set(video.videoId, new Set([video.timeAdded]))
  }
  videos.forEach(add)
  for (const video of imported.videos) {
    const exists = video.playlistItemId != null
      ? playlistItemIds.has(video.playlistItemId)
      : timesAddedByVideoId.get(video.videoId)?.has(video.timeAdded) === true
    if (!exists) {
      videos.push(video)
      add(video)
    }
  }
  return withRestoredPreferencesTime({ ...current, ...imported, ...mergeSourceRead(current, imported), protected: current.protected, videos }, current)
}

/**
 * Merges an imported playlist into the saved one it matched, at write time,
 * so videos another window added since the import read its snapshot stay.
 * Returns null when the saved playlist is gone, rather than recreating it.
 * @param {object | null} current the saved playlist
 * @param {object} imported the imported playlist, with the saved one's `_id`
 * @param {'external' | 'videoId' | 'database'} mode how entries are told apart:
 *   `external` by video and add time, `videoId` by video alone for imports
 *   whose add times are made up, and `database` as a playlist database
 *   import does, keeping duplicates either side holds
 */
export function mergeImportedPlaylist(current, imported, mode = 'external') {
  if (!current) return null
  const linkedTo = { ...current, ...imported }
  const importedVideos = normalizeImportedPlaylistVideos(imported.videos)
    .filter(video => playlistTakesVideo(linkedTo, video.videoId))
  const duplicates = mode === 'database' &&
    (importedVideos.length > new Set(importedVideos.map(video => video.videoId)).size ||
      current.videos.length > new Set(current.videos.map(video => video.videoId)).size)
  const key = video => mode === 'videoId' || (mode === 'database' && !duplicates)
    ? video.videoId
    : mode === 'database' && video.playlistItemId != null
      ? `item:${video.videoId}:${video.playlistItemId}`
      : `time:${video.videoId}:${video.timeAdded}`
  const known = new Set()
  const remember = (video) => {
    known.add(key(video))
    // An entry without an item ID matches a saved one by its add time,
    // even when the saved one has an item ID.
    if (duplicates) known.add(`time:${video.videoId}:${video.timeAdded}`)
  }
  current.videos.forEach(remember)
  const added = importedVideos.filter((video) => {
    if (known.has(key(video))) return false
    remember(video)
    return true
  })
  const addVideosToTop = mode === 'database' && Object.hasOwn(imported, 'addVideosToTop')
    ? imported.addVideosToTop === true
    : current.addVideosToTop === true
  const videos = addVideosToTop ? [...added, ...current.videos] : [...current.videos, ...added]
  if (mode !== 'database') {
    return withRestoredPreferencesTime(
      { ...current, ...imported, ...mergeSourceRead(current, imported), createdAt: current.createdAt, protected: current.protected, videos },
      current
    )
  }
  // A playlist database only updates these attributes, besides the videos.
  const fields = {}
  for (const field of [
    'playlistName', 'description', 'customThumbnail', 'addVideosToTop', 'shuffleByDefault',
    'removeWatchedVideos', 'removeWatchedVideosThreshold', 'audioOnly', 'musicMode',
    'sortOrder', 'sourcePlaylistId', 'addNewSourceVideos',
  ]) {
    if (Object.hasOwn(imported, field) && imported[field] !== undefined) fields[field] = imported[field]
  }
  return withRestoredPreferencesTime(
    { ...current, ...fields, ...mergeSourceRead(current, imported), protected: current.protected, videos },
    current
  )
}

export function mergeBackupHistoryRecord(current, imported) {
  if (!current) return imported
  // `updateWatchProgress` can create a record with progress but no `timeWatched` or metadata
  const currentTimeWatched = Number.isFinite(current.timeWatched) ? current.timeWatched : -Infinity
  const newer = imported.timeWatched > currentTimeWatched ? imported : current
  return {
    ...newer,
    watchProgress: Math.max(current.watchProgress ?? 0, imported.watchProgress ?? 0),
    isWatched: current.isWatched === true || imported.isWatched === true,
  }
}

export function mergeBackupWatchStatsRecord(current, imported) {
  if (!current || imported.seconds > current.seconds) return imported
  // The same day without its channels takes them from the backup.
  const attributed = record => Array.isArray(record.channels) && record.channels.length > 0
  return imported.seconds === current.seconds && attributed(imported) && !attributed(current) ? imported : current
}

export function mergeBackupWatchStatsAdjustment(currentRecords, currentAdjustment, importedRecords, importedAdjustment) {
  const hasEstimate = records => records.some(record => record.historyEstimateApplied === true)
  if (!hasEstimate(importedRecords)) return currentAdjustment
  if (hasEstimate(currentRecords) && currentAdjustment?.defaultSpeed !== importedAdjustment?.defaultSpeed) return null
  return importedAdjustment
}

/**
 * The data of each separate profile goes to `profile-data/<index>/`, listed
 * in the manifest's `profileData`. Only archives with separate profiles or
 * their data are version 2, so older versions still restore the others and
 * refuse these clearly.
 * @param {object} data the sections, and in `profileData` each separate profile's sections by its ID
 */
export function createUnifiedBackup(data) {
  const selected = BACKUP_SECTIONS.filter(section => Object.hasOwn(data, section))
  if (selected.length === 0) throw new Error('No backup sections selected')
  const profileData = Object.entries(data.profileData ?? {})
    .map(([id, profile]) => ({ id, sections: PROFILE_DATA_SECTIONS.filter(section => selected.includes(section) && Object.hasOwn(profile, section) && holdsSection(section, profile[section])) }))
    .filter(profile => profile.sections.length > 0)
  const held = selected.filter(section => holdsSection(section, data[section]) ||
    profileData.some(profile => profile.sections.includes(section)))
  // A backup of only empty sections still holds them, as readers need one.
  const sections = held.length > 0 ? held : selected
  // Older versions would restore a separate profile as one sharing its data.
  const hasSeparateProfiles = sections.includes('profiles') && data.profiles.some(profile => profile?.separate === true)
  const manifest = profileData.length > 0 || hasSeparateProfiles
    ? { format: 'opentubex-backup', version: 2, createdAt: new Date().toISOString(), sections, profileData }
    : { format: 'opentubex-backup', version: 1, createdAt: new Date().toISOString(), sections }
  const files = {
    'manifest.json': strToU8(JSON.stringify(manifest))
  }
  let totalSize = files['manifest.json'].length
  const add = (name, value) => {
    files[name] = strToU8(JSON.stringify(value))
    if (files[name].length > MAX_ENTRY_SIZE) throw new Error('Backup entry is too large')
    totalSize += files[name].length
    if (totalSize > MAX_TOTAL_SIZE) throw new Error('Backup data is too large')
  }
  for (const section of sections) add(`${section}.json`, data[section])
  profileData.forEach(({ id, sections: profileSections }, index) => {
    for (const section of profileSections) add(`profile-data/${index}/${section}.json`, data.profileData[id][section])
  })
  const archive = zipSync(files, { level: 6 })
  if (archive.length > MAX_ARCHIVE_SIZE) throw new Error('Backup archive is too large')
  return new Blob([archive], { type: 'application/zip' })
}

/**
 * The separate profiles whose selected data a restore cannot write: their
 * profile neither exists as a separate one nor is restored as one, so the
 * data would be skipped while the restore reports success.
 * @param {object} data a backup's sections, with `profileData` by profile ID
 * @param {Set<string>} selected the sections being restored
 * @param {{ _id: string, separate?: boolean }[]} profiles the profiles on this device
 * @returns {string[]}
 */
export function unrestorableBackupProfileIds(data, selected, profiles) {
  // A selected section that holds nothing loses nothing when it is skipped
  const holdsData = (section, value) => Array.isArray(value)
    ? value.length > 0
    : section === 'watchStats'
      ? value?.records?.length > 0 || value?.adjustment != null
      : value != null
  return Object.entries(data.profileData ?? {}).flatMap(([profileId, sections]) => {
    if (!Object.entries(sections).some(([section, value]) => selected.has(section) && holdsData(section, value))) return []
    const existing = profiles.find(profile => profile._id === profileId)
    if (existing?.separate === true) return []
    const restored = selected.has('profiles')
      ? data.profiles?.find(profile => profile._id === profileId)
      : undefined
    return !existing && restored?.separate === true ? [] : [profileId]
  })
}

export async function readUnifiedBackup(file) {
  if (file.size > MAX_ARCHIVE_SIZE) throw new Error('Backup archive is too large')
  const entries = new Map()
  let totalSize = 0
  for (const entry of await readZipDirectory(file)) {
    if (entries.has(entry.name) || entry.size > MAX_ENTRY_SIZE || totalSize + entry.size > MAX_TOTAL_SIZE) {
      throw new Error('Invalid backup archive')
    }
    const chunks = []
    let size = 0
    let failure
    await readZipEntry(file, entry, chunk => {
      size += chunk.length
      if (size > MAX_ENTRY_SIZE) { failure = new Error('Backup entry is too large'); return false }
      totalSize += chunk.length
      if (totalSize > MAX_TOTAL_SIZE) { failure = new Error('Backup data is too large'); return false }
      chunks.push(chunk)
    })
    if (failure) throw failure
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const part of chunks) { bytes.set(part, offset); offset += part.length }
    entries.set(entry.name, bytes)
  }

  const parse = name => JSON.parse(strFromU8(entries.get(name)))
  if (!entries.has('manifest.json')) throw new Error('Backup archive has missing or unexpected files')
  const manifest = parse('manifest.json')
  if (manifest?.format !== 'opentubex-backup' || (manifest.version !== 1 && manifest.version !== 2)) {
    throw new Error('Unsupported backup version')
  }
  const sections = manifest.sections ?? SECTIONS_BEFORE_MANIFEST_LIST
  const validSections = (list, allowed) => Array.isArray(list) && list.length > 0 && new Set(list).size === list.length && list.every(section => allowed.includes(section))
  if (!validSections(sections, BACKUP_SECTIONS)) {
    throw new Error('Invalid backup sections')
  }
  const profileData = manifest.version === 2 ? manifest.profileData : []
  if (!Array.isArray(profileData) || new Set(profileData.map(profile => profile?.id)).size !== profileData.length ||
    !profileData.every(profile => isValidSeparateProfileId(profile?.id) && profile.id !== MAIN_PROFILE_ID &&
      validSections(profile.sections, PROFILE_DATA_SECTIONS.filter(section => sections.includes(section))))) {
    throw new Error('Invalid backup sections')
  }
  const expected = new Set(['manifest.json', ...sections.map(section => `${section}.json`)])
  profileData.forEach((profile, index) => {
    for (const section of profile.sections) expected.add(`profile-data/${index}/${section}.json`)
  })
  if (entries.size !== expected.size || [...entries.keys()].some(name => !expected.has(name))) {
    throw new Error('Backup archive has missing or unexpected files')
  }
  const data = Object.fromEntries(sections.map(section => [section, parse(`${section}.json`)]))
  validateUnifiedBackup(data)
  if (profileData.length > 0) {
    data.profileData = Object.fromEntries(profileData.map((profile, index) => {
      const sectionData = Object.fromEntries(profile.sections.map(section => [section, parse(`profile-data/${index}/${section}.json`)]))
      validateUnifiedBackup(sectionData)
      return [profile.id, sectionData]
    }))
  }
  return { manifest, data }
}

/** A text field a backup may leave out, of at most `maxLength` characters */
const bounded = (value, maxLength) => value === undefined || value === null ||
  (typeof value === 'string' && value.length <= maxLength)

export function validateBackupWatchStats(backup) {
  // A day's channels keep their names and the IDs of the videos played, and
  // restore as they are.
  const channels = value => value === undefined ||
    (Array.isArray(value) && value.every(channel => !isPlainObject(channel) ||
      (bounded(channel.name, MAX_NAME_LENGTH) && bounded(channel.id, MAX_ID_LENGTH) &&
        [channel.videos, channel.completed].every(ids => ids === undefined || ids === null ||
          (Array.isArray(ids) && ids.every(id => typeof id !== 'string' || id.length <= MAX_ID_LENGTH))))))
  if (!isPlainObject(backup) || !Array.isArray(backup.records) ||
    !backup.records.every(record => isPlainObject(record) && isValidDateKey(record.date) && Number.isFinite(record.seconds) && record.seconds >= 0 &&
      channels(record.channels)) ||
    (backup.adjustment !== null && !isPlainObject(backup.adjustment))) {
    throw new Error('Invalid backup watchStats')
  }
}

export function validateUnifiedBackup(data) {
  // A `__proto__` key anywhere in the settings, such as inside a channel's
  // own settings, would set prototypes when the restore merges them in.
  const hasProtoKey = (root) => {
    const seen = new WeakSet()
    const stack = [root]
    while (stack.length > 0) {
      const value = stack.pop()
      if (!value || typeof value !== 'object' || seen.has(value)) continue
      seen.add(value)
      for (const [key, entry] of Object.entries(value)) {
        if (key === '__proto__') return true
        stack.push(entry)
      }
    }
    return false
  }
  const thumbnail = value => bounded(value, MAX_THUMBNAIL_LENGTH)
  const name = value => bounded(value, MAX_NAME_LENGTH)
  // Media and channels without a name of their own are saved under their
  // ID or address, which the ID cap already bounds.
  const nameOrId = (value, fallback) => name(value) || value === fallback
  const description = value => bounded(value, MAX_DESCRIPTION_LENGTH)
  const address = value => bounded(value, MAX_THUMBNAIL_LENGTH)
  const id = value => bounded(value, MAX_ID_LENGTH)
  const requiredId = value => typeof value === 'string' && value !== '' && value.length <= MAX_ID_LENGTH
  const profileIcon = value => value === undefined || value === null ||
    (isRecord(value) && (value.value === undefined ||
      (typeof value.value === 'string' && value.value.length <= MAX_PROFILE_ICON_LENGTH)))
  // Saved playlists keep their title, description and thumbnail and the
  // uploader's name and avatar, in the shared settings or on a separate
  // profile, and restore as they are.
  const bookmarkFields = value => value === undefined || value === null ||
    (Array.isArray(value) && value.every(bookmark => !isRecord(bookmark) ||
      ((!isRecord(bookmark.playlist) || (thumbnail(bookmark.playlist.thumbnail_url) &&
        name(bookmark.playlist.title) && description(bookmark.playlist.description) && id(bookmark.playlist.id))) &&
        (!isRecord(bookmark.uploader) || (thumbnail(bookmark.uploader.avatar) &&
          name(bookmark.uploader.name) && id(bookmark.uploader.id))))))
  // Pinned comment copies keep their author, text and thumbnails and any
  // attached image's sources, replies included, and restore as they are.
  const snapshotFields = snapshots => {
    if (!Array.isArray(snapshots)) return true
    const stack = [...snapshots]
    while (stack.length > 0) {
      const snapshot = stack.pop()
      if (!isRecord(snapshot)) continue
      if (!thumbnail(snapshot.authorThumb) || !thumbnail(snapshot.creatorThumbnail) ||
        !thumbnail(snapshot.memberIconUrl) || !name(snapshot.author) ||
        !description(snapshot.text) || !description(snapshot.translatedText) ||
        !description(snapshot.translationText) || !id(snapshot.id) || !id(snapshot.authorId) ||
        !address(snapshot.authorLink) || !name(snapshot.time) ||
        !name(snapshot.translatedLanguage) || !name(snapshot.dataType)) return false
      const attachment = snapshot.imageAttachment
      if (isRecord(attachment) && (!description(attachment.unavailableText) ||
        !name(attachment.rendererContext?.accessibilityContext?.label))) return false
      const sources = attachment?.image?.sources
      if (Array.isArray(sources) && !sources.every(source => !isRecord(source) || thumbnail(source.url))) return false
      if (Array.isArray(snapshot.replies)) stack.push(...snapshot.replies)
    }
    return true
  }
  // The settings' own lists restore as they are too: pinned channels and
  // their refreshed metadata, timestamp notes, and the followed platform
  // channels and RSS feeds.
  const listFields = (value, check) => value === undefined || value === null ||
    (Array.isArray(value) && value.every(entry => !isRecord(entry) || check(entry)))
  const settingsFields = settings => bookmarkFields(settings.playlistBookmarks) &&
    listFields(settings.pinnedChannels, entry => thumbnail(entry.thumbnail) && nameOrId(entry.name, entry.id) && id(entry.id) && id(entry.channelId) && name(entry.platform) && address(entry.url)) &&
    listFields(settings.timestampNotes, entry => thumbnail(entry.thumbnail) && nameOrId(entry.title, entry.externalUrl) &&
      name(entry.channelName) && bounded(entry.text, MAX_NOTE_LENGTH) && address(entry.externalUrl) &&
      id(entry.id) && id(entry.videoId)) &&
    listFields(settings.followedChannels, entry => thumbnail(entry.avatar) && nameOrId(entry.name, entry.id) &&
      id(entry.id) && address(entry.url) && name(entry.platform)) &&
    listFields(settings.followedRssFeeds, entry => thumbnail(entry.avatar) && name(entry.title) && address(entry.url)) &&
    (settings.pinnedChannelMetadata === undefined || settings.pinnedChannelMetadata === null ||
      (isRecord(settings.pinnedChannelMetadata) &&
        Object.values(settings.pinnedChannelMetadata).every(entry => !isRecord(entry) ||
          (thumbnail(entry.thumbnail) && name(entry.name)))))
  if (Object.hasOwn(data, 'settings') && (!isRecord(data.settings) || hasProtoKey(data.settings) ||
    !settingsFields(data.settings))) throw new Error('Invalid backup settings')
  // The own settings of profiles, by profile ID, hold the same lists
  const profileSettings = data.settings?.profileSettings
  if (profileSettings !== undefined && (!isRecord(profileSettings) ||
    Object.values(profileSettings).some(settings => !isRecord(settings) || !settingsFields(settings)))) throw new Error('Invalid backup settings')
  const sections = {
    // A separate profile whose ID can't name its datastores would silently share the others' data.
    profiles: record => isRecord(record) && requiredId(record._id) &&
      (record.separate !== true || record._id === MAIN_PROFILE_ID || isValidSeparateProfileId(record._id)) && (record._id === MAIN_PROFILE_ID ? record.name === null || typeof record.name === 'string' : typeof record.name === 'string' && record.name !== '') && name(record.name) && profileIcon(record.icon) && bookmarkFields(record.playlistBookmarks) && Array.isArray(record.subscriptions) && record.subscriptions.every(channel => isRecord(channel) && requiredId(channel.id) && thumbnail(channel.thumbnail) && nameOrId(channel.name, channel.id)),
    playlists: record => isRecord(record) && requiredId(record._id) && typeof record.playlistName === 'string' && record.playlistName.length <= MAX_NAME_LENGTH && description(record.description) && id(record.sourcePlaylistId) && (!isRecord(record.youTube) || (name(record.youTube.title) && description(record.youTube.description) && id(record.youTube.playlistId))) && Array.isArray(record.videos) && record.videos.every(video => isRecord(video) && requiredId(video.videoId) && thumbnail(video.thumbnail) && nameOrId(video.title, video.videoId) && name(video.author) && id(video.authorId) && id(video.playlistItemId)),
    // A history description is cut to 500 characters as the record is
    // saved, so a longer one from an older backup still restores.
    history: record => isRecord(record) && requiredId(record.videoId) && thumbnail(record.thumbnail) && thumbnail(record.authorThumbnail) && nameOrId(record.title, record.videoId) && name(record.author) && id(record.authorId) && (record.timeWatched === undefined || (Number.isFinite(record.timeWatched) && record.timeWatched >= 0)) && (record.watchProgress === undefined || (Number.isFinite(record.watchProgress) && record.watchProgress >= 0)),
    // A legacy search can have no time and no query, its ID is the query,
    // but a time or query that is there must be usable, or the search never
    // expires and sorts unpredictably. The query and title are cut to 2,048
    // and 500 characters as the entry is merged, so they need no cap here.
    searchHistory: record => isRecord(record) && typeof record._id === 'string' && record._id !== '' && (record.query === undefined || (typeof record.query === 'string' && record.query !== '')) && (record.lastUpdatedAt === undefined || (Number.isFinite(record.lastUpdatedAt) && record.lastUpdatedAt >= 0)),
    commentPins: record => isRecord(record) && requiredId(record._id) && Array.isArray(record.commentIds) && record.commentIds.every(commentId => typeof commentId === 'string' && commentId.length <= MAX_ID_LENGTH) && snapshotFields(record.commentSnapshots),
  }
  for (const [section, valid] of Object.entries(sections)) {
    if (Object.hasOwn(data, section) && (!Array.isArray(data[section]) || !data[section].every(valid))) throw new Error(`Invalid backup ${section}`)
  }
  if (Object.hasOwn(data, 'watchStats')) validateBackupWatchStats(data.watchStats)
}
