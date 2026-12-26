const FALLBACK_PUBLICATION_DATE_MAX_AGE_MS = 5 * 60 * 1000
const PUBLICATION_DATE_ENRICHMENT_CONCURRENCY = 3
const publicationDateEnrichmentQueue = []
let activePublicationDateEnrichments = 0

async function withPublicationDateEnrichmentLimit(task) {
  if (activePublicationDateEnrichments >= PUBLICATION_DATE_ENRICHMENT_CONCURRENCY) {
    await new Promise(resolve => publicationDateEnrichmentQueue.push(resolve))
  } else {
    activePublicationDateEnrichments++
  }

  try {
    return await task()
  } finally {
    const next = publicationDateEnrichmentQueue.shift()

    if (next) {
      next()
    } else {
      activePublicationDateEnrichments--
    }
  }
}

/**
 * YouTube sometimes omits publication and view metadata from channel cards.
 * Invidious represents those missing values as the current time and zero views.
 * @param {object} video
 * @param {number} fetchedAt
 */
export function usesFallbackInvidiousPublicationDate(video, fetchedAt) {
  return video != null && typeof video === 'object' && !Array.isArray(video) &&
    video.liveNow !== true &&
    video.isUpcoming !== true &&
    video.viewCount === 0 &&
    Number.isFinite(video.published) &&
    Math.abs(fetchedAt - video.published) <= FALLBACK_PUBLICATION_DATE_MAX_AGE_MS
}

/**
 * Fetches exact video metadata only for channel entries using Invidious' fallback.
 * @param {object[]} videos
 * @param {(videoId: string) => Promise<object>} fetchVideoDetails
 * @param {number} [fetchedAt]
 */
export async function enrichFallbackInvidiousPublicationDates(
  videos,
  fetchVideoDetails,
  fetchedAt = Date.now()
) {
  if (!Array.isArray(videos)) return []
  return await Promise.all(videos.map(async video => {
    if (!usesFallbackInvidiousPublicationDate(video, fetchedAt)) return video

    const fallbackVideo = {
      ...video,
      isInvidiousPublicationDateFallback: true
    }

    try {
      const details = await withPublicationDateEnrichmentLimit(
        async () => await fetchVideoDetails(video.videoId)
      )

      if (!Number.isFinite(details?.published) || details.published < 0 ||
        details.published * 1000 > 8.64e15) return fallbackVideo

      return {
        ...video,
        published: details.published * 1000,
        publishedText: typeof details.publishedText === 'string' ? details.publishedText : video.publishedText,
        viewCount: Number.isFinite(details.viewCount) && details.viewCount >= 0 ? details.viewCount : video.viewCount,
        viewCountText: typeof details.viewCountText === 'string' ? details.viewCountText : video.viewCountText,
        isInvidiousPublicationDateEnriched: true
      }
    } catch {
      return fallbackVideo
    }
  }))
}
