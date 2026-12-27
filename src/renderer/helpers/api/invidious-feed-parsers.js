import { calculatePublishedDate, normalizeChannelHandle, parseViewCountText } from '../feed-metadata.js'
import { withYouTubeTextLanguage } from '../youtube-text.js'
import { boundedMediaUrl, limitMediaList, MAX_PAGE_ENTRIES, MAX_POST_ATTACHMENTS, MAX_THUMBNAILS } from '../../../mediaLimits.js'
import { count, dateTimestamp, MAX_DISPLAY_NAME_LENGTH, MAX_TITLE_LENGTH } from '../../../platforms/normalize.js'

// The lists an instance sends are bounded by count, but a page of entries
// with absurd text fields still fills the response cap, and subscription
// entries are cached and indexed whole. A title or name is cut like the
// platform lists', a description to the longest YouTube allows, and a post
// or comment to twice the longest comment YouTube allows, so the HTML
// around its links still fits.
export const MAX_ENTRY_DESCRIPTION_LENGTH = 5000
export const MAX_POST_TEXT_LENGTH = 20_000

const ENTRY_TEXT_LIMITS = [
  ['title', MAX_TITLE_LENGTH],
  ['author', MAX_DISPLAY_NAME_LENGTH],
  ['name', MAX_DISPLAY_NAME_LENGTH],
  ['channelName', MAX_DISPLAY_NAME_LENGTH],
  ['description', MAX_ENTRY_DESCRIPTION_LENGTH],
  ['descriptionShort', MAX_TITLE_LENGTH],
  ['postText', MAX_POST_TEXT_LENGTH],
  ['text', MAX_POST_TEXT_LENGTH],
  ['translationText', MAX_POST_TEXT_LENGTH],
  ['body', MAX_ENTRY_DESCRIPTION_LENGTH],
  ['explanation', MAX_ENTRY_DESCRIPTION_LENGTH],
  ['disclaimer', MAX_ENTRY_DESCRIPTION_LENGTH],
  ['itemCountText', MAX_TITLE_LENGTH],
  ['subscriberText', MAX_TITLE_LENGTH],
  ['subCountText', MAX_TITLE_LENGTH],
  ['publishedText', MAX_TITLE_LENGTH],
  ['viewCountText', MAX_TITLE_LENGTH],
  ['subtitle', MAX_TITLE_LENGTH],
  ['genre', MAX_TITLE_LENGTH],
  ['label', MAX_TITLE_LENGTH],
  ['attribution', MAX_TITLE_LENGTH],
  ['source', MAX_TITLE_LENGTH],
  ['badge', MAX_TITLE_LENGTH],
]

/**
 * @param {unknown} value
 * @param {number} maxLength
 * @returns {unknown} the string cut to `maxLength`, other shapes unchanged
 */
export function boundEntryTextValue(value, maxLength) {
  // The cut can split an emoji in half; its orphaned half is not text
  return typeof value === 'string' && value.length > maxLength
    ? value.slice(0, maxLength).replace(/[\uD800-\uDBFF]$/, '')
    : value
}

/**
 * A video length in seconds, as a number or as text. The cards show a
 * string length whole, so another shape is no length at all: '' is the
 * unknown length the local entries use, which lets a card fall back to
 * the length its history record saved.
 * @param {{ lengthSeconds?: unknown }} video
 */
export function normalizeLengthSeconds(video) {
  if (!('lengthSeconds' in video)) return
  const seconds = typeof video.lengthSeconds === 'string' &&
    /^\d+(\.\d+)?$/.test(video.lengthSeconds.trim())
    ? Number(video.lengthSeconds)
    : video.lengthSeconds
  video.lengthSeconds = count(seconds) ?? ''
}

/**
 * The counts of one feed, search, or playlist entry, in place. The cards
 * pass a count to the plural choice and format it whole, so a fraction
 * throws in some locales until floored, a huge number labels hundreds
 * of characters, and a playlist card renders a string count entire. A broken subscriber
 * or view total hides its row (null); a broken video, channel, or view
 * count is unknown (undefined), except a playlist's -1 video or view
 * count, which its card shows as ∞ or hides. A view count can arrive as
 * compact text, which is read before it is checked.
 * @param {Record<string, unknown>} entry
 */
