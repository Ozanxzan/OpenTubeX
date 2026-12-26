// Card avatars render at 24px (FtChannelAvatar), so 96px covers them at
// triple density with UI scaling. Results often carry a 512px avatar, which
// a feed of distinct channels would otherwise download once per card.
const CARD_AVATAR_SIZE = 96

/**
 * The same avatar at card size, when its URL carries a larger Google size
 * parameter (`=s512`, `=s176-c-k-...`). Smaller sizes stay as they are.
 * @param {string} url
 * @returns {string}
 */
export function getCardChannelAvatarUrl(url) {
  // The size parameter sits in the path; a query value that looks like one
  // (`?size=s512`) belongs to the server and stays untouched.
  const queryStart = url.search(/[?#]/)
  const path = queryStart === -1 ? url : url.slice(0, queryStart)
  const suffix = queryStart === -1 ? '' : url.slice(queryStart)
  return path.replace(/=s(\d+)(?=-|$)/, (match, size) =>
    Number(size) > CARD_AVATAR_SIZE ? `=s${CARD_AVATAR_SIZE}` : match) + suffix
}

/**
 * The smallest supplied thumbnail that covers the card slot, or the largest
 * supplied one when none does. Entries without a usable width keep the
 * previous last-entry choice, and broken entries do not hide usable ones.
 * @param {unknown} thumbnails
 * @returns {string | null}
 */
function pickCardThumbnail(thumbnails) {
  if (!Array.isArray(thumbnails)) return null
  const usable = thumbnails.filter(thumbnail =>
    thumbnail && typeof thumbnail.url === 'string' && thumbnail.url !== '')
  if (usable.length === 0) return null
  const sized = usable.filter(thumbnail => Number.isFinite(thumbnail.width) && thumbnail.width > 0)
  if (sized.length === 0) return usable.at(-1).url
  const covering = sized.filter(thumbnail => thumbnail.width >= CARD_AVATAR_SIZE)
  const pick = covering.length > 0
    ? covering.reduce((smallest, thumbnail) => thumbnail.width < smallest.width ? thumbnail : smallest)
    : sized.reduce((largest, thumbnail) => thumbnail.width > largest.width ? thumbnail : largest)
  return pick.url
}

/**
 * Returns the channel avatar included with a normalized or local result,
 * sized for the card slot it renders in.
 * @param {object | null | undefined} result
 * @returns {string | null}
 */
export function getResultAuthorThumbnailUrl(result) {
  const url = [result?.authorThumbnailUrl, pickCardThumbnail(result?.authorThumbnails), result?.author?.best_thumbnail?.url]
    .find(candidate => typeof candidate === 'string' && candidate !== '')

  if (url === undefined) {
    return null
  }

  return getCardChannelAvatarUrl(url.startsWith('//') ? `https:${url}` : url)
}
