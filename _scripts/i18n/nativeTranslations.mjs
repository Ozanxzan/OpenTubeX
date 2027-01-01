import { readFileSync } from 'node:fs'
import { load } from 'js-yaml'

// Native strings outside the renderer (permission prompts, home screen widgets) reuse the
// human translations, falling back to the AI overlays.
export const root = new URL('../../', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')

export const locales = JSON.parse(read('static/locales/activeLocales.json'))

export function loadTranslator(locale) {
  // The renderer's composition order: the locale's human catalog, its base
  // locale's human catalog, then the AI overlays in the same order.
  const baseLocale = locale.split('-')[0]
  const hasBaseLocale = baseLocale !== locale && locales.includes(baseLocale)
  const loadOptional = path => {
    try { return load(read(path)) ?? {} } catch (error) {
      if (error.code !== 'ENOENT') throw error
      return null
    }
  }
  const catalogs = [load(read(`static/locales/${locale}.yaml`))]
  if (hasBaseLocale) catalogs.push(load(read(`static/locales/${baseLocale}.yaml`)))
  // en-GB has no AI overlay and falls back to en-US
  if (locale === 'en-GB') {
    catalogs.push(load(read('static/locales/en-US.yaml')))
  } else {
    const overlay = loadOptional(`static/locales/ai/${locale}.yaml`)
    if (overlay) catalogs.push(overlay)
    if (hasBaseLocale) {
      const baseOverlay = loadOptional(`static/locales/ai/${baseLocale}.yaml`)
      if (baseOverlay) catalogs.push(baseOverlay)
    }
  }
  return (...path) => {
    for (const catalog of catalogs) {
      // Own string leaves only: inherited members such as `toString` are
      // not translations, and a subtree is not a message.
      const message = path.reduce(
        (value, key) => value && typeof value === 'object' && Object.hasOwn(value, key) ? value[key] : undefined,
        catalog
      )
      if (typeof message === 'string' && message) return message
    }
    throw new Error(`Missing ${path.join(' > ')} translation: ${locale}`)
  }
}

// Android resource names mapped to their keys under "Home Widgets".
export const homeWidgetStrings = {
  widget_continue_watching_name: 'Continue Watching',
  widget_continue_watching_description: 'Continue Watching Description',
  widget_continue_watching_empty: 'Continue Watching Empty',
  widget_quick_access_name: 'Quick Access',
  widget_quick_access_description: 'Quick Access Description',
  widget_quick_access_choose: 'Choose Pages',
  widget_quick_access_pages: 'Pages',
  widget_search: 'Search',
  widget_subscriptions: 'Subscriptions',
  widget_watch_later: 'Watch Later',
  widget_history: 'History',
  widget_playlists: 'Playlists',
  widget_downloads: 'Downloads',
  widget_watch_time_name: 'Watch Time',
  widget_watch_time_description: 'Watch Time Description',
  widget_today: 'Today',
  widget_last_7_days: 'Last 7 Days',
  widget_recent_downloads_name: 'Recent Downloads',
  widget_recent_downloads_description: 'Recent Downloads Description',
  widget_recent_downloads_empty: 'Recent Downloads Empty'
}

// Android resource names mapped to their keys under "Share Menu". The iOS
// share extension uses all of them.
export const shareMenuStrings = {
  share_save_to_favorites: 'Save to Favorites',
  share_save_to_watch_later: 'Save to Watch Later',
  share_save_to_playlist: 'Save to Playlist',
  share_add_to_queue: 'Add to Queue',
  share_download: 'Download'
}

// Keys under "Share Menu" that the iOS share extension shows. It uses the en-US
// messages as its keys, like the widgets.
export const shareExtensionStrings = [
  'Save to Favorites',
  'Save to Playlist',
  'Save to Named Playlist',
  'Add to Queue',
  'Download',
  'Open',
  'Cancel',
  'No Link',
  'Queued'
]

// Android resource names mapped to their keys under "App Lock".
export const appLockStrings = {
  app_lock_locked: 'Locked',
  app_lock_unlock: 'Unlock',
  app_lock_prompt_title: 'Prompt Title'
}

// Android resource names mapped to top-level keys. The outdated WebView
// warning appears before the renderer starts, see OutdatedWebView.java.
export const outdatedWebViewStrings = {
  outdated_webview_message: 'Outdated WebView',
  outdated_webview_update: 'Update WebView',
  outdated_webview_dismiss: 'Dismiss'
}

// What the bridge app in android/youtube-bridge shows once OpenTubeX is gone.
export const youTubeBridgeStrings = {
  app_missing: 'Install OpenTubeX'
}
