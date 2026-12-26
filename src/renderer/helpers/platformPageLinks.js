import { reactive } from 'vue'

import store from '../store/index'
import { findFollowedChannel } from './platformFeed'
import { getTabShareLink } from './share'
import { getPlatform } from '../../platforms/index'
import { findPlatformMetadata } from '../../platforms/routes'
import { isYtDlpMediaUrl } from '../../ytDlpMediaUrl.js'

const PLATFORM_PAGE_PATHS = ['/external-channel', '/external-playlist', '/external-category']
// Far more pages than tabs stay open, so only long sessions forget the oldest
const MAX_LOADED_LINKS = 500

/**
 * The web addresses of the channels, playlists and categories of other
 * platforms that pages loaded, by their route, most recently loaded last.
 * Their IDs, like Twitch's numeric ones, don't always tell the address.
 * @type {Map<string, string>}
 */
const loadedLinks = reactive(new Map())

/**
 * @param {string | null | undefined} route
 * @returns {{ key: string, path: string, platform: string, id: string } | null}
 */
function parsePlatformPageRoute(route) {
  const [path, query = ''] = route?.split('#')[0].split('?') ?? []
  if (!PLATFORM_PAGE_PATHS.includes(path)) return null
  const params = new URLSearchParams(query)
  const platform = params.get('platform')
  const id = params.get('id')
  if (!platform || !id) return null
  // Channel IDs of platforms like PeerTube don't depend on case, so a route
  // under another spelling of the same channel finds the loaded link
  const keyId = path === '/external-channel' && findPlatformMetadata(platform)?.caseInsensitiveIds
    ? id.toLowerCase()
    : id
  return { key: `${path}\n${platform}\n${keyId}`, path, platform, id }
}

/**
 * Records the web address of the page a route of another platform shows.
 * @param {string} route
 * @param {unknown} url
 */
export function rememberPlatformPageLink(route, url) {
  const page = parsePlatformPageRoute(route)
  if (!page || !isYtDlpMediaUrl(url)) return
  loadedLinks.delete(page.key)
  loadedLinks.set(page.key, /** @type {string} */ (url))
  if (loadedLinks.size > MAX_LOADED_LINKS) loadedLinks.delete(loadedLinks.keys().next().value)
}

/**
 * The web address of the channel, playlist or category of another platform
 * that a route shows, where its page loaded or the channel is followed or pinned.
 * @param {string | null | undefined} route
 * @returns {string | null}
 */
export function getPlatformPageLink(route) {
  const page = parsePlatformPageRoute(route)
  if (!page) return null
  const loaded = loadedLinks.get(page.key)
  if (loaded || page.path !== '/external-channel') return loaded ?? null

  // Tabs restored without loading their page yet
  const followedUrl = findFollowedChannel(page.platform, page.id)?.url
  if (isYtDlpMediaUrl(followedUrl)) return followedUrl
  const platform = getPlatform(page.platform)
  const sameId = other => findPlatformMetadata(page.platform)?.caseInsensitiveIds
    ? typeof other === 'string' && other.toLowerCase() === page.id.toLowerCase()
    : other === page.id
  const pinnedUrl = store.getters.getPinnedChannels.find(channel => channel.platform === page.platform &&
    (sameId(channel.channelId) || (channel.url && sameId(platform?.parseChannelUrl(channel.url)))))?.url
  return isYtDlpMediaUrl(pinnedUrl) ? pinnedUrl : null
}

/**
 * The link to copy for a tab's route: its YouTube address, or the address of
 * the media, channel, playlist or category of another site.
 * @param {string | null | undefined} route
 * @returns {{ url: string, isYouTube: boolean } | null}
 */
export function getTabLink(route) {
  const link = getTabShareLink(route)
  if (link) return link
  const url = getPlatformPageLink(route)
  return url ? { url, isYouTube: false } : null
}
