// Bounds for the media lists a server, instance, or extractor hands the
// player. A video lists dozens of formats (a few hundred with every dubbed
// audio track), dozens of caption tracks (a few hundred counting every
// manual language and auto-translation), a handful of thumbnails per size,
// and a few dozen recommendations, so a longer list is not one to sweep,
// copy, probe, or build a manifest from whole. The examined entries are
// capped, not just the kept ones, so hostile entries cannot push the
// legitimate ones past the bound either.
export const MAX_MEDIA_FORMATS = 256
export const MAX_CAPTION_TRACKS = 512
export const MAX_THUMBNAILS = 32
// A thumbnail carries a handful of overlays, such as its duration and a
// live badge, so no more are examined looking for one.
export const MAX_THUMBNAIL_OVERLAYS = 32
// An endscreen carries a handful of cards. Every kept one is checked on
// each timeupdate for showing and image preload, rendered while active,
// and looked up for a preferred title, so no more are examined.
export const MAX_ENDSCREEN_ELEMENTS = 32
export const MAX_RECOMMENDED_VIDEOS = 100

// A signed or relayed media, manifest, or subtitle address is far shorter;
// a longer one is not an address to parse, store, or request.
export const MAX_MEDIA_URL_LENGTH = 8192

// The other lists an Invidious instance or Yattee server hands over, bounded
// the same way: only the first entries are examined, so a hostile list is
// not swept, copied, or rendered whole. A video carries dozens of keyword
// tags, a channel a handful of tabs and tags, dozens of latest videos and
// featured channels, at most one region code per country, and a music
// section crediting a handful of songs (a long compilation, dozens).
export const MAX_VIDEO_KEYWORDS = 100
export const MAX_MUSIC_TRACKS = 100
// A description section lists a handful of games, people, or playlists.
export const MAX_DESCRIPTION_SECTION_ITEMS = 100
// A structured description carries a handful of sections (title, body,
// games, music, people, a course), like a channel's tabs, so no more
// sections than that are examined across every type: sections of a type
// a parser skips spend the bound too, instead of being swept whole
// before a later section is reached.
export const MAX_DESCRIPTION_SECTIONS = 32
// A watch page carries a handful of engagement panels (the structured
// description, transcript, chapters, comments), like its description
// sections, so a panel past that many is not swept for.
export const MAX_ENGAGEMENT_PANELS = 32
// The primary column of a watch page lists a handful of results (the
// title, description, summary, and comments among them), so no more
// than a page of entries is examined or copied looking for one.
export const MAX_WATCH_RESULTS = 100
// A video summary or information panel is a handful of paragraphs, a
// watch page a handful of information panels, and a music hero card's
// body a handful of items whose metadata rows carry a handful of parts,
// like the description sections above, so no more of any of them is
// examined, joined, or rendered.
export const MAX_SUMMARY_PARAGRAPHS = 32
export const MAX_INFO_PANELS = 32
export const MAX_HERO_CARD_ITEMS = 32
export const MAX_METADATA_PARTS = 32
export const MAX_CHANNEL_TABS = 32
// A channel's home tab carries a handful of shelves, like its tabs, so
// no more sections than that are examined; each shelf's entries are
// bounded as a page of entries, below.
export const MAX_CHANNEL_HOME_SECTIONS = 32
export const MAX_CHANNEL_TAGS = 100
export const MAX_ALLOWED_REGIONS = 256
export const MAX_LATEST_VIDEOS = 100
export const MAX_RELATED_CHANNELS = 100
// A community post carries a handful of images or poll choices.
export const MAX_POST_ATTACHMENTS = 32

// Lists the server pages by continuation or page number: a channel tab,
// channel search, search, hashtag, and community posts each return a few
// dozen entries a page. The bound is per page and the continuation is left
// as sent, so the next page still loads; entries past the bound on one
// oversized page are skipped, not accumulated.
export const MAX_PAGE_ENTRIES = 100
// A page of comments or replies holds more: a reply page can carry 120
// entries, past the hundred a thread shows at once, and entries cut here
// stay out of reach because the continuation already points past them. The
// bound still caps a hostile page, at twice the shown step.
export const MAX_COMMENT_PAGE_ENTRIES = 200
// Invidious playlist pages advance by 100 positions but may hold up to 200
// entries (see hasMoreInvidiousPlaylistPages), so a page is examined whole.
export const MAX_PLAYLIST_PAGE_VIDEOS = 200
// A Yattee server returns a whole playlist at once instead of paging it. A
// playlist a user made holds at most 5000 videos, but a channel's uploads
// list and other automatic playlists run past that, and the other backends
// page through all of them, so the bound sits where the response size cap
// already cuts a list of real entries off.
export const MAX_PLAYLIST_VIDEOS = 50_000

/**
 * @template T
 * @param {T[] | unknown} value
 * @param {number} limit
 * @returns {T[]} the first entries of a list field, or none for another shape
 */
export function limitMediaList(value, limit) {
  return Array.isArray(value) ? value.slice(0, limit) : []
}

/**
 * @param {unknown} value
 * @returns {string | null} the address, unless it is missing or past the bound
 */
export function boundedMediaUrl(value) {
  return typeof value === 'string' && value !== '' && value.length <= MAX_MEDIA_URL_LENGTH
    ? value
    : null
}
