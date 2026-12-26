import { isLocalizedListText } from './youtube-text.js'
import { boundedText, MAX_DISPLAY_NAME_LENGTH, MAX_TITLE_LENGTH } from '../../platforms/normalize.js'
import { boundedMediaUrl, limitMediaList, MAX_RELATED_CHANNELS } from '../../mediaLimits.js'

/**
 * @typedef {object} LocalVideoCollaborator
 * @property {string} id
 * @property {string} name
 * @property {string} thumbnail
 * @property {string} subtitle
 * @property {string | undefined} handle including the leading `@`
 */

// A channel ID goes into routes and subscription lookups whole, so one
// with whitespace, controls, or no end is not an ID at all.
// eslint-disable-next-line no-control-regex -- these are the characters being rejected
const CHANNEL_ID_REGEX = /^[^\s\u0000-\u001f\u007f]{1,128}$/
const COLLABORATIVE_AUTHOR_TEXT_REGEX = /\s+and\s+/i
// The collaborator subtitle starts with the channel handle, e.g. `@handle • 10 subscribers`
const SUBTITLE_HANDLE_REGEX = /^@\S+/

/**
 * YouTube replaces the regular channel link with a collaboration dialog for
 * videos with multiple authors.
 * @param {string | undefined} author
 * @returns {boolean}
 */
export function isCollaborativeVideoAuthor(author) {
  return typeof author === 'string' && (COLLABORATIVE_AUTHOR_TEXT_REGEX.test(author) || isLocalizedListText(author))
}

/**
 * @param {import('youtubei.js').YT.VideoInfo} videoInfo
 * @returns {LocalVideoCollaborator[]}
 */
export function parseLocalVideoCollaborators(videoInfo) {
  const owner = videoInfo.secondary_info?.owner
  const author = owner?.author
  const endpoint = author?.endpoint ?? owner?.endpoint
  const collaborators = author?.collaborators?.length > 0
    ? author.collaborators
    : endpoint?.command?.inline_content?.custom_content?.items

  return parseLocalCollaboratorItems(collaborators)
}

/**
 * @param {import('youtubei.js').YTNodes.ListItemView[] | undefined} collaborators
 * @returns {LocalVideoCollaborator[]}
 */
export function parseLocalCollaboratorItems(collaborators) {
  // A collaboration names a handful of channels, and every kept one is
  // cached with its feed entry and rendered as a dialog row, so no more
  // are examined than the related channels a channel page lists. An ID
  // or subtitle in another shape is no collaborator at all: the ID goes
  // into channel routes and subscription lookups whole.
  return limitMediaList(collaborators, MAX_RELATED_CHANNELS).flatMap((collaborator) => {
    const channelId = collaborator?.title?.endpoint?.payload?.browseId ??
      collaborator?.renderer_context?.command_context?.on_tap?.payload?.browseId
    const name = boundedText(collaborator?.title?.text, MAX_DISPLAY_NAME_LENGTH)
    const subtitleText = collaborator?.subtitle?.text
    const subtitle = typeof subtitleText === 'string'
      ? subtitleText.replaceAll(/[\u200e\u2068\u2069]/g, '')
      : ''

    const boundedSubtitle = boundedText(subtitle, MAX_TITLE_LENGTH)
    return typeof channelId === 'string' && CHANNEL_ID_REGEX.test(channelId) && name
      ? [{
          id: channelId,
          name,
          thumbnail: boundedMediaUrl(collaborator.leading_accessory?.image?.[0]?.url) ?? '',
          subtitle: boundedSubtitle,
          // From the bounded subtitle, so a handle cannot outgrow it.
          handle: boundedSubtitle.match(SUBTITLE_HANDLE_REGEX)?.[0]
        }]
      : []
  })
}

/**
 * Resolve every channel represented by local video information. Regular
 * videos expose one owner while collaboration videos expose multiple entries.
 * @param {import('youtubei.js').YT.VideoInfo} videoInfo
 * @returns {LocalVideoCollaborator[]}
 */
export function parseLocalVideoChannels(videoInfo) {
  const collaborators = parseLocalVideoCollaborators(videoInfo)
  if (collaborators.length > 0) {
    return collaborators
  }

  const owner = videoInfo.secondary_info?.owner
  const author = owner?.author
  const channelId = (author?.id !== 'N/A' ? author?.id : undefined) ??
    author?.endpoint?.payload?.browseId ??
    owner?.endpoint?.payload?.browseId
  const name = boundedText(author?.name, MAX_DISPLAY_NAME_LENGTH)

  return typeof channelId === 'string' && CHANNEL_ID_REGEX.test(channelId) && name
    ? [{
        id: channelId,
        name,
        thumbnail: boundedMediaUrl(author.best_thumbnail?.url) ?? '',
        subtitle: boundedText(owner.subscriber_count?.text, MAX_TITLE_LENGTH)
      }]
    : []
}