export function normalizeEntryCounts(entry) {
  if (!entry || typeof entry !== 'object') return entry
  // Playlist entries from a channel tab can lack a type; another entry
  // that merely carries a playlistId is not one.
  const isPlaylist = entry.type === 'playlist' || (entry.type == null && 'playlistId' in entry)
  for (const field of ['subCount', 'totalViews', 'likeCount', 'dislikeCount']) {
    if (field in entry) entry[field] = count(entry[field]) ?? null
  }
  for (const field of ['videoCount', 'channelCount']) {
    if (field in entry) {
      entry[field] = count(entry[field]) ??
        (field === 'videoCount' && isPlaylist && entry[field] === -1 ? -1 : undefined)
    }
  }
  if ('viewCount' in entry) {
    const views = typeof entry.viewCount === 'string'
      ? withYouTubeTextLanguage('en', () => parseViewCountText(entry.viewCount))
      : entry.viewCount
    entry.viewCount = count(views) ?? (isPlaylist && entry.viewCount === -1 ? -1 : undefined)
  }
  return entry
}

/** Cuts the text fields of one feed, search, or playlist entry in place. */
export function boundInvidiousEntryText(entry) {
  if (!entry || typeof entry !== 'object') return entry
  for (const [field, maxLength] of ENTRY_TEXT_LIMITS) {
    if (field in entry) entry[field] = boundEntryTextValue(entry[field], maxLength)
  }
  // A handle is not cut, as a cut one names nothing, so one that is not a
  // handle at all is dropped instead of reaching the card and the profile.
  for (const field of ['handle', 'channelHandle']) {
    if (field in entry && entry[field] !== undefined) entry[field] = normalizeChannelHandle(entry[field])
  }
  return entry
}

/**
 * @param {() => string} instanceUrl
 * @param {() => boolean} proxyImages whether the server proxies YouTube's images, Yattee servers don't
 */
