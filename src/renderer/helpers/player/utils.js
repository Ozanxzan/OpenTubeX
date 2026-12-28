import shaka from 'shaka-player'
import { deepCopy } from '../utils'
import i18n from '../../i18n/index'
import { sponsorBlockSkipSegments } from '../sponsorblock'
import { KeyboardShortcuts } from '../../../constants.js'
import { getLocaleLanguages } from '../../../captionLanguages.js'

/** @typedef {import('../sponsorblock').SponsorBlockCategory} SponsorBlockCategory */

export { MANIFEST_TYPE_DASH, MANIFEST_TYPE_HLS } from './manifestTypes'

/** @type {Map<string, string>} */
export const PLAYER_LOCALE_MAPPINGS = new Map(process.env.SHAKA_LOCALE_MAPPINGS)

/*
  Mapping of Shaka localization keys for control labels to FreeTube shortcuts.
  See: https://github.com/shaka-project/shaka-player/blob/main/ui/locales/en.json
*/
export const SHAKA_CONTROL_KEYS_TO_SHORTCUTS = {
  MUTE: () => KeyboardShortcuts.VIDEO_PLAYER.GENERAL.MUTE,
  UNMUTE: () => KeyboardShortcuts.VIDEO_PLAYER.GENERAL.MUTE,
  PLAY: () => KeyboardShortcuts.VIDEO_PLAYER.PLAYBACK.PLAY,
  PAUSE: () => KeyboardShortcuts.VIDEO_PLAYER.PLAYBACK.PLAY,
  PICTURE_IN_PICTURE: () => KeyboardShortcuts.VIDEO_PLAYER.GENERAL.PICTURE_IN_PICTURE,
  ENTER_PICTURE_IN_PICTURE: () => KeyboardShortcuts.VIDEO_PLAYER.GENERAL.PICTURE_IN_PICTURE,
  EXIT_PICTURE_IN_PICTURE: () => KeyboardShortcuts.VIDEO_PLAYER.GENERAL.PICTURE_IN_PICTURE,
  CAPTIONS: () => KeyboardShortcuts.VIDEO_PLAYER.GENERAL.CAPTIONS,
  FULL_SCREEN: () => KeyboardShortcuts.VIDEO_PLAYER.GENERAL.FULLSCREEN,
  EXIT_FULL_SCREEN: () => KeyboardShortcuts.VIDEO_PLAYER.GENERAL.FULLSCREEN
}

/**
 * @param {shaka.util.Error | Error} error
 * @param {string} context
 * @param {string} videoId
 * @param {object?} details
 */
export function logShakaError(error, context, videoId, details) {
  const { Severity, Category, Code } = shaka.util.Error

  if (error?.category === undefined && error?.code === undefined) {
    /** @type {*[]} */
    const args = [
      'Player exception. This is a JavaScript error, not a shaka-player error.\n' +
      `Video ID: "${videoId}"\n` +
      `OpenTubeX player context: "${context}"\n`,
      error
    ]

    if (details) {
      args.push(
        '\n\nOpenTubeX data:',
        typeof details === 'object' ? deepCopy(details) : details
      )
    }

    console.error(...args)
    return
  }

  // shaka's error type also has a message property but that is apparently only available in uncompiled mode

  /** @type {keyof Severity} */
  const severityText = Object.keys(Severity).find((/** @type {keyof Severity} */ key) => Severity[key] === error.severity)

  /** @type {keyof Category} */
  const categoryText = Object.keys(Category).find((/** @type {keyof Category} */ key) => Category[key] === error.category)

  /** @type {keyof Code} */
  const codeText = Object.keys(Code).find((/** @type {keyof Code} */ key) => Code[key] === error.code)

  const message =
    `Player Error (category and code explanations here: https://shaka-project.github.io/shaka-player/docs/api/shaka.util.Error.html#value%3A${error.code})\n` +
    `Video ID: "${videoId}"\n` +
    `OpenTubeX player context: "${context}"\n\n` +
    `Severity: ${severityText} (${error.severity})\n` +
    `Category: ${categoryText} (${error.category})\n` +
    `Code: ${codeText} (${error.code})\n` +
    `Stack trace:\n${error.stack}`

  /** @type {*[]} */
  const args = [message]

  if (error.data && error.data.length > 0) {
    args.push(
      '\n\nshaka-player Data:',
      error.data
    )
  }

  if (details) {
    args.push(
      '\n\nOpenTubeX data:',
      // use deepCopy to get rid of Vue's proxying,
      // as that requires you click the 3 dots for every property in the logged object to see their values
      // doing it like this, results in a "clean" object where everything is immediately visible
      typeof details === 'object' ? deepCopy(details) : details
    )
  }

  console.error(...args)
}

