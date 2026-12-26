import { YTNodes } from 'youtubei.js'

import { boundedMediaUrl, limitMediaList, MAX_DESCRIPTION_SECTIONS, MAX_ENGAGEMENT_PANELS, MAX_HERO_CARD_ITEMS, MAX_METADATA_PARTS, MAX_MUSIC_TRACKS } from '../../mediaLimits.js'
import { boundedText, MAX_DISPLAY_NAME_LENGTH, MAX_TITLE_LENGTH } from '../../platforms/normalize.js'
import { isVideoId } from '../../sharedUtils.js'

const CHANNEL_ID_REGEX = /^UC[\w-]{22}$/
const PLAYLIST_ID_REGEX = /^[\w-]{1,128}$/

/**
 * @param {unknown} value
 * @param {RegExp} pattern
 * @returns {string|undefined} the ID, when it is a string in the shape YouTube links
 */
function boundedId(value, pattern) {
  return typeof value === 'string' && pattern.test(value) ? value : undefined
}

/**
 * @typedef {object} VideoMusicTrack
 * @property {string} title
 * @property {string} artist can be empty
 * @property {string} album can be empty
 * @property {string} license can be empty
 * @property {string} thumbnail the album art, can be empty
 * @property {string|undefined} videoId the song's video, undefined when YouTube doesn't link one
 * @property {string|undefined} channelId the artist's channel, undefined when YouTube doesn't link one
 * @property {string} [label] what YouTube credits instead of a song, such as "Album"
 * @property {string} [playlistId] the credited album's playlist
 */

/**
 * Extracts the songs that YouTube credits in the "Music" section of the description.
 * The credited fields render whole in the description, so they are cut like
 * a platform title or display name and the album art address past the media
 * bound is dropped, as on the Invidious side. A music section credits a
 * handful of songs, so no more tracks are kept than an Invidious response
 * may carry, and a section or card in another shape reads as empty rather
 * than throwing.
 * @param {import('youtubei.js').YT.VideoInfo} videoInfo
 * @returns {VideoMusicTrack[]}
 */
