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
 * The proxy host a saved value names, or the fallback when it names none.
 * The host field is free text, so an imported or synced value can hold
 * anything: a non-string crashed the URL builder, and a value such as
 * `127.0.0.1@evil.example` silently made the part after the `@` the proxy
 * host. Only a plain host name or IP address survives, in the canonical
 * form a URL carries it (lowercase, punycoded, IPv6 without brackets).
 * @param {unknown} value
 * @param {string} [fallback]
 * @returns {string}
 */
export function normalizeProxyHostname(value, fallback = '127.0.0.1') {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  const bracketed = trimmed.startsWith('[') && trimmed.endsWith(']')
  const host = bracketed ? trimmed.slice(1, -1) : trimmed
  // Anything that would change the structure of a URL built around the
  // host (credentials, a port, a path) or decode into another host.
  if (host.length === 0 || host.length > 253 || /[\s/?#\\@%]/.test(host)) return fallback
  if (bracketed && !host.includes(':')) return fallback

  try {
    if (host.includes(':')) {
      return new URL(`http://[${host}]`).hostname.slice(1, -1)
    }
    const url = new URL(`http://${host}`)
    if (url.port !== '' || url.username !== '' || url.password !== '' ||
      url.pathname !== '/' || url.search !== '' || url.hash !== '') {
      return fallback
    }
    // A URL keeps punctuation such as `;`, `,` and `=` in a host name, but
    // Chromium reads those as proxy-rule structure, and Android's IDN check
    // rejects them and empty or over-long labels outright. Underscores stay:
    // LAN names use them. One trailing dot stays: it names the same host.
    const hostname = url.hostname
    const labels = hostname.endsWith('.') ? hostname.slice(0, -1).split('.') : hostname.split('.')
    if (hostname.length > 253 || labels.some(label => !/^[a-z0-9_-]{1,63}$/.test(label))) {
      return fallback
    }
    return hostname || fallback
  } catch {
    return fallback
  }
}

/**
 * The proxy port a saved value names, or the fallback when it names none.
 * A port such as `9050@evil.example` made the part after the `@` the proxy
 * host, and one past 65535 made the whole proxy URL invalid.
 * @param {unknown} value
 * @param {string} [fallback]
 * @returns {string}
 */
export function normalizeProxyPort(value, fallback = '9050') {
  const text = typeof value === 'number'
    ? String(value)
    : typeof value === 'string' ? value.trim() : ''
  if (!/^\d+$/.test(text)) return fallback
  const port = Number(text)
  return port >= 1 && port <= 65535 ? String(port) : fallback
}

/**
 * A saved proxy host as a URL authority carries it, brackets around IPv6.
 * @param {unknown} value
 * @returns {string}
 */
export function proxyHostnameForUrl(value) {
  const hostname = normalizeProxyHostname(value)
  return hostname.includes(':') ? `[${hostname}]` : hostname
}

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