/**
 * @param {string} videoId
 * @param {SponsorBlockCategory[]} categories
 * @param {import('../sponsorblock').SponsorBlockActionType[]} actionTypes
 * @param {AbortSignal} signal
 */
export async function getSponsorBlockSegments(videoId, categories, actionTypes, signal) {
  const segments = await sponsorBlockSkipSegments(videoId, categories, actionTypes, signal)

  if (segments.length === 0) {
    return {
      segments: [],
      averageDuration: 0
    }
  }

  const averageDuration = segments.reduce((accumulator, segment) => {
    return accumulator + segment.videoDuration
  }, 0) / segments.length

  const mappedSegments = segments.map(({
    category,
    segment: [startTime, endTime],
    UUID,
    actionType,
    description,
    locked,
    votes,
  }) => {
    return {
      uuid: UUID,
      category,
      actionType,
      description,
      locked,
      startTime,
      endTime,
      votes,
    }
  })

  mappedSegments.sort((a, b) => a.startTime - b.startTime)

  return {
    segments: mappedSegments,
    averageDuration
  }
}

/**
 * Map SponsorBlock API categories to locale keys under Video.Sponsor Block category.
 * Prefer the short label (extension seekbar/skip-notice wording) when available,
 * unless `short: false` is passed (e.g. submission / settings UI).
 * Falls back to the full label when the active locale has not translated the short key yet.
 * @param {SponsorBlockCategory} category
 * @param {{ short?: boolean }} [options]
 */
export function translateSponsorBlockCategory(category, { short = true } = {}) {
  const locale = i18n.global.locale.value

  switch (category) {
    case 'sponsor':
      return i18n.global.t('Video.Sponsor Block category.sponsor')
    case 'intro':
      return short && i18n.global.te('Video.Sponsor Block category short.intro', locale)
        ? i18n.global.t('Video.Sponsor Block category short.intro')
        : i18n.global.t('Video.Sponsor Block category.intro')
    case 'outro':
      return i18n.global.t('Video.Sponsor Block category.outro')
    case 'recap':
    case 'preview':
      return i18n.global.t('Video.Sponsor Block category.recap')
    case 'hook':
      return i18n.global.t('Video.Sponsor Block category.hook')
    case 'selfpromo':
      return i18n.global.t('Video.Sponsor Block category.self-promotion')
    case 'interaction':
      return short && i18n.global.te('Video.Sponsor Block category short.interaction', locale)
        ? i18n.global.t('Video.Sponsor Block category short.interaction')
        : i18n.global.t('Video.Sponsor Block category.interaction')
    case 'music_offtopic':
      return short && i18n.global.te('Video.Sponsor Block category short.music offtopic', locale)
        ? i18n.global.t('Video.Sponsor Block category short.music offtopic')
        : i18n.global.t('Video.Sponsor Block category.music offtopic')
    case 'filler':
      return short && i18n.global.te('Video.Sponsor Block category short.filler', locale)
        ? i18n.global.t('Video.Sponsor Block category short.filler')
        : i18n.global.t('Video.Sponsor Block category.filler')
    case 'poi_highlight':
      return i18n.global.t('Video.Sponsor Block category.highlight')
    case 'exclusive_access':
      return i18n.global.t('Video.Sponsor Block category.exclusive access')
    default:
      console.error(`Unknown translation for SponsorBlock category ${category}`)
      return category
  }
}

/**
 * Moves the captions that are the most similar to the preferred language to the top
 * and sorts the remaining ones alphabetically.
 * @param {{
 *   url: string,
 *   label: string,
 *   language: string,
 *   mimeType: string,
 *   isAutoGenerated?: boolean,
 *   isAutotranslated?: boolean
 * }[]} captions
 * @param {string} [preferredLocale]
 */