export function parseLocalVideoMusicTracks(videoInfo) {
  const panels = limitMediaList(videoInfo?.page?.[1]?.engagement_panels, MAX_ENGAGEMENT_PANELS)
  /** @type {import('youtubei.js').YTNodes.StructuredDescriptionContent | undefined} */
  const structuredDescription = panels
    .find(panel => panel?.panel_identifier === 'engagement-panel-structured-description')?.content
  const sections = limitMediaList(structuredDescription?.items, MAX_DESCRIPTION_SECTIONS)

  const tracks = []

  // The section header is localised, but only the music section lists square album art.
  // The chapters are also a `HorizontalCardList`, with `MacroMarkersListItem` cards.
  for (const section of sections) {
    if (typeof section?.is !== 'function' || !section.is(YTNodes.HorizontalCardList)) {
      continue
    }

    // The examined cards are capped per section, not just the kept
    // tracks, so a section of other cards is not swept whole and does
    // not spend a later music section's bound
    for (const card of limitMediaList(section.cards, MAX_MUSIC_TRACKS)) {
      if (tracks.length >= MAX_MUSIC_TRACKS) {
        break
      }
      if (typeof card?.is !== 'function' || !card.is(YTNodes.VideoAttributeView) || card.image_style !== 'VIDEO_ATTRIBUTE_IMAGE_STYLE_SQUARE') {
        continue
      }

      const title = boundedText(card.title, MAX_TITLE_LENGTH)
      if (!title) {
        continue
      }

      tracks.push({
        title,
        artist: boundedText(card.subtitle, MAX_DISPLAY_NAME_LENGTH),
        album: boundedText(card.secondary_subtitle?.content, MAX_TITLE_LENGTH),
        license: '',
        // `image` is either thumbnails or a `ContentPreviewImageView` that wraps them
        thumbnail: boundedMediaUrl((Array.isArray(card.image) ? card.image : card.image?.image)?.[0]?.url) ?? '',
        videoId: isVideoId(card.on_tap?.payload?.videoId) ? card.on_tap.payload.videoId : undefined,
        channelId: undefined
      })
    }
    if (tracks.length >= MAX_MUSIC_TRACKS) {
      break
    }
  }

  if (tracks.length > 0) {
    return tracks
  }

  // A newer layout credits only the album, in a hero card instead of a song list
  for (const section of sections) {
    if (typeof section?.is !== 'function' || !section.is(YTNodes.ItemSection)) {
      continue
    }

    for (const card of limitMediaList(section.contents, MAX_MUSIC_TRACKS)) {
      if (tracks.length >= MAX_MUSIC_TRACKS) {
        break
      }
      if (typeof card?.is !== 'function' || !card.is(YTNodes.CardView) || card.accessibility_id !== 'music_album_hero_card') {
        continue
      }

      // Only the first body items and metadata parts are examined, and
      // each part is cut before joining, so an absurd card is not swept
      // or joined whole only for the title bound to cut it afterwards
      const rows = limitMediaList(card.body_content?.body_content?.items, MAX_HERO_CARD_ITEMS)
        .find(item => typeof item?.is === 'function' && item.is(YTNodes.ContentMetadataView))
        ?.metadata_rows
      const [title, artist] = (Array.isArray(rows) ? rows.slice(0, 2) : [])
        .map(row => limitMediaList(row?.metadata_parts, MAX_METADATA_PARTS)
          .map(part => boundedText(part?.text?.text, MAX_TITLE_LENGTH))
          .filter(part => part)
          .join(' · '))
      const boundedTitle = boundedText(title, MAX_TITLE_LENGTH)
      if (!boundedTitle) {
        continue
      }

      tracks.push({
        title: boundedTitle,
        artist: boundedText(artist, MAX_DISPLAY_NAME_LENGTH),
        album: '',
        license: '',
        thumbnail: boundedMediaUrl(card.background?.image?.[0]?.url) ?? '',
        videoId: undefined,
        channelId: undefined,
        label: boundedText(card.body_content?.top_content?.text, MAX_DISPLAY_NAME_LENGTH),
        playlistId: boundedId(card.renderer_context?.command_context?.on_tap?.payload?.playlistId, PLAYLIST_ID_REGEX)
      })
    }
    if (tracks.length >= MAX_MUSIC_TRACKS) {
      break
    }
  }

  if (tracks.length > 0) {
    return tracks
  }

  // The older `VideoDescriptionMusicSection` layout, parsed by YouTube.js
  return parseVideoMusicTracks(videoInfo?.music_tracks)
}

/**
 * Normalises the music tracks from YouTube.js' `music_tracks` and Invidious' `musicTracks`, which share a shape.
 * Invidious doesn't return the video and channel IDs. The credited fields
 * render whole in the description, so each is cut like a platform title or
 * display name instead of being laid out entire, only the first tracks an
 * Invidious response may carry are examined, an ID that is not a string in
 * the shape YouTube links is not linked, and a list or field in another
 * shape reads as empty rather than throwing.
 * @param {{ song?: string, artist?: string, album?: string, license?: string, videoId?: string, channelId?: string }[] | undefined} musicTracks
 * @returns {VideoMusicTrack[]}
 */
export function parseVideoMusicTracks(musicTracks) {
  return limitMediaList(musicTracks, MAX_MUSIC_TRACKS)
    .map(track => ({
      title: boundedText(track?.song, MAX_TITLE_LENGTH),
      artist: boundedText(track?.artist, MAX_DISPLAY_NAME_LENGTH),
      album: boundedText(track?.album, MAX_TITLE_LENGTH),
      license: boundedText(track?.license, MAX_TITLE_LENGTH),
      thumbnail: '',
      videoId: isVideoId(track?.videoId) ? track.videoId : undefined,
      channelId: boundedId(track?.channelId, CHANNEL_ID_REGEX)
    }))
    .filter(track => track.title)
}
