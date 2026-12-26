import { YTNodes } from 'youtubei.js'
import { limitMediaList, MAX_DESCRIPTION_SECTIONS, MAX_DESCRIPTION_SECTION_ITEMS, MAX_ENGAGEMENT_PANELS } from '../../mediaLimits.js'
import { boundedText, MAX_TITLE_LENGTH } from '../../platforms/normalize.js'
import { isLocalGamesSection } from './video-games.js'

/**
 * @typedef {object} VideoDescriptionSectionItem
 * @property {string} title
 * @property {string[]} details e.g. who a person is, or a podcast's channel and episode count
 * @property {string} thumbnail can be empty
 * @property {string|undefined} playlistId undefined when the item isn't a playlist
 */

/**
 * @typedef {object} VideoDescriptionSection
 * @property {string} title YouTube's heading, in the same language as the items' details
 * @property {VideoDescriptionSectionItem[]} items
 */

/**
 * Extracts the description sections that list people and things mentioned in the video, like "People mentioned",
 * and the podcast or course that the video is part of. Games and music have their own sections.
 * @param {import('youtubei.js').YT.VideoInfo} videoInfo
 * @returns {VideoDescriptionSection[]}
 */
export function parseLocalVideoDescriptionSections(videoInfo) {
  /** @type {import('youtubei.js').YTNodes.StructuredDescriptionContent | undefined} */
  const structuredDescription = limitMediaList(videoInfo.page[1]?.engagement_panels, MAX_ENGAGEMENT_PANELS)
    .find(panel => panel?.panel_identifier === 'engagement-panel-structured-description')?.content

  /** @type {VideoDescriptionSection[]} */
  const sections = []
  // The examined items are capped across sections, not just per section,
  // so many sections cannot each bring a full list
  let remainingItems = MAX_DESCRIPTION_SECTION_ITEMS

  for (const section of limitMediaList(structuredDescription?.items, MAX_DESCRIPTION_SECTIONS)) {
    if (remainingItems <= 0) break
    if (section.is(YTNodes.VideoAttributesSectionView)) {
      const attributes = limitMediaList(section.video_attributes, remainingItems)
      remainingItems -= attributes.length
      // A games section's examined items spend the budget too, even
      // though its items are shown in their own section.
      if (isLocalGamesSection(videoInfo, section, attributes)) continue
      sections.push({
        title: boundedText(section.header_title, MAX_TITLE_LENGTH),
        items: attributes.map(attribute => ({
          title: boundedText(attribute.title, MAX_TITLE_LENGTH),
          details: attribute.subtitle ? [boundedText(attribute.subtitle, MAX_TITLE_LENGTH)] : [],
          // `image` is a `ContentPreviewImageView` instead of an array, when YouTube doesn't have an image
          thumbnail: Array.isArray(attribute.image) ? attribute.image[0]?.url.replace(/^\/\//, 'https://') ?? '' : '',
          playlistId: undefined
        }))
      })
    } else if (section.is(YTNodes.VideoDescriptionCourseSection)) {
      const lockups = limitMediaList(section.media_lockups, remainingItems)
      remainingItems -= lockups.length
      sections.push({
        title: boundedText(section.section_title.text, MAX_TITLE_LENGTH),
        items: lockups.filter(lockup => lockup.is(YTNodes.StructuredDescriptionPlaylistLockup)).map(lockup => ({
          title: boundedText(lockup.title.text, MAX_TITLE_LENGTH),
          details: [lockup.short_byline_text?.text, lockup.video_count_short_text?.text].filter(Boolean)
            .map(detail => boundedText(detail, MAX_TITLE_LENGTH)),
          // The smallest thumbnail that stays sharp at twice its displayed size
          thumbnail: [...lockup.thumbnail].sort((a, b) => a.width - b.width).find(thumbnail => thumbnail.width >= 160)?.url ??
            lockup.thumbnail[0]?.url ?? '',
          playlistId: lockup.endpoint?.payload?.browseId?.replace(/^VL/, '')
        }))
      })
    }
  }

  return sections.filter(section => section.title && section.items.length > 0)
}