export function sortCaptions(captions, preferredLocale = i18n.global.locale.value) {
  const currentLocale = preferredLocale.replaceAll('_', '-')
  // Language codes are case-insensitive, and backends disagree on the
  // casing of the region part, e.g. pt-BR against a pt-br locale.
  const userLocale = currentLocale.toLowerCase().split('-') // ex. [en,us]
  // YouTube still calls Hebrew iw and Norwegian no; both count as the
  // locale's language, as they do when a caption is picked to enable.
  const userLanguages = getLocaleLanguages(currentLocale)
  // A region also implies a script: zh-TW reads Traditional, so zh-Hant
  // must beat zh-Hans even though neither names the region. A bare
  // language implies nothing, so it is not maximized into a guess.
  let userSubtags = userLocale.slice(1)
  if (userSubtags.length > 0) {
    try {
      userSubtags = new Intl.Locale(currentLocale).maximize().toString().toLowerCase().split('-').slice(1)
    } catch {
      // Keep the subtags as written
    }
  }
  const subtagScore = code => code.slice(1).filter(subtag => userSubtags.includes(subtag)).length

  const collator = new Intl.Collator([currentLocale, 'en'])

  return captions.sort((captionA, captionB) => {
    // Instances can omit a caption's language or label; those sort last
    // alphabetically instead of breaking the whole Watch load.
    const aCode = String(captionA.language ?? '').replaceAll('_', '-').toLowerCase().split('-') // ex. [en,us] or [en]
    const bCode = String(captionB.language ?? '').replaceAll('_', '-').toLowerCase().split('-')
    // The local API's labels are translated, so it says which captions are auto-generated.
    // Invidious labels are English, e.g. "English (auto-generated)".
    const aIsAutoGenerated = captionA.isAutoGenerated ?? String(captionA.label ?? '').includes('auto')
    const bIsAutoGenerated = captionB.isAutoGenerated ?? String(captionB.label ?? '').includes('auto')
    const aIsAutotranslated = !!captionA.isAutotranslated
    const bIsAutotranslated = !!captionB.isAutotranslated
    if (userLanguages.has(aCode[0])) { // caption a has same language as user's locale
      if (userLanguages.has(bCode[0])) { // caption b has same language as user's locale
        if (aIsAutoGenerated !== bIsAutoGenerated) {
          // prefer the caption that isn't auto-generated
          return aIsAutoGenerated ? 1 : -1
        } else if (aIsAutotranslated !== bIsAutotranslated) {
          // prefer the caption that isn't auto-translated
          return aIsAutotranslated ? 1 : -1
        } else if (subtagScore(aCode) !== subtagScore(bCode)) {
          // prefer the one sharing more script/region subtags with the
          // locale; on a tie the rules below decide, so the comparator
          // never prefers both sides at once
          return subtagScore(bCode) - subtagScore(aCode)
        } else if ((aCode[1] === undefined) !== (bCode[1] === undefined)) {
          // prefer the one without a country code over a wrong country code
          return aCode[1] === undefined ? -1 : 1
        }
      } else {
        // prefer caption a: b does not match user's language
        return -1
      }
    } else if (userLanguages.has(bCode[0])) {
      // prefer caption b: a does not match user's language
      return 1
    }
    // sort alphabetically, with a missing label last instead of first
    const aLabel = String(captionA.label ?? '')
    const bLabel = String(captionB.label ?? '')
    if ((aLabel === '') !== (bLabel === '')) return aLabel === '' ? 1 : -1
    return collator.compare(aLabel, bLabel)
  })
}

/**
 * The English name of a language, matching YouTube's local API response.
 * `Intl.DisplayNames` throws for tags that aren't valid language tags, which
 * instance manifests and stream URLs can carry, and calls `und` "root", so
 * those keep their code instead of breaking the caller.
 * @param {string} language
 * @returns {string}
 */
let languageDisplayNames
export function getLanguageDisplayName(language) {
  if (!language || language.toLowerCase() === 'und') return language ?? ''
  try {
    // Constructing Intl formatters is expensive and the audio track menu
    // asks once per track, so keep the one formatter.
    languageDisplayNames ??= new Intl.DisplayNames('en-US', { type: 'language', languageDisplay: 'standard' })
    return languageDisplayNames.of(language) ?? language
  } catch {
    return language
  }
}