export function createInvidiousFeedParsers(instanceUrl, proxyImages = () => true) {
  /**
   * @param {string} url
   * @param {string?} currentInstance
   * @returns {string?}
   */
  function youtubeImageUrlToInvidious(url, currentInstance = null) {
    if (typeof url !== 'string') {
      return null
    }

    // Can be prefixed with `https://` or `//` (protocol relative)
    if (url.startsWith('//')) {
      url = 'https:' + url
    }

    if (currentInstance === null) {
      if (!proxyImages()) {
        return boundedMediaUrl(url)
      }
      currentInstance = instanceUrl()
    }
    // An address past the media bound is no address, like a missing one;
    // the rewritten address is what gets stored and requested.
    return boundedMediaUrl(url.replace(/^https:\/\/(?:yt[34]\.ggpht\.com|yt3\.googleusercontent\.com|i\d*\.ytimg\.com)(?=[/?#]|$)/, `${currentInstance}/ggpht`))
  }

  /**
   * Normalizes a raw Invidious channel response fetched by an Android worker.
   * @param {'videos' | 'shorts' | 'live' | 'posts'} feedType
   * @param {object} response
   * @param {string} channelId
   * @returns {object[]}
   */
  function normalizeInvidiousSubscriptionFeed(feedType, response, channelId) {
    if (feedType === 'posts') {
      return limitMediaList(response?.comments, MAX_PAGE_ENTRIES)
        .map(parseInvidiousCommunityData)
    }

    const videos = limitMediaList(response?.videos, MAX_PAGE_ENTRIES)
      .filter(video => video && typeof video === 'object')
    videos.forEach(boundInvidiousEntryText)
    // These entries are cached whole, so their thumbnail lists get the
    // same bound the main-thread lists get in boundEntryLists; without it
    // one page could cache a hundred thousand thumbnail addresses.
    videos.forEach(boundEntryThumbnails)
    if (feedType === 'shorts') {
      videos.forEach(video => {
        normalizeEntryCounts(video)
        normalizeLengthSeconds(video)
        video.isUpcoming = false
        video.isShort = true
        delete video.published
        delete video.premiereTimestamp
      })
    } else {
      normalizeManyInvidiousVideosAttributes(videos, channelId)
      setMultiplePublishedTimestamps(videos)
    }
    return videos
  }

  // Instances can leave fields out or send them in another shape; one such
  // post must not take the whole feed page down with it.
  function parseInvidiousThumbnails(thumbnails) {
    return Array.isArray(thumbnails)
      ? thumbnails.slice(0, MAX_THUMBNAILS).filter(thumbnail => thumbnail && typeof thumbnail === 'object').map(thumbnail => {
          thumbnail.url = youtubeImageUrlToInvidious(thumbnail.url)
          return thumbnail
        })
      : []
  }

  /** The thumbnail lists of one retained entry, bounded without rewriting. */
  function boundEntryThumbnails(entry) {
    for (const field of ['videoThumbnails', 'authorThumbnails']) {
      if (field in entry) {
        // Another shape is no list at all; keeping it would cache it whole.
        entry[field] = Array.isArray(entry[field])
          ? entry[field].slice(0, MAX_THUMBNAILS)
              .filter(thumbnail => thumbnail && typeof thumbnail === 'object' && boundedMediaUrl(thumbnail.url) !== null)
          : []
      }
    }
  }

  function parseInvidiousCommunityData(data) {
    if (!data || typeof data !== 'object') data = {}
    return {
      // use #/ to support channel YT links.
      // ex post: https://www.youtube.com/post/UgkxMpGt1SVlHwA1afwqDr2DZLn-hmJJQqKo
      postText: typeof data.contentHtml === 'string'
        ? boundEntryTextValue(data.contentHtml, MAX_POST_TEXT_LENGTH).replaceAll('href="/', 'href="#/')
        : '',
      postId: data.commentId,
      authorThumbnails: parseInvidiousThumbnails(data.authorThumbnails),
      publishedTime: calculatePublishedDate(data.publishedText),
      voteCount: count(data.likeCount),
      postContent: parseInvidiousCommunityAttachments(data.attachment),
      commentCount: count(data.replyCount) ?? null,
      authorId: data.authorId,
      author: boundEntryTextValue(data.author, MAX_DISPLAY_NAME_LENGTH),
      type: 'community'
    }
  }

  function parseInvidiousCommunityAttachments(data) {
    if (!data || typeof data !== 'object') {
      return null
    }

    // I've only seen this appear when a video was made private.
    // This is not currently supported on local api.
    if (data.error) {
      return {
        type: 'error',
        message: boundEntryTextValue(data.error, MAX_TITLE_LENGTH)
      }
    }

    if (data.type === 'image') {
      return {
        type: data.type,
        content: parseInvidiousThumbnails(data.imageThumbnails)
      }
    }

    if (data.type === 'video') {
      boundInvidiousEntryText(data)
      normalizeEntryCounts(data)
      normalizeLengthSeconds(data)
      data.videoThumbnails = parseInvidiousThumbnails(data.videoThumbnails)
      if ('authorThumbnails' in data) {
        data.authorThumbnails = parseInvidiousThumbnails(data.authorThumbnails)
      }
      return {
        type: data.type,
        content: data
      }
    }

    if (data.type === 'multiImage') {
      const content = limitMediaList(data.images, MAX_POST_ATTACHMENTS).map(parseInvidiousThumbnails)
      return {
        type: 'multiImage',
        content: content
      }
    }

    // https://github.com/iv-org/invidious/pull/3635/files
    if (data.type === 'poll') {
      return {
        type: 'poll',
        totalVotes: count(data.totalVotes) ?? 0,
        content: limitMediaList(data.choices, MAX_POST_ATTACHMENTS).map(choice => {
          return {
            text: boundEntryTextValue(choice?.text, MAX_TITLE_LENGTH),
            image: Array.isArray(choice?.image) ? parseInvidiousThumbnails(choice.image) : undefined
          }
        })
      }
    }

    if (data.type === 'quiz') {
      return {
        type: 'quiz',
        totalVotes: count(data.totalVotes) ?? 0,
        content: limitMediaList(data.choices, MAX_POST_ATTACHMENTS).map(choice => {
          return {
            text: boundEntryTextValue(choice?.text, MAX_TITLE_LENGTH),
            isCorrect: choice?.isCorrect,
            image: Array.isArray(choice?.image) ? parseInvidiousThumbnails(choice.image) : undefined
          }
        })
      }
    }

    if (data.type === 'playlist') {
      boundInvidiousEntryText(data)
      normalizeEntryCounts(data)
      boundEntryThumbnails(data)
      if ('playlistThumbnail' in data) {
        data.playlistThumbnail = boundedMediaUrl(data.playlistThumbnail) ?? ''
      }
      if ('videos' in data) {
        data.videos = limitMediaList(data.videos, MAX_PAGE_ENTRIES)
          .filter(video => video && typeof video === 'object')
        data.videos.forEach(video => {
          boundInvidiousEntryText(video)
          normalizeEntryCounts(video)
          normalizeLengthSeconds(video)
          boundEntryThumbnails(video)
        })
      }
      return {
        type: data.type,
        content: data
      }
    }

    console.error(`Unknown Invidious community post type: ${data.type}`)
    console.error(data)
  }

  /**
   * @param {{
   *  authorId: string | null,
   * }[]} videos
   * @param {string|null} [fallbackAuthorId]
   */
  function normalizeManyInvidiousVideosAttributes(videos, fallbackAuthorId = null) {
    const actualFallbackAuthorId = fallbackAuthorId === '' ? null : fallbackAuthorId

    if (Array.isArray(videos)) videos.forEach((v) => normalizeOneInvidiousVideoAttributes(v, actualFallbackAuthorId))
  }

  /**
   * @param {{
   *  authorId: string | null,
   * }} video
   * @param {string|null} [fallbackAuthorId]
   */
  function normalizeOneInvidiousVideoAttributes(video, fallbackAuthorId = null) {
    if (!video || typeof video !== 'object') return
    if (video.authorId === '') video.authorId = fallbackAuthorId

    // A count in another shape, such as text or -1 for unknown, must not
    // reach the cards, which format it as a number.
    if ('viewCount' in video) {
      const viewCount = withYouTubeTextLanguage('en', () => parseViewCountText(video.viewCount))
      video.viewCount = count(viewCount)
    }

    normalizeLengthSeconds(video)

    video.isPremiere = video.liveNow && video.premiereTimestamp > 0
  }

  /**
   * @param {{
   *  liveNow: boolean,
   *  isUpcoming: boolean,
   *  premiereTimestamp: number,
   *  published: number
   * }[]} videos
   */
  function setMultiplePublishedTimestamps(videos) {
    if (Array.isArray(videos)) videos.forEach(setPublishedTimestamp)
  }

  /**
   * @param {{
   *  liveNow: boolean,
   *  isUpcoming: boolean,
   *  premiereTimestamp: number,
   *  published: number
   * }} video
   */
  /**
   * A timestamp in seconds, as a number or as text, in milliseconds. A short
   * number in text is a year or a sentinel, not seconds since the epoch.
   * @param {unknown} value
   * @returns {number | undefined}
   */
  function timestampMs(value) {
    const seconds = typeof value === 'string' && /^\d{9,}(\.\d+)?$/.test(value.trim())
      ? Number(value)
      : value
    return typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0 &&
      seconds * 1000 <= 8.64e15
      ? seconds * 1000
      : undefined
  }

  /**
   * @param {string} value seconds as text, or an ISO date, depending on the server
   * @returns {number | undefined}
   */
  function publishedTextMs(value) {
    const text = value.trim()
    if (/^-?\d+(\.\d+)?$/.test(text) && !/^\d{4}$/.test(text)) return timestampMs(text)
    const published = dateTimestamp(text)
    return published !== null && published <= 8.64e15 ? published : undefined
  }

  function setPublishedTimestamp(video) {
    if (!video || typeof video !== 'object') return
    if (video.liveNow) {
      video.published = Date.now()
    } else if (video.isUpcoming) {
      // Invidious reports the time it parsed the page for upcoming entries, not
      // their announcement, so the subscription feed tracks first-seen time.
      const premiere = timestampMs(video.premiereTimestamp)
      video.published = premiere > 0 ? premiere : undefined
    } else if (typeof video.published === 'number') {
      video.published = timestampMs(video.published)
    } else if (typeof video.published === 'string' && video.published.trim() !== '') {
      video.published = publishedTextMs(video.published)
    } else {
      // Another shape from the instance, such as a boolean, is no date at all;
      // leaving it in place breaks sorting with NaN comparisons.
      video.published = undefined
    }
  }

  /**
   * Normalizes the recommendations of a video, whose format differs from the
   * other lists: Invidious sends ISO 8601 dates and the view count only as text,
   * while Yattee servers send timestamps in seconds and a numeric view count.
   * @param {{
   *  published?: string | number | null,
   *  viewCount?: number | null,
   *  viewCountText?: string | null,
   *  lengthSeconds?: number
   * }[]} videos
   */
  function normalizeInvidiousRecommendedVideos(videos) {
    if (!Array.isArray(videos)) return
    normalizeManyInvidiousVideosAttributes(videos)

    videos.forEach((video) => {
      if (!video || typeof video !== 'object') return
      boundInvidiousEntryText(video)
      if (typeof video.published === 'string') {
        // Empty when the date is unknown; seconds as text from some servers
        video.published = publishedTextMs(video.published)
      } else {
        setPublishedTimestamp(video)
      }

      // Invidious sends "0" when it can't read the count. It doesn't mark live
      // streams and premieres, which have no length and count viewers instead.
      if (video.viewCount == null && video.viewCountText && video.viewCountText !== '0' && video.lengthSeconds > 0) {
        const viewCount = count(withYouTubeTextLanguage('en', () => parseViewCountText(video.viewCountText)))
        if (viewCount !== undefined) video.viewCount = viewCount
      }
    })
  }

  return {
    normalizeInvidiousSubscriptionFeed,
    parseInvidiousCommunityData,
    youtubeImageUrlToInvidious,
    normalizeInvidiousRecommendedVideos,
    normalizeManyInvidiousVideosAttributes,
    normalizeOneInvidiousVideoAttributes,
    setMultiplePublishedTimestamps,
    setPublishedTimestamp
  }
}
