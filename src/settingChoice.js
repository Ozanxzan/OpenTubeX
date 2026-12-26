// @ts-check

/**
 * The choice a saved value names, whatever its case, or the fallback when it
 * names none the picker offers. The picker shows it this way, so a process
 * acting on the saved value reads it the same way: an imported `MANAGED`
 * must not show as the managed source while the system one runs.
 * @param {unknown} value
 * @param {string[]} choices
 * @param {string} fallback
 * @returns {string}
 */
export function normalizeSettingChoice(value, choices, fallback) {
  if (typeof value !== 'string') return fallback
  const normalized = value.trim().toLowerCase()
  return choices.find(choice => choice.toLowerCase() === normalized) ?? fallback
}

// The advanced pickers whose choices another process also acts on, so the
// picker and that process name the same choices. The external players are
// the values in `static/external-player-map.json` besides none.
export const EXTERNAL_PLAYER_CHOICES = [
  'mpv', 'vlc', 'iina', 'smplayer', 'mpc-be', 'mpc-hc', 'potplayer',
  'clapper', 'celluloid', 'haruna'
]
export const PROXY_PROTOCOL_CHOICES = ['http', 'https', 'socks4', 'socks5']

/**
 * The cookie browser a saved value names, or none where it names no browser
 * at all. Its picker lists the installed yt-dlp's own browsers, so a browser
 * a newer yt-dlp adds is a choice here too instead of a fixed list discarding
 * it; a value that is not a browser name, such as one that is not text, is
 * none in the picker and in the argument alike.
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeYtDlpCookieBrowser(value) {
  if (typeof value !== 'string') return ''
  const browser = value.trim().toLowerCase()
  return /^[a-z0-9_-]+$/.test(browser) ? browser : ''
}