/**
 * When the build doesn't support the local API
 * we have to use Invidious' DASH manifest, instead of generating our own one.
 * This function cleans it up, so that we can use it.
 *
 * Here is a list of things this function does:
 * - Removes bogus roles and labels
 * - Extracts the languages from the audio URLs if available and adds it to the adapation sets
 * - Adds roles and labels when possible to add support for multiple audio tracks
 *
 * Things this function does not do:
 * - Separate DRC (Stable Volume) from their original counterparts
 * - Tag HDR video streams (Invidious puts all video streams in the same adaptation set,
 * to tag HDR and SDR streams we would have to separate them out into multiple adaptation sets)
 * @param {shaka.extern.xml.Node[]} periods
 */
export function repairInvidiousManifest(periods) {
  /** @type {shaka.extern.xml.Node[]} */
  const audioAdaptationSets = []

  for (const period of periods) {
    if (Array.isArray(period.children)) {
      for (const periodChild of period.children) {
        if (typeof periodChild !== 'string' && periodChild.tagName === 'AdaptationSet' && periodChild.attributes.mimeType?.startsWith('audio/')) {
          audioAdaptationSets.push(periodChild)
        }
      }
    }
  }

  for (const audioAdaptationSet of audioAdaptationSets) {
    // Invidious adds a label to every audio stream with it's bitrate
    // we need to remove those labels, so that they don't get treated as multiple audio tracks
    if (audioAdaptationSet.attributes.label) {
      delete audioAdaptationSet.attributes.label
    }

    if (Array.isArray(audioAdaptationSet.children)) {
      // Invidious gives the first audio stream the main role and then the rest of them the alternate role
      // regardless of which one is actually the main track
      const roleIndex = audioAdaptationSet.children.findIndex((adaptationSetChild) => {
        return typeof adaptationSetChild !== 'string' && adaptationSetChild.tagName === 'Role'
      })

      if (roleIndex !== -1) {
        audioAdaptationSet.children.splice(roleIndex, 1)
      }

      // Extract the language and audio content type from the URL if available
      // and add the language, role and label to the adaption set

      /** @type {shaka.extern.xml.Node | undefined} */
      const representation = audioAdaptationSet.children
        .find((child) => typeof child !== 'string' && child.tagName === 'Representation')

      if (representation && Array.isArray(representation.children)) {
        /** @type {string | undefined} */
        const baseUrl = representation.children
          .find((child) => typeof child !== 'string' && child.tagName === 'BaseURL')
          ?.children.filter((child) => typeof child === 'string').join('')

        // Proxied manifests can use relative URLs, and only the query matters here.
        // A malformed one from the instance must not fail the whole manifest,
        // including a BaseURL that holds an element instead of its text.
        let url = null
        try {
          url = typeof baseUrl === 'string' ? new URL(baseUrl.replaceAll('&amp;', '&'), 'http://localhost') : null
        } catch {}
        if (url) {
          if (url.searchParams.has('xtags')) {
            const xtags = url.searchParams.get('xtags').split(':')

            const lang = xtags.find(xtag => xtag.startsWith('lang='))?.replace('lang=', '')
            const audioContent = xtags.find(xtag => xtag.startsWith('acont='))?.replace('acont=', '')

            const labelParts = []

            if (lang) {
              audioAdaptationSet.attributes.lang = lang

              labelParts.push(getLanguageDisplayName(lang))
            }

            if (audioContent) {
              let role

              switch (audioContent) {
                case 'original':
                  role = 'main'
                  labelParts.push('original')
                  break
                case 'dubbed':
                case 'dubbed-auto':
                  role = 'dub'
                  break
                case 'descriptive':
                  role = 'description'
                  labelParts.push('descriptive')
                  break
                case 'secondary':
                  role = 'alternate'
                  labelParts.push('secondary')
                  break
                default:
                  role = 'alternate'
                  labelParts.push('alternative')
                  break
              }

              audioAdaptationSet.children.push({
                tagName: 'Role',
                attributes: {
                  schemeIdUri: 'urn:mpeg:dash:role:2011',
                  value: role
                },
                children: [],
                parent: audioAdaptationSet
              })
            }

            if (labelParts.length > 0) {
              audioAdaptationSet.attributes.label = labelParts.join(' ')
            }
          }
        }
      }
    }
  }
}

