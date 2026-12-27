import { TAB_GROUP_ICONS } from '../../tabGroupIcons.js'

// Helpers shared by subscription and playlist groups

// The tab group icons, except the default one that stands for the tab organizer
export const GROUP_ICONS = TAB_GROUP_ICONS.filter(icon => icon !== 'layer-group')

// Long enough for any single emoji, such as flags and ZWJ sequences
export const MAX_EMOJI_LENGTH = 32

/**
 * A GROUP_ICONS value or a custom emoji
 * @typedef {string | { type: 'emoji', value: string }} GroupIcon
 */

/**
 * @param {unknown} icon
 * @returns {{ icon?: GroupIcon }}
 */
export function normalizeGroupIcon(icon) {
  if (GROUP_ICONS.includes(icon)) return { icon }
  if (icon?.type === 'emoji' && typeof icon.value === 'string' && icon.value !== '' &&
    icon.value.length <= MAX_EMOJI_LENGTH) {
    return { icon: { type: 'emoji', value: icon.value } }
  }
  return {}
}

/**
 * The icon prop for FtIcon
 * @param {GroupIcon | undefined | null} icon
 * @returns {[string, string] | { type: 'emoji', value: string } | null}
 */
export function getGroupIconProp(icon) {
  if (icon == null) return null
  return typeof icon === 'string' ? ['fas', icon] : icon
}

// Groups and ID lists arrive from sync and settings imports. A user keeps
// dozens of groups and at most tens of thousands of ordered or grouped IDs
// (a playlist itself holds at most 50,000 videos), so only the first
// entries are examined and an absurd ID is not one to store or match.
const MAX_GROUPS = 1000
// The group editor and the CSV group import cap names at 255 characters,
// so reading saved groups must not cut a name they accepted any shorter.
const MAX_GROUP_NAME_LENGTH = 255
const MAX_GROUP_ID_LENGTH = 128
const MAX_IDS = 50_000
const MAX_ID_LENGTH = 256

/**
 * @param {unknown} value
 * @returns {string[]}
 */
export function normalizeIds(value) {
  return Array.isArray(value)
    ? [...new Set(value.slice(0, MAX_IDS)
        .filter(id => typeof id === 'string' && id !== '' && id.length <= MAX_ID_LENGTH))]
    : []
}

/**
 * Applies an editor's membership changes to the saved members, so members
 * another window or device changed meanwhile stay as they are.
 * @param {string[]} savedIds
 * @param {string[]} addedIds
 * @param {string[]} removedIds
 * @returns {string[]}
 */
export function applyMemberChanges(savedIds, addedIds, removedIds) {
  const removed = new Set(removedIds)
  const kept = savedIds.filter(id => !removed.has(id))
  // A set, not a scan of the kept members per addition: both lists can
  // hold tens of thousands of IDs, which made this quadratic. Adding to
  // the set as additions land also keeps a repeated addition once.
  const seen = new Set(kept)
  for (const id of addedIds) {
    if (!seen.has(id)) {
      seen.add(id)
      kept.push(id)
    }
  }
  return kept
}

/**
 * Groups arrive from sync and settings imports, so only well-formed ones are used.
 * @template {object} T
 * @param {unknown} value
 * @param {(group: any) => T} normalizeFields the group's other fields
 * @param {(id: string) => boolean} [isReservedId]
 * @returns {({ id: string, name: string, icon?: GroupIcon } & T)[]}
 */
export function normalizeGroups(value, normalizeFields, isReservedId = () => false) {
  if (!Array.isArray(value)) return []

  const ids = new Set()
  const groups = []
  for (const group of value.slice(0, MAX_GROUPS)) {
    if (group === null || typeof group !== 'object' ||
      typeof group.id !== 'string' || group.id === '' || group.id.length > MAX_GROUP_ID_LENGTH ||
      ids.has(group.id) || isReservedId(group.id) ||
      typeof group.name !== 'string' || group.name.trim() === '') continue

    ids.add(group.id)
    groups.push({
      id: group.id,
      // The cut can split an emoji in half; its orphaned half is not text
      name: group.name.trim().slice(0, MAX_GROUP_NAME_LENGTH).replace(/[\uD800-\uDBFF]$/, ''),
      ...normalizeFields(group),
      ...normalizeGroupIcon(group.icon),
    })
  }
  return groups
}

/**
 * @template {{ name: string }} T
 * @param {T[]} groups
 * @param {Intl.Collator} collator
 * @returns {T[]}
 */
export function sortGroupsByName(groups, collator) {
  return groups.toSorted((a, b) => collator.compare(a.name, b.name))
}
