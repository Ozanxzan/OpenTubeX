// Blocked site storage (cookies off, a sandboxed frame, a full quota)
// throws on access, even on reading `localStorage` itself. Preferences kept
// there must degrade to the in-memory state, never break the page.

/**
 * The storage itself, for code that takes one as a parameter and handles
 * its errors itself. Reading `localStorage` can throw when site data is
 * blocked, and `typeof localStorage` does not guard that.
 * @returns {Storage | null} null when storage is unavailable
 */
export function getLocalStorage() {
  try {
    return localStorage ?? null
  } catch {
    return null
  }
}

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
 * @returns {boolean} whether the value was saved, for callers that must not
 *   go on without it
 */
export function setLocalStorageItem(key, value) {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

/** @param {string} key */
export function removeLocalStorageItem(key) {
  try {
    localStorage.removeItem(key)
  } catch {}
}

/**
 * Session storage throws the same way when site data is blocked, and its
 * writes throw on a full quota. The memos kept there (playback fallbacks,
 * paging limits, the last tab) must degrade the same way.
 * @param {string} key
 * @returns {string | null} null when missing or storage is unavailable
 */
export function getSessionStorageItem(key) {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

/**
 * @param {string} key
 * @param {string} value
 */
export function setSessionStorageItem(key, value) {
  try {
    sessionStorage.setItem(key, value)
  } catch {}
}

/** @param {string} key */
export function removeSessionStorageItem(key) {
  try {
    sessionStorage.removeItem(key)
  } catch {}
}

export function clearSessionStorage() {
  try {
    sessionStorage.clear()
  } catch {}
}
