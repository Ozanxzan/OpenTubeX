import { formatNumber } from './utils'

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'

  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB']
  let unitIndex = Math.min(Math.max(Math.floor(Math.log(bytes) / Math.log(1024)), 0), units.length - 1)
  let value = bytes / (1024 ** unitIndex)

  // A value just under the next unit rounds up to 1,024 of this one at
  // zero fraction digits, so promote it instead of showing "1,024 KiB"
  // for a download a few bytes short of 1 MiB.
  if (value >= 1023.5 && unitIndex < units.length - 1) {
    unitIndex++
    value /= 1024
  }

  return `${formatNumber(value, { maximumFractionDigits: value < 10 ? 1 : 0 })} ${units[unitIndex]}`
}
