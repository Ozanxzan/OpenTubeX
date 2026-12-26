import store from '../store/index'
import { normalizeServerUrl } from '../../apiBackends'
import { capacitorHttpFetch } from './api/capacitor-http'
import { MAX_PLATFORM_RESPONSE_BYTES, readLimitedText } from '../../platforms/request.js'

/**
 * Hard-coded list of well-known Return YouTube Dislike API instances.
 * Returns the list of currently known public instances so that users can pick
 * one in the settings instead of having to remember/type the URL.
 *
 * @returns {string[]}
 */
export function getRYDInstances() {
  return [
    'https://ryd-proxy.kavin.rocks',
    'https://returnyoutubedislikeapi.com'
  ]
}

/**
 * Fetches the dislike count for a video using the Return YouTube Dislike API
 * (or a compatible proxy) configured in the user settings.
 *
 * @param {string} videoId
 * @returns {Promise<number>} The dislike count reported by the API, or `NaN`
 *   if the response did not contain a valid number.
 */
export async function getVideoDislikes(videoId) {
  // An imported or synced value can be empty or carry a query; the
  // default instance answers instead of a request to the app itself.
  const url = normalizeServerUrl(store.getters.getReturnYouTubeDislikesUrl).replace(/\/votes$/i, '') ||
    'https://ryd-proxy.kavin.rocks'

  let requestUrl
  // The official API has a different URL scheme to the proxies
  if (new URL(url).hostname.replace('www.', '') === 'returnyoutubedislikeapi.com') {
    requestUrl = `https://returnyoutubedislikeapi.com/Votes?videoId=${encodeURIComponent(videoId)}`
  } else {
    requestUrl = `${url}/votes/${encodeURIComponent(videoId)}`
  }

  // Some instances, including the default proxy, send no CORS headers,
  // so the mobile WebView has to use the native HTTP client.
  const response = await (process.env.IS_CAPACITOR
    ? capacitorHttpFetch(requestUrl, { allowHttp: true })
    : fetch(requestUrl))
    .then(async res => JSON.parse(await readLimitedText(res, MAX_PLATFORM_RESPONSE_BYTES)))

  return response.dislikes
}
