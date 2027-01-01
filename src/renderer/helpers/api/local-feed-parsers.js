import { YTNodes, Utils, YT, Mixins, Misc } from 'youtubei.js'
import Autolinker from 'autolinker'
import { extractNumberFromString, calculatePublishedDate, parseViewCountText, escapeHTML, CHANNEL_HANDLE_REGEX, getChannelHandleFromUrl } from '../feed-metadata.js'
import { getYouTubeTextLanguage, isLocalizedCountText, isLocalizedRelativeTime, isPremiereText, parseCompactNumber, parseYouTubeDate } from '../youtube-text.js'
import { isCollaborativeVideoAuthor, parseLocalCollaboratorItems } from '../video-collaborators.js'
import { getThumbnailPreviewUrl } from '../thumbnailPreview.js'
import { removeTrackingParameters } from '../../../trackingParameters.js'
import { getResultAuthorThumbnailUrl } from '../result-channel-avatar.js'
import { isEndlessMix } from '../playlists.js'
import { getOriginalChannelProfile } from './original-channel-name.js'
import { boundEntryTextValue, boundInvidiousEntryText, MAX_ENTRY_DESCRIPTION_LENGTH, MAX_POST_TEXT_LENGTH } from './invidious-feed-parsers.js'
import { MAX_TITLE_LENGTH } from '../../../platforms/normalize.js'
import { boundedMediaUrl, limitMediaList, MAX_CHANNEL_TAGS, MAX_METADATA_PARTS, MAX_PAGE_ENTRIES, MAX_POST_ATTACHMENTS, MAX_SUMMARY_PARAGRAPHS, MAX_THUMBNAILS } from '../../../mediaLimits.js'

/**
 * The text fields of one locally parsed entry, cut like the Invidious
 * entries' at the parser boundary: a page of entries with absurd titles,
 * names, or post text is cached, indexed, and laid out whole otherwise.
 * IDs and handles are not cut, as a cut one names nothing. Nested entries
 * (a shared post's original, a post attachment's video or playlist,
 * collaborators, poll and quiz choices) are cut with their parent.
 * @param {object} entry
 * @param {number} [depth]
 * @returns {object} the entry, cut in place
 */
export function boundLocalEntryText(entry, depth = 0) {
  if (!entry || typeof entry !== 'object') return entry
  boundInvidiousEntryText(entry)
  if (Array.isArray(entry.tags)) {
    // A channel's tags render as chips and are saved with its index
    // entry, so they take the same count bound as a Yattee channel's;
    // only that many are examined, and a tag that is not text, is empty,
    // or repeats an earlier one (also once the cut makes two alike) is
    // none, so the saved entry holds no blank or doubled chip.
    const seen = new Set()
    const examined = entry.tags.slice(0, MAX_CHANNEL_TAGS)
    entry.tags = []
    for (const tag of examined) {
      if (typeof tag !== 'string') continue
      const cut = boundEntryTextValue(tag, MAX_TITLE_LENGTH)
      if (cut === '' || seen.has(cut)) continue
      seen.add(cut)
      entry.tags.push(cut)
    }
  }
  if (Array.isArray(entry.paragraphs)) {
    // A panel's paragraphs render whole, so only a handful are examined,
    // as a summary's are; one that is not text is no paragraph to render
    entry.paragraphs = limitMediaList(entry.paragraphs, MAX_SUMMARY_PARAGRAPHS)
      .filter(paragraph => typeof paragraph === 'string' && paragraph !== '')
      .map(paragraph => boundEntryTextValue(paragraph, MAX_ENTRY_DESCRIPTION_LENGTH))
  }
  if (Array.isArray(entry.collaborators)) {
    entry.collaborators.forEach(collaborator => boundInvidiousEntryText(collaborator))
  }
  const content = entry.postContent?.content
  if (depth < 4 && Array.isArray(content)) {
    // Poll and quiz choices; a multi-image post's content is thumbnail lists
    for (const choice of content) {
      if (choice && typeof choice === 'object' && !Array.isArray(choice)) {
        boundInvidiousEntryText(choice)
        if ('text' in choice) choice.text = boundEntryTextValue(choice.text, MAX_TITLE_LENGTH)
      }
    }
  } else if (depth < 4 && content && typeof content === 'object') {
    boundLocalEntryText(content, depth + 1)
  }
  return entry
}

/**
 * Cuts parsed post or comment HTML to the post bound without splitting
 * a tag, entity, or emoji, closing the link and formatting tags still
 * open at the cut. The runs are already bounded as they are parsed,
 * but Autolinker then wraps every address in a link of its own, so the
 * HTML it returns can expand well past the bound; cutting that plain
 * would split the markup it just added.
 * @param {string} html
 * @param {number} [maxLength]
 * @returns {string}
 */