/**
 * @param {shaka.extern.TrackList} variants
 * @param {number} bandwidthToMatch
 */
export function findMostSimilarAudioBandwidth(variants, bandwidthToMatch) {
  let closestAudioBandwithDifference = Infinity
  let closestVariant

  for (const variant of variants) {
    const difference = Math.abs(variant.audioBandwidth - bandwidthToMatch)

    if (difference < closestAudioBandwithDifference) {
      closestAudioBandwithDifference = difference
      closestVariant = variant
    }
  }

  return closestVariant
}

/**
 * @param {shaka.extern.AudioTrack[]} tracks
 */
export function deduplicateAudioTracks(tracks) {
  /** @type {Map<string, shaka.extern.AudioTrack>} */
  const knownTracks = new Map()

  for (const track of tracks) {
    const id = `${track.label}_${track.language}_${track.channelsCount}_${track.spatialAudio}`

    if (!knownTracks.has(id) || track.active) {
      knownTracks.set(id, track)
    }
  }

  return knownTracks
}

/**
 * @param {string} match
 */
export function hlsProxiedUrlReplacer(match) {
  const url = new URL(match)

  let fileValue
  for (const [key, value] of url.searchParams) {
    if (key === 'file') {
      fileValue = value
      continue
    } else if (key === 'hls_chunk_host') {
      // Add the host parameter so some Invidious instances stop complaining about the missing host parameter
      // Replace .c.youtube.com with .googlevideo.com as the built-in Invidious video proxy only accepts host parameters with googlevideo.com
      url.pathname += `/host/${encodeURIComponent(value.replace('.c.youtube.com', '.googlevideo.com'))}`
    }

    url.pathname += `/${key}/${encodeURIComponent(value)}`
  }

  // This has to be right at the end so that shaka-player can read the file extension
  url.pathname += `/file/${encodeURIComponent(fileValue)}`

  url.search = ''
  return url.toString()
}

/**
 * @param {shaka.extern.xml.Node} adaptationSet
 * @param {string} attribute only Representations stating it count; the first
 * one may leave it out while a later one states it
 * @returns {shaka.extern.xml.Node | undefined}
 */
function getFirstRepresentation(adaptationSet, attribute) {
  return adaptationSet.children
    ?.find(child => typeof child !== 'string' && child.tagName === 'Representation' &&
      child.attributes[attribute])
}

/**
 * `contentType`, `mimeType` and `codecs` are all optional on an
 * AdaptationSet, a manifest may state them on its Representations only,
 * or leave `codecs` out entirely. Reading them unguarded threw and took
 * the whole manifest, and with it playback, down.
 * @param {shaka.extern.xml.Node} adaptationSet
 * @returns {string | undefined} `video`, `audio`, `text`, …
 */
function getAdaptationSetType(adaptationSet) {
  return adaptationSet.attributes.contentType ||
    adaptationSet.attributes.mimeType?.split('/')[0] ||
    getFirstRepresentation(adaptationSet, 'mimeType')?.attributes.mimeType.split('/')[0]
}

/**
 * @param {shaka.extern.xml.Node} adaptationSet
 */
function getCodecsPrefix(adaptationSet) {
  const codecs = adaptationSet.attributes.codecs ||
    getFirstRepresentation(adaptationSet, 'codecs')?.attributes.codecs || ''

  return codecs.split('.')[0]
}

/**
 * @param {shaka.extern.xml.Node[]} periods
 */
