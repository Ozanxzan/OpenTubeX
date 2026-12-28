import { sponsorBlockSkipSegments } from '../../helpers/sponsorblock'

/** Chapter title length, like the podcast and Twitch chapter caps. A real chapter title is far shorter, and every title is retained for the overlay, the seek bar preview and the current-chapter label, so an absurd one from Innertube, the description or SponsorBlock is cut for display. */
const MAX_CHAPTER_TITLE_LENGTH = 200
/** Chapters per video, like the podcast and Twitch chapter caps. Every chapter is a row in the overlay, a seek bar marker and a storyboard thumbnail load, and the list is checked on every timeupdate, so a description or marker list with a chapter every second for a day must not be retained whole; a real chapter list stays far below this. */
export const MAX_VIDEO_CHAPTERS = 500

/**
 * @param {unknown} title
 * @returns {string}
 */
function capChapterTitle(title) {
  // The cut can split an emoji in half; its orphaned half is not a title
  return typeof title === 'string'
    ? title.trim().slice(0, MAX_CHAPTER_TITLE_LENGTH).replace(/[\uD800-\uDBFF]$/, '')
    : ''
}

/** Chapters that SponsorBlock users wrote, for videos without their own, and the last steps for every chapter list. */
export const videoChaptersMethods = {
  finalizeChapters: function (chapters, videoLengthSeconds) {
    // Chapter navigation, looping and the end-of-chapter sleep timer read
    // the list as sorted by start, but a description can list its chapters
    // out of order and Innertube markers carry their raw start times, so
    // drop the ones that cannot be played and sort the rest. A repeated
    // start keeps the later chapter, as the readers' replacement does.
    const playable = chapters
      .filter(chapter => Number.isFinite(chapter.startSeconds) && chapter.startSeconds >= 0 &&
        !(Number.isFinite(videoLengthSeconds) && videoLengthSeconds > 0 &&
          chapter.startSeconds >= videoLengthSeconds))
      .sort((chapterA, chapterB) => chapterA.startSeconds - chapterB.startSeconds)
    const deduplicated = []
    for (const chapter of playable) {
      if (deduplicated.at(-1)?.startSeconds === chapter.startSeconds) deduplicated.pop()
      deduplicated.push(chapter)
    }
    // The readers stop at the cap; this keeps any other list to it too
    if (deduplicated.length > MAX_VIDEO_CHAPTERS) deduplicated.length = MAX_VIDEO_CHAPTERS
    chapters.splice(0, chapters.length, ...deduplicated)
    for (const chapter of chapters) {
      chapter.title = capChapterTitle(chapter.title)
    }
    if (chapters.length > 0) this.addChaptersEndSeconds(chapters, videoLengthSeconds)

    // prevent vue from adding reactivity which isn't needed
    // as the chapter objects are read-only after this anyway
    // the chapters are checked for every timeupdate event that the player emits
    // this should lessen the performance and memory impact of the chapters
    chapters.forEach(Object.freeze)
  },

  /**
   * @param {number} videoLengthSeconds
   * @returns {Promise<{title: string, startSeconds: number, endSeconds: number}[]>}
   */
  async getSponsorBlockCommunityChapters(videoLengthSeconds) {
    if (!this.useSponsorBlock || this.isLive || this.isPostLiveDvr || !Number.isFinite(videoLengthSeconds) || videoLengthSeconds <= 0) {
      return []
    }

    const { signal } = this.videoExtrasController
    try {
      const sponsorBlockChapters = await sponsorBlockSkipSegments(this.videoId, ['chapter'], ['chapter'], signal)

      const chapters = sponsorBlockChapters
        .filter(({ description, segment }) => {
          return description.trim() !== '' &&
            Array.isArray(segment) &&
            segment.length === 2 &&
            Number.isFinite(segment[0]) &&
            Number.isFinite(segment[1]) &&
            segment[0] >= 0 &&
            segment[1] > segment[0]
        })
        .map(({ description, segment: [startSeconds, endSeconds] }) => {
          return {
            title: capChapterTitle(description),
            startSeconds,
            endSeconds
          }
        })
        .sort((chapterA, chapterB) => chapterA.startSeconds - chapterB.startSeconds)

      /** @type {{title: string, startSeconds: number, endSeconds: number}[]} */
      const deduplicatedChapters = []

      for (const chapter of chapters) {
        if (chapter.startSeconds >= videoLengthSeconds) {
          continue
        }

        // Sorted, so past the cap only a chapter replacing the last kept
        // one at its own start is still read
        if (deduplicatedChapters.length >= MAX_VIDEO_CHAPTERS &&
          chapter.startSeconds !== deduplicatedChapters.at(-1).startSeconds) {
          break
        }

        if (deduplicatedChapters.length > 0 && deduplicatedChapters.at(-1).startSeconds === chapter.startSeconds) {
          deduplicatedChapters.pop()
        }

        deduplicatedChapters.push(chapter)
      }

      if (deduplicatedChapters.length === 0) {
        return []
      }

      for (let i = 0; i < deduplicatedChapters.length - 1; i++) {
        deduplicatedChapters[i].endSeconds = deduplicatedChapters[i + 1].startSeconds
      }

      const lastChapter = deduplicatedChapters.at(-1)
      lastChapter.endSeconds = Math.min(videoLengthSeconds, Math.max(lastChapter.endSeconds, lastChapter.startSeconds))

      deduplicatedChapters.forEach(Object.freeze)

      return deduplicatedChapters
    } catch (error) {
      if (!signal.aborted) console.error('failed to fetch SponsorBlock community chapters', this.videoId, error)
      return []
    }
  },
}
