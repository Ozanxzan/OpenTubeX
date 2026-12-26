import { calculatePublishedDate, parseViewCountText } from '../feed-metadata.js'
import { withYouTubeTextLanguage } from '../youtube-text.js'
import { limitMediaList, MAX_PAGE_ENTRIES, MAX_POST_ATTACHMENTS, MAX_THUMBNAILS } from '../../../mediaLimits.js'

/**
 * @param {() => string} instanceUrl
 * @param {() => boolean} proxyImages whether the server proxies YouTube's images, Yattee servers don't
 */
export function createInvidiousFeedParsers(instanceUrl, proxyImages = () => true) {
  /**
   * @returns {string}
   */
  function getCurrentInstanceUrl() {
    return instanceUrl()
  }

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
        return url
      }
      currentInstance = getCurrentInstanceUrl()
    }
    return url.replace(/^https:\/\/(?:yt[34]\.ggpht\.com|yt3\.googleusercontent\.com|i\d*\.ytimg\.com)(?=[/?#]|$)/, `${currentInstance}/ggpht`)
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
    if (feedType === 'shorts') {
      videos.forEach(video => {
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

  function parseInvidiousCommunityData(data) {
    if (!data || typeof data !== 'object') data = {}
    return {
      // use #/ to support channel YT links.
      // ex post: https://www.youtube.com/post/UgkxMpGt1SVlHwA1afwqDr2DZLn-hmJJQqKo
      postText: typeof data.contentHtml === 'string' ? data.contentHtml.replaceAll('href="/', 'href="#/') : '',
      postId: data.commentId,
      authorThumbnails: parseInvidiousThumbnails(data.authorThumbnails),
      publishedTime: calculatePublishedDate(data.publishedText),
      voteCount: data.likeCount,
      postContent: parseInvidiousCommunityAttachments(data.attachment),
      commentCount: data.replyCount ?? null,
      authorId: data.authorId,
      author: data.author,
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
        message: data.error
      }
    }

    if (data.type === 'image') {
      return {
        type: data.type,
        content: parseInvidiousThumbnails(data.imageThumbnails)
      }
    }

    if (data.type === 'video') {
      data.videoThumbnails = parseInvidiousThumbnails(data.videoThumbnails)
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
        totalVotes: data.totalVotes ?? 0,
        content: limitMediaList(data.choices, MAX_POST_ATTACHMENTS).map(choice => {
          return {
            text: choice?.text,
            image: Array.isArray(choice?.image) ? parseInvidiousThumbnails(choice.image) : undefined
          }
        })
      }
    }

    if (data.type === 'quiz') {
      return {
        type: 'quiz',
        totalVotes: data.totalVotes ?? 0,
        content: limitMediaList(data.choices, MAX_POST_ATTACHMENTS).map(choice => {
          return {
            text: choice?.text,
            isCorrect: choice?.isCorrect,
            image: Array.isArray(choice?.image) ? parseInvidiousThumbnails(choice.image) : undefined
          }
        })
      }
    }

    if (data.type === 'playlist') {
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
      video.viewCount = Number.isFinite(viewCount) ? viewCount : undefined
    }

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
    const published = Date.parse(text)
    return Number.isFinite(published) && published <= 8.64e15 ? published : undefined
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
      if (typeof video.published === 'string') {
        // Empty when the date is unknown; seconds as text from some servers
        video.published = publishedTextMs(video.published)
      } else {
        setPublishedTimestamp(video)
      }

      // Invidious sends "0" when it can't read the count. It doesn't mark live
      // streams and premieres, which have no length and count viewers instead.
      if (video.viewCount == null && video.viewCountText && video.viewCountText !== '0' && video.lengthSeconds > 0) {
        const viewCount = withYouTubeTextLanguage('en', () => parseViewCountText(video.viewCountText))
        if (!isNaN(viewCount)) video.viewCount = viewCount
      }
    })
  }

  return {
    normalizeInvidiousSubscriptionFeed,
    parseInvidiousCommunityData,
    youtubeImageUrlToInvidious,
    getCurrentInstanceUrl,
    normalizeInvidiousRecommendedVideos,
    normalizeManyInvidiousVideosAttributes,
    normalizeOneInvidiousVideoAttributes,
    setMultiplePublishedTimestamps,
    setPublishedTimestamp
  }
}
