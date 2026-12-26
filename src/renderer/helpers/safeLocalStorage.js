// Blocked site storage (cookies off, a sandboxed frame, a full quota)
// throws on access, even on reading `localStorage` itself. Preferences kept
// there must degrade to the in-memory state, never break the page.

/**
 * @param {string} key
 * @returns {string | null} null when missing or storage is unavailable
 */
export function getLocalStorageItem(key) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/**
 * @param {string} key
 * @param {string} value
 */
export function setLocalStorageItem(key, value) {
  try {
    localStorage.setItem(key, value)
  } catch {}
}

/** @param {string} key */
export function removeLocalStorageItem(key) {
  try {
    localStorage.removeItem(key)
  } catch {}
}
