import { YTNodes } from 'youtubei.js'

import { limitMediaList, MAX_DESCRIPTION_SECTIONS, MAX_DESCRIPTION_SECTION_ITEMS, MAX_ENGAGEMENT_PANELS } from '../../mediaLimits.js'
import { boundedText, MAX_TITLE_LENGTH } from '../../platforms/normalize.js'

/**
 * @typedef {object} LocalVideoGame
 * @property {string} title
 * @property {string} subtitle the release year, can be empty
 * @property {string} thumbnail the box art, can be empty
 * @property {string|undefined} channelId the game's YouTube channel, undefined when it doesn't have one
 */

/**
 * `VideoAttributesSectionView` is a generic section, which also lists e.g. the people mentioned in a video.
 * Only trust it to contain games on gaming videos, and when it shows their portrait box art.
 * @param {import('youtubei.js').YT.VideoInfo} videoInfo
 * @param {import('youtubei.js').YTNodes.VideoAttributesSectionView} section
 * @param {import('youtubei.js').YTNodes.VideoAttributeView[]} [attributes] the items the caller already
 * examined within its item budget, so checking a section that turns out
 * not to list games does not sweep past that budget a second time
 * @returns {boolean}
 */
export function isLocalGamesSection(videoInfo, section, attributes = limitMediaList(section.video_attributes, MAX_DESCRIPTION_SECTION_ITEMS)) {
  // The category is always in English, no matter which language the rest of the response is in.
  return videoInfo.basic_info?.category === 'Gaming' &&
    attributes.some(attribute => attribute.image_style === 'VIDEO_ATTRIBUTE_IMAGE_STYLE_PORTRAIT')
}

/**
 * Extracts the games that YouTube lists in the description of gaming videos.
 * @param {import('youtubei.js').YT.VideoInfo} videoInfo
 * @returns {LocalVideoGame[]}
 */
export function parseLocalVideoGames(videoInfo) {
  /** @type {import('youtubei.js').YTNodes.StructuredDescriptionContent | undefined} */
  const structuredDescription = limitMediaList(videoInfo.page[1]?.engagement_panels, MAX_ENGAGEMENT_PANELS)
    .find(panel => panel?.panel_identifier === 'engagement-panel-structured-description')?.content

  const games = []
  // The examined items are capped across sections, not just the kept
  // games, so checking sections that list people instead of games
  // spends the budget too
  let remainingItems = MAX_DESCRIPTION_SECTION_ITEMS

  for (const section of limitMediaList(structuredDescription?.items, MAX_DESCRIPTION_SECTIONS)) {
    if (remainingItems <= 0) break
    if (!section.is(YTNodes.VideoAttributesSectionView)) {
      continue
    }
    const attributes = limitMediaList(section.video_attributes, remainingItems)
    remainingItems -= attributes.length
    if (!isLocalGamesSection(videoInfo, section, attributes)) {
      continue
    }

    for (const attribute of attributes) {
      // `image` is a `ContentPreviewImageView` instead of an array, when YouTube doesn't have any box art
      const boxArt = Array.isArray(attribute.image) ? attribute.image[0]?.url : undefined

      games.push({
        title: boundedText(attribute.title, MAX_TITLE_LENGTH),
        subtitle: boundedText(attribute.subtitle, MAX_TITLE_LENGTH),
        thumbnail: boxArt?.replace(/^\/\//, 'https://') ?? '',
        channelId: attribute.on_tap?.payload?.browseId
      })
    }
  }

  return games
}