function sortAdapationSetsByCodec(periods) {
  const codecPriorities = [
    // audio
    'opus',
    'mp4a',
    'ec-3',
    'ac-3',

    // video
    'av01',
    'vp09',
    'vp9',
    'avc1'
  ]

  for (const period of periods) {
    period.children
      ?.sort((
        /** @type {shaka.extern.xml.Node | string} */ a,
        /** @type {shaka.extern.xml.Node | string} */ b
      ) => {
        if (typeof a === 'string' || a.tagName !== 'AdaptationSet' ||
          typeof b === 'string' || b.tagName !== 'AdaptationSet') {
          return 0
        }

        const typeA = getAdaptationSetType(a)
        const typeB = getAdaptationSetType(b)

        // always place image and text tracks AdaptionSets last in the manifest

        if (typeA !== 'video' && typeA !== 'audio') {
          return typeB !== 'video' && typeB !== 'audio' ? 0 : 1
        }
        if (typeB !== 'video' && typeB !== 'audio') {
          return -1
        }

        // A missing or unknown codec (`indexOf` -1) sorts after the known
        // codecs of its type, not ahead of all of them; unknown audio still
        // sorts ahead of video, as the known audio codecs do.
        const priority = (/** @type {string | undefined} */ type, /** @type {shaka.extern.xml.Node} */ set) => {
          const index = codecPriorities.indexOf(getCodecsPrefix(set))
          return index === -1 ? (type === 'audio' ? 3.5 : codecPriorities.length) : index
        }

        return priority(typeA, a) - priority(typeB, b)
      })
  }
}

/**
 * Sort audio AdaptationSets so that streams with higher bitrates come first.
 * Workaround that makes the player select high-quality audio.
 * @param {shaka.extern.xml.Node[]} periods
 */
function sortAudioAdaptationSetsByBitrate(periods) {
  for (const period of periods) {
    period.children
      ?.forEach(child => {
        if (
          typeof child !== 'string' && child.tagName === 'AdaptationSet' &&
          getAdaptationSetType(child) === 'audio'
        ) {
          child.children?.sort((a, b) => {
            if (a.tagName === 'AudioChannelConfiguration' && b.tagName !== 'AudioChannelConfiguration') {
              // Push AudioChannelConfiguration to the front (where it seems to already be) so that it doesn't
              // block sorting Representations if it's in the middle instead
              return -1
            } else if (b.tagName === 'AudioChannelConfiguration' && a.tagName !== 'AudioChannelConfiguration') {
              return 1
            } else if (a.tagName === 'Representation' && b.tagName === 'Representation') {
              return b.attributes.bandwidth - a.attributes.bandwidth
            } else {
              return 0
            }
          })
        }
      })
  }
}

/**
 * @param {shaka.extern.xml.Node} mpdNode
 */
export function manifestPreprocessorTXml(mpdNode) {
  /** @type {shaka.extern.xml.Node[]} */
  const periods = mpdNode.children?.filter(child => typeof child !== 'string' && child.tagName === 'Period') ?? []

  sortAdapationSetsByCodec(periods)
  sortAudioAdaptationSetsByBitrate(periods)

  if (mpdNode.attributes.type === 'dynamic') {
    // fix live stream loading issues
    // YouTube uses a 12 second delay on the official website for normal streams
    // and a shorter one for low latency streams
    // If we don't add a little bit of a delay, we get presented with a loading symbol every 5 seconds,
    // while shaka-player processes the new manifest and segments
    // yt-dlp's live manifests are never updated and state their own delay
    const minimumUpdatePeriod = mpdNode.attributes.minimumUpdatePeriod?.match(/^PT(\d+(?:\.\d+)?)S$/)
    if (minimumUpdatePeriod) {
      mpdNode.attributes.suggestedPresentationDelay = `PT${(parseFloat(minimumUpdatePeriod[1]) * 2).toFixed(3)}S`
    }

    // fix live streams with subtitles having duplicate Representation ids
    // shaka-player throws DASH_DUPLICATE_REPRESENTATION_ID if we don't fix it

    for (const period of periods) {
      /** @type {shaka.extern.xml.Node[]} */
      const representations = []

      for (const periodChild of period.children ?? []) {
        if (typeof periodChild !== 'string' && periodChild.tagName === 'AdaptationSet') {
          for (const adaptationSetChild of periodChild.children ?? []) {
            if (typeof adaptationSetChild !== 'string' && adaptationSetChild.tagName === 'Representation') {
              representations.push(adaptationSetChild)
            }
          }
        }
      }

      const knownIds = new Set()
      let counter = 0
      for (const representation of representations) {
        const id = representation.attributes.id

        if (knownIds.has(id)) {
          const newId = `${id}-ft-fix-${counter}`

          representation.attributes.id = newId
          knownIds.add(newId)
          counter++
        } else {
          knownIds.add(id)
        }
      }
    }
  } else if (!process.env.SUPPORTS_LOCAL_API) {
    repairInvidiousManifest(periods)
  }
}