export function boundLocalHtml(html, maxLength = MAX_POST_TEXT_LENGTH) {
  if (html.length <= maxLength) {
    return html
  }
  const cutAt = (/** @type {number} */ length) => {
    const cut = html.slice(0, length)
    // Dropping a partial tag at the end, as replacing `<[^>]*$` did: the
    // match starts at the first `<` after the last `>`. The pattern
    // retried from every `<` before a `>` at the very end, which was
    // quadratic in the bound.
    const partial = cut.indexOf('<', cut.lastIndexOf('>') + 1)
    return (partial === -1 ? cut : cut.slice(0, partial))
      .replace(/&[#\w]*$/, '')
      .replace(/[\uD800-\uDBFF]$/, '')
  }
  const openTagsIn = (/** @type {string} */ text) => {
    const openTags = []
    // The link and formatting tags in order, as matching
    // `<(\/?)(a|b|i|s)(?:\s[^>]*)?>` globally did. A tag with attributes
    // ends at the first `>` after it, and one with no `>` after it means
    // no later one has one either, so searching for that `>` instead
    // keeps a cut of repeated `<a ` without any `>` from rescanning the
    // rest of the cut for every one of them, which was quadratic.
    for (let index = text.indexOf('<'); index !== -1; index = text.indexOf('<', index + 1)) {
      const closing = text[index + 1] === '/'
      const tag = text[index + (closing ? 2 : 1)]
      if (tag !== 'a' && tag !== 'b' && tag !== 'i' && tag !== 's') continue
      const after = text[index + (closing ? 3 : 2)]
      if (after === '>') {
        index += closing ? 3 : 2
      } else if (after !== undefined && /\s/.test(after)) {
        const close = text.indexOf('>', index + 1)
        if (close === -1) break
        index = close
      } else {
        continue
      }
      if (closing) {
        if (openTags.at(-1) === tag) openTags.pop()
      } else {
        openTags.push(tag)
      }
    }
    return openTags
  }
  // Trimming for the closers can drop a closing tag and leave its tag
  // open again, so trim again until the closers fit within the bound
  let budget = maxLength
  while (budget > 0) {
    const cut = cutAt(budget)
    const closers = openTagsIn(cut).reverse().map(tag => `</${tag}>`).join('')
    if (cut.length + closers.length <= maxLength) {
      return cut + closers
    }
    budget = maxLength - closers.length
  }
  return ''
}

/**
 * Whether youtubei.js failed to load a playlist because YouTube shows an error alert,
 * such as that it doesn't exist or that its type is unviewable. Only the alert's type
 * says that, as YouTube translates its message.
 * @param {any} error
 * @returns {boolean}
 */
export function isLocalPlaylistAlertError(error) {
  return error?.message === 'The playlist does not exist.' ||
    (error?.info?.type === 'Alert' && error.info.alert_type === 'ERROR')
}

/**
 * Whether text runs show the original text rather than YouTube's translation of it,
 * so that their link titles and icons can be shown without a translation.
 * Only letters and digits are compared, as the runs drop or restyle formatting such as
 * `*bold*` and `- ` list items. Links can show a label instead of their URL, handle,
 * hashtag or time, so the original only needs one word for each of them.
 * @param {(Misc.TextRun|Misc.EmojiRun)[]} runs
 * @param {string} original
 * @returns {boolean}
 */
export function isOriginalLocalText(runs, original) {
  let text = ''
  /** The position of each character of `text` in `original` */
  const offsets = []
  for (const match of original.matchAll(/[\p{L}\p{N}]+/gu)) {
    text += match[0]
    for (let i = 0; i < match[0].length; i++) {
      offsets.push(match.index + i)
    }
  }

  let position = 0
  let links = 0
  /**
   * Whether the original text up to `end` can be the links since `position`
   * @param {number} end
   * @returns {-1 | 0 | 1 | 2} 2 if it can, 1 if it can but the text after it doesn't start
   * after whitespace like after a link, 0 if only a later end can, -1 if no later end can
   */
  const fitLinks = (end) => {
    if (links === 0) {
      return end === position ? 2 : -1
    }
    if (end === position) {
      return 0
    }
    const words = original.slice(offsets[position], offsets[end - 1] + 1).split(/\s+/)
      .filter(word => /[\p{L}\p{N}]/u.test(word)).length
    if (words > links) {
      return -1
    }
    return end === text.length || /\s/.test(original.slice(offsets[end - 1] + 1, offsets[end])) ? 2 : 1
  }

  for (const run of runs) {
    if ('endpoint' in run && run.endpoint) {
      links++
      continue
    }

    const segment = run.text.replaceAll(/[^\p{L}\p{N}]+/gu, '')
    if (!segment) {
      continue
    }
    // Prefer a match after whitespace, as the text can also appear inside a link, like `ATN Bangla` in `@ATNBanglaClips`
    let index = position - 1
    let fallback = -1
    let fit
    do {
      index = text.indexOf(segment, index + 1)
      fit = index === -1 ? -1 : fitLinks(index)
      if (fit === 1 && fallback === -1) {
        fallback = index
      }
    } while (fit === 0 || fit === 1)
    if (fit === -1) {
      index = fallback
    }
    if (index === -1) {
      return false
    }
    position = index + segment.length
    links = 0
  }
  return fitLinks(text.length) > 0
}

/**
 * Picks the trending chart from YouTube Music's charts page. Its title is localized, but it is the only
 * auto-generated (`OLAK5uy_`) playlist there. The global charts have no trending chart, so they fall back
 * to the first video chart, the daily top music videos.
 * @param {import('youtubei.js').IParsedResponse} charts
 * @returns {string | undefined} the playlist browse ID
 */
export function getLocalMusicChartPlaylistId(charts) {
  // Only the first playlist and the trending one are kept, and the search
  // stops at the trending one, so an oversized charts page is not swept
  // into a retained list whole
  let firstPlaylistId
  for (const item of charts.contents_memo?.getType(YTNodes.MusicTwoRowItem) ?? []) {
    if (item.item_type !== 'playlist' || typeof item.id !== 'string' || item.id.trim() === '') continue
    if (item.id.startsWith('VLOLAK5uy_')) return item.id
    firstPlaylistId ??= item.id
  }
  return firstPlaylistId
}

/**
 * @typedef {object} ShowSeason
 * @property {string} season the number YouTube's show links name the season by
 * @property {string} title
 * @property {string} params the browse parameters that list the season's episodes
 */

/**
 * The seasons a show playlist's show page lists. Playlists that aren't shows list
 * "All episodes" and similar entries there instead, which name no season.
 * @param {import('youtubei.js').Helpers.Memo | undefined} memo
 * @returns {ShowSeason[]}
 */
export function parseLocalShowSeasons(memo) {
  const items = memo?.getType(YTNodes.PlaylistShowMetadata)[0]?.collection?.sub_menu_items ?? []
  return (Array.isArray(items) ? items : []).flatMap(item => {
    const url = item?.endpoint?.metadata?.url
    const params = item?.endpoint?.payload?.params
    if (typeof url !== 'string' || typeof params !== 'string') return []

    // One unreadable season link must not take the whole playlist page down.
    let season
    let decodedParams
    try {
      season = new URL(url, 'https://www.youtube.com').searchParams.get('season')
      decodedParams = decodeURIComponent(params)
    } catch {
      return []
    }
    if (!season) return []

    return [{ season, title: typeof item.title === 'string' && item.title.trim() !== '' ? boundEntryTextValue(item.title, MAX_TITLE_LENGTH) : season, params: decodedParams }]
  })
}

/**
 * Whether the duration on a video's thumbnail has the music icon.
 * @param {import('youtubei.js').YTNodes.Video | import('youtubei.js').YTNodes.CompactVideo} video
 */
export function hasMusicOverlay(video) {
  return video.thumbnail_overlays?.some(overlay => overlay.is(YTNodes.ThumbnailOverlayTimeStatus) && overlay.icon_type === 'MUSIC') ?? false
}

/**
 * Matches Invidious, where `authorVerified` also covers official artist channels.
 * @param {import('youtubei.js').Misc.Author | undefined} author
 */
export function getAuthorVerification(author) {
  return {
    authorVerified: !!(author?.is_verified || author?.is_verified_artist),
    authorVerifiedArtist: !!author?.is_verified_artist
  }
}

/**
 * Lockup views and channel page headers mark verified channels with an icon attached to the channel name.
 * Some lockup layouts set it as the metadata part's icon instead.
 * @param {import('youtubei.js').Misc.Text | undefined} text
 * @param {string} [iconName]
 */
export function getTextVerification(text, iconName) {
  const imageNames = (text?.runs ?? []).flatMap(run => {
    return run.attachment?.element?.type?.imageType?.image?.sources?.map(source => source.clientResource?.imageName) ?? []
  })
  if (iconName) imageNames.push(iconName)
  const authorVerifiedArtist = imageNames.includes('AUDIO_BADGE')

  return {
    authorVerified: authorVerifiedArtist || imageNames.includes('CHECK_CIRCLE_FILLED'),
    authorVerifiedArtist
  }
}

/**
 * @param {(isMembersOnly: boolean) => boolean} shouldHideMembersOnly
 * @param {() => boolean} [preferOriginalChannelNames] use the untranslated name channel pages keep in their microformat
 */
export function createLocalFeedParsers(shouldHideMembersOnly, preferOriginalChannelNames = () => false) {
  // A playlist card without a readable count shows no count, not NaN.
  function parsePlaylistVideoCount(text) {
    const count = extractNumberFromString(text)
    return isNaN(count) ? undefined : count
  }

  /**
   * @param {YT.Channel} channel
   * @param {boolean} onlyIdNameThumbnail
   */
  function parseLocalChannelHeader(channel, onlyIdNameThumbnail = false) {
    /** @type {string?} */
    let id
    /** @type {string} */
    let name
    /** @type {string?} */
    let thumbnailUrl
    /** @type {string?} */
    let bannerUrl
    /** @type {string?} */
    let subscriberText
    /** @type {string[]} */
    const tags = []
    let verification = { authorVerified: false, authorVerifiedArtist: false }

    switch (channel.header.type) {
      case 'C4TabbedHeader': {
        // example: Linus Tech Tips
        // https://www.youtube.com/channel/UCXuqSBlHAE6Xw-yeJA0Tunw

        /**
         * @type {import('youtubei.js').YTNodes.C4TabbedHeader}
         */
        const header = channel.header

        id = header.author.id
        name = header.author.name
        thumbnailUrl = header.author.best_thumbnail.url

        if (!onlyIdNameThumbnail) {
          bannerUrl = header.banner?.[0]?.url
          subscriberText = header.subscribers?.text
          verification = getAuthorVerification(header.author)
        }
        break
      }
      case 'CarouselHeader': {
        // examples: Music and YouTube Gaming
        // https://www.youtube.com/channel/UC-9-kyTW8ZkZNDHQJ6FgpwQ
        // https://www.youtube.com/channel/UCOpNcN46UbXVtpKMrmU4Abg

        /**
         * @type {import('youtubei.js').YTNodes.CarouselHeader}
         */
        const header = channel.header

        /**
         * @type {import('youtubei.js').YTNodes.TopicChannelDetails}
         */
        const topicChannelDetails = header.contents.find(node => node.type === 'TopicChannelDetails')
        name = topicChannelDetails.title.text
        thumbnailUrl = topicChannelDetails.avatar[0].url

        if (channel.metadata.external_id) {
          id = channel.metadata.external_id
        } else {
          id = topicChannelDetails.subscribe_button.channel_id
        }

        if (!onlyIdNameThumbnail) {
          subscriberText = topicChannelDetails.subtitle.text
        }
        break
      }
      case 'InteractiveTabbedHeader': {
        // example: Minecraft - Topic
        // https://www.youtube.com/channel/UCQvWX73GQygcwXOTSf_VDVg

        /**
         * @type {import('youtubei.js').YTNodes.InteractiveTabbedHeader}
         */
        const header = channel.header
        name = header.title.text
        thumbnailUrl = header.box_art.at(-1).url
        id = channel.current_tab?.endpoint.payload.browseId

        if (!onlyIdNameThumbnail) {
          bannerUrl = header.banner[0]?.url

          const badges = limitMediaList(header.badges, MAX_CHANNEL_TAGS)
            .map(badge => badge?.label).filter(tag => tag)
          tags.push(...badges)
        }
        break
      }
      case 'PageHeader': {
        // example: YouTube Gaming
        // https://www.youtube.com/channel/UCOpNcN46UbXVtpKMrmU4Abg

        // User channels (an A/B test at the time of writing)

        /**
         * @type {import('youtubei.js').YTNodes.PageHeader}
         */
        const header = channel.header

        name = header.content.title.text.text
        if (header.content.image) {
          if (header.content.image.type === 'ContentPreviewImageView') {
            /** @type {import('youtubei.js').YTNodes.ContentPreviewImageView} */
            const image = header.content.image

            thumbnailUrl = image.image[0].url
          } else {
            /** @type {import('youtubei.js').YTNodes.DecoratedAvatarView} */
            const image = header.content.image
            thumbnailUrl = image.avatar?.image[0].url
          }
        } else if (header.content.animated_image) {
          thumbnailUrl = header.content.animated_image.image[0].url
        }

        if (!thumbnailUrl && channel.metadata.thumbnail) {
          thumbnailUrl = channel.metadata.thumbnail[0].url
        }

        if (!onlyIdNameThumbnail) {
          verification = getTextVerification(header.content.title.text)
        }

        if (!onlyIdNameThumbnail && header.content.banner) {
          bannerUrl = header.content.banner.image[0]?.url
        }

        if (header.content.actions) {
          const modal = header.content.actions.actions_rows[0].actions[0].on_tap.modal

          if (modal && modal.type === 'ModalWithTitleAndButton') {
            /** @type {import('youtubei.js').YTNodes.ModalWithTitleAndButton} */
            const typedModal = modal

            id = typedModal.button.endpoint.next_endpoint?.payload.browseId
          }
        } else if (channel.metadata.external_id) {
          id = channel.metadata.external_id
        }

        if (!onlyIdNameThumbnail && header.content.metadata) {
          // YouTube has already changed the indexes for where the information is stored once,
          // so we should search for it instead of using hardcoded indexes, just to be safe for the future

          // A header carries a handful of metadata parts, as a hashtag
          // header does, so only that many are examined for the counts
          const partTexts = limitMediaList(header.content.metadata.metadata_rows, MAX_METADATA_PARTS)
            .flatMap(row => limitMediaList(row?.metadata_parts, MAX_METADATA_PARTS))
            .slice(0, MAX_METADATA_PARTS)
            .map(part => part?.text?.text)
            .filter(text => typeof text === 'string')
            .map(text => boundEntryTextValue(text, MAX_TITLE_LENGTH))
          subscriberText = partTexts.find(text => text.includes('subscriber'))

          // Other languages translate "subscribers", but the count comes before the video count.
          // Channels that hide their subscriber count only have the video count.
          const counts = partTexts.filter(text => !text.startsWith('@') && /\p{Nd}/u.test(text))
          if (!subscriberText && counts.length >= 2) {
            subscriberText = counts[0]
          }
        }

        break
      }
    }

    // The channel's own tags ride in its metadata, beside any header
    // badges; they join here so the entry bound above caps them too,
    // instead of a caller appending the raw list past that bound.
    if (!onlyIdNameThumbnail && Array.isArray(channel.metadata?.tags)) {
      tags.push(...channel.metadata.tags.slice(0, MAX_CHANNEL_TAGS))
    }

    // YouTube translates channel names in the header, but not in the microformat.
    // Topic channels have no microformat name.
    if (preferOriginalChannelNames()) {
      name = getOriginalChannelProfile(channel.page?.microformat).name ?? name
    }

    const handle = getChannelHandleFromUrl(channel.metadata?.vanity_channel_url)

    // The header's image addresses are saved with the channel, so one
    // past the media bound is no address, as a post thumbnail's is
    thumbnailUrl = boundedMediaUrl(thumbnailUrl) ?? undefined
    bannerUrl = boundedMediaUrl(bannerUrl) ?? undefined

    if (onlyIdNameThumbnail) {
      return {
        id,
        name,
        thumbnailUrl,
        handle
      }
    }

    return {
      id,
      name,
      thumbnailUrl,
      handle,
      bannerUrl,
      subscriberText,
      tags,
      ...verification
    }
  }

  /**
   * @param {(import('youtubei.js').YTNodes.Video | import('youtubei.js').YTNodes.LockupView)[]} videos
   * @param {string} channelId
   * @param {string} channelName
   */
  function parseLocalChannelVideos(videos, channelId, channelName) {
    const parsedVideos = []

    for (const video of videos) {
      // `BADGE_STYLE_TYPE_MEMBERS_ONLY` used for both `members only` and `members first` videos
      const isMembersOnly = video.is(YTNodes.Video) &&
        video.badges.some(badge => badge.style === 'BADGE_STYLE_TYPE_MEMBERS_ONLY')
      if (shouldHideMembersOnly(isMembersOnly)) {
        continue
      }
      const parsedVideo = parseLocalListVideo(video, channelId, channelName)
      if (parsedVideo != null) {
        parsedVideos.push(parsedVideo)
      }
    }

    return parsedVideos
  }

  /**
   * Videos another channel uploaded with this channel as a collaborator.
   * YouTube lists them on the channel's Home tab, usually in a Collaborations
   * shelf, but not on its Videos tab or in its feeds.
   * @param {(import('youtubei.js').YTNodes.Video | import('youtubei.js').YTNodes.LockupView)[]} videos the Home tab's videos
   * @param {string} channelId
   */
  function parseLocalChannelCollaborations(videos, channelId) {
    const videoIds = new Set()
    return parseLocalChannelVideos(videos.filter(video => video.is(YTNodes.Video, YTNodes.LockupView)), channelId, undefined)
      .flatMap(video => {
        // The uploader comes first in the collaborator list
        const uploaderId = video.collaborators?.[0]?.id
        if (
          video.type !== 'video' || video.isShort || videoIds.has(video.videoId) ||
          !uploaderId || uploaderId === channelId ||
          !video.collaborators.some(collaborator => collaborator.id === channelId)
        ) {
          return []
        }
        videoIds.add(video.videoId)
        return [{ ...video, authorId: uploaderId, isCollaboration: true }]
      })
  }

  /**
   * @param {YTNodes.ReelItem | YTNodes.ShortsLockupView} short
   * @param {string} [channelId]
   * @param {string} [channelName]
   */
  function parseShort(short, channelId, channelName) {
    if (short.type === 'ReelItem') {
      /** @type {import('youtubei.js').YTNodes.ReelItem} */
      const reelItem = short

      return {
        type: 'video',
        videoId: reelItem.id,
        title: reelItem.title.text?.trim(),
        author: channelName,
        authorId: channelId,
        viewCount: reelItem.views.isEmpty() ? null : parseLocalSubscriberCount(reelItem.views.text),
        thumbnailUrl: reelItem.thumbnails.at(0)?.url,
        lowResolutionThumbnailUrl: reelItem.thumbnails.at(-1)?.url,
        isShort: true,
        lengthSeconds: ''
      }
    } else {
      /** @type {import('youtubei.js').YTNodes.ShortsLockupView} */
      const shortsLockupView = short

      return {
        type: 'video',
        videoId: shortsLockupView.on_tap_endpoint.payload.videoId,
        title: (shortsLockupView.overlay_metadata.primary_text?.text?.trim() || getShortsLockupAccessibleTitle(shortsLockupView))?.trim(),
        author: channelName,
        authorId: channelId,
        viewCount: shortsLockupView.overlay_metadata.secondary_text ? parseLocalSubscriberCount(shortsLockupView.overlay_metadata.secondary_text.text) : null,
        thumbnailUrl: getShortsLockupThumbnailUrl(shortsLockupView),
        lowResolutionThumbnailUrl: getShortsLockupThumbnailUrl(shortsLockupView, -1),
        isShort: true,
        lengthSeconds: ''
      }
    }
  }

  /**
   * Slim lockups, such as on hashtag pages, only carry the title in their
   * accessibility text, e.g. "Title, 1.2 thousand views - play Short"
   * @param {import('youtubei.js').YTNodes.ShortsLockupView} short
   */
  function getShortsLockupAccessibleTitle(short) {
    const text = short.accessibility_text ?? ''
    // The last list separator, which other languages write as "、" or "، "
    const end = Math.max(...[', ', '、', '، ', '，'].map(separator => text.lastIndexOf(separator)))
    return end === -1 ? text : text.slice(0, end)
  }

  /**
   * @param {(import('youtubei.js').YTNodes.ReelItem | import('youtubei.js').YTNodes.ShortsLockupView)[]} shorts
   * @param {string} [channelId]
   * @param {string} [channelName]
   */
  function parseLocalChannelShorts(shorts, channelId, channelName) {
    return shorts.map(short => parseShort(short, channelId, channelName))
  }

  /**
   * @param {(YTNodes.Playlist | YTNodes.GridPlaylist | YTNodes.GridShow | YTNodes.LockupView)[]} playlists
   * @param {string} [channelId]
   * @param {string} [channelName]
   */
  function parseLocalListPlaylists(playlists, channelId = undefined, channelName = undefined) {
    return playlists.map(playlist => parseLocalListPlaylist(playlist, channelId, channelName)).filter(Boolean)
  }

  /**
   * @param {YTNodes.Playlist | YTNodes.GridPlaylist | YTNodes.GridShow | YTNodes.LockupView} playlist
   * @param {string} channelId
   * @param {string} channelName
   */
  function parseLocalListPlaylist(playlist, channelId = undefined, channelName = undefined) {
    if (playlist.type === 'LockupView') {
      return parseLockupView(playlist, channelId, channelName)
    } else if (playlist.type === 'CompactStation') {
      /** @type {import('youtubei.js').YTNodes.CompactStation} */
      const compactStation = playlist

      return {
        type: 'playlist',
        dataSource: 'local',
        title: compactStation.title.text,
        // A station can carry a single thumbnail, or none.
        thumbnail: compactStation.thumbnail[1]?.url || compactStation.thumbnail[0]?.url || '',
        playlistId: compactStation.endpoint.payload.playlistId,
        videoCount: parsePlaylistVideoCount(compactStation.video_count.text)
      }
    } else if (playlist.type === 'GridPlaylist') {
      /** @type {import('youtubei.js').YTNodes.GridPlaylist} */
      const gridPlaylist = playlist

      return {
        type: 'playlist',
        dataSource: 'local',
        title: gridPlaylist.title.text,
        thumbnail: gridPlaylist.thumbnails.at(0)?.url ?? '',
        playlistId: gridPlaylist.id,
        channelName: gridPlaylist.author?.name,
        channelId: gridPlaylist.author?.id,
        ...getAuthorVerification(gridPlaylist.author),
        authorThumbnailUrl: getResultAuthorThumbnailUrl(gridPlaylist),
        videoCount: parsePlaylistVideoCount(gridPlaylist.video_count.text),
        isAlbum: gridPlaylist.thumbnail_overlays?.some(overlay => overlay.icon_type === 'MUSIC') ?? false
      }
    } else if (playlist.type === 'GridShow') {
      /** @type {YTNodes.GridShow} */
      const gridShow = playlist
      const playlistId = gridShow.endpoint?.payload?.browseId?.replace(/^VL/, '')
      if (!playlistId) return null

      return {
        type: 'playlist',
        dataSource: 'local',
        title: gridShow.title?.text ?? '',
        thumbnail: gridShow.thumbnail_renderer?.thumbnail[0]?.url ?? '',
        playlistId,
        channelName: gridShow.author?.name && gridShow.author.name !== 'N/A' ? gridShow.author.name : channelName,
        channelId: gridShow.author?.id && gridShow.author.id !== 'N/A' ? gridShow.author.id : channelId,
        authorThumbnailUrl: getResultAuthorThumbnailUrl(gridShow),
        videoCount: undefined,
        itemCountText: gridShow.thumbnail_overlays[0]?.text?.text ?? '',
        isShow: true,
      }
    } else {
      let internalChannelName
      let internalChannelId = null

      if (playlist.author && playlist.author.id !== 'N/A') {
        if (playlist.author instanceof Misc.Text) {
          internalChannelName = playlist.author.text

          if (channelId) {
            internalChannelId = channelId
          }
        } else {
          internalChannelName = playlist.author.name === 'N/A'
            ? channelName || playlist.author.name
            : playlist.author.name
          internalChannelId = playlist.author.id
        }
      } else if (channelId || channelName) {
        internalChannelName = channelName
        internalChannelId = channelId
      } else if (playlist.author?.name) {
        // auto-generated album playlists don't have an author
        // so in search results, the author text is "Playlist" and doesn't have a link or channel ID
        internalChannelName = playlist.author.name
      }

      /** @type {import('youtubei.js').YTNodes.PlaylistVideoThumbnail} */
      const thumbnailRenderer = playlist.thumbnail_renderer

      return {
        type: 'playlist',
        dataSource: 'local',
        title: playlist.title.text,
        thumbnail: thumbnailRenderer?.thumbnail[0]?.url || playlist.thumbnails[0]?.url || '',
        channelName: internalChannelName,
        channelId: internalChannelId,
        ...getAuthorVerification(playlist.author),
        authorThumbnailUrl: getResultAuthorThumbnailUrl(playlist),
        playlistId: playlist.id,
        videoCount: parsePlaylistVideoCount(playlist.video_count.text),
        isCourse: playlist.thumbnail_overlays?.some(overlay => overlay.icon_type === 'COURSE') ?? false,
        isAlbum: playlist.thumbnail_overlays?.some(overlay => overlay.icon_type === 'MUSIC') ?? false
      }
    }
  }

  /**
   * @param {import('youtubei.js').YTNodes.PlaylistVideo|import('youtubei.js').YTNodes.ReelItem|import('youtubei.js').YTNodes.ShortsLockupView|import('youtubei.js').YTNodes.LockupView} video
   */
  function parseLocalPlaylistVideo(video) {
    if (video.type === 'LockupView') {
      return parseLockupView(video)
    } else if (video.type === 'ReelItem') {
      /** @type {import('youtubei.js').YTNodes.ReelItem} */
      const short = video

      return {
        type: 'video',
        videoId: short.id,
        title: short.title.text?.trim(),
        viewCount: parseLocalSubscriberCount(short.views.text),
        thumbnailUrl: short.thumbnails.at(0)?.url,
        lowResolutionThumbnailUrl: short.thumbnails.at(-1)?.url,
        isShort: true,
        lengthSeconds: ''
      }
    } else if (video.type === 'ShortsLockupView') {
      /** @type {import('youtubei.js').YTNodes.ShortsLockupView} */
      const shortsLockupView = video

      let viewCount = null

      if (shortsLockupView.overlay_metadata.secondary_text?.text) {
        const views = parseLocalSubscriberCount(shortsLockupView.overlay_metadata.secondary_text.text)
        if (!isNaN(views)) viewCount = views
      } else if (shortsLockupView.accessibility_text) {
        // Without the secondary text, the accessiblity text is the only place with the view count.
        // It follows the title, which can contain a count too.
        const title = shortsLockupView.overlay_metadata.primary_text?.text ?? ''
        const text = shortsLockupView.accessibility_text
        const countText = title && text.startsWith(title) ? text.slice(title.length) : text
        // the `.*\s+` at the start of the regex, ensures we match the last occurence
        // just in case the video title also contains that pattern
        const match = countText.match(/.*\s+(\d+(?:[,.]\d+)?\s?(?:[BKMbkm]|thousand|[bm]illion)?|no)\s+views?/)

        if (match) {
          const count = match[1]

          // as it's rare that a video has no views,
          // checking the length allows us to avoid running toLowerCase unless we have to
          if (count.length === 2 && count === 'no') {
            viewCount = 0
          } else {
            const views = parseLocalSubscriberCount(count)

            if (!isNaN(views)) {
              viewCount = views
            }
          }
        } else if (countText !== text) {
          // Other languages translate "views"
          const views = /\p{Nd}/u.test(countText) ? parseLocalSubscriberCount(countText) : NaN
          if (!isNaN(views)) viewCount = views
        }
      }

      return {
        type: 'video',
        videoId: shortsLockupView.on_tap_endpoint.payload.videoId,
        // Slim lockups carry the title only in the accessibility text.
        title: (shortsLockupView.overlay_metadata.primary_text?.text?.trim() || getShortsLockupAccessibleTitle(shortsLockupView))?.trim(),
        viewCount,
        thumbnailUrl: getShortsLockupThumbnailUrl(shortsLockupView),
        lowResolutionThumbnailUrl: getShortsLockupThumbnailUrl(shortsLockupView, -1),
        isShort: true,
        lengthSeconds: ''
      }
    } else {
      /** @type {import('youtubei.js').YTNodes.PlaylistVideo} */
      const video_ = video

      let viewCount = null

      const viewsText = video_.video_info.runs?.find(run => isViewCountText(run.text))?.text

      if (viewsText) {
        const views = parseLocalSubscriberCount(viewsText)
        if (!isNaN(views)) {
          viewCount = views
        }
      }

      let publishedText
      // normal videos have 3 text runs with the last one containing the published date
      // OR no runs and just text with the published date (if the view count is missing)
      // live videos have 2 text runs with the number of people watching
      // upcoming either videos don't have any info text or the number of people waiting,
      // but we have the premiere date for those, so we don't need the published date

      if (!video_.is_upcoming && !video_.is_live) {
        const hasRuns = !!video_.video_info.runs

        if (hasRuns && video_.video_info.runs.length === 3) {
          publishedText = video_.video_info.runs[2].text
        } else if (!hasRuns && video_.video_info.text) {
          publishedText = video_.video_info.text
        }
      }

      const published = calculatePublishedDate(
        publishedText,
        video_.is_live,
        video_.is_upcoming,
        video_.upcoming
      )

      return {
        type: 'video',
        videoId: video_.id,
        title: video_.title.text?.trim(),
        // YouTube.js names the author N/A when the entry has no byline, as a show season's episodes don't
        author: video_.author?.name !== 'N/A' ? video_.author?.name : undefined,
        authorId: (video_.author?.id != null && video_.author.id !== 'N/A') ? video_.author.id : null,
        ...getAuthorVerification(video_.author),
        hasCollaborators: (video_.author?.id == null || video_.author.id === 'N/A') && isCollaborativeVideoAuthor(video_.author?.name),
        viewCount,
        published,
        lengthSeconds: isNaN(video_.duration.seconds) ? '' : video_.duration.seconds,
        liveNow: video_.is_live,
        isUpcoming: video_.is_upcoming,
        premiereDate: video_.upcoming
      }
    }
  }

  /**
   * Parses playlist entries and removes members-only videos unless authenticated playback is configured.
   * @param {(import('youtubei.js').YTNodes.PlaylistVideo|import('youtubei.js').YTNodes.ReelItem|import('youtubei.js').YTNodes.ShortsLockupView|import('youtubei.js').YTNodes.LockupView)[]} videos
   * @param {string} [channelId] the channel whose uploads playlist this is. Its
   * Shorts and collaborations name no single author, so they get this one.
   */
  function parseLocalPlaylistVideos(videos, channelId) {
    const parsed = videos.map(parseLocalPlaylistVideo).filter(video => video != null)
    if (channelId) parsed.forEach(video => { video.authorId ??= channelId })
    return parsed
  }

  /**
   * @param {import('youtubei.js').YTNodes.ShortsLockupView} short
   * @param {number} [index]
   * @returns {string | undefined}
   */
  function getShortsLockupThumbnailUrl(short, index = 0) {
    const thumbnails = short.thumbnail?.length ? short.thumbnail : short.thumbnail_view_model?.image
    return thumbnails?.at(index)?.url
  }

  /**
   * @param {import('youtubei.js').YTNodes.Video | import('youtubei.js').YTNodes.Movie} item
   * @param {string} [channelId]
   * @param {string} [channelName]
   */
  function parseLocalListVideo(item, channelId, channelName) {
    if (item.type === 'Movie') {
      /** @type {import('youtubei.js').YTNodes.Movie} */
      const movie = item

      return {
        type: 'video',
        videoId: movie.id,
        thumbnailPreviewUrl: getThumbnailPreviewUrl(movie),
        title: movie.title.text?.trim(),
        author: movie.author && movie.author.name !== 'N/A' ? movie.author.name : channelName,
        authorId: movie.author && movie.author.id !== 'N/A' ? movie.author.id : channelId,
        ...getAuthorVerification(movie.author),
        description: movie.description_snippet?.text,
        lengthSeconds: isNaN(movie.duration.seconds) ? '' : movie.duration.seconds,
        liveNow: false,
        isUpcoming: false,
      }
    } else if (item.type === 'GridVideo') {
      /** @type {import('youtubei.js').YTNodes.GridVideo} */
      const video = item

      // This can happen for unavailable clip on channel home page
      if (!video.video_id) {
        return null
      }

      let publishedText

      if (video.published != null && !video.published.isEmpty()) {
        publishedText = video.published.text
      }

      // The duration's "LIVE" is translated, but not the overlay's style
      const isLive = video.duration.text === 'LIVE' ||
        (video.thumbnail_overlays?.some(overlay => overlay.is(YTNodes.ThumbnailOverlayTimeStatus) && overlay.style === 'LIVE') ?? false)

      const published = calculatePublishedDate(
        publishedText,
        video.is_live,
        video.is_upcoming || video.is_premiere,
        video.upcoming
      )

      return {
        type: 'video',
        videoId: video.video_id,
        thumbnailPreviewUrl: getThumbnailPreviewUrl(video),
        title: video.title.text?.trim(),
        author: video.author?.name ?? channelName,
        authorId: (video.author?.id != null && video.author.id !== 'N/A') ? video.author.id : channelId,
        ...getAuthorVerification(video.author),
        hasCollaborators: (video.author?.id == null || video.author.id === 'N/A') && isCollaborativeVideoAuthor(video.author?.name),
        collaborators: parseLocalCollaboratorItems(video.author?.collaborators),
        viewCount: video.views.text == null ? null : extractNumberFromString(video.views.text),
        published,
        lengthSeconds: isLive ? '' : Utils.timeToSeconds(video.duration.text),
        isUpcoming: video.is_upcoming,
        isPremiere: video.is_premiere,
        premiereDate: video.upcoming,
        liveNow: isLive
      }
    } else if (item.type === 'GridMovie') {
      /** @type {import('youtubei.js').YTNodes.GridMovie} */
      const movie = item
      return {
        type: 'video',
        videoId: movie.id,
        thumbnailPreviewUrl: getThumbnailPreviewUrl(movie),
        title: movie.title.text,
        author: movie.author && movie.author.name !== 'N/A' ? movie.author.name : channelName,
        authorId: movie.author && movie.author.id !== 'N/A' ? movie.author.id : channelId,
        ...getAuthorVerification(movie.author),
        // Unlike Movie's, GridMovie's duration is a text, or null without one
        lengthSeconds: DURATION_BADGE_REGEX.test(movie.duration?.text ?? '') ? Utils.timeToSeconds(movie.duration.text) : '',
        isUpcoming: movie.is_upcoming,
        premiereDate: movie.upcoming
      }
    } else if (item.type === 'LockupView') {
      return parseLockupView(item, channelId, channelName)
    } else {
      /** @type {import('youtubei.js').YTNodes.Video} */
      const video = item
      const isMembersOnly = video.badges.some(badge => badge.style === 'BADGE_STYLE_TYPE_MEMBERS_ONLY')

      // When video is passed in via like community post attachment. Its title is translated,
      // but such a video has neither a channel nor a publication time nor views.
      if (video.title?.text === 'This video isn\'t publicly available' ||
        ((!video.author?.id || video.author.id === 'N/A') && video.author?.name === 'N/A' && (video.published?.isEmpty() ?? true) &&
          !video.view_count?.text && !video.short_view_count?.text && !video.upcoming)) {
        return null
      }

      let publishedText

      if (video.published != null && !video.published.isEmpty()) {
        publishedText = video.published.text
      }

      // The "PREMIERE" badge is translated. Unlike a stream, a premiere is an upload, which has a duration before it starts.
      const isPremiere = video.is_premiere || (!!video.length_text?.toString() &&
        (video.upcoming !== undefined || video.badges.some(badge => badge.style === 'BADGE_STYLE_TYPE_LIVE_NOW')))

      const published = calculatePublishedDate(
        publishedText,
        video.is_live,
        video.is_upcoming || isPremiere,
        video.upcoming
      )

      let viewCount = null

      if (video.view_count?.text) {
        viewCount = parseViewCountText(video.view_count.text)
      } else if (video.short_view_count?.text) {
        viewCount = parseViewCountText(video.short_view_count.text)
      }

      return {
        type: 'video',
        videoId: video.video_id,
        thumbnailPreviewUrl: getThumbnailPreviewUrl(video),
        title: video.title.text?.trim(),
        author: video.author.name !== 'N/A' ? video.author.name : channelName,
        authorId: video.author.id !== 'N/A' ? video.author.id : channelId,
        ...getAuthorVerification(video.author),
        authorThumbnailUrl: getResultAuthorThumbnailUrl(video),
        hasCollaborators: video.author.id === 'N/A' && isCollaborativeVideoAuthor(video.author.name),
        collaborators: parseLocalCollaboratorItems(video.author.collaborators),
        description: video.description,
        viewCount,
        published,
        lengthSeconds: isNaN(video.duration.seconds) ? '' : video.duration.seconds,
        liveNow: video.is_live,
        isPremiere,
        isUpcoming: video.is_upcoming || isPremiere,
        premiereDate: video.upcoming,
        is4k: video.is_4k,
        is8k: video.badges.some(badge => badge.label === '8K'),
        isNew: video.badges.some(badge => badge.label === 'New'),
        isVr180: video.badges.some(badge => badge.label === 'VR180'),
        isVr360: video.badges.some(badge => badge.label === '360°'),
        is3d: video.badges.some(badge => badge.label === '3D'),
        hasCaptions: video.has_captions,
        isMembersOnly,
        isMusic: hasMusicOverlay(video),
        // Search lists many Shorts as regular videos
        ...(video.endpoint?.name === 'reelWatchEndpoint' ? { isShort: true } : {})
      }
    }
  }

  const VIEWS_OR_WATCHING_REGEX = /\d+(?:\.\d+)?\s?(?:[bkm]|thousand|[bm]illion)?\s(?:views?|watching|waiting)/i

  const VIEWS_IN_NUMBER_ONLY = /^\d+(\.\d)?[bkm]?$/i

  const UPCOMING_TIME_REGEX = /^(premieres?|scheduled for) /i

  const PUBLISH_TIME_REGEX = /^(streamed\s+)?\d+\s?\w+\s+ago/i

  const DURATION_BADGE_REGEX = /^[\d:,]+$/

  /**
   * @param {string | undefined} text
   */
  function isViewCountText(text) {
    if (typeof text !== 'string') { return false }

    return VIEWS_OR_WATCHING_REGEX.test(text) || VIEWS_IN_NUMBER_ONLY.test(text) || isLocalizedCountText(text)
  }

  /**
   * Unlike `isViewCountText`, doesn't take a channel name with a number, such as "Studio 71", for views
   * @param {string} text
   */
  function isStrictViewCountText(text) {
    return VIEWS_OR_WATCHING_REGEX.test(text) || VIEWS_IN_NUMBER_ONLY.test(text) || parseCompactNumber(text) !== null
  }

  /**
   * @param {string | undefined} text
   */
  function isPremieresTimeText(text) {
    if (typeof text !== 'string') { return false }

    return UPCOMING_TIME_REGEX.test(text)
  }

  /**
   * @param {string | undefined} text
   */
  function isPublishTimeText(text) {
    if (typeof text !== 'string') { return false }

    return PUBLISH_TIME_REGEX.test(text) || isLocalizedRelativeTime(text)
  }

  /**
   * @param {import('youtubei.js').YTNodes.LockupView} lockupView
   * @param {string | undefined} channelId
   * @param {string | undefined} channelName
   */
  function parseLockupView(lockupView, channelId = undefined, channelName = undefined) {
    switch (lockupView.content_type) {
      case 'ALBUM':
      case 'COURSE':
      case 'PLAYLIST':
      case 'PODCAST':
      case 'SHOW': {
        const thumbnailOverlayBadgeView = lockupView.content_image?.primary_thumbnail?.overlays
          ?.find(overlay => overlay.is(YTNodes.ThumbnailOverlayBadgeView))

        const playlistId = lockupView.content_id

        // Filter out mixes without playlist pages (we don't support watch page-only mixes)
        // https://wiki.archiveteam.org/index.php/YouTube/Technical_details#Playlists
        if (!playlistId || isEndlessMix(playlistId)) {
          return null
        }

        const maybeChannelPart = lockupView.metadata?.metadata?.metadata_rows?.[0]?.metadata_parts?.[0]
        const maybeChannelText = maybeChannelPart?.text
        let verification = getTextVerification(undefined)

        if (maybeChannelText && maybeChannelText.endpoint?.metadata.page_type === 'WEB_PAGE_TYPE_CHANNEL') {
          // Albums can name the channel "Playlist", in the app's language. The
          // caller's name of that channel is already the right one.
          if ((maybeChannelText.text !== 'Playlist' && maybeChannelText.endpoint.payload.browseId !== channelId) || !channelName) {
            channelName = maybeChannelText.text
          }
          channelId = maybeChannelText.endpoint.payload.browseId
          verification = getTextVerification(maybeChannelText, maybeChannelPart.icon_name)
        }

        const isShow = lockupView.content_type === 'SHOW'
        return {
          type: 'playlist',
          dataSource: 'local',
          playlistId,
          title: lockupView.metadata?.title?.text ?? '',
          thumbnail: lockupView.content_image?.primary_thumbnail?.image?.[0]?.url ?? '',
          channelName,
          channelId,
          ...verification,
          videoCount: isShow ? undefined : parsePlaylistVideoCount(thumbnailOverlayBadgeView?.badges?.[0]?.text),
          ...(isShow ? { itemCountText: thumbnailOverlayBadgeView?.badges?.[0]?.text ?? '' } : {}),
          isPodcast: lockupView.content_type === 'PODCAST',
          isAlbum: lockupView.content_type === 'ALBUM' || (thumbnailOverlayBadgeView?.badges.some(badge => badge.icon_name === 'music') ?? false),
          isCourse: lockupView.content_type === 'COURSE' || (thumbnailOverlayBadgeView?.badges.some(badge => badge.icon_name === 'COURSE') ?? false),
          isShow,
        }
      }
      // The TV search's channels: a row with the handle and a row with the subscribers
      case 'CHANNEL': {
        if (!lockupView.content_id) return null

        // A channel lockup carries a handful of metadata parts and
        // thumbnail sizes, as a channel header does, so only that many
        // are examined for the handle, the count, and the widest image
        const parts = limitMediaList(lockupView.metadata?.metadata?.metadata_rows, MAX_METADATA_PARTS)
          .flatMap(row => limitMediaList(row?.metadata_parts, MAX_METADATA_PARTS))
          .slice(0, MAX_METADATA_PARTS)
          .map(part => typeof part?.text?.text === 'string'
            ? boundEntryTextValue(part.text.text, MAX_TITLE_LENGTH).trim()
            : '')
          .filter(Boolean)
        const handle = parts.find(text => text.startsWith('@')) ?? null
        const subscribers = parts.filter(text => !text.startsWith('@'))
          .map(text => parseLocalSubscriberCount(text))
          .find(count => !isNaN(count)) ?? null
        const images = limitMediaList(lockupView.content_image?.image, MAX_THUMBNAILS)
          .filter(image => image && typeof image === 'object' && boundedMediaUrl(
            typeof image.url === 'string' && image.url.startsWith('//') ? 'https:' + image.url : image.url
          ) !== null)
        const thumbnail = images.length > 0
          ? images.reduce((best, image) => image.width > best.width ? image : best).url
          : undefined

        return {
          type: 'channel',
          dataSource: 'local',
          thumbnail: thumbnail?.replace(/^\/\//, 'https://') ?? '',
          name: lockupView.metadata?.title?.text?.trim() ?? '',
          id: lockupView.content_id,
          subscribers,
          videos: null,
          handle,
          descriptionShort: ''
        }
      }
      case 'MUSIC':
      case 'SHORT':
      case 'STATION':
      case 'VIDEO': {
        if (!lockupView.content_id) return null

        const isStation = lockupView.content_type === 'STATION'
        let publishedText
        let lengthSeconds = ''
        let liveNow = false
        let isPremiere = false
        let isUpcoming = false
        let premiereDate

        const isMemberOnly = limitMediaList(lockupView.metadata?.metadata?.metadata_rows, MAX_METADATA_PARTS)
          .some(row => limitMediaList(row?.badges, MAX_METADATA_PARTS)
            .some(badge => badge?.style === 'BADGE_MEMBERS_ONLY'))
        if (shouldHideMembersOnly(isMemberOnly)) {
          return null
        }

        /** @type {YTNodes.ThumbnailBottomOverlayView | undefined } */
        const thumbnailBottomOverlayView = lockupView.content_image?.overlays?.firstOfType(YTNodes.ThumbnailBottomOverlayView) ??
          lockupView.content_image?.primary_thumbnail?.overlays?.firstOfType(YTNodes.ThumbnailBottomOverlayView)

        // YouTube changed the metadata row structure in 2026. The layout can now be any of:
        //   - 2 rows: [author] [views, date]            (e.g. related videos / Up Next)
        //   - 1 row:  [views, date]                     (e.g. channel video tabs, where the uploader row is omitted)
        //   - 1 row:  [date, views]                     (parts can also appear in reverse order)
        //   - 1 row:  [views]                           (e.g. live streams with watching count only)
        // Detect the uploader row structurally (only when 2+ rows are present),
        // and search every part dynamically for views and dates so the part order doesn't matter.
        // Rows of badges alone, such as "Members only", are neither the author's nor the stats'.
        // A lockup carries a handful of metadata rows and parts, as a
        // channel header does, so only that many are examined.
        const metadataRows = limitMediaList(lockupView.metadata?.metadata?.metadata_rows, MAX_METADATA_PARTS)
          .filter(row => row?.metadata_parts?.length)
        const partsOf = row => limitMediaList(row?.metadata_parts, MAX_METADATA_PARTS)
        const metadataParts = metadataRows.flatMap(partsOf).slice(0, MAX_METADATA_PARTS)

        // The first of several rows is the byline, whose "and 2 more" or "2 Minute Papers" isn't a stat
        const statsParts = metadataRows.length >= 2
          ? metadataRows.slice(1).flatMap(partsOf).slice(0, MAX_METADATA_PARTS)
          : metadataParts

        const findPartText = (predicate) => metadataParts
          .find(part => part.text?.text && predicate(part.text.text))?.text?.text

        if (thumbnailBottomOverlayView) {
          const liveBadge = thumbnailBottomOverlayView.badges.find(badge =>
            badge.badge_style === 'THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE' ||
            badge.icon_name === 'LIVE'
          )

          if (liveBadge) {
            liveNow = true
            isPremiere = isPremiereText(liveBadge.text, 'live')
          } else if (thumbnailBottomOverlayView.badges.some(badge => badge.text?.toLowerCase() === 'upcoming') ||
            // The translated "Upcoming" badge replaces the duration, and a date replaces the publication time
            (lockupView.content_type === 'VIDEO' && thumbnailBottomOverlayView.badges.length > 0 &&
              !thumbnailBottomOverlayView.badges.some(badge => DURATION_BADGE_REGEX.test(badge.text ?? '')) &&
              !metadataParts.some(part => isPublishTimeText(part.text?.text)) &&
              metadataParts.some(part => parseYouTubeDate(part.text?.text) !== null))) {
            isUpcoming = true
            isPremiere = metadataParts.some(part => isPremiereText(part.text?.text, 'upcoming'))

            // The premiere date can be in any non-views, non-relative-time part, often with a
            // "Premieres "/"Scheduled for " prefix that breaks Date.parse. Try every candidate
            // part (with and without the prefix stripped) and keep the first one that parses.
            for (const part of metadataParts) {
              const text = part.text?.text
              if (!text || VIEWS_OR_WATCHING_REGEX.test(text) || isPublishTimeText(text)) continue

              // Date reads "03.04.26" as March 4, so only English text falls back to it
              let parsed = new Date(parseYouTubeDate(text) ?? NaN)
              if (isNaN(parsed.getTime()) && getYouTubeTextLanguage() === 'en') {
                parsed = new Date(text)
                if (isNaN(parsed.getTime())) {
                  const stripped = text.replace(/^(premieres?|premiered|scheduled for)\s+/i, '').trim()
                  if (stripped && stripped !== text) {
                    parsed = new Date(stripped)
                  }
                }
              }

              if (!isNaN(parsed.getTime())) {
                premiereDate = parsed
                break
              }
            }
          } else {
            const durationBadge = thumbnailBottomOverlayView.badges.find(badge => DURATION_BADGE_REGEX.test(badge.text))

            if (durationBadge) {
              lengthSeconds = Utils.timeToSeconds(durationBadge.text)
            }

            // Without a full match, accept the time unit alone, as YouTube's wording can differ from Intl's
            publishedText = findPartText(isPublishTimeText) ??
              statsParts.find(part => part.text?.text && !isStrictViewCountText(part.text.text) &&
                isLocalizedRelativeTime(part.text.text, true))?.text?.text
          }
        }

        let viewCount = null

        // Channel names such as "71K" in the byline look like counts
        const viewsText = statsParts.find(part => part.text?.text &&
          (VIEWS_OR_WATCHING_REGEX.test(part.text.text) || VIEWS_IN_NUMBER_ONLY.test(part.text.text)))?.text?.text ??
          statsParts.find(part => part.text?.text && isViewCountText(part.text.text))?.text?.text

        if (viewsText) {
          const views = parseLocalSubscriberCount(viewsText)

          if (!isNaN(views)) {
            viewCount = views
          }
        }

        // Author/channel detection:
        // 1. Prefer a part whose text endpoint links to a channel (subscription feed)
        // 2. When YouTube uses a 2+ row layout without channel endpoints (e.g. recommended),
        //    the uploader name is the first part of the first row if it's not views/date text
        // 3. Otherwise fall back to channelName/channelId from the caller (e.g. channel video tabs)
        let authorMetadataPart = metadataParts
          .find(part => part.text?.endpoint?.metadata.page_type === 'WEB_PAGE_TYPE_CHANNEL')

        if (!authorMetadataPart && metadataRows.length >= 2) {
          const firstPart = metadataRows[0].metadata_parts?.[0]
          const firstPartText = firstPart?.text?.text

          // Channel names such as "Studio 40K" look like abbreviated counts, so those only count when the later rows lack the views
          const isFirstRowViews = text => VIEWS_OR_WATCHING_REGEX.test(text) || VIEWS_IN_NUMBER_ONLY.test(text) ||
            (!statsParts.some(part => isViewCountText(part.text?.text)) && parseCompactNumber(text) !== null)

          if (firstPartText && !isFirstRowViews(firstPartText) && !isPublishTimeText(firstPartText) && !firstPartText.endsWith('ago') && !isPremieresTimeText(firstPartText)) {
            authorMetadataPart = firstPart
          }
        }

        const authorPart = authorMetadataPart?.text

        const imageEndpoint = lockupView.metadata?.image?.renderer_context?.command_context?.on_tap
        const imageAuthorId = imageEndpoint?.payload?.browseId
        const collaborators = parseLocalCollaboratorItems(
          imageEndpoint?.command?.inline_content?.custom_content?.items
            ?.filter(item => item.renderer_context?.command_context?.on_tap?.metadata?.page_type === 'WEB_PAGE_TYPE_CHANNEL')
        )
        let author = authorPart?.text ?? channelName ??
          metadataParts.find(part => part.avatar_stack?.text?.text)?.avatar_stack.text.text

        // Recommendations split a collaboration byline into the primary channel
        // and a localized "and <channel>" or "and N more" part
        const firstRowParts = metadataRows[0]?.metadata_parts
        const collaboratorsText = firstRowParts?.[1]?.text?.text?.trim()
        if (collaborators.length > 1 && collaboratorsText && authorMetadataPart === firstRowParts[0]) {
          author = `${author.trim()} ${collaboratorsText}`
        }

        const authorEndpoint = authorPart?.endpoint?.payload?.browseId ? authorPart.endpoint : imageAuthorId ? imageEndpoint : undefined
        const authorId = authorEndpoint?.payload.browseId ?? channelId
        // The fallback channel name is the uploader's own, even when it contains "and"
        // An avatar that links to one channel isn't a collaboration, even when the name joins words with "and"
        const hasCollaborators = collaborators.length > 1 ||
          (authorPart?.endpoint == null && !imageAuthorId && author !== channelName && isCollaborativeVideoAuthor(author))

        return {
          type: 'video',
          videoId: lockupView.content_id,
          thumbnailPreviewUrl: getThumbnailPreviewUrl(lockupView),
          title: lockupView.metadata?.title?.text?.trim() ?? '',
          author,
          authorId,
          ...getTextVerification(authorPart, authorMetadataPart?.icon_name),
          hasCollaborators,
          collaborators,
          viewCount,
          published: calculatePublishedDate(publishedText, liveNow, isUpcoming, premiereDate),
          lengthSeconds,
          liveNow,
          isPremiere,
          isUpcoming,
          premiereDate,
          isStation,
          isShort: lockupView.content_type === 'SHORT',
          isMembersOnly: Boolean(isMemberOnly),
          // The TV search marks music with the lockup's type instead of a badge
          isMusic: lockupView.content_type === 'MUSIC' ||
            (thumbnailBottomOverlayView?.badges.some(badge => badge.icon_name === 'MUSIC') ?? false)
        }
      }
      case 'MOVIE': {
        if (!lockupView.content_id) return null

        let lengthSeconds = ''
        let authorId
        let author

        /** @type {YTNodes.ThumbnailBottomOverlayView | undefined } */
        const thumbnailBottomOverlayView = lockupView.content_image?.overlays?.firstOfType(YTNodes.ThumbnailBottomOverlayView) ??
          lockupView.content_image?.primary_thumbnail?.overlays?.firstOfType(YTNodes.ThumbnailBottomOverlayView)

        const durationBadge = thumbnailBottomOverlayView?.badges.find(badge => DURATION_BADGE_REGEX.test(badge.text ?? ''))
        if (durationBadge) {
          lengthSeconds = Utils.timeToSeconds(durationBadge.text)
        }

        const avatar = lockupView.metadata?.image
        if (avatar?.is(YTNodes.DecoratedAvatarView)) {
          const potentialAuthor = avatar.a11y_label?.replace(/go to channel/i, '').trim()

          // If the replace call above didn't work, YouTube probably changed the format so we shouldn't use the text
          if (potentialAuthor && potentialAuthor !== avatar.a11y_label) {
            author = potentialAuthor
          }

          const onTap = avatar.renderer_context?.command_context?.on_tap
          if (author && onTap?.metadata.page_type === 'WEB_PAGE_TYPE_CHANNEL') {
            authorId = onTap.payload.browseId
          }
        }

        return {
          type: 'video',
          videoId: lockupView.content_id,
          thumbnailPreviewUrl: getThumbnailPreviewUrl(lockupView),
          title: lockupView.metadata?.title?.text?.trim() ?? '',
          author: author ?? channelName,
          authorId: authorId ?? channelId,
          lengthSeconds,
          liveNow: false,
          isUpcoming: false
        }
      }
      default:
        console.warn(`Unknown lockup content type: ${lockupView.content_type}`, lockupView)
        return null
    }
  }

  /**
   * YouTube shows some links in descriptions as an icon followed by a short label instead of their URL:
   * videos and playlists as `• Title`, channels and social media profiles as `/ name`.
   * The run holds the icon as an attachment, e.g. `   • Title  `.
   * @param {Misc.TextRun} run
   * @param {string} text the run's escaped text
   * @param {string} url
   * @param {'•' | '/'} separator
   * @returns {string | null} a link marked with the icon's name in `data-link-icon`,
   * which the description draws locally, or null if the run doesn't have that shape
   */
  function parseLocalIconLink(run, text, url, separator) {
    if (!run.attachment) {
      return null
    }

    const label = (separator === '•' ? /^\s*•(.*)$/su : /^\s*\/(.*)$/su).exec(text)?.[1].trim()
    if (!label) {
      return null
    }

    const imageUrl = run.attachment.element?.type?.imageType?.image?.sources?.[0]?.url ?? ''
    const icon = /\/social_media\/([a-z\d]+)_/.exec(imageUrl)?.[1] ?? (imageUrl.includes('/yt_favicon') ? 'youtube' : 'link')
    return `<a href="${escapeHTML(url)}" data-link-icon="${icon}">${getFullIconLinkLabel(label, run.accessibility_label)}</a>`
  }

  /**
   * YouTube cuts long labels off with `...`, but keeps the whole text in the run's accessibility label,
   * e.g. `YouTube Channel Link: Full video title`.
   * @param {string} label the escaped visible label
   * @param {string | undefined} accessibilityLabel
   * @returns {string} the escaped full label, or the visible one if the accessibility label doesn't continue it
   */
  function getFullIconLinkLabel(label, accessibilityLabel) {
    const visibleStart = /^(.+?)\s*(?:\.\.\.|…)$/su.exec(label)?.[1]
    if (!visibleStart || !accessibilityLabel) {
      return label
    }

    // The visible label separates words with non-breaking spaces, the accessibility label with normal ones
    const normalizeSpaces = (/** @type {string} */ text) => text.replaceAll(/\s+/gu, ' ')
    // The label is the linked title or name, so it is cut like one
    // instead of expanding a short run by an absurd label whole
    const fullLabel = normalizeSpaces(escapeHTML(boundEntryTextValue(accessibilityLabel, MAX_TITLE_LENGTH)))
    const normalizedStart = normalizeSpaces(visibleStart)
    // The title follows the label's description, e.g. `YouTube Channel Link: `, so skip matches inside the description
    const titleStart = fullLabel.indexOf(`: ${normalizedStart}`)
    if (titleStart !== -1) {
      return fullLabel.slice(titleStart + 2).trim()
    }
    return fullLabel.startsWith(normalizedStart) ? fullLabel.trim() : label
  }

  /**
   * @param {Misc.TextRun} run
   * @param {string} text the run's escaped text
   * @returns {string}
   */
  function parseLocalYouTubeLink(run, text) {
    const url = `https://www.youtube.com${run.endpoint.metadata.url}`
    return parseLocalIconLink(run, text, url, '•') ?? escapeHTML(url)
  }

  /**
   * @param {(Misc.TextRun|Misc.EmojiRun)[]} runs
   * @param {number} emojiSize
   * @param {{looseChannelNameDetection: boolean}} options
   */
  function parseLocalTextRuns(runs, emojiSize = 16, options = { looseChannelNameDetection: false }) {
    if (!Array.isArray(runs)) {
      throw new Error('not an array of text runs')
    }

    const timestampRegex = /^(?:\d+:){1,2}\d+$/
    const spacesBeforeRegex = /^\s+/
    const spacesAfterRegex = /\s+$/
    const parsedRuns = []
    let htmlLength = 0

    // A description, comment, or post renders whole, so its HTML is cut
    // like an Invidious post's instead of an absurd one being laid out
    // entire. The bound is spent as runs are parsed, not after joining
    // them: a plain-text bound does not bound the HTML, as thousands of
    // short runs each expand into link, formatting, or emoji markup,
    // and cutting the joined HTML could split a tag or entity that is
    // then stored and rendered as-is.
    const pushParsedRun = (/** @type {string} */ html) => {
      const remaining = MAX_POST_TEXT_LENGTH - htmlLength
      if (remaining <= 0) {
        return
      }
      if (html.length > remaining) {
        html = boundLocalHtml(html, remaining)
        // The run spent the rest of the bound, even where a partial
        // tag or entity was dropped, so later runs are not swept
        htmlLength = MAX_POST_TEXT_LENGTH
      } else {
        htmlLength += html.length
      }
      parsedRuns.push(html)
    }

    for (const run of runs) {
      if (htmlLength >= MAX_POST_TEXT_LENGTH) {
        break
      }
      // may contain HTML, so we need to escape it, as we don't render unwanted HTML
      // example: https://youtu.be/Hh_se2Zqsdk (see pinned comment)
      const text = escapeHTML(run.text)

      if (run instanceof Misc.EmojiRun) {
        const { emoji } = run

        // empty array if video creator removes a channel emoji so we ignore.
        // eg: pinned comment here https://youtu.be/v3wm83zoSSY
        if (emoji.image.length > 0) {
          let altText

          if (emoji.is_custom) {
            if (emoji.shortcuts.length > 0) {
              altText = emoji.shortcuts[0]
            } else if (emoji.search_terms.length > 0) {
              // Only the terms that fit the alt bound are joined, so an
              // absurd list is not built whole for the bound to cut
              altText = ''
              let joinedTerms = 0
              for (const term of emoji.search_terms) {
                if (typeof term !== 'string') continue
                const remaining = MAX_TITLE_LENGTH - altText.length
                altText += `${joinedTerms > 0 ? ', ' : ''}${term.slice(0, remaining)}`.slice(0, remaining)
                joinedTerms++
                if (altText.length >= MAX_TITLE_LENGTH) break
              }
              // The cut can land inside an emoji, and the bound below
              // only strips an orphaned half when the text is over it
              altText = altText.replace(/[\uD800-\uDBFF]$/, '')
            } else {
              altText = 'Custom emoji'
            }
          } else {
            altText = run.text
          }

          // lazy load the emoji image so it doesn't delay rendering of the text
          // by defining a height and width, that space is reserved until the image is loaded
          // that way we avoid layout shifts when it loads
          pushParsedRun(`<img src="${escapeHTML(emoji.image[0].url)}" alt="${escapeHTML(boundEntryTextValue(altText, MAX_TITLE_LENGTH))}" width="${emojiSize}" height="${emojiSize}" loading="lazy" style="vertical-align: middle">`)
        }
      } else {
        const { bold, italics, strikethrough, endpoint } = run

        if (endpoint) {
          switch (endpoint.metadata.page_type) {
            case 'WEB_PAGE_TYPE_WATCH':
              // Android comments' timestamp links span the spaces around the time.
              if (timestampRegex.test(text.trim())) {
                pushParsedRun(text)
              } else {
                pushParsedRun(parseLocalYouTubeLink(run, text))
              }
              break
            case 'WEB_PAGE_TYPE_CHANNEL': {
              const mention = parseLocalIconLink(run, text, `https://www.youtube.com/channel/${endpoint.payload.browseId}`, '/')
              if (mention) {
                pushParsedRun(mention)
                break
              }

              // Descriptions show channel mentions as a chip whose text is "/ @handle",
              // drop the leading slash so that only the @handle is displayed
              const linkText = text.trim().replace(/^\/\s*/, '')
              // In comments, mention can be `@Channel Name` (not handle, but name)
              if (CHANNEL_HANDLE_REGEX.test(linkText) || options.looseChannelNameDetection) {
                // Note that in regex `\s` must be used since the text contain non-default space (the half-width space char when we press spacebar)
                const spacesBefore = (spacesBeforeRegex.exec(text) || [''])[0]
                const spacesAfter = (spacesAfterRegex.exec(text) || [''])[0]
                pushParsedRun(`${spacesBefore}<a href="https://www.youtube.com/channel/${escapeHTML(`${endpoint.payload.browseId}`)}">${linkText}</a>${spacesAfter}`)
              } else {
                pushParsedRun(escapeHTML(`https://www.youtube.com${endpoint.metadata.url}`))
              }
              break
            }
            case 'WEB_PAGE_TYPE_PLAYLIST':
            case 'WEB_PAGE_TYPE_SHORTS':
              pushParsedRun(parseLocalYouTubeLink(run, text))
              break
            case 'WEB_PAGE_TYPE_BROWSE':
              pushParsedRun(`<a href="${escapeHTML(`https://www.youtube.com${endpoint.metadata.url}`)}">${text}</a>`)
              break
            case 'WEB_PAGE_TYPE_UNKNOWN':
            default: {
              const rawUrl = (endpoint.dialog?.type === 'ConfirmDialog' && endpoint.dialog.confirm_button.endpoint.payload.url) || endpoint.payload.url
              if (typeof rawUrl !== 'string' || rawUrl === '') {
                pushParsedRun(text)
                break
              }
              const url = URL.parse(rawUrl, 'https://www.youtube.com')
              if (!url) {
                pushParsedRun(text)
                break
              }
              if (url.hostname === 'www.youtube.com' && url.pathname === '/redirect' && url.searchParams.has('q')) {
                // remove tracking parameters
                const realURLStr = url.searchParams.get('q')
                let realURL = URL.parse(realURLStr)
                let schemeless = !realURL
                // YouTube also sends destinations without a scheme, such as
                // example.org/shop and paths on itself, such as /shop. One
                // with a port, example.org:8080/shop, parses as a scheme
                // named after its host instead of failing.
                if (schemeless || /^[\w-]+(?:\.[\w-]+)*:\d+(?:[/?#]|$)/.test(realURLStr)) {
                  schemeless = true
                  realURL = realURLStr.startsWith('/')
                    ? URL.parse(realURLStr, 'https://www.youtube.com')
                    : URL.parse(`https://${realURLStr}`)
                  if (!realURL) {
                    pushParsedRun(text)
                    break
                  }
                }
                if (!['http:', 'https:', 'mailto:'].includes(realURL.protocol)) {
                  pushParsedRun(text)
                  break
                }
                // A mailto query holds headers, not tracking parameters.
                // Otherwise the shared cleaner gets the original string
                // where there is one, so an unchanged query is not
                // re-encoded by `searchParams` on the way through.
                const cleanedUrl = realURL.protocol === 'mailto:'
                  ? realURLStr
                  : removeTrackingParameters(schemeless ? realURL.toString() : realURLStr)
                pushParsedRun(parseLocalIconLink(run, text, cleanedUrl, '/') ?? escapeHTML(cleanedUrl))
              } else {
                // this is probably a special YouTube URL like http://www.youtube.com/approachingnirvana
                pushParsedRun(parseLocalIconLink(run, text, rawUrl, '/') ?? escapeHTML(rawUrl))
              }
              break
            }
          }
        } else {
          let formattedText = text
          if (bold) {
            formattedText = `<b>${formattedText}</b>`
          }

          if (italics) {
            formattedText = `<i>${formattedText}</i>`
          }

          if (strikethrough) {
            formattedText = `<s>${formattedText}</s>`
          }

          pushParsedRun(formattedText)
        }
      }
    }

    return parsedRuns.join('')
  }

  /**
   * @param {string} text
   */
  function parseLocalSubscriberCount(text) {
    return parseCompactNumber(text) ?? extractNumberFromString(text)
  }

  /**
   * Extracts the video and channel counts from a hashtag page header,
   * e.g. "47M videos • 5.6M channels"
   * @param {YTNodes.HashtagHeader | YTNodes.PageHeader | undefined} header
   * @returns {{ videoCount: number | null, channelCount: number | null }}
   */
  function parseLocalHashtagHeader(header) {
    const counts = { videoCount: null, channelCount: null }

    let texts
    if (header?.type === 'PageHeader') {
      // A header carries a handful of metadata parts; only that many are
      // examined, so an oversized one is not swept whole for two counts
      texts = limitMediaList(header.content?.metadata?.metadata_rows, MAX_METADATA_PARTS)
        .flatMap(row => limitMediaList(row?.metadata_parts, MAX_METADATA_PARTS))
        .slice(0, MAX_METADATA_PARTS)
        .map(part => part?.text?.text)
    } else if (header?.type === 'HashtagHeader') {
      texts = [header.hashtag_info?.text]
    }

    const segments = (texts ?? [])
      .flatMap(text => typeof text === 'string' ? boundEntryTextValue(text, MAX_TITLE_LENGTH).split('•') : [])
      .slice(0, MAX_METADATA_PARTS)
    for (const [index, segment] of segments.entries()) {
      // Other languages translate "videos" and "channels", but keep their order
      const key = /video/i.test(segment) ? 'videoCount' : /channel/i.test(segment) ? 'channelCount' : ['videoCount', 'channelCount'][index] ?? null
      const count = key && parseLocalSubscriberCount(segment)

      if (Number.isFinite(count)) {
        counts[key] = count
      }
    }

    return counts
  }

  /**
   * Parse the community posts on a channel posts tab or post page
   * @param {import('youtubei.js').Mixins.Feed} feed
   * @param {import('youtubei.js').Mixins.Feed} [channelPage] the channel page, when `feed` is a continuation
   * @param {number} [limit] entries examined; a post page is opened for one
   */
  function parseLocalCommunityPosts(feed, channelPage = feed, limit = MAX_PAGE_ENTRIES) {
    // `feed.posts` is grouped by post type and also lists the original post inside each SharedPost,
    // so read the post threads to keep the page order and skip the nested original posts.
    // A posts page holds a few dozen entries, like an Invidious page, so
    // only that many are examined: an oversized page is not parsed,
    // retained, or rendered whole, and its continuation still loads the
    // next page.
    const posts = limitMediaList(feed.memo.getType(YTNodes.BackstagePostThread), limit)
      .map(thread => thread.post)
      .filter(post => post != null)
      .map(post => parseLocalCommunityPost(post))

    // Posts carry the channel's translated name, like the header.
    const channelId = channelPage?.metadata?.external_id
    const originalName = preferOriginalChannelNames() && channelId ? getOriginalChannelProfile(channelPage.page?.microformat).name : undefined
    if (originalName) {
      for (const post of posts) {
        if (post.authorId === channelId) post.author = originalName
      }
    }
    return posts
  }

  /**
   * Parse community post
   * @param {import('youtubei.js').YTNodes.BackstagePost | import('youtubei.js').YTNodes.SharedPost} post
   * @param {number} [depth] how deep a shared post nests; YouTube nests one
   * original, so a deeper chain is not followed without end
   */
  function parseLocalCommunityPost(post, depth = 0) {
    if (post.type === 'SharedPost') {
      return {
        postText: parseLocalPostText(post.content),
        postId: post.id,
        authorThumbnails: boundLocalThumbnails(post.thumbnail),
        publishedTime: calculatePublishedDate(post.published.text),
        // YouTube only shows likes and comments on the original post
        voteCount: null,
        postContent: {
          type: 'sharedPost',
          // `original_post` is null if it was deleted
          content: post.original_post && depth < 4 ? parseLocalCommunityPost(post.original_post, depth + 1) : null
        },
        commentCount: null,
        authorId: post.author.id,
        author: post.author.name,
        type: 'community'
      }
    }

    let replyCount = post.action_buttons?.reply_button?.text ?? null
    if (replyCount !== null) {
      replyCount = parseLocalSubscriberCount(post?.action_buttons.reply_button.text)
    }

    return {
      postText: parseLocalPostText(post.content),
      postId: post.id,
      authorThumbnails: boundLocalThumbnails(post.author.thumbnails),
      publishedTime: calculatePublishedDate(post.published.text),
      // YouTube hides the vote/like count on posts when it is zero
      voteCount: post.vote_count ? parseLocalSubscriberCount(post.vote_count.text) : 0,
      postContent: parseLocalAttachment(post.attachment),
      commentCount: replyCount,
      authorId: post.author.id,
      author: post.author.name,
      type: 'community'
    }
  }

  /**
   * @param {import('youtubei.js').Misc.Text} content
   */
  function parseLocalPostText(content) {
    return content.isEmpty() ? '' : boundLocalHtml(Autolinker.link(parseLocalTextRuns(content.runs, 16, { looseChannelNameDetection: true })))
  }

  /**
   * A post's thumbnails, bounded like an Invidious post's: a handful of
   * sizes, and one whose address is past the media bound or of another
   * shape is no thumbnail at all, instead of one post retaining or
   * crashing on the whole list, or a blanked widest size hiding the
   * usable ones from the card that picks by width.
   * @param {import('youtubei.js').Misc.Thumbnail[]} thumbnails
   */
  function boundLocalThumbnails(thumbnails) {
    return limitMediaList(thumbnails, MAX_THUMBNAILS).flatMap((thumbnail) => {
      if (!thumbnail || typeof thumbnail !== 'object') return []
      const url = typeof thumbnail.url === 'string' && thumbnail.url.startsWith('//')
        ? 'https:' + thumbnail.url
        : thumbnail.url
      if (boundedMediaUrl(url) === null) return []
      thumbnail.url = url
      return [thumbnail]
    })
  }

  function parseLocalAttachment(attachment) {
    if (!attachment) {
      return null
    }
    // image post
    if (attachment.type === 'BackstageImage') {
      return {
        type: 'image',
        content: boundLocalThumbnails(attachment.image)
      }
    } else if (attachment.type === 'Video') {
      const parsedVideo = parseLocalListVideo(attachment)
      if (parsedVideo == null) return null

      return {
        type: 'video',
        content: parsedVideo
      }
    } else if (attachment.type === 'Playlist') {
      return {
        type: 'playlist',
        content: parseLocalListPlaylist(attachment)
      }
    } else if (attachment.type === 'PostMultiImage') {
      // A post carries a handful of images or choices, as on Invidious,
      // so only that many are examined, retained, or rendered
      return {
        type: 'multiImage',
        content: limitMediaList(attachment.images, MAX_POST_ATTACHMENTS)
          .map(thumbnail => boundLocalThumbnails(thumbnail?.image))
          .filter(image => image.length > 0)
      }
    } else if (attachment.type === 'Poll') {
      return {
        type: 'poll',
        totalVotes: parseLocalSubscriberCount(attachment.total_votes.text) ?? 0,
        content: limitMediaList(attachment.choices, MAX_POST_ATTACHMENTS).map(choice => {
          return {
            text: choice?.text?.text,
            image: Array.isArray(choice?.image) ? boundLocalThumbnails(choice.image) : undefined
          }
        })
      }
    } else if (attachment.type === 'Quiz') {
      // The choices arrive as an object, so take the first ones without
      // building a list of every choice an oversized post carries
      const choices = []
      if (attachment.choices && typeof attachment.choices === 'object') {
        for (const key in attachment.choices) {
          if (!Object.hasOwn(attachment.choices, key)) continue
          choices.push(attachment.choices[key])
          if (choices.length >= MAX_POST_ATTACHMENTS) break
        }
      }
      return {
        type: 'quiz',
        totalVotes: parseLocalSubscriberCount(attachment.total_votes.text) ?? 0,
        content: choices.map(choice => {
          return {
            text: choice?.text?.text,
            isCorrect: choice?.is_correct,
            explanation: choice?.explanation?.text || null,
            image: Array.isArray(choice?.image) ? boundLocalThumbnails(choice.image) : undefined
          }
        })
      }
    } else {
      console.error(`Unknown Local community post type: ${attachment.type}`)
      console.error(attachment)
    }
  }

  /** Parse native background HTTP results without making new network requests. */
  function normalizeLocalSubscriptionFeed(feedType, payload, channelId, timestamp = Date.now()) {
    const { data } = payload
    let entries
    if (payload.backgroundFormat === 'localPlaylist') {
      entries = parseLocalPlaylistVideos(new YT.Playlist(null, { data }).items, channelId)
    } else {
      const channel = new YT.Channel(null, { data })
      const { name } = parseLocalChannelHeader(channel, true)
      const suffix = { videos: '/videos', shorts: '/shorts', live: '/streams', posts: '/posts' }[feedType]
      if (!channel.current_tab?.endpoint.metadata.url?.endsWith(suffix)) return []
      const page = payload.continuation ? new Mixins.Feed(null, { data: payload.continuation }) : channel
      entries = feedType === 'shorts'
        ? parseLocalChannelShorts(channel.videos, channelId, name)
        : feedType === 'posts' ? parseLocalCommunityPosts(channel) : parseLocalChannelVideos(page.videos, channelId, name)
    }
    // Channel and playlist pages express publication dates relative to the fetch time.
    const elapsed = Math.max(0, Date.now() - timestamp)
    for (const entry of entries) {
      if (Number.isFinite(entry.published) && !entry.isUpcoming) entry.published -= elapsed
      if (Number.isFinite(entry.publishedTime)) entry.publishedTime -= elapsed
      const originalPost = entry.postContent?.type === 'sharedPost' ? entry.postContent.content : null
      if (Number.isFinite(originalPost?.publishedTime)) originalPost.publishedTime -= elapsed
    }
    return entries
  }

  // Every entry parser is wrapped at this boundary, so callers that take a
  // single entry and callers that take a page both get bounded text, and
  // the parsers above stay about the shapes YouTube sends
  const boundedEntry = (parse) => (...args) => boundLocalEntryText(parse(...args))
  const boundedEntries = (parse) => (...args) => parse(...args).map(entry => boundLocalEntryText(entry))

  return {
    normalizeLocalSubscriptionFeed: boundedEntries(normalizeLocalSubscriptionFeed),
    parseLocalPlaylistVideos: boundedEntries(parseLocalPlaylistVideos),
    parseLocalPlaylistVideo: boundedEntry(parseLocalPlaylistVideo),
    parseLockupView: boundedEntry(parseLockupView),
    parseLocalSubscriberCount,
    parseLocalHashtagHeader,
    parseLocalChannelHeader: boundedEntry(parseLocalChannelHeader),
    parseLocalChannelShorts: boundedEntries(parseLocalChannelShorts),
    parseShort: boundedEntry(parseShort),
    parseLocalCommunityPosts: boundedEntries(parseLocalCommunityPosts),
    parseLocalCommunityPost: boundedEntry(parseLocalCommunityPost),
    parseLocalTextRuns,
    parseLocalListVideo: boundedEntry(parseLocalListVideo),
    parseLocalListPlaylist: boundedEntry(parseLocalListPlaylist),
    parseLocalListPlaylists: boundedEntries(parseLocalListPlaylists),
    parseLocalChannelVideos: boundedEntries(parseLocalChannelVideos),
    parseLocalChannelCollaborations: boundedEntries(parseLocalChannelCollaborations)
  }
}
