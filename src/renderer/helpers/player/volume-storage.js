import { getLocalStorageItem } from '../safeLocalStorage.js'
import { readStoredJson, writeStored } from '../deviceStorage.js'

const VOLUME_KEY = 'playerVolume'
const MUTED_KEY = 'playerMuted'
const DEVICE_VOLUMES_KEY = 'playerVolumePerOutputDevice'
// Output devices come and go (virtual sinks, docks, renamed hardware), so
// only the most recently used ones keep a volume instead of growing forever.
const MAX_DEVICE_VOLUMES = 50

/**
 * Only a plain map of usable volumes: a corrupt string or array would
 * otherwise answer lookups with its length or an index, and a device never
 * stores 0, so a non-positive or non-finite entry is corrupt too.
 * @returns {Record<string, number>}
 */
function getDeviceVolumes() {
  const stored = readStoredJson(DEVICE_VOLUMES_KEY)
  if (stored === null || typeof stored !== 'object' || Array.isArray(stored)) return {}

  return Object.fromEntries(
    Object.entries(stored)
      .filter(([, volume]) => Number.isFinite(volume) && volume > 0)
      .map(([device, volume]) => [device, Math.min(1, volume)])
  )
}

/**
 * The volume last used on the output device. A device without one gets the
 * volume last used on any device.
 * @param {string | null} device `null` if it's unknown
 * @returns {{ volume: number, muted: boolean } | null}
 */
export function getRememberedPlayerVolume(device) {
  const deviceVolume = device === null ? undefined : getDeviceVolumes()[device]
  const volume = typeof deviceVolume === 'number'
    ? deviceVolume
    : parseFloat(getLocalStorageItem(VOLUME_KEY))
  if (!Number.isFinite(volume) || volume < 0) {
    return null
  }

  return {
    volume: Math.min(1, volume),
    muted: getLocalStorageItem(MUTED_KEY) === 'true'
  }
}

/**
 * A device doesn't get a volume of 0, which would silence an unmuted video when switching to it.
 * @param {number} volume
 * @param {boolean} muted
 * @param {string | null} device `null` if it's unknown
 */
export function setRememberedPlayerVolume(volume, muted, device) {
  if (!Number.isFinite(volume)) return

  const clampedVolume = Math.min(1, Math.max(0, volume))
  writeStored(VOLUME_KEY, clampedVolume.toString())
  writeStored(MUTED_KEY, String(muted))
  if (device !== null && clampedVolume > 0) {
    // Reinsert so the device counts as most recently used; fromEntries keeps
    // a device literally named `__proto__` an own entry instead of a setter.
    const entries = Object.entries(getDeviceVolumes()).filter(([name]) => name !== device)
    entries.push([device, clampedVolume])
    writeStored(DEVICE_VOLUMES_KEY, JSON.stringify(Object.fromEntries(entries.slice(-MAX_DEVICE_VOLUMES))))
  }
}
