import { createDefaultSettings, resolveDefaultLandingPage } from '../../../settingsDefaults.js'
import { startsOnTelevision } from '../../helpers/television'
import { getTransferableSettings } from '../../../nonTransferableSettings.js'
import { NON_SYNCABLE_SETTINGS, SHARED_ONLY_SETTINGS, settingTraits } from '../../../settingTraits.js'
import {
  EXTERNAL_PLAYER_CHOICES,
  PROXY_PROTOCOL_CHOICES,
  normalizeProxyHostname,
  normalizeProxyPort,
  normalizeYtDlpCookieBrowser,
  normalizeSettingChoice as settingChoice
} from '../../../settingChoice.js'
import { getApiOrder, normalizeBackendPreference, splitInvidiousInstanceCredentials } from '../../../apiBackends.js'
import { normalizeMaterialSeedColor } from '../../../materialThemeConstants.js'
import { normalizeSignalAccentColor } from '../../../signalTheme.js'
import i18n, { activeLocales, loadLocale, rememberStartupLocale, setAITranslationCompletionsEnabled } from '../../i18n/index'
import { resolveSystemLocale, resolveSystemLocales } from '../../../systemLocale.js'
import { resolveSupportedLocale } from '../../../localeComposition.js'
import { applyKeyboardShortcutOverrides, resolveLandingPage, sanitizeKeyboardShortcutOverrides, SyncEvents } from '../../../constants'
import { DBProfileHandlers, DBSettingHandlers, getDataScope } from '../../../datastores/handlers/index'
import * as datastoreApi from '../../../datastores/opentubex/api.js'
import { applySyncEvent } from '../../../datastores/opentubex/protocol.js'
import { SCOPED_SEEN_MARK_SETTINGS, seenMarksSettingId, shownSeenMarksSetting } from '../../../subscriptionSeenMarkSettings.js'
import { hashPassword } from '../../helpers/passwords'
import { supportsYtDlp } from '../../helpers/ytDlpCapabilities'
import { isTwitchPageEnabled, normalizeDisabledPlatforms } from '../../../disabledPlatforms.js'
import { ANDROID_PROXY_SETTING_KEYS, configureAndroidProxy, readAndroidProxySettings } from '../../helpers/androidProxy'
import { ensureAndroidLocalNetworkAccess } from '../../helpers/androidLocalNetwork'
import { setNativeAppLocale } from '../../helpers/nativeAppLocale'
import { getTabNavigationService } from '../../tabs/TabNavigationService'
import { getSystemLocales, showToast } from '../../helpers/utils'
import { normalizeTabBarPosition } from '../../constants/tabBarPosition'
import { setReducedMotionPreference } from '../../helpers/reducedMotion'
import { whenStartupSplashHidden } from '../../helpers/startupSplash'
import { applyCapacitorNotificationMode } from '../../helpers/liveReminders'
import { setAnimationSpeed } from '../../helpers/animationSpeed'
import { normalizeYouTubeCaptionLanguageCode } from '../../helpers/player/youtubeCaptionLanguages'
import { clearSeekHistories } from '../../helpers/player/seekHistory'
import { isIconPack, loadIconPack, setIconPack } from '../../icons/iconPackState'
import { resolveBaseTheme, resolveSystemTheme } from '../../../appearanceSettings.js'
import { colors, isHexColor, resolveColor } from '../../helpers/colors.js'
import { normalizeScrollbarThumbWidth } from '../../constants/scrollbar.js'
import { normalizeScrollSpeed } from '../../helpers/scrollSpeed.js'
import { normalizeVerticalTabHeight } from '../../constants/tabHeight.js'
import { normalizeFixedTabWidth } from '../../constants/tabWidth.js'
import { normalizeVimScrollStep } from '../../constants/vimScrollStep.js'
import { normalizeAppFont } from '../../helpers/appFont.js'
import {
  LAST_USED_VERSION_SETTING_ID,
  TUTORIAL_AUDIENCE_SETTING_ID,
} from '../../helpers/tutorialState.js'
import { SUBSCRIPTION_CHANNEL_SETTINGS_SYNC_KEY } from '../../helpers/subscription-settings-sync'
import { PLAYLIST_PREFERENCES_SYNC_KEYS } from '../../helpers/playlist-preferences-sync'
import { CUSTOM_THEMES_SYNC_KEY } from '../../../customTheme.js'
import { emitCommentPinsChanged } from '../../helpers/sync-comment-pins.js'
import { SYNC_OPTION_REASONS } from '../../helpers/sync-server-scheduling.js'
import { YOUTUBE_CONTENT_LANGUAGES } from '../../helpers/content-language.js'
import { normalizeQuickSettings } from '../../helpers/quickSettings.js'
import {
  normalizeRemovedVideoCheckIntervalHours,
  normalizeRemovedVideoRetentionDays,
  normalizeScheduledBackupInterval,
  normalizeScheduledBackupKeepCount,
} from '../../../backgroundMaintenanceSettings.js'
import { normalizeYtDlpPlaybackCacheMaxEntrySize } from '../../../ytDlpPlaybackCacheSettings.js'
import { normalizeDownloadBandwidth, normalizeDownloadConcurrency } from '../../../downloadSettings.js'
import { normalizeFullscreenActions } from '../../helpers/fullscreenActions.js'
import { normalizeMediaNotificationButtons } from '../../helpers/mediaNotificationButtons.js'
import { normalizeFloatingMiniPlayerControls, normalizePhoneMiniPlayerControls } from '../../helpers/miniPlayerControls.js'
import { normalizeSubscriptionTabs } from '../../helpers/subscriptionTabs.js'
import { normalizeWatchPageLayout } from '../../helpers/watchPageLayout.js'
import { getShownControlBarButtons, normalizeControlBarButtons } from '../../helpers/controlBarButtons.js'
import { normalizeHiddenPlayerMenuControls, normalizePlayerMenuControls, withoutControlBarButtons } from '../../helpers/playerMenuControls.js'
import { createOptimisticSettingUpdater, createSavedSettingEditor, createSettingUpdateQueue, createSettingWriteTracker } from '../../helpers/settingUpdateQueue.js'
import { seenMarksState, withSeenMarkChanges } from '../../helpers/seenMarksState.js'
import { hasSeenMarkChanges } from '../../../seenMarks.js'
import { SEEN_VIDEO_MARKS } from '../../../subscriptionSeenVideos.js'
import { SEEN_POST_MARKS } from '../../../subscriptionSeenPosts.js'
import { RSS_FEED_SEEN_ITEM_MARKS } from '../../helpers/rssFeedSeenItems.js'
import { filterAvailableNavigationItems } from '../../../navigationAvailability.js'
import { normalizeNavigationItems } from '../../../navigationItems.js'
import { splitOutSettingValues, withSplitOutProfileSettings } from '../../../datastores/settingsMigrations.js'
import { migrateSyncServerUrl, migrateYouTubeAccount } from '../../helpers/settings-migrations.js'
import { setDiagnosticLogging } from '../../helpers/diagnostics.js'
import { setShowDaysInDurations } from '../../helpers/durationFormat.js'
import { setAlwaysUseGoogleVideoBackupServer } from '../../helpers/player/googleVideoFallback.js'
import { networkMetered } from '../../helpers/player/networkQualityLimit.js'
import {
  canHaveOwnSettings,
  changedProfileSettingEditTimeIds,
  collectProfileSettings,
  isProfileSettingsId,
  ownSettingsOf,
  planProfileSettingsOf,
  profileIdFromSettingsId,
  profileSettingEditTimeId,
  profileSettingsId,
  profileSettingsOf,
  settingEditedBetween,
  sharedSettingValue,
  syncedProfileSettingsOf,
  withReplacedSettings,
} from '../../../profileSettings.js'
import { normalizeChannelsHidden, normalizeForbiddenTitles, normalizeVideosHidden } from '../../helpers/blockLists.js'
import { normalizeIds } from '../../helpers/groups.js'
import { DEFAULT_YT_DLP_COOKIE_USES, YT_DLP_COOKIE_USES } from '../../../ytDlpCookieUses.js'
import { isPlainObject } from '../../../sharedUtils.js'
import { withLock } from '../../helpers/locks.js'
import { areJsonValuesEqual } from '../../helpers/jsonValues.js'
export { sharedSettingValue } from '../../../profileSettings.js'
export { NON_TRANSFERABLE_SETTINGS } from '../../../settingTraits.js'

const CHANNEL_SETTINGS_SYNC_MIGRATION_SETTING = 'channelSettingsSyncMigration'
const CONTROL_BAR_BUTTONS_MIGRATION_SETTING = 'controlBarButtonsMigration'
const NAVIGATION_TWITCH_MIGRATION_SETTING = 'navigationTwitchMigration'
const NAVIGATION_NOTES_MIGRATION_SETTING = 'navigationNotesMigration'
const TUTORIAL_STATE_SETTING_IDS = new Set([
  LAST_USED_VERSION_SETTING_ID,
  TUTORIAL_AUDIENCE_SETTING_ID,
])

/*
 * Due to the complexity of the settings module in FreeTube, a more
 * in-depth explanation for adding new settings is required.
 *
 * The explanation will be written with the assumption that
 * the reader knows how Vuex works.
 *
 * And no, there's no need to read the entire wall of text.
 * We'll direct you where you need to go as we walk you through it.
 * Additionally, the text actually looks bigger than it truly is.
 * Each line has, at most, 72 characters.
 *
 ****
 * Introduction
 *
 * You can add a new setting in two different methods.
 *
 * The first method benefits from the auto-generation of
 * a getter, a mutation and a few actions related to the setting.
 * This method should be preferred whenever possible:
 * - `state`, initialized by `src/settingsDefaults.js`
 *
 * The last one DOES NOT feature any kind of auto-generation and should
 * only be used in scenarios that don't fall under the other 2 options:
 * - `customState`
 *
 ****
 * ASIDE:
 * The aforementioned "side effects" cover a large area
 * of interactions with other modules
 * A good example would be a setting that utilizes the Electron API
 * when its value changes.
 *
 ****
 * First and foremost, you have to understand what type of setting
 * you intend to add to the app.
 *
 * You'll have to select one of these three scenarios:
 *
 * 1) You just want to add a simple setting that does not actively
 *    interact with the Electron API, `localStorage` or
 *    other parts outside of the settings module.
 * -> Please consult the `state` section.
 *
 * 2) You want to add a more complex setting that interacts
 *    with other parts of the app and tech stack.
 * -> Please consult the `state` and `sideEffectHandlers` sections.
 *
 * 3) You want to add a completely custom state based setting
 *    that does not work like the usual settings.
 * -> Please consult the `state` and `customState` sections.
 *
 ****
 * `state`
 * This object contains settings that have NO SIDE EFFECTS.
 *
 * A getter, mutation and an action function is auto-generated
 * for every setting present in the `state` object.
 * They have the following format (exemplified with setting 'example'):
 *
 * Getter: `getExample` (gets the value from current state)
 * Mutation:
 *   `setExample`
 *     (takes a value
 *      and uses it to update the current state)
 * Action:
 *   `updateExample`
 *     (takes a value,
 *      saves it to the database
 *      and calls `setExample` with it)
 *
 ***
 * `sideEffectHandlers`
 * This object contains the side-effect handlers for settings that have SIDE EFFECTS.
 *
 * Each one of these settings must specify a handler,
 *   which should essentially be a callback of type
 *   `(store, value) => void` (the same as you would use for an `action`)
 *   that deals with the side effects for that setting
 *
 * NOTE: Example implementations of such handlers can be found
 * in the `sideEffectHandlers` object in case
 * the explanation isn't clear enough.
 *
 * All functions auto-generated for settings in `state`
 * (if you haven't read the `state` section, do it now),
 * are also auto-generated for settings in `sideEffectHandlers,
 * with a few key differences (exemplified with setting 'example'):
 *
 * - an additional action is auto-generated:
 *   - `triggerExampleSideEffects`
 *       (triggers the `handler` for that setting;
 *        you'll most likely never call this directly)
 *
 * - the behavior of `updateExample` changes a bit:
 *   - `updateExample`
 *       (saves value to the database,
 *        calls `triggerExampleSideEffects` and calls `setExample`)
 *
 ***
 * `customState`
 * This object contains settings that
 * don't linearly fall under the other two options.
 *
 * No auto-generation of any kind is performed
 * when a setting is added to `customState`
 *
 * You must manually add any getters, mutations and actions to
 * `customGetters`, `customMutations` and `customActions` respectively
 * that you find appropriate for that setting.
 *
 * NOTE:
 * When adding a setting to the `customState`,
 * additional consultation with the FreeTube team is preferred
 * to evaluate if it is truly necessary
 * and to ensure that the implementation works as intended.
 *
 ***
 * `SETTING_TRAITS` in `src/settingTraits.js`
 * These traits decide whether a setting is encrypted, exported,
 * shared by every profile and synced.
 *
 * When adding a new setting, it should be considered
 * whether this setting can be exported or not. For example, settings
 * that are OS or user specific like paths should not be exported.
 *
 ****
 * ENDING NOTES
 *
 * Only two more things that need mentioning.
 *
 * 1) It's perfectly fine to add extra functionality
 *    to the `customGetters`, `customMutations` and `customActions`,
 *    whether it's related to a setting or just serving as
 *    standalone functionality for the module
 *    (e.g. `grabUserSettings` (standalone action))
 *
 * 2) It's also possible to OVERRIDE auto-generated functionality by
 *    adding functions with the same identifier to
 *    the respective `custom__` object,
 *    but you must have an acceptable reason for doing so.
 ****
 */

// HELPERS
const capitalize = str => str.charAt(0).toUpperCase() + str.slice(1)
export const defaultGetterId = settingId => 'get' + capitalize(settingId)
const defaultMutationId = settingId => 'set' + capitalize(settingId)
export const defaultUpdaterId = settingId => 'update' + capitalize(settingId)
const defaultSideEffectsTriggerId = settingId =>
  'trigger' + capitalize(settingId) + 'SideEffects'
/*****/

const state = createDefaultSettings({
  supportsLocalApi: process.env.SUPPORTS_LOCAL_API,
  isElectron: process.env.IS_ELECTRON,
  isTelevision: startsOnTelevision,
})

// Keep a snapshot separate from Vuex's reactive state so settings can reliably
// be compared with and restored to their original values.
export const DEFAULT_SETTINGS = Object.freeze(structuredClone(state))

/** @type {Record<string, string[]>} The settings that newer versions added, with the message keys of their labels */
const NEW_SETTINGS = process.env.NEW_SETTINGS ?? {}

const runLocaleChange = createSettingUpdateQueue()

const TEXT_TRANSLATION_GETTERS = ['getEnableCommentTranslations', 'getEnableDescriptionTranslations', 'getEnablePostTranslations', 'getEnableLiveChatTranslations']

/**
 * Releases the language detector once none of comments, descriptions, posts and live chat offer translations,
 * and untranslated video text isn't limited to the languages the user reads.
 * @param {{ getters: Record<string, unknown> }} store
 * @param {boolean} value whether the changed setting needs the detector
 * @param {string} changedGetter the getter of the setting being changed, which still reports its old value
 */
function terminateUnusedTranslationLanguageDetector({ getters }, value, changedGetter) {
  if (value || TEXT_TRANSLATION_GETTERS.some(getter => getter !== changedGetter && getters[getter])) return
  const avoidTranslation = changedGetter === 'getAvoidTranslation' ? 'disabled' : getters.getAvoidTranslation
  const languages = changedGetter === 'getAvoidTranslationLanguages' ? 'all' : getters.getAvoidTranslationLanguages
  if (avoidTranslation !== 'disabled' && languages === 'readable') return
  import('../../helpers/comment-translations')
    .then(({ terminateCommentTranslationLanguageDetector }) => {
      // The setting is saved by now, and another one may need the detector again
      if (TEXT_TRANSLATION_GETTERS.some(getter => getters[getter]) ||
        (getters.getAvoidTranslation !== 'disabled' && getters.getAvoidTranslationLanguages === 'readable')) return
      terminateCommentTranslationLanguageDetector()
    })
    .catch(() => {})
}

// Whether this window asked the translation engine to keep models loaded
let keepsTranslationModelsLoaded = false

/**
 * Loads the language models that the user keeps loaded, once the app shows,
 * and releases them when device translation is no longer used.
 * @param {{ getters: Record<string, any> }} store
 */
function keepTranslationModelsLoaded({ getters }) {
  // Side effects run before the setting is committed, so it is read after that.
  whenStartupSplashHidden(() => queueMicrotask(() => {
    const keys = getters.getTranslationService === 'device' && Array.isArray(getters.getTranslationModelsKeptLoaded)
      ? getters.getTranslationModelsKeptLoaded
      : []
    // Most sessions never load the engine, which needs no release then.
    if (keys.length === 0 && !keepsTranslationModelsLoaded) return
    keepsTranslationModelsLoaded = keys.length > 0
    import('../../helpers/translation/deviceTranslation')
      .then(({ keepModelsLoaded }) => keepModelsLoaded(keys))
      .catch(error => console.error('Could not load the language models', error))
  }))
}

const sideEffectHandlers = {
  diagnosticLogging: (_store, value) => {
    setDiagnosticLogging(value === true)
  },

  alwaysUseBackupMediaServer: (_store, value) => {
    setAlwaysUseGoogleVideoBackupServer(value === true)
  },

  showDaysInDurations: (_store, value) => {
    setShowDaysInDurations(value === true)
  },

  useAiSlopList: ({ dispatch, getters }, value) => {
    if (!value) {
      dispatch('clearAiSlopList')
      return
    }

    // Defer parsing the cached list from localStorage until the startup splash
    // has revealed the app; cards reactively apply it once loaded.
    // Side effects run before the setting is committed, so read it after that.
    whenStartupSplashHidden(() => queueMicrotask(() => {
      if (getters.getUseAiSlopList) dispatch('loadAiSlopList')
    }))
  },

  useAITranslationCompletions: (_store, value) => {
    return setAITranslationCompletionsEnabled(value)
  },

  enableCommentTranslations: (store, value) => terminateUnusedTranslationLanguageDetector(store, value, 'getEnableCommentTranslations'),
  enableDescriptionTranslations: (store, value) => terminateUnusedTranslationLanguageDetector(store, value, 'getEnableDescriptionTranslations'),
  enablePostTranslations: (store, value) => terminateUnusedTranslationLanguageDetector(store, value, 'getEnablePostTranslations'),
  enableLiveChatTranslations: (store, value) => terminateUnusedTranslationLanguageDetector(store, value, 'getEnableLiveChatTranslations'),
  avoidTranslation: (store, value) => terminateUnusedTranslationLanguageDetector(store,
    value !== 'disabled' && store.getters.getAvoidTranslationLanguages === 'readable', 'getAvoidTranslation'),
  avoidTranslationLanguages: (store, value) => terminateUnusedTranslationLanguageDetector(store,
    value === 'readable' && store.getters.getAvoidTranslation !== 'disabled', 'getAvoidTranslationLanguages'),
  translationService: store => keepTranslationModelsLoaded(store),
  translationModelsKeptLoaded: store => keepTranslationModelsLoaded(store),

  showVolumeBoostToggle: ({ commit }, value) => {
    // Turning the toggle back on must not resume an earlier boost
    if (!value) {
      commit('clearTabVolumeBoosts')
    }
  },

  showMonoAudioToggle: ({ commit }, value) => {
    // Turning the toggle back on must not resume earlier mono audio
    if (!value) {
      commit('clearTabMonoAudio')
    }
  },

  enableSeekHistory: (_store, value) => {
    // Turning seek history back on must not bring back earlier positions
    if (!value) {
      clearSeekHistories()
    }
  },

  showFamilyFriendlyOnly: ({ commit }) => {
    // Cached search results were requested with the previous restriction
    commit('setSessionSearchHistory', [])
  },

  backendPreference: ({ commit }) => {
    // Cached search results came from the previous backend
    commit('setSessionSearchHistory', [])
  },

  keyboardShortcuts: (_store, value) => {
    applyKeyboardShortcutOverrides(value)
  },

  reducedMotion: (store, value) => {
    // The side effect gets the saved value, not the getter's
    setReducedMotionPreference(settingChoice(value, ['system', 'on', 'off'], 'system'))
  },

  // A mode no picker offers would show the bells but deliver nothing.
  notificationMode: (_store, value) => applyCapacitorNotificationMode(
    settingChoice(value, ['both', 'inApp', 'system', 'off'], 'both')
  ),

  animationSpeed: (_store, value) => {
    setAnimationSpeed(settingNumber(value, 25, 200, 100))
  },

  // Locale changes run in order, and one replaced while its locale loads is
  // skipped, so the last change wins.
  currentLocale: ({ dispatch }, value) => runLocaleChange('currentLocale', async isLatest => {
    const fallbackLocale = 'en-US'

    // An imported or synced setting can name a locale this build doesn't
    // have, or no locale at all; resolve near matches and fall back instead
    // of handing an invalid tag to the Intl formatters.
    let targetLocale = resolveSupportedLocale(value, activeLocales, resolveSystemLocale) ?? fallbackLocale
    if (value === 'system') {
      const systemLocale = resolveSystemLocales(await getSystemLocales())

      if (systemLocale !== null) {
        targetLocale = systemLocale
      } else {
        // Go back to default value if locale is unavailable
        targetLocale = fallbackLocale
        // Translating this string isn't necessary
        // because the user will always see it in the default locale
        // (in this case, English (US))
        showToast({ message: `Locale not found, defaulting to ${fallbackLocale}`, icon: ['fas', 'circle-exclamation'] })
      }
    }

    // Always finish loading the English fallback before the app is ready.
    const loadPromises = [loadLocale(fallbackLocale)]

    // "es" is used as a fallback for "es-AR" and "es-MX"
    if (targetLocale === 'es-AR' || targetLocale === 'es-MX') {
      loadPromises.push(
        loadLocale('es')
      )
    }

    // "pt" is used as a fallback for "pt-PT" and "pt-BR"
    if (targetLocale === 'pt-PT' || targetLocale === 'pt-BR') {
      loadPromises.push(
        loadLocale('pt')
      )
    }

    if (targetLocale !== fallbackLocale) {
      loadPromises.push(
        loadLocale(targetLocale)
      )
    }

    await Promise.allSettled(loadPromises)

    if (!isLatest()) return
    i18n.global.locale.value = targetLocale
    rememberStartupLocale(targetLocale)
    // Native strings, such as home screen widgets, follow the same language.
    setNativeAppLocale(value === 'system' ? '' : targetLocale).catch(console.error)
    // Region names are only needed in Settings and Trending pickers, so load
    // them without blocking startup readiness.
    dispatch('getRegionData', targetLocale).catch(console.error)
  }),

  defaultInvidiousInstance: ({ commit, rootState }, value) => {
    // Servers with their own Invidious server always use it, even with synced settings
    if (value !== '' && !process.env.SELF_HOSTED_INVIDIOUS && rootState.invidious.currentInvidiousInstance !== value) {
      commit('setCurrentInvidiousInstance', value)
    }
  },

  enableWatchStats: ({ dispatch }, value) => {
    if (value) {
      whenStartupSplashHidden(() => {
        dispatch('grabWatchStats')
      })
    }
  },

  uiScale: (_, value) => {
    if (process.env.IS_ELECTRON) {
      // The side effect gets the saved value, not the getter's, and a broken
      // imported scale would zoom the window to nothing or everything.
      window.ftElectron.setZoomFactor(settingNumber(value, 50, 300, 100) / 100)
    }
  },

  iconPack: async (_, value) => {
    const preferredPack = settingChoice(value, ['material', 'remix'], 'material')
    const preferred = await loadIconPack(preferredPack)
    // A newer selection, such as that of a profile switch, shows its own pack.
    if (preferred === 'applied' || preferred === 'superseded') {
      return preferredPack
    }

    const fallbackPack = preferredPack === 'material' ? 'remix' : 'material'
    const fallback = await loadIconPack(fallbackPack)
    if (fallback === 'applied') {
      return fallbackPack
    }
    if (fallback === 'superseded') {
      return preferredPack
    }

    throw new Error(`Unable to apply icon pack: ${value}`)
  },

  maxVideoPlaybackRate: ({ dispatch, state }, value) => {
    if (state.defaultPlayback > value) {
      dispatch('updateDefaultPlayback', value)
    }
  },

  showSkipSilenceButton: ({ dispatch }, value) => {
    if (!value) {
      dispatch('clearTabSkipSilence')
    }
  },

  // Session sync skips the tabs while they are off, so it catches up once they
  // are back on, after a sync that is still running and skipped them
  enableMobileTabs: async ({ dispatch, rootGetters, rootState }) => {
    // Side effects run before the new value is committed
    await Promise.resolve()
    if (!rootGetters.getTabsEnabled || !rootState.settings.syncServerEnabled) return
    dispatch('scheduleSyncServer', 'sessions')
    // Videos sent from other devices wait for tabs, also without session sync.
    // A refresh still running may have skipped them, so this one runs after it.
    dispatch('refreshSyncServerEvents', { fresh: true })
      .catch(error => console.error('Failed to open the videos sent while tabs were off', error))
  },
  tvLayout: (context) => sideEffectHandlers.enableMobileTabs(context),

  rememberTabNavigationHistory: (_, value) => {
    // Sync (or clear) the histories of already-open tabs right away,
    // so toggling doesn't require a navigation in every tab first.
    if (process.env.IS_ELECTRON) {
      getTabNavigationService().publishAllHistories(value === true)
    }
  },
}

const settingsWithSideEffects = Object.keys(sideEffectHandlers)

/**
 * Entries of the settings collection that hold the settings of channels and
 * playlists, by the sync option they sync with. The channels and playlists
 * remain the local source of truth.
 */
const ITEM_SETTINGS_SYNC_OPTIONS = new Map([
  [SUBSCRIPTION_CHANNEL_SETTINGS_SYNC_KEY, 'syncServerSyncSubscriptions'],
  ...PLAYLIST_PREFERENCES_SYNC_KEYS.map(key => [key, 'syncServerSyncPlaylists']),
])

export function isSettingSyncable(settingKey) {
  return ITEM_SETTINGS_SYNC_OPTIONS.has(settingKey) ||
    (Object.prototype.hasOwnProperty.call(state, settingKey) && !NON_SYNCABLE_SETTINGS.has(settingKey))
}

/**
 * The sync option a setting syncs with. The settings of channels and playlists
 * sync with them, and followed feeds and channels with the subscriptions, not
 * with the app settings.
 * @param {string} settingKey
 */
export function settingSyncOption(settingKey) {
  return ITEM_SETTINGS_SYNC_OPTIONS.get(settingKey) ?? settingTraits(settingKey).syncsWith ?? 'syncServerSyncSettings'
}

/**
 * The reason to schedule a sync with after an edit of a setting
 * @param {string} settingKey
 */
export function settingSyncReason(settingKey) {
  return SYNC_OPTION_REASONS[settingSyncOption(settingKey)]
}

export function isSettingSyncEnabled(settings, settingKey) {
  const excluded = Array.isArray(settings.syncServerSettingsExcluded)
    ? settings.syncServerSettingsExcluded
    : []
  return isSettingSyncable(settingKey) && !excluded.includes(settingKey)
}

/** The settings that sync with the sync options turned on in `settings` */
export function getSyncableSettingKeys(settings) {
  return Object.keys(state).filter(settingKey => {
    const { requires } = settingTraits(settingKey)
    return isSettingSyncEnabled(settings, settingKey) && Boolean(settings[settingSyncOption(settingKey)]) &&
      (requires === undefined || Boolean(settings[requires]))
  })
}

/**
 * Saves the edit time `update` returns for each of `settingIds`, for sync, or
 * removes it for `undefined`. Windows can edit different settings at once, so
 * it reads the saved times inside a lock they share.
 * @param {Function} commit
 * @param {string | string[]} settingIds
 * @param {(editedAt: number | undefined, settingId: string) => number | undefined} update
 * @returns {Promise<boolean>} whether the edit times were saved
 */
function updateSettingSyncTimestamp(commit, settingIds, update) {
  return runLockedSettingUpdate('syncServerSettingUpdatedAt', async () => {
    // Read the datastore, as the broadcast of another window's edit may still be on its way.
    const saved = await DBSettingHandlers.findValue('syncServerSettingUpdatedAt')
    const updatedAt = { ...(saved !== null && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}) }
    let changed = false
    for (const settingId of [settingIds].flat()) {
      const editedAt = update(updatedAt[settingId], settingId)
      if (editedAt === updatedAt[settingId]) continue
      changed = true
      if (editedAt === undefined) delete updatedAt[settingId]
      else updatedAt[settingId] = editedAt
    }
    if (!changed) return
    await DBSettingHandlers.upsert('syncServerSettingUpdatedAt', updatedAt)
    commit('setSyncServerSettingUpdatedAt', updatedAt)
  })
}

/**
 * Saves an edit of `settingId` with `save`, and its edit time for sync:
 * - The edit time is saved first, so no window can pair the new value with the
 *   previous edit time.
 * - If either save fails, the edit fails and the previous edit time comes back,
 *   so sync doesn't count the unchanged value as a newer edit. Edits of a
 *   setting take turns in all windows, so the previous edit time is always
 *   that of a saved value.
 * @template T
 * @param {Function} commit
 * @param {string} settingId
 * @param {() => Promise<T>} save
 * @param {number} [editedAt]
 * @param {string[]} [editedParts] other edit times to save with it, such as
 *   those of the settings a profile's own settings change, see `profileSettingEditTimeId`
 * @returns {Promise<T>}
 */
function saveSettingEdit(commit, settingId, save, editedAt = Date.now(), editedParts = []) {
  if (!isSettingSyncable(settingId) && settingId !== CUSTOM_THEMES_SYNC_KEY && !isProfileSettingsId(settingId)) return save()

  return withSettingEditLock(settingId, () => saveWithEditTime(commit, settingId, save, editedAt, editedParts))
}

/** Edits of a setting take turns in all windows. */
function withSettingEditLock(settingId, edit) {
  return withLock(`opentubex-setting-edit-${settingId}`, edit)
}

/** The part of `saveSettingEdit` that needs `withSettingEditLock`. */
async function saveWithEditTime(commit, settingId, save, editedAt, editedParts = []) {
  const ids = [settingId, ...editedParts]
  const previous = new Map()
  const recorded = await updateSettingSyncTimestamp(commit, ids, (saved, id) => {
    previous.set(id, saved)
    return editedAt
  })
  if (!recorded) throw new Error(`Failed to save when ${settingId} was edited`)
  try {
    return await save()
  } catch (error) {
    // Keep an edit time that something else saved meanwhile.
    await updateSettingSyncTimestamp(commit, ids, (saved, id) => saved === editedAt ? previous.get(id) : saved)
    throw error
  }
}

const settingWrites = createSettingWriteTracker(settingId => DBSettingHandlers.findValue(settingId))

/**
 * The edit times saved for sync. Another window saves an edit's time before
 * this window receives it, so these can be newer than the ones it shows.
 * @returns {Promise<Record<string, unknown>>}
 */
export async function readSavedSettingEditTimes() {
  const saved = await DBSettingHandlers.findValue('syncServerSettingUpdatedAt')
  return isPlainObject(saved) ? saved : {}
}

/**
 * Optimistic edits show their value before their edit time is saved, so sync
 * waits for this window's setting writes.
 * @returns {Promise<unknown> | null} settles once the writes in flight finish,
 * or `null` if there are none
 */
export function settingWritesSettled() {
  return settingWrites.settled()
}

/**
 * Runs a write of a synchronized value saved outside this module, such as
 * custom themes, so sync waits for it too.
 * @template T
 * @param {string} settingId
 * @param {() => Promise<T>} write
 * @returns {Promise<T>}
 */
export function trackSettingWrite(settingId, write) {
  return settingWrites.track(settingId, write)
}

// #region profile settings

/*
 * A profile with its own settings saves only the values that differ from the
 * shared ones, see `profileSettingsId`. While it is active, the state holds
 * its values, so everything that reads a setting sees them, and the shared
 * values they replace wait in `profileSettingsState.shared`:
 * - `set<Setting>` mutations always set the shared value. While the active
 *   profile replaces it, they keep it in `shared` instead.
 * - Updaters save to the active profile instead of the shared settings, unless
 *   they run in `withSharedSettings`, like sync and imports do.
 * - `applyProfileSettings` shows the values of the profile that is active and
 *   runs their side effects, see `profileSettingsPlugin`.
 */

// Settings with their own updater that also save to a profile. The other
// settings with their own updater keep data rather than a preference.
const PROFILE_ROUTED_CUSTOM_SETTINGS = new Set([
  'preferredCaptionLocale', 'baseTheme', 'systemLightTheme', 'systemDarkTheme', 'mainColor', 'secColor',
  'tabBarPosition', 'materialSeedColor', 'signalAccentColor', 'iconPack',
  'fullscreenActions', 'mediaNotificationControls', 'floatingMiniPlayerControls', 'phoneMiniPlayerControls', 'subscriptionTabs', 'controlBarButtons', 'playerMenuControls', 'hiddenPlayerMenuControls',
  'quickSettings', 'quickPlaybackSpeedBarOptions', 'navigationItems', 'homeSectionLayout', 'watchPageLayout',
])

/** @type {Set<string>} Filled once the actions exist, see below. */
const PROFILE_SPECIFIC_SETTINGS = new Set()

/**
 * Whether a profile with its own settings can give the setting its own value.
 * @param {unknown} settingId
 */
function isProfileSpecificSetting(settingId) {
  return typeof settingId === 'string' && PROFILE_SPECIFIC_SETTINGS.has(settingId)
}

/**
 * The settings of a profile that it can have, from a backup, sync or the datastore.
 * @param {unknown} settings
 * @returns {Record<string, unknown>}
 */
function sanitizeProfileSettings(settings) {
  return profileSettingsOf(settings, isProfileSpecificSetting)
}

/**
 * The own settings of a profile that sync uploads, see `syncedProfileSettingsOf`.
 * @param {unknown} settings the profile's own settings, or null if it uses the shared ones
 * @param {(settingId: string) => boolean} isSynced whether this device syncs a setting
 */
export function syncedProfileSettings(settings, isSynced) {
  return syncedProfileSettingsOf(settings, settingId => isProfileSpecificSetting(settingId) && isSynced(settingId))
}

/**
 * What showing the settings of `target` changes, see `planProfileSettingsOf`.
 * @param {Record<string, any>} settings the settings state
 * @param {string | null} target
 */
function planProfileSettings(settings, target) {
  return planProfileSettingsOf(settings, target, isProfileSpecificSetting, normalizeProfileSetting)
}

/**
 * A profile's own value as the setting's mutation would save it, as restored
 * or synced values skip it.
 * @param {string} settingId
 * @param {unknown} value
 */
function normalizeProfileSetting(settingId, value) {
  switch (settingId) {
    case 'preferredCaptionLocale': return normalizeYouTubeCaptionLanguageCode(value)
    case 'tabBarPosition': return normalizeTabBarPosition(value)
    // The string settings a profile can own, see `customMutations`.
    case 'peerTubeSearchServer':
    case 'rssHubInstance': return typeof value === 'string' ? value : ''
    default: {
      const fallback = DEFAULT_SETTINGS[settingId]
      return typeof fallback === 'boolean' ? settingBoolean(value, fallback) : value
    }
  }
}

let sharedSettingWrites = 0

/**
 * Runs `operation` so that the updaters it dispatches save the shared settings
 * even while a profile with its own settings is active, as sync and imports
 * do. Like `withDataScope`, `operation` must dispatch them synchronously.
 * @template T
 * @param {() => T} operation
 * @returns {T}
 */
export function withSharedSettings(operation) {
  sharedSettingWrites++
  try {
    return operation()
  } finally {
    sharedSettingWrites--
  }
}

/** The settings that the side effects of others change too, see `sideEffectHandlers` */
const SETTINGS_CHANGED_ALONG = { maxVideoPlaybackRate: ['defaultPlayback'] }

/**
 * Runs `update`, which dispatches the updaters of the shared settings
 * `settingIds`, and saves what they save in one transaction. If that fails,
 * none is saved, and the previous values show again. Desktop windows, whose
 * main process tells the others about each save, save them one by one.
 * @param {import('vuex').Store<any>} store
 * @param {string[]} settingIds
 * @param {() => Promise<void>} update
 * @returns {Promise<boolean>} whether they were saved together
 */
export async function saveSettingsTogether(store, settingIds, update) {
  if (typeof DBSettingHandlers.saveTogether !== 'function') {
    await update()
    return true
  }
  const ids = new Set(settingIds.flatMap(settingId => [settingId, ...SETTINGS_CHANGED_ALONG[settingId] ?? []]))
  let previous = []
  try {
    await DBSettingHandlers.saveTogether([...ids], async () => {
      // Another import can run until now.
      previous = [...ids].map(settingId => [settingId, sharedSettingValue(store.state.settings, settingId)])
      await update()
      // Updaters don't wait for the settings that their side effects save.
      await settingWritesSettled()
    })
    return true
  } catch (error) {
    console.error(error)
    // All of them first, else a side effect sees a mix of new and previous values and saves from it.
    for (const [settingId, value] of previous) store.commit(defaultMutationId(settingId), value)
    for (const [settingId] of previous) applySettingSideEffects(store, settingId, store.state.settings[settingId])
    // Else sync takes the previous values for new edits.
    store.commit('setSyncServerSettingUpdatedAt', await readSavedSettingEditTimes())
    return false
  }
}

/**
 * The profile an update of `settingId` saves to, or null for the shared settings.
 * @param {string} settingId
 */
function settingTarget(settingId) {
  const applied = state.profileSettingsState.applied
  return applied !== null && sharedSettingWrites === 0 && PROFILE_SPECIFIC_SETTINGS.has(settingId) ? applied : null
}

/** Whether the active profile replaces the shared value of `settingId` */
function isSettingReplaced(settingId) {
  return Object.hasOwn(state.profileSettingsState.shared, settingId)
}

function assignSharedSetting(settingsState, settingId, value) {
  const fallback = DEFAULT_SETTINGS[settingId]
  if (typeof fallback === 'boolean') value = settingBoolean(value, fallback)
  const shared = settingsState.profileSettingsState.shared
  if (Object.hasOwn(shared, settingId)) shared[settingId] = value
  else settingsState[settingId] = value
}

/**
 * Runs `run` inside the lock that writes of a profile's own settings take, so
 * deleting the profile can't run between a write's read and save.
 * @template T
 * @param {string} profileId
 * @param {() => Promise<T>} run
 * @returns {Promise<T>}
 */
export function withProfileSettingsLock(profileId, run) {
  return canHaveOwnSettings(profileId) ? withLock(`opentubex-setting-${profileSettingsId(profileId)}`, run) : run()
}

/**
 * Whether a profile still exists. Writes that can create its settings record
 * check this inside its lock, so they can't recreate the record of a profile
 * deleted meanwhile, see `withProfileSettingsLock`.
 * @param {string} profileId
 */
async function profileExists(profileId) {
  return (await DBProfileHandlers.find()).some(profile => profile._id === profileId)
}

/**
 * Saves the value of `settingId` in the own settings of a profile, or with
 * `undefined` goes back to the shared value. Edits read the saved settings
 * inside a lock all windows share, so they build on each other.
 * @param {Function} commit
 * @param {string} profileId
 * @param {string} settingId
 * @param {unknown} value
 */
function saveProfileSettingValue(commit, profileId, settingId, value) {
  const id = profileSettingsId(profileId)
  return withLock(`opentubex-setting-${id}`, async () => {
    const stored = await DBSettingHandlers.findValue(id)
    if (!isPlainObject(stored)) throw new Error('The profile no longer has its own settings')
    // Saving drops settings that newer ones replaced, so a reset can't bring them back.
    const saved = withReplacedSettings(stored)
    if (value === undefined ? !Object.hasOwn(saved, settingId) : areJsonValuesEqual(saved[settingId], value)) {
      commit('setProfileOwnSettings', { profileId, settings: saved })
      return
    }
    const settings = { ...saved }
    if (value === undefined) delete settings[settingId]
    else settings[settingId] = value
    await saveSettingEdit(commit, id, () => DBSettingHandlers.upsert(id, settings), Date.now(), [profileSettingEditTimeId(id, settingId)])
    commit('setProfileOwnSettings', { profileId, settings })
  })
}

const runProfileSettingUpdate = createSettingUpdateQueue()

/**
 * Previews and optimistic edits of profiles' own settings that aren't saved
 * yet, by setting ID and profile. Saved settings that show meanwhile keep them,
 * so the next edit builds on them.
 *
 * `count` is the number of edits still saving, and `confirmed` the last saved
 * value, which shows again after a preview that nothing saved, and after a
 * failed edit if the saved settings can't be read either.
 * @typedef {{ profileId: string, settingId: string, value: unknown, count: number, preview: boolean, confirmed: unknown }} PendingProfileEdit
 * @type {Map<string, PendingProfileEdit>}
 */
const pendingProfileEdits = new Map()

/** @returns {PendingProfileEdit} */
function showPendingProfileEdit(commit, profileId, settingId, value, preview) {
  const key = `${profileSettingsId(profileId)}/${settingId}`
  const pending = pendingProfileEdits.get(key) ?? {
    profileId, settingId, value, count: 0, preview, confirmed: ownSettingsOf(state.profileSettingsState.overrides, profileId)?.[settingId],
  }
  pending.value = value
  pending.preview = preview
  pendingProfileEdits.set(key, pending)
  commit('setProfileSettingValue', { profileId, settingId, value })
  return pending
}

let watchingPreviews = false

/**
 * Ends the previews once the pointer is released, unless a save took them over.
 * A slider saves nothing if it is back where it was or was hidden while dragged.
 */
function endPreviewsOnRelease(commit) {
  if (watchingPreviews) return
  watchingPreviews = true
  const end = event => {
    // Another finger doesn't move the slider.
    if (!event.isPrimary) return
    window.removeEventListener('pointerup', end, true)
    window.removeEventListener('pointercancel', end, true)
    watchingPreviews = false
    // The release saves changed values first.
    setTimeout(() => {
      for (const [key, { profileId, settingId, preview, confirmed }] of pendingProfileEdits) {
        if (!preview) continue
        pendingProfileEdits.delete(key)
        commit('setProfileSettingValue', { profileId, settingId, value: confirmed })
      }
    })
  }
  window.addEventListener('pointerup', end, true)
  window.addEventListener('pointercancel', end, true)
}

/**
 * @param {string} profileId
 * @param {Record<string, unknown>} settings saved settings of the profile
 */
function withPendingProfileEdits(profileId, settings) {
  const edits = [...pendingProfileEdits.values()].filter(edit => edit.profileId === profileId)
  if (edits.length === 0) return settings
  const shown = { ...settings }
  for (const edit of edits) {
    const { settingId, value } = edit
    edit.confirmed = settings[settingId]
    if (value === undefined) delete shown[settingId]
    else shown[settingId] = value
  }
  return shown
}

/**
 * Saves an edit of `settingId` to the own settings of `profileId`. Optimistic
 * edits, and those of a previewed setting, show right away, so the next edit
 * builds on them.
 * @returns {Promise<boolean>} whether the edit was saved
 */
function updateProfileSetting(commit, profileId, settingId, value, optimistic = false) {
  // A profile saves only the values that differ from the shared ones, so it
  // follows later changes of the others.
  if (value !== undefined && areJsonValuesEqual(value, sharedSettingValue(state, settingId))) value = undefined
  const id = profileSettingsId(profileId)
  const key = `${id}/${settingId}`
  const pending = optimistic || pendingProfileEdits.get(key)?.preview
    ? showPendingProfileEdit(commit, profileId, settingId, value, false)
    : null
  if (pending) pending.count++
  const settle = () => {
    if (pending && --pending.count === 0 && !pending.preview && pendingProfileEdits.get(key) === pending) pendingProfileEdits.delete(key)
  }
  // The edit stops showing over the saved settings before the write
  // tracker shows those another window saved meanwhile.
  return settingWrites.track(id, async () => {
    try {
      // A newer queued edit skips this one, which then confirms no value.
      await runProfileSettingUpdate(key, async () => {
        await saveProfileSettingValue(commit, profileId, settingId, value)
        if (pending) pending.confirmed = value
      })
    } finally {
      settle()
    }
  }).then(() => true, async error => {
    console.error(error)
    if (pending) {
      const saved = await DBSettingHandlers.findValue(id).catch(() => undefined)
      if (saved !== undefined) {
        commit('setProfileOwnSettings', { profileId, settings: isPlainObject(saved) ? saved : null })
      } else if (!pendingProfileEdits.has(key)) {
        commit('setProfileSettingValue', { profileId, settingId, value: pending.confirmed })
      }
    }
    return false
  })
}

/** Mutations that can change which settings show, see `profileSettingsPlugin` */
const PROFILE_SETTINGS_MUTATIONS = new Set([
  'setActiveProfile', 'setProfileList', 'removeProfileFromList', 'setProfileSettingsList', 'setProfileOwnSettings',
  'setProfileSettingValue',
])

/**
 * Shows the settings of the active profile: its own while it has them,
 * otherwise the shared ones. Until the profiles load, the settings stay those
 * that `grabUserSettings` showed for the default profile.
 * @param {import('vuex').Store<any>} store
 */
function applyActiveProfileSettings(store) {
  const settings = store.state.settings
  const { activeProfile, profilesLoaded } = store.state.profiles
  const current = settings.profileSettingsState
  const target = !profilesLoaded
    ? current.applied
    : canHaveOwnSettings(activeProfile) && isPlainObject(ownSettingsOf(current.overrides, activeProfile)) ? activeProfile : null
  const plan = planProfileSettings(settings, target)
  // The replaced settings can change while every value stays the same.
  const replaced = shared => Object.keys(shared).sort().join('\0')
  if (plan.applied === current.applied && plan.changed.length === 0 && replaced(plan.shared) === replaced(current.shared)) return
  // The commit updates `current`.
  const previous = current.applied
  store.commit('applyProfileSettings', plan)
  for (const settingId of plan.changed) {
    applySettingSideEffects(store, settingId, settings[settingId])
  }
  // An icon pack still loading for the previous profile must not show, also
  // when this one uses the same pack.
  if (plan.applied !== previous && !plan.changed.includes('iconPack')) {
    applySettingSideEffects(store, 'iconPack', settings.iconPack)
  }
  reportProfileSettings(settings)
}

/**
 * Tells the main process which own settings this window's active profile
 * shows, as it opens tabs on its landing page and follows its base theme.
 * @param {Record<string, any>} settings the settings state
 */
function reportProfileSettings(settings) {
  if (!process.env.IS_ELECTRON) return
  const shown = Object.fromEntries(Object.keys(settings.profileSettingsState.shared).map(key => [key, settings[key]]))
  // The store's proxies can't be sent.
  window.ftElectron.applyProfileSettings(JSON.parse(JSON.stringify(shown)))
}

/**
 * Runs what a setting does once it shows a new value that came from
 * elsewhere: another window, or a profile switch.
 */
function applySettingSideEffects({ dispatch }, settingId, value) {
  if (settingsWithSideEffects.includes(settingId)) {
    Promise.resolve(dispatch(defaultSideEffectsTriggerId(settingId), value)).catch(error => console.error(error))
  }
  if (settingId === 'navigationItems' && !normalizeNavigationItems(value).includes('home')) {
    dispatch('redirectHomeTabsToLandingPage').catch(error => {
      console.error('Failed to redirect Home tabs after the navigation items changed', error)
    })
  }
}

/**
 * Shows the settings of the active profile whenever it, or the settings of a
 * profile, change.
 * @param {import('vuex').Store<any>} store
 */
export function profileSettingsPlugin(store) {
  store.subscribe(mutation => {
    if (PROFILE_SETTINGS_MUTATIONS.has(mutation.type)) applyActiveProfileSettings(store)
  })
}

// #endregion profile settings

/** The settings that hold seen marks, and their kinds */
const SEEN_MARK_KINDS = {
  subscriptionSeenVideos: SEEN_VIDEO_MARKS,
  subscriptionSeenPosts: SEEN_POST_MARKS,
  rssFeedSeenItems: RSS_FEED_SEEN_ITEM_MARKS,
}

const customState = {
  // Parsed once, and changed per merged mark, see `applySeenMarkChanges`
  ...Object.fromEntries(Object.entries(SEEN_MARK_KINDS)
    .map(([setting, kind]) => [setting, seenMarksState(kind, DEFAULT_SETTINGS[setting])])),
  profileSettingsState: {
    /** The profile whose own settings show, or null for the shared settings */
    applied: null,
    /** The own settings of each profile that has them, by profile ID */
    overrides: {},
    /** The shared values of the settings the applied profile replaces */
    shared: {},
  },
}

/**
 * The choices a saved list names, each once, or none when it isn't a list.
 * @param {unknown} value
 * @param {string[]} choices
 * @returns {string[]}
 */
function settingChoices(value, choices) {
  if (!Array.isArray(value)) return []
  return [...new Set(value.map(entry => settingChoice(entry, choices, '')).filter(Boolean))]
}

/**
 * A switch's saved value, or its default when an import or sync saved
 * something else: a "false" string is truthy, so it would show and act on
 * while the file it came from said off.
 * @param {unknown} value
 * @param {boolean} fallback
 * @returns {boolean}
 */
function settingBoolean(value, fallback) {
  return typeof value === 'boolean' ? value : fallback
}

/**
 * The pinned channels a saved value names, each once. The navigation reads
 * every entry's ID and thumbnail on every page, so an imported or synced
 * value that is not a list of pins shows as the pins that are usable
 * instead of breaking the navigation where nothing could repair it. A pin
 * of another platform also names that platform and its channel ID there.
 * @param {unknown} value
 * @returns {object[]}
 */
function normalizePinnedChannels(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const channels = []
  for (const entry of value) {
    if (!isPlainObject(entry) || typeof entry.id !== 'string' || entry.id === '' || seen.has(entry.id)) continue
    if ('platform' in entry &&
      (typeof entry.platform !== 'string' || entry.platform === '' ||
        typeof entry.channelId !== 'string' || entry.channelId === '')) continue
    const channel = {
      ...entry,
      name: typeof entry.name === 'string' && entry.name.trim() !== '' ? entry.name : entry.id,
      thumbnail: typeof entry.thumbnail === 'string' ? entry.thumbnail : null,
    }
    if (typeof channel.url !== 'string') delete channel.url
    seen.add(entry.id)
    channels.push(channel)
  }
  return channels
}

/**
 * The refreshed name and thumbnail of each pinned channel, by channel ID.
 * @param {unknown} value
 * @returns {Record<string, { name?: string, thumbnail?: string | null }>}
 */
function normalizePinnedChannelMetadata(value) {
  if (!isPlainObject(value)) return {}
  return Object.fromEntries(Object.entries(value).flatMap(([id, entry]) => {
    if (!isPlainObject(entry)) return []
    const metadata = {}
    if (typeof entry.name === 'string' && entry.name.trim() !== '') metadata.name = entry.name
    if (typeof entry.thumbnail === 'string' || entry.thumbnail === null) metadata.thumbnail = entry.thumbnail
    return Object.keys(metadata).length > 0 ? [[id, metadata]] : []
  }))
}

/**
 * The followed platform channels a saved value names, each once. The
 * subscriptions pages and settings read every entry's platform, ID, name and
 * URL on sight, so an imported or synced value that is not a list of them
 * shows as the channels that are usable instead of breaking those pages
 * where nothing could repair it. Fields beyond the known ones stay, as a
 * newer version may save them.
 * @param {unknown} value
 * @returns {object[]}
 */
function normalizeFollowedChannels(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const channels = []
  for (const entry of value) {
    if (!isPlainObject(entry) || typeof entry.platform !== 'string' || entry.platform === '' ||
      typeof entry.id !== 'string' || entry.id === '') continue
    const key = `${entry.platform}:${entry.id}`
    if (seen.has(key)) continue
    const channel = {
      ...entry,
      name: typeof entry.name === 'string' ? entry.name : entry.id,
      url: typeof entry.url === 'string' ? entry.url : '',
    }
    if (typeof channel.avatar !== 'string') delete channel.avatar
    // Missing notifications mean the default; an empty list means none.
    if (Array.isArray(channel.notifications)) {
      channel.notifications = [...new Set(
        channel.notifications.filter(type => ['live', 'videos', 'clips'].includes(type))
      )]
    } else {
      delete channel.notifications
    }
    seen.add(key)
    channels.push(channel)
  }
  return channels
}

/**
 * The followed RSS feeds a saved value names, each once, the same way. The
 * title falls back to the address where it shows, so a broken one reads as
 * empty rather than dropping the feed.
 * @param {unknown} value
 * @returns {object[]}
 */
function normalizeFollowedRssFeeds(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const feeds = []
  for (const entry of value) {
    if (!isPlainObject(entry) || typeof entry.url !== 'string' || entry.url === '' || seen.has(entry.url)) continue
    const feed = {
      ...entry,
      title: typeof entry.title === 'string' ? entry.title : '',
    }
    if (typeof feed.avatar !== 'string') delete feed.avatar
    if (typeof feed.notifications !== 'boolean') delete feed.notifications
    seen.add(entry.url)
    feeds.push(feed)
  }
  return feeds
}

/**
 * A saved number within its slider's range, or the fallback when it names no
 * number. Imported or synced values aren't range-checked, and `NaN` would
 * reach the player (a seek, a volume, a timer) instead of a usable value.
 * @param {unknown} value
 * @param {number} min
 * @param {number} max
 * @param {number} fallback
 * @returns {number}
 */
function settingNumber(value, min, max, fallback) {
  const number = typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')
    ? Number(value)
    : NaN
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
}

/**
 * A history retention in whole days, or empty to keep everything. The field
 * saves whole days or empty, and retention already keeps everything for
 * anything else, so a broken imported value shows as keeping everything
 * instead of a period that never deletes. A number or a numeric string
 * still names its days, as retention read it; a boolean does not, though
 * `Number(true)` would have deleted after a day.
 * @param {unknown} value
 * @returns {string}
 */
function settingRetentionDays(value) {
  const days = typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')
    ? Number(value)
    : NaN
  return Number.isInteger(days) && days >= 1 ? String(days) : ''
}

const COLOR_NAMES = colors.map(color => color.name)

/**
 * A SponsorBlock category as its picker and the player read it. The player
 * reads `skip` off every category while SponsorBlock is on, so an imported
 * or synced value that is not an object crashed Watch, and a skip or color
 * no picker offers showed an empty picker and the default tile while the
 * segment stayed on the seek bar in a color no class names. Each half falls
 * back on its own, highlight offers no auto-skip, and fields a newer
 * version saves stay.
 * @param {unknown} value
 * @param {string} settingId
 * @returns {object}
 */
function normalizeSponsorBlockCategory(value, settingId) {
  const fallback = DEFAULT_SETTINGS[settingId]
  const category = isPlainObject(value) ? value : {}
  const savedColor = typeof category.color === 'string' ? category.color.trim() : ''
  const color = COLOR_NAMES.find(name => name.toLowerCase() === savedColor.toLowerCase()) ??
    (isHexColor(savedColor) ? savedColor : fallback.color)
  return {
    ...category,
    color,
    skip: settingChoice(
      category.skip,
      settingId === 'sponsorBlockHighlight'
        ? ['promptToSkip', 'showInSeekBar', 'doNothing']
        : ['autoSkip', 'promptToSkip', 'showInSeekBar', 'doNothing'],
      fallback.skip
    ),
  }
}

// The bedtime pickers offer every half hour.
const BEDTIME_TIMES = Array.from({ length: 48 }, (_, index) =>
  `${String(Math.floor(index / 2)).padStart(2, '0')}:${index % 2 === 0 ? '00' : '30'}`)

const customGetters = {
  // The seen marks by ID, which keep their identity across merges, so a card
  // that looks up its own entry updates only when that entry's mark changes.
  getSubscriptionSeenVideosById: (_state, getters) => getters.getSubscriptionSeenVideos.byId,
  getSubscriptionSeenPostsById: (_state, getters) => getters.getSubscriptionSeenPosts.byId,
  /** The settings added by newer versions that the user hasn't interacted with yet */
  getUnseenNewSettings: (state) => {
    const unseen = new Set(Object.keys(NEW_SETTINGS))
    state.seenNewSettings.forEach(settingId => unseen.delete(settingId))
    return unseen
  },
  getEnableDownloads: (state) => state.enableDownloads,
  getDisabledPlatforms: (state) => normalizeDisabledPlatforms(state.disabledPlatforms),
  // Its switch hides while Twitch isn't used, and the saved choice stays for when it is again.
  getEnableTwitchPage: (state) => isTwitchPageEnabled(state.enableTwitchPage, state.disabledPlatforms),
  // A synchronized preference must not expose a service absent on this device.
  getUseVoiceOverTranslation: (state) => !process.env.IS_IOS && state.useVoiceOverTranslation,
  getBackendPreference: (state) =>
    normalizeBackendPreference(state.backendPreference, !!process.env.SUPPORTS_LOCAL_API),
  // The web build only has YouTube's translation service through the local API extension.
  getTranslationService: (state) => process.env.SUPPORTS_LOCAL_API && state.translationService !== 'device'
    ? 'youtube'
    : 'device',
  // The original texts come from YouTube, so users who only allow an
  // Invidious-compatible backend keep the translations. The setting is hidden
  // then, and the saved choice stays for when YouTube is allowed again.
  getAvoidTranslation: (state, getters) =>
    getApiOrder(getters.getBackendPreference, state.backendFallback).includes('local')
      ? settingChoice(state.avoidTranslation, ['watch_only', 'entire_app'], 'disabled')
      : 'disabled',
  // Imported or synced values can name no choice the pickers offer. Like the
  // locale, they show and act as the fallback instead of an empty picker,
  // and the saved value stays for a version that knows it.
  getAvoidTranslationLanguages: (state) => settingChoice(state.avoidTranslationLanguages, ['readable'], 'all'),
  getContentLanguage: (state) => settingChoice(state.contentLanguage, ['app', ...YOUTUBE_CONTENT_LANGUAGES], 'en'),
  getRegion: (state, _getters, _rootState, rootGetters) => {
    const region = typeof state.region === 'string' ? state.region.trim().toUpperCase() : ''
    const values = rootGetters?.getRegionValues
    return /^[A-Z]{2}$/.test(region) && (!values?.length || values.includes(region)) ? region : 'US'
  },
  getPreferredVideoCodec: (state) => settingChoice(state.preferredVideoCodec, ['av1', 'vp9', 'h264'], 'auto'),
  getFallbackVideoCodec: (state) => settingChoice(state.fallbackVideoCodec, ['av1', 'vp9', 'h264'], 'auto'),
  getBuiltInStreams: (state) => settingChoice(state.builtInStreams, ['sabr'], 'auto'),
  // A quality no picker offers would leave the picker empty and the player's
  // preferred quality `NaN`, so it shows and acts as the default instead.
  getDefaultQuality: (state) => settingChoice(String(state.defaultQuality ?? ''), ['2160', '1440', '1080', '720', '480', '360', '240', '144', 'auto'], '1080'),
  getMeteredNetworkQualityLimit: (state) => settingChoice(String(state.meteredNetworkQualityLimit ?? ''), ['none', '2160', '1440', '1080', '720', '480', '360', '240', '144'], 'none'),
  getRoamingQualityLimit: (state) => settingChoice(String(state.roamingQualityLimit ?? ''), ['none', '2160', '1440', '1080', '720', '480', '360', '240', '144'], 'none'),
  // The slider only offers half rates from 2 to 10; anything else imported
  // or synced would make the player's maximum rate `NaN`.
  getMaxVideoPlaybackRate: (state) => Number(settingChoice(String(state.maxVideoPlaybackRate ?? ''), ['2', '2.5', '3', '3.5', '4', '4.5', '5', '5.5', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10'], '3')),
  // The default rate's slider runs from 0.1 to the maximum rate above. A
  // broken imported value would otherwise round to `NaN` and reach the
  // player's `defaultPlaybackRate`, the quick settings slider, and the
  // playback rate saved for autoplay.
  getDefaultPlayback: (state, getters) => Math.round(
    (settingNumber(state.defaultPlayback, 0.1, getters?.getMaxVideoPlaybackRate ?? 3, 1) + Number.EPSILON) * 100
  ) / 100,
  // The interval picker only offers these steps; anything else would make
  // the player's rate step `NaN`, zero, or a jump past the maximum.
  getVideoPlaybackRateInterval: (state) => Number(settingChoice(String(state.videoPlaybackRateInterval ?? ''), ['0.1', '0.25', '0.5', '1'], '0.25')),
  // The other player sliders, each clamped to the range its slider offers.
  getAmbientModeStrength: (state) => settingNumber(state.ambientModeStrength, 0, 100, 50),
  getDefaultVolume: (state) => settingNumber(state.defaultVolume, 0, 1, 1),
  getVideoVolumeInterval: (state) => settingNumber(state.videoVolumeInterval, 1, 25, 5),
  getDefaultSkipInterval: (state) => settingNumber(state.defaultSkipInterval, 1, 70, 5),
  getRewindOnResume: (state) => settingNumber(state.rewindOnResume, 0, 30, 0),
  getRewindOnResumeMinimumPause: (state) => settingNumber(state.rewindOnResumeMinimumPause, 0, 60, 0),
  getDefaultInterval: (state) => settingNumber(state.defaultInterval, 0, 60, 5),
  getDefaultAutoplayInterruptionIntervalHours: (state) => settingNumber(state.defaultAutoplayInterruptionIntervalHours, 1, 12, 3),
  getPlayingInterfaceHideDelay: (state) => settingNumber(state.playingInterfaceHideDelay, 0.5, 10, 2.5),
  getPausedInterfaceHideDelay: (state) => settingNumber(state.pausedInterfaceHideDelay, 0.5, 10, 2.5),
  getScreenshotQuality: (state) => settingNumber(state.screenshotQuality, 0, 100, 95),
  getVoiceOverTranslationVolume: (state) => settingNumber(state.voiceOverTranslationVolume, 0, 100, 100),
  getVoiceOverTranslationOriginalVolume: (state) => settingNumber(state.voiceOverTranslationOriginalVolume, 0, 100, 10),
  getSponsorBlockSkippedToastDuration: (state) => settingNumber(state.sponsorBlockSkippedToastDuration, 2, 15, 6),
  // The streaming, buffering, preload and watched-threshold sliders the same
  // way: their FtSlider formats the value with `toFixed`, so a broken
  // imported or synced value that isn't a number would crash Settings
  // instead of showing the slider, and an absurd one would show as itself.
  getSegmentPrefetchLimit: (state) => settingNumber(state.segmentPrefetchLimit, 1, 10, 1),
  getBufferAhead: (state) => settingNumber(state.bufferAhead, 10, 600, 180),
  getBufferBehind: (state) => settingNumber(state.bufferBehind, 10, 600, 300),
  getBufferBeforePlaying: (state) => settingNumber(state.bufferBeforePlaying, 0, 10, 0),
  getYtDlpPreloadCount: (state) => settingNumber(state.ytDlpPreloadCount, 0, 10, 0),
  getRssPreloadCount: (state) => settingNumber(state.rssPreloadCount, 0, 10, 0),
  getYtDlpPreloadConcurrency: (state) => settingNumber(state.ytDlpPreloadConcurrency, 1, 32, 2),
  getWatchedPercentageThreshold: (state) => settingNumber(state.watchedPercentageThreshold, 0, 100, 90),
  // The other player pickers. Modes and formats another platform offers stay
  // known here, so a synced value keeps acting where it can; only a value no
  // picker anywhere offers shows and acts as the default.
  getDefaultVideoFormat: (state) => settingChoice(state.defaultVideoFormat, ['dash', 'legacy', 'audio'], 'dash'),
  getDefaultViewingMode: (state) => settingChoice(state.defaultViewingMode, ['default', 'theatre', 'fullwindow', 'fullwindow_always_on', 'fullscreen', 'fullscreen_always_on', 'pip', 'external_player'], 'default'),
  getMobileLeftSwipeAction: (state) => settingChoice(state.mobileLeftSwipeAction, ['disabled', 'brightness', 'volume', 'speed'], 'disabled'),
  getMobileRightSwipeAction: (state) => settingChoice(state.mobileRightSwipeAction, ['disabled', 'brightness', 'volume', 'speed'], 'disabled'),
  getPictureInPictureButtons: (state) => settingChoice(state.pictureInPictureButtons, ['previousNext', 'seek'], 'previousNext'),
  getFullscreenLandscapeRotation: (state) => settingChoice(state.fullscreenLandscapeRotation, ['always', 'button', 'never'], 'always'),
  getScreenshotMode: (state) => settingChoice(state.screenshotMode, ['prompt_folder', 'default_folder', 'clipboard'], 'prompt_folder'),
  // Older versions saved `jpg`; it acts and shows as the picker's `jpeg`
  // instead of leaving the picker empty. The saved value stays untouched.
  getScreenshotFormat: (state) => {
    const format = settingChoice(state.screenshotFormat, ['png', 'jpeg', 'jpg', 'webp', 'jxl'], 'png')
    return format === 'jpg' ? 'jpeg' : format
  },
  getAutoPictureInPictureTriggers: (state) => settingChoices(state.autoPictureInPictureTriggers, ['tab', 'minimize', 'blur']),
  getCastProtocols: (state) => settingChoices(state.castProtocols, ['googleCast', 'fcast', 'dlna']),

  // The appearance and general sliders, each clamped to the range its slider
  // offers. A broken imported value would otherwise reach a CSS variable or
  // a layout size as `NaN`, and an oversized one could hide the interface.
  // The UI scale keeps the desktop slider's wider range on every platform,
  // so a scale synced from there still acts where the window allows it; the
  // phone layout clamps it to its own range when it applies it.
  getUiScale: (state) => settingNumber(state.uiScale, 50, 300, 100),
  getUiRoundness: (state) => settingNumber(state.uiRoundness, 0, 200, 100),
  getAnimationSpeed: (state) => settingNumber(state.animationSpeed, 25, 200, 100),
  getFontSize: (state) => settingNumber(state.fontSize, 75, 150, 100),
  getThumbnailSize: (state) => settingNumber(state.thumbnailSize, 60, 180, 100),
  getPlaylistThumbnailSize: (state) => settingNumber(state.playlistThumbnailSize, 60, 180, 100),
  getVisibleSearchSuggestions: (state) => settingNumber(state.visibleSearchSuggestions, 5, 50, 10),
  getVerticalTabBarWidth: (state) => settingNumber(state.verticalTabBarWidth, 150, 400, 220),
  // These already had a normalizer where they act; the getter applies it so
  // their sliders show the value that acts instead of the saved one.
  getScrollbarThumbWidth: (state) => normalizeScrollbarThumbWidth(state.scrollbarThumbWidth),
  getScrollSpeed: (state) => normalizeScrollSpeed(state.scrollSpeed),
  getVerticalTabHeight: (state) => normalizeVerticalTabHeight(state.verticalTabHeight),
  getFixedTabWidth: (state) => normalizeFixedTabWidth(state.fixedTabWidth),
  getVimNavigationScrollStep: (state) => normalizeVimScrollStep(state.vimNavigationScrollStep),
  // The appearance and general pickers that offer fixed numbers.
  getGridColumns: (state) => Number(settingChoice(String(state.gridColumns ?? ''), ['0', '2', '3', '4', '5', '6', '7', '8', '9', '10'], '0')),
  getPlaylistGridColumns: (state) => Number(settingChoice(String(state.playlistGridColumns ?? ''), ['0', '2', '3', '4', '5', '6', '7', '8', '9', '10'], '0')),
  getTitleLineLimit: (state) => Number(settingChoice(String(state.titleLineLimit ?? ''), ['1', '2', '3', '0'], '2')),
  getAutoUnloadMemoryThreshold: (state) => Number(settingChoice(String(state.autoUnloadMemoryThreshold ?? ''), ['10', '20', '30', '40', '50', '60', '70', '80', '90'], '50')),
  getAutoUnloadTabPercentage: (state) => Number(settingChoice(String(state.autoUnloadTabPercentage ?? ''), ['10', '25', '50', '75', '100'], '50')),
  getInactiveChannelNotificationDays: (state) => Number(settingChoice(String(state.inactiveChannelNotificationDays ?? ''), ['0', '30', '90', '180', '365', '730'], '0')),

  // The other appearance and general pickers. Values another platform offers
  // stay known here, so a synced choice keeps acting where it can; only a
  // value no picker anywhere offers shows and acts as the default.
  getCapacitorLayoutMode: (state) => settingChoice(state.capacitorLayoutMode, ['auto', 'phone', 'tablet'], 'auto'),
  getUiDensity: (state) => settingChoice(state.uiDensity, ['compact', 'default', 'comfortable'], 'default'),
  getModalBackdrop: (state) => settingChoice(state.modalBackdrop, ['blur', 'dim'], startsOnTelevision ? 'dim' : 'blur'),
  getLinkUnderline: (state) => settingChoice(state.linkUnderline, ['hover', 'never', 'always'], 'hover'),
  getReducedMotion: (state) => settingChoice(state.reducedMotion, ['system', 'on', 'off'], 'system'),
  getIconPack: (state) => settingChoice(state.iconPack, ['material', 'remix'], 'material'),
  getMainColor: (state) => settingChoice(state.mainColor, COLOR_NAMES, 'Red'),
  getSecColor: (state) => settingChoice(state.secColor, COLOR_NAMES, 'Blue'),
  getListType: (state) => settingChoice(state.listType, ['grid', 'fullWidth', 'list'], 'grid'),
  getPlaylistViewType: (state) => settingChoice(state.playlistViewType, ['grid', 'fullWidth', 'list'], 'grid'),
  // An empty page view type follows the global one.
  getHomeListType: (state) => settingChoice(state.homeListType, ['', 'grid', 'fullWidth', 'list'], ''),
  getSubscriptionsListType: (state) => settingChoice(state.subscriptionsListType, ['', 'grid', 'fullWidth', 'list'], ''),
  getUserPlaylistsListType: (state) => settingChoice(state.userPlaylistsListType, ['', 'grid', 'fullWidth', 'list'], ''),
  getHistoryListType: (state) => settingChoice(state.historyListType, ['', 'grid', 'fullWidth', 'list'], ''),
  getTrendingListType: (state) => settingChoice(state.trendingListType, ['', 'grid', 'fullWidth', 'list'], ''),
  getPopularListType: (state) => settingChoice(state.popularListType, ['', 'grid', 'fullWidth', 'list'], ''),
  getTwitchListType: (state) => settingChoice(state.twitchListType, ['', 'grid', 'fullWidth', 'list'], ''),
  getSearchListType: (state) => settingChoice(state.searchListType, ['', 'grid', 'fullWidth', 'list'], ''),
  getThumbnailPreviewMode: (state) => settingChoice(state.thumbnailPreviewMode, ['off', 'animated', 'video'], 'animated'),
  getThumbnailDataSaverMode: (state) => settingChoice(state.thumbnailDataSaverMode, ['off', 'metered', 'always'], 'off'),
  getThumbnailPreference: (state) => settingChoice(state.thumbnailPreference, ['', 'start', 'middle', 'end', 'hidden', 'blur'], ''),
  getExtraThumbnailAction: (state) => settingChoice(state.extraThumbnailAction, ['', 'history', 'markAsFullySeen', 'markAsSeen', 'playNext', 'addToQueue', 'openBackgroundTab', 'copyYoutube', 'openYoutube', 'download'], ''),
  getThumbnailLeftSwipeAction: (state) => settingChoice(state.thumbnailLeftSwipeAction, ['disabled', 'addToPlaylist', 'history', 'markAsFullySeen', 'quickBookmark', 'addToQueue', 'playNext', 'copyYoutube', 'share', 'download'], 'disabled'),
  getThumbnailRightSwipeAction: (state) => settingChoice(state.thumbnailRightSwipeAction, ['disabled', 'addToPlaylist', 'history', 'markAsFullySeen', 'quickBookmark', 'addToQueue', 'playNext', 'copyYoutube', 'share', 'download'], 'disabled'),
  getNavigationBarLabels: (state) => settingChoice(state.navigationBarLabels, ['all', 'active', 'none'], 'all'),
  getPhoneHistoryButtons: (state) => settingChoice(state.phoneHistoryButtons, ['none', 'forward', 'both'], 'none'),
  getStartupBehavior: (state) => settingChoice(state.startupBehavior, ['loadAllTabs', 'restoreTabLoadState', 'loadLastActiveTab', 'loadLandingPage', 'emptySession'], 'loadLastActiveTab'),
  getDefaultCommentOrder: (state) => settingChoice(state.defaultCommentOrder, ['video', 'top', 'newest'], 'video'),
  getNewTabPosition: (state) => settingChoice(state.newTabPosition, ['end', 'afterCurrent', 'afterCurrentInOrder'], 'afterCurrentInOrder'),
  getTabCloseFocus: (state) => settingChoice(state.tabCloseFocus, ['lastActiveTab', 'nextTab', 'previousTab'], 'lastActiveTab'),
  getTabBarPosition: (state) => settingChoice(state.tabBarPosition, ['top', 'bottom', 'left', 'right'], 'top'),
  getTabLoadingIndicator: (state) => settingChoice(state.tabLoadingIndicator, ['bar', 'dot'], 'bar'),
  getNotificationMode: (state) => settingChoice(state.notificationMode, ['both', 'inApp', 'system', 'off'], 'both'),
  getToastPosition: (state) => settingChoice(state.toastPosition, ['bottom-left', 'bottom-center', 'bottom-right', 'top-left', 'top-center', 'top-right'], 'bottom-center'),
  getDateFormat: (state) => settingChoice(state.dateFormat, ['locale', 'MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD', 'YYYY/MM/DD', 'DD.MM.YYYY', 'MM.DD.YYYY'], 'locale'),
  getTimeFormat: (state) => settingChoice(state.timeFormat, ['locale', '12-hour', '24-hour'], 'locale'),
  getTranslationModelDownloads: (state) => settingChoice(state.translationModelDownloads, ['always', 'manual', 'ask'], 'manual'),

  // The focus, subscription, and data pickers, the same way. A broken daily
  // limit would show its extra rows while never limiting, a tiny auto-refresh
  // interval would refresh in a loop, and a list that isn't one would crash
  // the readers that call `includes` on it.
  getGrayscaleMode: (state) => settingChoice(state.grayscaleMode, ['off', 'always', 'bedtime', 'limit'], 'off'),
  getGrayscaleScope: (state) => settingChoice(state.grayscaleScope, ['app', 'content', 'notDownloaded'], 'app'),
  getDailyWatchTimeLimit: (state) => Number(settingChoice(String(state.dailyWatchTimeLimit ?? ''), ['0', '15', '30', '45', '60', '90', '120', '180', '240', '300', '360', '480'], '0')),
  getDailyWatchTimeLimitDevices: (state) => settingChoice(state.dailyWatchTimeLimitDevices, ['all', 'local'], 'all'),
  getDailyShortsLimit: (state) => Number(settingChoice(String(state.dailyShortsLimit ?? ''), ['0', '5', '10', '15', '20', '30', '45', '60', '90', '120'], '0')),
  getDailyLimitAction: (state) => settingChoice(state.dailyLimitAction, ['remind', 'pause', 'fit'], 'pause'),
  getBreakReminderInterval: (state) => Number(settingChoice(String(state.breakReminderInterval ?? ''), ['0', '15', '30', '45', '60', '90', '120', '180'], '0')),
  getBreakReminderAction: (state) => settingChoice(state.breakReminderAction, ['remind', 'pause'], 'pause'),
  getBedtimeStart: (state) => settingChoice(state.bedtimeStart, BEDTIME_TIMES, '22:00'),
  getBedtimeEnd: (state) => settingChoice(state.bedtimeEnd, BEDTIME_TIMES, '06:00'),
  getSearchMinimumViews: (state) => Number(settingChoice(String(state.searchMinimumViews ?? ''), ['0', '100', '1000', '10000', '100000', '1000000'], '0')),
  getAiVideoSummaryMode: (state) => settingChoice(state.aiVideoSummaryMode, ['hide', 'collapsed', 'expanded'], 'hide'),
  getVideoCardAiSummaries: (state) => settingChoices(state.videoCardAiSummaries, ['menu', 'hover']),
  getVideoDescriptionMode: (state) => settingChoice(state.videoDescriptionMode, ['hide', 'collapsed', 'expanded'], 'collapsed'),
  getBlockedItemsMode: (state) => settingChoice(state.blockedItemsMode, ['hide', 'blur', 'show'], 'hide'),
  // The slider's wider range stays, so a count synced from there still acts;
  // RSS feeds list fewer per channel and their refresh clamps to what it has.
  getOnlyShowLatestFromChannelNumber: (state) => settingNumber(state.onlyShowLatestFromChannelNumber, 1, 30, 1),
  getSubscriptionFeedAutoRefreshInterval: (state) => settingChoice(String(state.subscriptionFeedAutoRefreshInterval ?? ''), ['0', '1800000', '3600000', '7200000', '14400000', '21600000', '28800000'], '0'),
  getSubscriptionShortsAutoRefreshInterval: (state) => settingChoice(String(state.subscriptionShortsAutoRefreshInterval ?? ''), ['0', '1800000', '3600000', '7200000', '14400000', '21600000', '28800000'], '0'),
  getSubscriptionLiveAutoRefreshInterval: (state) => settingChoice(String(state.subscriptionLiveAutoRefreshInterval ?? ''), ['0', '1800000', '3600000', '7200000', '14400000', '21600000', '28800000'], '0'),
  getSubscriptionPostsAutoRefreshInterval: (state) => settingChoice(String(state.subscriptionPostsAutoRefreshInterval ?? ''), ['0', '1800000', '3600000', '7200000', '14400000', '21600000', '28800000'], '0'),
  getRssFeedsAutoRefreshInterval: (state) => settingChoice(String(state.rssFeedsAutoRefreshInterval ?? ''), ['0', '1800000', '3600000', '7200000', '14400000', '21600000', '28800000'], '0'),
  getPlatformFeedAutoRefreshInterval: (state) => settingChoice(String(state.platformFeedAutoRefreshInterval ?? ''), ['0', '1800000', '3600000', '7200000', '14400000', '21600000', '28800000'], '0'),
  // The main process acts on these too and normalizes them the same way.
  getRemovedVideoRetentionDays: (state) => normalizeRemovedVideoRetentionDays(state.removedVideoRetentionDays),
  getRemovedVideoCheckIntervalHours: (state) => normalizeRemovedVideoCheckIntervalHours(state.removedVideoCheckIntervalHours),
  getSubscriptionFeedsRefreshedTogether: (state) => settingChoices(state.subscriptionFeedsRefreshedTogether, ['videos', 'shorts', 'live', 'posts', 'platforms', 'feeds']),
  getNewSubscriptionFeedExcludedTypes: (state) => settingChoices(state.newSubscriptionFeedExcludedTypes, ['videos', 'shorts', 'live', 'posts', 'platforms', 'feeds']),
  getScheduledBackupInterval: (state) => normalizeScheduledBackupInterval(state.scheduledBackupInterval),
  getScheduledBackupKeepCount: (state) => normalizeScheduledBackupKeepCount(state.scheduledBackupKeepCount),
  // Already normalized where it acts; the getter applies it so the slider
  // shows the value that acts instead of the saved one.
  getYtDlpPlaybackCacheMaxEntrySize: (state) => normalizeYtDlpPlaybackCacheMaxEntrySize(state.ytDlpPlaybackCacheMaxEntrySize),
  // The advanced and external-software pickers, the same way. A broken cookie
  // source is not `none`, so its settings showed the browser-cookie and
  // cookie-uses rows while no cookies were used, and the other broken
  // choices left their pickers empty while acting as the default. Values
  // another platform offers, such as browser cookies, stay known here.
  getVideoPlaybackEngine: (state) => settingChoice(state.videoPlaybackEngine, ['yt-dlp'], 'built-in'),
  getYtDlpSource: (state) => settingChoice(state.ytDlpSource, ['managed'], 'system'),
  getYtDlpChannel: (state) => settingChoice(state.ytDlpChannel, ['nightly', 'master'], 'stable'),
  getYtDlpPlaybackAuthMode: (state) => settingChoice(state.ytDlpPlaybackAuthMode, ['file', 'browser'], 'none'),
  getYtDlpFfmpegSource: (state) => settingChoice(state.ytDlpFfmpegSource, ['managed'], 'system'),
  getExternalSoftwareUpdateMode: (state) => settingChoice(
    state.externalSoftwareUpdateMode,
    ['automatic', 'ask', 'manual'],
    process.env.IS_ELECTRON ? 'automatic' : 'ask'
  ),
  // The rest of the advanced pickers, the same way. A broken external
  // player was not none, so its rows and menu entries showed while the
  // main process refused to launch it; a cookie browser that was not text
  // broke the section that names it; a broken proxy protocol left its
  // picker empty while that protocol went to the proxy. The main and
  // native processes read the saved values through the same choices, so
  // what shows is what acts.
  getExternalPlayer: (state) => settingChoice(state.externalPlayer, EXTERNAL_PLAYER_CHOICES, ''),
  getYtDlpPlaybackCookiesBrowser: (state) =>
    normalizeYtDlpCookieBrowser(state.ytDlpPlaybackCookiesBrowser),
  getProxyProtocol: (state) => settingChoice(state.proxyProtocol, PROXY_PROTOCOL_CHOICES, 'socks5'),
  // The host and port fields keep showing the saved text, even a broken
  // one, so it can be repaired and cleared while typing; every process
  // that acts on them reads them through the same normalizers instead.
  // A saved value that is not text at all has nothing to show or repair.
  getProxyHostname: (state) => typeof state.proxyHostname === 'string'
    ? state.proxyHostname
    : normalizeProxyHostname(state.proxyHostname),
  getProxyPort: (state) => typeof state.proxyPort === 'string'
    ? state.proxyPort
    : normalizeProxyPort(state.proxyPort),

  // The privacy, voice-over, and download pickers, the same way. A broken
  // watched-progress mode saved progress without being `auto`, a broken
  // external-link choice opened links, and a week start no picker offers
  // emptied the current week's watch time, each behind an empty picker.
  // Values another platform offers stay known: every concurrent-download
  // count the queue runs is in its picker, and the unmetered condition an
  // Android sync can hold stays known on desktop. The main process reads
  // the download values through the same normalizers.
  getStatsWeekStartsOn: (state) => settingChoice(String(state.statsWeekStartsOn ?? ''), ['0', '1', '2', '3', '4', '5', '6'], '1'),
  getWatchedProgressSavingMode: (state) => settingChoice(state.watchedProgressSavingMode, ['auto', 'semi-auto', 'never'], 'auto'),
  getExternalLinkHandling: (state) => settingChoice(state.externalLinkHandling, ['openLinkAfterPrompt', 'doNothing'], ''),
  getHistoryRetentionDays: (state) => settingRetentionDays(state.historyRetentionDays),
  getSearchHistoryRetentionDays: (state) => settingRetentionDays(state.searchHistoryRetentionDays),
  getVoiceOverTranslationLanguage: (state) => settingChoice(state.voiceOverTranslationLanguage, ['en', 'ru', 'kk'], 'en'),
  getYtDlpMaxConcurrentDownloads: (state) => normalizeDownloadConcurrency(state.ytDlpMaxConcurrentDownloads),
  getYtDlpDownloadBandwidthLimit: (state) => String(normalizeDownloadBandwidth(state.ytDlpDownloadBandwidthLimit)),
  getYtDlpAutomaticDownloadConditions: (state) => settingChoices(state.ytDlpAutomaticDownloadConditions, ['unmetered', 'charging']),

  // Only Android reports metered networks, so `metered` stays off elsewhere.
  getUseDataSaverThumbnails: (_state, getters) => getters.getThumbnailDataSaverMode === 'always' ||
    (getters.getThumbnailDataSaverMode === 'metered' && networkMetered.value),

  getFullscreenActions: (state) => normalizeFullscreenActions(state.fullscreenActions),
  getMediaNotificationControls: (state) => normalizeMediaNotificationButtons(state.mediaNotificationControls),
  getFloatingMiniPlayerControls: (state) => normalizeFloatingMiniPlayerControls(state.floatingMiniPlayerControls),
  getPhoneMiniPlayerControls: (state) => normalizePhoneMiniPlayerControls(state.phoneMiniPlayerControls),
  getSubscriptionTabs: (state) => normalizeSubscriptionTabs(state.subscriptionTabs),
  getControlBarButtons: (state) => getShownControlBarButtons(state.controlBarButtons),
  getPlayerMenuControls: (state) => normalizePlayerMenuControls(state.playerMenuControls),
  getHiddenPlayerMenuControls: (state) => withoutControlBarButtons(
    normalizeHiddenPlayerMenuControls(state.hiddenPlayerMenuControls),
    getShownControlBarButtons(state.controlBarButtons)
  ),
  getQuickSettings: (state) => normalizeQuickSettings(state.quickSettings),

  // Lists the navigation and the playlist pages read on sight, so a saved
  // value that is not a list of usable entries shows as those entries.
  getPinnedChannels: (state) => normalizePinnedChannels(state.pinnedChannels),
  getPinnedChannelMetadata: (state) => normalizePinnedChannelMetadata(state.pinnedChannelMetadata),
  getFollowedChannels: (state) => normalizeFollowedChannels(state.followedChannels),
  getFollowedRssFeeds: (state) => normalizeFollowedRssFeeds(state.followedRssFeeds),
  getPinnedPlaylistIds: (state) => normalizeIds(state.pinnedPlaylistIds),
  getPinnedSubscriptionGroupIds: (state) => normalizeIds(state.pinnedSubscriptionGroupIds),
  getUserPlaylistsPinnedIds: (state) => normalizeIds(state.userPlaylistsPinnedIds),
  getUserPlaylistsCustomOrder: (state) => normalizeIds(state.userPlaylistsCustomOrder),
  getTwitchAutoplayLiveChannels: (state) => normalizeIds(state.twitchAutoplayLiveChannels),
  // Sources that aren't offered now stay excluded, so unknown IDs stay.
  getSearchExcludedSources: (state) => normalizeIds(state.searchExcludedSources),
  // A value that is not a list names no choice, as where cookies are used.
  getYtDlpCookieUses: (state) => Array.isArray(state.ytDlpCookieUses)
    ? settingChoices(state.ytDlpCookieUses, [...YT_DLP_COOKIE_USES])
    : [...DEFAULT_YT_DLP_COOKIE_USES],

  // The SponsorBlock categories, each as its picker and the player read it.
  ...Object.fromEntries([
    'sponsorBlockSponsor', 'sponsorBlockSelfPromo', 'sponsorBlockInteraction',
    'sponsorBlockIntro', 'sponsorBlockOutro', 'sponsorBlockRecap',
    'sponsorBlockHook', 'sponsorBlockMusicOffTopic', 'sponsorBlockFiller',
    'sponsorBlockHighlight',
  ].map(settingId => [
    defaultGetterId(settingId),
    (state) => normalizeSponsorBlockCategory(state[settingId], settingId),
  ])),

  getNavigationItems: (state) => normalizeNavigationItems(state.navigationItems),

  getWatchPageLayout: (state) => normalizeWatchPageLayout(state.watchPageLayout),

  /** What decides which pages can open, for `filterAvailableNavigationItems` */
  getNavigationAvailability: (state, getters) => ({
    supportsLocalApi: !!process.env.SUPPORTS_LOCAL_API,
    backendPreference: getters.getBackendPreference,
    backendFallback: state.backendFallback,
    showWatchStats: state.rememberHistory && state.enableWatchStats,
    supportsYtDlp,
    enableTwitchPage: getters.getEnableTwitchPage,
    enableTimestampNotes: state.enableTimestampNotes,
  }),

  getLandingPage: (state, getters) => resolveLandingPage(
    state.landingPage,
    filterAvailableNavigationItems(getters.getNavigationItems, getters.getNavigationAvailability)
  ),

  // A separate profile keeps the YouTube playlists it saved to itself.
  getPlaylistBookmarks: (state, _getters, _rootState, rootGetters) => {
    const bookmarks = rootGetters.getActiveDataScope === null
      ? state.playlistBookmarks
      : rootGetters.getActiveProfile.playlistBookmarks
    return Array.isArray(bookmarks) ? bookmarks : []
  },

  getPlaylistBookmark: (_state, getters) => (playlistId) => {
    return getters.getPlaylistBookmarks.find(bookmark => bookmark?.playlist?.id === playlistId)
  },

  // These parsed variants are cached by Vuex,
  // so that list items don't each have to parse the JSON strings themselves

  getChannelsHiddenParsed: (state) => normalizeChannelsHidden(state.channelsHidden),

  /** Set of the `name` values in `channelsHidden` for cheap exact-match lookups */
  getChannelsHiddenNames: (_state, getters) => {
    return new Set(getters.getChannelsHiddenParsed.map((ch) => ch.name))
  },

  /** @returns {{ videoId: string, title: string, author: string, hiddenAt?: number }[]} */
  getVideosHiddenParsed: (state) => normalizeVideosHidden(state.videosHidden),

  /** Set of the hidden video IDs for cheap lookups */
  getVideosHiddenIds: (_state, getters) => {
    return new Set(getters.getVideosHiddenParsed.map(video => video.videoId))
  },

  /** Only showing important notifications moves progress to the progress bar */
  getEffectiveShowProgressBarToast: (state) => {
    return state.showProgressBarToast && !state.onlyShowImportantToasts
  },

  /** Whether the block lists hide or blur what they match */
  getBlockListsActive: (_state, getters) => {
    return getters.getBlockedItemsMode !== 'show'
  },

  getActiveChannelsHidden: (_state, getters) => {
    return getters.getBlockListsActive ? getters.getChannelsHiddenParsed : []
  },

  getActiveChannelsHiddenNames: (_state, getters) => {
    return getters.getBlockListsActive ? getters.getChannelsHiddenNames : new Set()
  },

  getActiveVideosHiddenIds: (_state, getters) => {
    return getters.getBlockListsActive ? getters.getVideosHiddenIds : new Set()
  },

  /** Lowercased for case-insensitive matching */
  getForbiddenTitlesParsed: (state) => {
    return [...new Set(normalizeForbiddenTitles(state.forbiddenTitles).map(title => title.toLowerCase()))]
  },

  getActiveForbiddenTitles: (_state, getters) => {
    return getters.getBlockListsActive ? getters.getForbiddenTitlesParsed : []
  },

  /** Lists keep block list matches and blur them instead of removing them */
  getBlurBlockedItemsActive: (_state, getters) => {
    return getters.getBlockedItemsMode === 'blur'
  },

  /** Hidden channels that lists remove; autoplay and navigation use `getActiveChannelsHiddenNames` */
  getChannelsHiddenNamesToRemove: (_state, getters) => {
    return getters.getBlurBlockedItemsActive ? new Set() : getters.getActiveChannelsHiddenNames
  },

  /** Hidden videos that lists remove; autoplay uses `getActiveVideosHiddenIds` */
  getVideosHiddenIdsToRemove: (_state, getters) => {
    return getters.getBlurBlockedItemsActive ? new Set() : getters.getActiveVideosHiddenIds
  },

  /** Forbidden text that lists remove; autoplay and navigation use `getActiveForbiddenTitles` */
  getForbiddenTitlesToRemove: (_state, getters) => {
    return getters.getBlurBlockedItemsActive ? [] : getters.getActiveForbiddenTitles
  },

  // The shared settings, also while the active profile has its own
  getTransferableSettings: (state) => {
    return getTransferableSettings({ ...state, ...state.profileSettingsState.shared })
  },

  /** The own settings of a profile, or null if it uses the shared settings */
  getProfileOwnSettings: (state) => (profileId) => {
    const settings = ownSettingsOf(state.profileSettingsState.overrides, profileId)
    return isPlainObject(settings) ? settings : null
  },

  /** The profile whose own settings show, or null while the shared settings do */
  getProfileSettingsTarget: (state) => state.profileSettingsState.applied,

  /** Whether the active profile gives the setting its own value */
  isSettingProfileSpecificValue: (state) => (settingId) => (
    state.profileSettingsState.applied !== null && Object.hasOwn(state.profileSettingsState.shared, settingId)
  ),
}

// The sync server snapshot holds the last synced state of the library and can
// take several megabytes. Startup reads the settings without it, and the sync
// loads it before its first use, see `whenSyncServerSnapshotLoaded`.
let syncServerSnapshotLoaded = false
let syncServerSnapshotRevision = 0
/** @type {Promise<void> | null} */
let syncServerSnapshotLoad = null
/** @type {((value: string) => void) | null} */
let commitLoadedSyncServerSnapshot = null
/** The data scope whose seen marks the store holds, once they were read */
let seenMarksReadScope

/**
 * Resolves once the store holds the saved sync server snapshot, loading it
 * if no value was committed yet. Read it only after this.
 * @returns {Promise<void>}
 */
export function whenSyncServerSnapshotLoaded() {
  // Without loaded settings there is nothing to sync.
  if (syncServerSnapshotLoaded || !commitLoadedSyncServerSnapshot) return Promise.resolve()
  const commitSnapshot = commitLoadedSyncServerSnapshot
  syncServerSnapshotLoad ??= (async () => {
    const revision = syncServerSnapshotRevision
    const value = await DBSettingHandlers.findValue('syncServerSnapshot')
    // A value committed meanwhile, saved or from another window, is newer.
    if (revision === syncServerSnapshotRevision) commitSnapshot(value ?? DEFAULT_SETTINGS.syncServerSnapshot)
  })().finally(() => {
    // A failed read is tried again by the next sync.
    syncServerSnapshotLoad = null
  })
  return syncServerSnapshotLoad
}

/**
 * Takes the sync server snapshot that another window saved last, if its
 * broadcast hasn't reached this window yet. A sync merges against it, and a
 * stale one would undo that window's baselines. Call it with the sync lock held.
 * @returns {Promise<void>}
 */
export async function catchUpSyncServerSnapshot() {
  if (!process.env.IS_ELECTRON || !commitLoadedSyncServerSnapshot) return
  const commitSnapshot = commitLoadedSyncServerSnapshot
  // Newer than any broadcast this window applied, and committed before it
  // handles another, so the preload drops the older ones still on their way.
  const newer = await window.ftElectron.findNewerSetting('syncServerSnapshot')
  if (newer) commitSnapshot(typeof newer.value === 'string' ? newer.value : DEFAULT_SETTINGS.syncServerSnapshot)
}

const customMutations = {
  // A saved sync value that is not a string is no value: a number token
  // would read as signed in (`token !== ''`), a number username or URL
  // crashes the sync settings (`startsWith`/`trim`), and a number privacy
  // key or salt passes the saved-key checks, then fails every encrypted
  // sync without prompting for the passphrase. The URL falls back to empty,
  // not the default server, so a saved token is never sent somewhere the
  // user did not name. The PeerTube search server and the RSSHub instance
  // are the same: their settings fields call `trim` on the saved value, as
  // SponsorBlock does on its user ID, and a truthy non-string generated ID
  // would show as set and be hashed as the ID. A real string keeps its
  // exact value, spaces and all.
  ...Object.fromEntries([
    'syncServerUrl', 'syncServerUsername', 'syncServerToken',
    'syncServerDeviceId', 'syncServerDeviceName', 'syncServerPrivacyKey',
    'syncServerPrivacySalt', 'syncServerExpiredSession',
    'syncServerTokenRotation', 'peerTubeSearchServer',
    'sponsorBlockUserId', 'sponsorBlockGeneratedUserId', 'rssHubInstance',
  ].map(settingId => [defaultMutationId(settingId), (state, value) => {
    assignSharedSetting(state, settingId, typeof value === 'string' ? value : '')
  }])),
  setSyncServerPrivacyMode: (state, value) => {
    assignSharedSetting(state, 'syncServerPrivacyMode', typeof value === 'string' ? value : 'unknown')
  },
  setSyncServerSnapshot: (state, value) => {
    state.syncServerSnapshot = typeof value === 'string' ? value : DEFAULT_SETTINGS.syncServerSnapshot
    syncServerSnapshotLoaded = true
    syncServerSnapshotRevision++
  },
  setPreferredCaptionLocale: (state, value) => {
    assignSharedSetting(state, 'preferredCaptionLocale', normalizeYouTubeCaptionLanguageCode(value))
  },
  setTabBarPosition: (state, value) => {
    assignSharedSetting(state, 'tabBarPosition', normalizeTabBarPosition(value))
  },
  // Each takes a saved value, which replaces the marks.
  ...Object.fromEntries(Object.entries(SEEN_MARK_KINDS).map(([setting, kind]) => [defaultMutationId(setting), (state, value) => {
    state[setting] = seenMarksState(kind, value)
  }])),
  // Takes what a merge of the marks in `setting` changed, see `SeenMarkChanges`.
  applySeenMarkChanges: (state, { setting, changes }) => {
    state[setting] = withSeenMarkChanges(SEEN_MARK_KINDS[setting], state[setting], changes)
  },

  // The own settings of each profile that has them, by profile ID
  setProfileSettingsList: (state, profiles) => {
    state.profileSettingsState.overrides = profiles
  },

  // `settings` is null when the profile uses the shared settings.
  setProfileOwnSettings: (state, { profileId, settings }) => {
    if (isPlainObject(settings)) state.profileSettingsState.overrides[profileId] = withPendingProfileEdits(profileId, settings)
    else delete state.profileSettingsState.overrides[profileId]
  },

  /** Shows an edit of a profile's own setting before it is saved */
  setProfileSettingValue: (state, { profileId, settingId, value }) => {
    const settings = ownSettingsOf(state.profileSettingsState.overrides, profileId)
    if (!isPlainObject(settings)) return
    if (value === undefined) delete settings[settingId]
    else settings[settingId] = value
  },

  // Takes a plan from `planProfileSettings`.
  applyProfileSettings: (state, { applied, shared, values }) => {
    state.profileSettingsState.applied = applied
    state.profileSettingsState.shared = shared
    Object.assign(state, values)
  },
}

function updateValidatedSetting(commit, settingId, value) {
  const target = settingTarget(settingId)
  if (target !== null) return updateProfileSetting(commit, target, settingId, value)
  return settingWrites.track(settingId, async () => {
    await saveSettingEdit(commit, settingId, () => DBSettingHandlers.upsert(settingId, value))
    commit(defaultMutationId(settingId), value)
  }).then(() => true, error => {
    console.error(error)
    return false
  })
}

/**
 * Runs `persist` inside a lock all windows share for `settingId`, so
 * read-modify-write updates cannot interleave.
 * @param {string} settingId
 * @param {() => Promise<void>} persist
 * @returns {Promise<boolean>} whether the update was saved
 */
function runLockedSettingUpdate(settingId, persist) {
  return withLock(`opentubex-setting-${settingId}`, persist).then(() => true, error => {
    console.error(error)
    return false
  })
}

/**
 * Applies `update` to the saved bookmarks. Every bookmark write, including
 * sync's, reads and writes inside one lock shared by all windows, so
 * concurrent edits build on each other instead of overwriting each other.
 * @param {Function} commit
 * @param {(bookmarks: any[]) => any[]} update
 */
function updateSavedPlaylistBookmarks(commit, update) {
  const persist = async () => {
    // Read the datastore, as the broadcast of another window's edit may still be on its way.
    const saved = await DBSettingHandlers.findValue('playlistBookmarks')
    const bookmarks = update(Array.isArray(saved) ? saved : [])
    await DBSettingHandlers.upsert('playlistBookmarks', bookmarks)
    commit('setPlaylistBookmarks', bookmarks)
  }
  return runLockedSettingUpdate('playlistBookmarks', persist)
}

/** Applies `update` to a separate profile's own bookmarks, or with a null scope to the shared ones. */
function updatePlaylistBookmarksOf(scope, commit, update) {
  if (scope === null) return updateSavedPlaylistBookmarks(commit, update)
  // Like the shared bookmarks, edits read the saved list inside a lock all windows share.
  return runLockedSettingUpdate(`playlistBookmarks-${scope}`, async () => {
    const profile = (await DBProfileHandlers.find()).find(profile => profile._id === scope)
    if (profile?.separate !== true) throw new Error('The separate profile is gone')
    const bookmarks = update(Array.isArray(profile.playlistBookmarks) ? profile.playlistBookmarks : [])
    const saved = await DBProfileHandlers.updatePlaylistBookmarks(scope, bookmarks)
    if (saved === null) throw new Error('The separate profile is gone')
    commit('setProfilePlaylistBookmarks', { profileId: scope, playlistBookmarks: saved.playlistBookmarks })
  })
}

/** The playlists that the shared bookmarks or a separate profile's still save */
async function savedPlaylistBookmarkIds() {
  const ids = new Set()
  const add = bookmarks => Array.isArray(bookmarks) && bookmarks.forEach(bookmark => ids.add(bookmark?.playlist?.id))
  add(await DBSettingHandlers.findValue('playlistBookmarks'))
  for (const profile of await DBProfileHandlers.find()) {
    if (profile.separate === true) add(profile.playlistBookmarks)
  }
  return ids
}

/**
 * Settings that show an edit before it is saved, so a quick second choice in a
 * list starts from the first, with the function that normalizes their values.
 * @type {Record<string, (value: any) => any>}
 */
const ORDERED_SETTINGS = {
  fullscreenActions: normalizeFullscreenActions,
  mediaNotificationControls: normalizeMediaNotificationButtons,
  floatingMiniPlayerControls: normalizeFloatingMiniPlayerControls,
  phoneMiniPlayerControls: normalizePhoneMiniPlayerControls,
  disabledPlatforms: value => value,
  searchExcludedSources: normalizeIds,
  userPlaylistsCustomOrder: normalizeIds,
  subscriptionTabs: normalizeSubscriptionTabs,
  controlBarButtons: normalizeControlBarButtons,
  playerMenuControls: normalizePlayerMenuControls,
  hiddenPlayerMenuControls: normalizeHiddenPlayerMenuControls,
  quickSettings: normalizeQuickSettings,
  quickPlaybackSpeedBarOptions: value => value,
  navigationItems: normalizeNavigationItems,
  watchPageLayout: normalizeWatchPageLayout,
  subscribedChannelsCustomOrder: value => value,
  materialSeedColor: normalizeMaterialSeedColor,
  signalAccentColor: normalizeSignalAccentColor,
  mainColor: value => resolveColor(value, 'Red'),
  secColor: value => resolveColor(value, 'Blue'),
}

/** @type {Record<string, (value: any) => any>} */
const VALIDATED_SETTINGS = {
  preferredCaptionLocale: normalizeYouTubeCaptionLanguageCode,
  appFont: normalizeAppFont,
  tabBarPosition: normalizeTabBarPosition,
}

// Settings that several windows can edit at the same time, such as lists. Their
// updaters take a new value (sync, imports) or a function that edits the saved
// one, so that renewed Odysee tokens, for example, can't bring back a sign-in
// that another window ended.
const SHARED_LIST_SETTINGS = [
  'pinnedPlaylistIds', 'pinnedSubscriptionGroupIds', 'userPlaylistsPinnedIds', 'playlistGroups', 'subscriptionGroups',
  'timestampNotes', 'followedRssFeeds', 'followedChannels', 'odyseeAccount', 'twitchAutoplayLiveChannels',
  'channelsHidden', 'videosHidden', 'forbiddenTitles', 'sponsorBlockChannelWhitelist',
  'channelPlaybackSpeeds', 'channelVideoQualities', 'channelAudioTracks', 'channelSubtitlesStates', 'channelVolumes',
  'channelVolumeBoosts', 'seenNewSettings', 'syncServerSettingsExcluded',
]

const updateOptimisticSetting = createOptimisticSettingUpdater()

function updateOrderedSetting(commit, settings, settingId, value) {
  const target = settingTarget(settingId)
  if (target !== null) return updateProfileSetting(commit, target, settingId, value, true)
  return settingWrites.track(settingId, () => updateOptimisticSetting(settingId, value, {
    // The shared value, also while the active profile replaces it, so a failed
    // write restores it rather than the profile's.
    read: () => sharedSettingValue(settings, settingId),
    commit: nextValue => commit(defaultMutationId(settingId), nextValue),
    persist: nextValue => saveSettingEdit(commit, settingId, () => DBSettingHandlers.upsert(settingId, nextValue)),
  })).then(() => true).catch(error => {
    console.error(error)
    return false
  })
}

const editSavedSetting = createSavedSettingEditor()

/**
 * Applies `update` to a setting that other windows can change at the same
 * time. A function derives the new value from the current one, so the edit
 * keeps what other windows saved meanwhile. A value (imports, resets) replaces it.
 * @template T
 * @param {Function} commit
 * @param {Record<string, any>} settings
 * @param {string} settingId
 * @param {T | ((value: T) => T)} update
 * @returns {Promise<boolean>} whether the edit was saved
 */
function updateSharedSetting(commit, settings, settingId, update) {
  const edit = typeof update === 'function' ? update : () => update
  return settingWrites.track(settingId, () => editSavedSetting(settingId, edit, {
    read: () => sharedSettingValue(settings, settingId),
    commit: value => commit(defaultMutationId(settingId), value),
    readSaved: async () => (await DBSettingHandlers.findValue(settingId)) ?? structuredClone(DEFAULT_SETTINGS[settingId]),
    write: value => saveSettingEdit(commit, settingId, () => DBSettingHandlers.upsert(settingId, value)),
    lock: run => withLock(`opentubex-setting-${settingId}`, run),
  })).then(() => true, error => {
    console.error(error)
    return false
  })
}

/**
 * A block list edit derives the new list from the saved JSON string. It
 * starts from the usable entries, so an edit repairs a saved value that is
 * not a list instead of failing on it; a value given whole (sync, imports)
 * is saved as it is and normalized where it is read.
 * @param {Function} commit
 * @param {object} settings
 * @param {string} settingId
 * @param {(value: unknown) => object[] | string[]} normalize
 * @param {unknown} update
 */
function updateBlockListSetting(commit, settings, settingId, normalize, update) {
  const edit = typeof update === 'function'
    ? saved => update(JSON.stringify(normalize(saved)))
    : update
  return updateSharedSetting(commit, settings, settingId, edit)
}

/**
 * Like a block list edit, for a saved list that is not a JSON string: the
 * edit starts from the usable entries, so it repairs a saved value that is
 * not a list instead of failing on it.
 * @param {Function} commit
 * @param {object} settings
 * @param {string} settingId
 * @param {(value: unknown) => object[] | string[]} normalize
 * @param {unknown} update
 */
function updateNormalizedSetting(commit, settings, settingId, normalize, update) {
  const edit = typeof update === 'function'
    ? saved => update(normalize(saved))
    : update
  return updateSharedSetting(commit, settings, settingId, edit)
}

let androidProxyUpdate = Promise.resolve()

const customActions = {
  /**
   * Shows `value` without saving it, as while a slider moves. The setting's own
   * mutation changes the shared value, and a profile with its own settings saves
   * no value that equals the shared one.
   */
  previewSetting({ commit }, { settingId, value }) {
    const target = settingTarget(settingId)
    if (target === null) {
      commit(defaultMutationId(settingId), value)
      return
    }
    showPendingProfileEdit(commit, target, settingId, value, true)
    endPreviewsOnRelease(commit)
  },

  async updateSyncServerActivityClearedThrough({ commit }, value) {
    const persist = async () => {
      const cutoffs = { ...await DBSettingHandlers.findValue('syncServerActivityClearedThrough') }
      for (const [account, cutoff] of Object.entries(value)) {
        if (!cutoffs[account] || cutoff > cutoffs[account]) cutoffs[account] = cutoff
      }
      await DBSettingHandlers.upsert('syncServerActivityClearedThrough', cutoffs)
      commit('setSyncServerActivityClearedThrough', cutoffs)
    }
    // Read and merge inside the shared lock so stale windows cannot undo a
    // newer dismissal or drop another account's cutoff during concurrent clears.
    await withLock('opentubex-sync-server-activity-clear', persist)
  },
  ...Object.fromEntries(ANDROID_PROXY_SETTING_KEYS.filter(() => process.env.IS_CAPACITOR).map(settingId => [
    defaultUpdaterId(settingId),
    ({ commit, state }, value) => {
      // Serialize across fields so a fast host/port edit cannot restore stale values.
      androidProxyUpdate = androidProxyUpdate.then(async () => {
        await configureAndroidProxy({ ...state, [settingId]: value })
        // Native persistence is authoritative, including when the renderer's
        // database cannot save its copy of the settings.
        commit(defaultMutationId(settingId), value)
        await DBSettingHandlers.upsert(settingId, value)
        if (state.useProxy) {
          await ensureAndroidLocalNetworkAccess({ hostname: normalizeProxyHostname(state.proxyHostname), direct: true })
        }
      }).catch(error => {
        showToast({
          message: error?.code === 'LOCAL_ACCESS_DENIED'
            ? error.message
            : i18n.global.t('Settings.Proxy Settings["Error getting network information. Is your proxy configured properly?"]'),
          icon: ['fas', 'circle-exclamation'],
        })
      })
      return androidProxyUpdate
    }
  ])),
  waitForAndroidProxySettings: () => androidProxyUpdate,
  loadAndroidProxySettings: async ({ commit }) => {
    const settings = await readAndroidProxySettings()
    if (settings === null) return
    for (const settingId of ANDROID_PROXY_SETTING_KEYS) {
      commit(defaultMutationId(settingId), settings[settingId])
    }
  },
  // Marks go to the data scope active when they are made: a separate
  // profile's own, or the shared ones.
  async mergeSubscriptionSeenVideos({ dispatch }, update) {
    const scope = getDataScope()
    const changes = await DBSettingHandlers.mergeSeenVideos(update)
    if (scope === getDataScope()) await dispatch('applySeenMarkChanges', { setting: 'subscriptionSeenVideos', changes })
  },
  async mergeSubscriptionSeenPosts({ dispatch }, update) {
    const scope = getDataScope()
    const changes = await DBSettingHandlers.mergeSeenPosts(update)
    if (scope === getDataScope()) await dispatch('applySeenMarkChanges', { setting: 'subscriptionSeenPosts', changes })
  },
  /**
   * Shows the seen marks of the data scope a profile switch shows, which
   * clears the previous profile's first.
   * @returns {Promise<boolean>} whether they loaded
   */
  async grabSubscriptionSeenMarks({ commit }) {
    const scope = getDataScope()
    // Each read replaces the marks, which a profile load clears right before it.
    // They count as read again only once this read commits them.
    seenMarksReadScope = undefined
    if (scope === null && typeof DBSettingHandlers.findSeenMarks === 'function') {
      const entries = await DBSettingHandlers.findSeenMarks()
      if (scope !== getDataScope()) return true
      const byId = new Map(entries.map(entry => [entry._id, entry.value]))
      for (const setting of SCOPED_SEEN_MARK_SETTINGS) {
        commit(defaultMutationId(setting), byId.get(setting) ?? '[]')
      }
      seenMarksReadScope = scope
      return true
    }
    const values = await Promise.all(SCOPED_SEEN_MARK_SETTINGS.map(setting => DBSettingHandlers.findValue(seenMarksSettingId(setting, scope))))
    if (scope !== getDataScope()) return true
    SCOPED_SEEN_MARK_SETTINGS.forEach((setting, index) => commit(defaultMutationId(setting), values[index] ?? '[]'))
    seenMarksReadScope = scope
    return true
  },

  /**
   * Reads the seen marks again when their startup read failed. Syncs and feed
   * refreshes wait for this, as they would otherwise save the marks as empty.
   */
  async ensureSubscriptionSeenMarksLoaded({ dispatch }) {
    if (seenMarksReadScope === getDataScope()) return
    await dispatch('grabSubscriptionSeenMarks')
    if (seenMarksReadScope !== getDataScope()) throw new Error('The seen marks could not be loaded')
  },
  async mergeRssFeedSeenItems({ dispatch }, update) {
    const changes = await DBSettingHandlers.mergeSeenRssItems(update)
    await dispatch('applySeenMarkChanges', { setting: 'rssFeedSeenItems', changes })
  },
  // Another window's newer update may arrive before this request's reply,
  // which the changes allow.
  applySeenMarkChanges({ commit }, { setting, changes }) {
    if (hasSeenMarkChanges(changes)) commit('applySeenMarkChanges', { setting, changes })
  },
  // Saves an edit of a synced value that is not a setting, such as the custom themes.
  saveSyncSettingEdit: ({ commit }, { settingId, save }) => saveSettingEdit(commit, settingId, save),
  ...Object.fromEntries(Object.entries(ORDERED_SETTINGS).map(([settingId, normalize]) => [
    defaultUpdaterId(settingId),
    ({ commit, state }, value) => updateOrderedSetting(commit, state, settingId, normalize(value))
  ])),
  ...Object.fromEntries(Object.entries(VALIDATED_SETTINGS).map(([settingId, normalize]) => [
    defaultUpdaterId(settingId),
    ({ commit }, value) => updateValidatedSetting(commit, settingId, normalize(value))
  ])),
  ...Object.fromEntries(SHARED_LIST_SETTINGS.map(settingId => [
    defaultUpdaterId(settingId),
    ({ commit, state }, update) => updateSharedSetting(commit, state, settingId, update)
  ])),
  // The lists whose edits start from the usable saved entries, so an edit
  // repairs a saved value that is not a list instead of failing on it; these
  // replace the plain shared updaters above for the same settings
  ...Object.fromEntries(Object.entries({
    pinnedPlaylistIds: normalizeIds,
    pinnedSubscriptionGroupIds: normalizeIds,
    userPlaylistsPinnedIds: normalizeIds,
    followedRssFeeds: normalizeFollowedRssFeeds,
    followedChannels: normalizeFollowedChannels,
    twitchAutoplayLiveChannels: normalizeIds,
  }).map(([settingId, normalize]) => [
    defaultUpdaterId(settingId),
    ({ commit, state }, update) => updateNormalizedSetting(commit, state, settingId, normalize, update)
  ])),
  ...Object.fromEntries(Object.entries({
    channelsHidden: normalizeChannelsHidden,
    videosHidden: normalizeVideosHidden,
    forbiddenTitles: normalizeForbiddenTitles,
  }).map(([settingId, normalize]) => [
    defaultUpdaterId(settingId),
    ({ commit, state }, update) => updateBlockListSetting(commit, state, settingId, normalize, update)
  ])),
  updatePinnedChannels: async ({ commit, state }, update) => {
    const previousIds = normalizePinnedChannels(state.pinnedChannels).map(channel => channel.id)
    if (!await updateNormalizedSetting(commit, state, 'pinnedChannels', normalizePinnedChannels, update)) return false
    // Only drop unpinned channels, as other windows may have pinned channels this one doesn't show yet.
    const pinnedIds = new Set(normalizePinnedChannels(state.pinnedChannels).map(channel => channel.id))
    const metadata = normalizePinnedChannelMetadata(state.pinnedChannelMetadata)
    const unpinnedIds = previousIds.filter(id => !pinnedIds.has(id) && metadata[id])
    if (unpinnedIds.length === 0) return true
    return updateSharedSetting(commit, state, 'pinnedChannelMetadata', saved => Object.fromEntries(
      Object.entries(normalizePinnedChannelMetadata(saved)).filter(([id]) => !unpinnedIds.includes(id))
    ))
  },
  refreshPinnedChannelMetadata: ({ commit, state }, { id, name, thumbnail }) => {
    const pin = normalizePinnedChannels(state.pinnedChannels).find(channel => channel.id === id)
    if (!pin) return
    const previous = normalizePinnedChannelMetadata(state.pinnedChannelMetadata)[id] ?? pin
    if ((name || previous.name) === previous.name && (thumbnail || previous.thumbnail) === previous.thumbnail) return
    // Missing details fall back to the saved ones, which another window may have refreshed.
    return updateSharedSetting(commit, state, 'pinnedChannelMetadata', saved => {
      const metadata = normalizePinnedChannelMetadata(saved)
      const current = metadata[id] ?? pin
      return { ...metadata, [id]: { name: name || current.name, thumbnail: thumbnail || current.thumbnail } }
    })
  },

  // Home customization edits build on the previous edit, so commit them before the save finishes.
  updateHomeSectionLayout: ({ commit, state }, value) => updateOrderedSetting(
    commit,
    state,
    'homeSectionLayout',
    value
  ),

  updateYtDlpAutomaticDownloadRules: ({ commit, state }, update) => {
    // Imports pass a write they authorized when the user started them.
    const authorizedWrite = update?.authorizedWrite
    if (authorizedWrite) update = update.value
    // Capture authorization during the gesture, before earlier saves can delay this one.
    const persist = process.env.IS_ELECTRON
      ? authorizedWrite ?? window.ftElectron.prepareAutomaticDownloadRulesWrite()
      : value => DBSettingHandlers.upsert('ytDlpAutomaticDownloadRules', value)
    // Apply every mutation to saved rules so later edits preserve intervening cleanups.
    pendingAutomaticDownloadRuleUpdate = pendingAutomaticDownloadRuleUpdate.then(async () => {
      if (persist === null) throw new Error('Automatic download rules require a user action')
      const value = typeof update === 'function' ? update(state.ytDlpAutomaticDownloadRules) : update
      await saveSettingEdit(commit, 'ytDlpAutomaticDownloadRules', () => persist(value))
      // Publish successful writes even if a later edit is queued and could fail.
      commit('setYtDlpAutomaticDownloadRules', value)
      return true
    }).catch(error => {
      console.error(error)
      return false
    })
    return settingWrites.track('ytDlpAutomaticDownloadRules', () => pendingAutomaticDownloadRuleUpdate)
  },

  savePlaylistBookmark: ({ dispatch }, bookmark) => dispatch('updateActivePlaylistBookmarks', bookmarks => [
    ...bookmarks.filter(entry => entry?.playlist?.id !== bookmark.playlist.id),
    bookmark,
  ]),

  /** Saves the playlists that a data scope hasn't saved yet, also by another window meanwhile. */
  addPlaylistBookmarks: ({ commit }, { scope, bookmarks: newBookmarks }) => updatePlaylistBookmarksOf(scope, commit, bookmarks => {
    const savedIds = new Set(bookmarks.map(entry => entry?.playlist?.id))
    return [...bookmarks, ...newBookmarks.filter(bookmark => !savedIds.has(bookmark.playlist.id))]
  }),

  removePlaylistBookmark: async ({ dispatch }, playlistId) => {
    const removed = await dispatch(
      'updateActivePlaylistBookmarks',
      bookmarks => bookmarks.filter(bookmark => bookmark?.playlist?.id !== playlistId)
    )
    if (!removed) return false
    await dispatch('unpinRemovedPlaylistBookmarks', [playlistId])
    return true
  },

  // Saving a playlist again should not bring back an old pin. Every profile shares the pins,
  // so one that still saves the playlist keeps it, as does one whose bookmarks can't be read.
  unpinRemovedPlaylistBookmarks: async ({ dispatch }, playlistIds) => {
    const savedIds = await savedPlaylistBookmarkIds().catch(error => {
      console.error(error)
      return null
    })
    if (savedIds === null) return
    const unsavedIds = new Set(playlistIds.filter(id => !savedIds.has(id)))
    if (unsavedIds.size === 0) return
    // Checks the saved pins, which can have one from another window that this one hasn't received yet.
    const unpin = ids => ids.some(id => unsavedIds.has(id)) ? ids.filter(id => !unsavedIds.has(id)) : ids
    await Promise.all([dispatch('updateUserPlaylistsPinnedIds', unpin), dispatch('updatePinnedPlaylistIds', unpin)])
  },

  // Applies `update` to the bookmarks of the active profile: a separate
  // profile's own, or the shared ones.
  updateActivePlaylistBookmarks: ({ commit, rootGetters }, update) =>
    updatePlaylistBookmarksOf(rootGetters.getActiveDataScope, commit, update),

  /**
   * Saves the reset of a data scope's watch statistics: the shared reset, or a
   * separate profile's. A null reset deletes a separate profile's. Another
   * window can save a newer one meanwhile, so with `pendingId` it only
   * acknowledges that pending reset, and with `replacingId` it only replaces
   * that reset.
   * @param {{ scope: string | null, reset: object | null, pendingId?: string, replacingId?: string }} payload
   */
  updateWatchStatsReset: ({ commit, dispatch }, { scope, reset, pendingId, replacingId }) => {
    const replaces = saved => (pendingId === undefined || (saved?.pending === true && saved.id === pendingId)) &&
      (replacingId === undefined || saved?.id === replacingId)
    if (scope === null) {
      return runLockedSettingUpdate('syncServerWatchStatsResetUpdate', async () => {
        if (replaces(await DBSettingHandlers.findValue('syncServerWatchStatsReset'))) {
          await dispatch('updateSyncServerWatchStatsReset', reset)
        }
      })
    }
    // Windows that show other separate profiles save theirs meanwhile.
    return runLockedSettingUpdate('syncServerScopedWatchStatsResets', async () => {
      const saved = await DBSettingHandlers.findValue('syncServerScopedWatchStatsResets')
      const resets = { ...(saved && typeof saved === 'object' ? saved : {}) }
      if (!replaces(resets[scope])) return
      if (reset) resets[scope] = reset
      else delete resets[scope]
      await DBSettingHandlers.upsert('syncServerScopedWatchStatsResets', resets)
      commit('setSyncServerScopedWatchStatsResets', resets)
    })
  },

  // Takes the new list (imports, resets) or a function that derives it from the
  // saved one (sync). These are the shared bookmarks, whichever profile is active.
  updatePlaylistBookmarks: ({ commit }, update) => updateSavedPlaylistBookmarks(
    commit,
    typeof update === 'function' ? update : () => update
  ),

  updateBaseTheme: ({ commit, rootGetters, state }, value) => updateOrderedSetting(
    commit,
    state,
    'baseTheme',
    resolveBaseTheme(value, 'system', rootGetters.getCustomThemes)
  ),

  updateSystemLightTheme: ({ commit, rootGetters, state }, value) => updateOrderedSetting(
    commit,
    state,
    'systemLightTheme',
    resolveSystemTheme(value, 'light', rootGetters.getCustomThemes)
  ),

  updateSystemDarkTheme: ({ commit, rootGetters, state }, value) => updateOrderedSetting(
    commit,
    state,
    'systemDarkTheme',
    resolveSystemTheme(value, 'dark', rootGetters.getCustomThemes)
  ),

  updateIconPack: async ({ commit, state }, value) => {
    if (!isIconPack(value)) return false
    const target = settingTarget('iconPack')
    // The active profile's own icons keep showing.
    const shown = target !== null || !isSettingReplaced('iconPack')
    if (shown && !await setIconPack(value)) return false
    // The profile's own pack is shown again once it is saved, see `applyActiveProfileSettings`.
    if (target !== null) {
      const saved = await updateProfileSetting(commit, target, 'iconPack', value)
      if (!saved && isIconPack(state.iconPack)) await setIconPack(state.iconPack)
      return saved
    }
    return settingWrites.track('iconPack', async () => {
      try {
        await saveSettingEdit(commit, 'iconPack', () => DBSettingHandlers.upsert('iconPack', value))
        commit('setIconPack', value)
        return true
      } catch (error) {
        // Show the pack of the settings that show now, which a profile switch
        // meanwhile can have changed.
        if (shown && isIconPack(state.iconPack)) {
          await setIconPack(state.iconPack)
        }
        console.error(error)
        return false
      }
    })
  },

  /**
   * Gives a profile its own settings, which start as the shared ones, or
   * deletes them so that it uses the shared settings again.
   * @param {{ profileId: string, enabled: boolean }} payload
   * @returns {Promise<boolean>} whether it was saved
   */
  setProfileOwnSettingsEnabled: ({ commit }, { profileId, enabled }) => {
    if (!canHaveOwnSettings(profileId)) return Promise.resolve(false)
    const id = profileSettingsId(profileId)
    return settingWrites.track(id, () => runLockedSettingUpdate(id, async () => {
      const saved = await DBSettingHandlers.findValue(id)
      if (isPlainObject(saved) === enabled) {
        commit('setProfileOwnSettings', { profileId, settings: enabled ? saved : null })
        return
      }
      if (!isPlainObject(saved) && !await profileExists(profileId)) throw new Error('The profile no longer exists')
      // Turning them off saves null rather than deleting them, so other
      // windows and devices learn about it.
      const settings = enabled ? {} : null
      await saveSettingEdit(commit, id, () => DBSettingHandlers.upsert(id, settings), Date.now(),
        changedProfileSettingEditTimeIds(id, saved, settings))
      commit('setProfileOwnSettings', { profileId, settings })
    }))
  },

  /**
   * Lets the active profile use the shared values of settings again. They all
   * go to the profile active now, even if another one becomes active meanwhile.
   * @param {string[]} settingIds
   * @returns {Promise<boolean>} whether every one was saved
   */
  useSharedSettingValue: ({ commit, state }, settingIds) => {
    const profileId = state.profileSettingsState.applied
    const ids = settingIds.filter(isProfileSpecificSetting)
    if (profileId === null || ids.length === 0) return Promise.resolve(false)
    return Promise.all(ids.map(settingId => updateProfileSetting(commit, profileId, settingId, undefined)))
      .then(results => results.every(Boolean))
  },

  /**
   * Saves a repaired value of a shown setting, such as a theme that names a
   * deleted custom theme, where its value comes from: the own settings of the
   * active profile, or the shared ones it inherits.
   * @param {{ settingId: string, value: unknown }} payload
   */
  repairShownSetting: ({ dispatch, state }, { settingId, value }) => {
    const update = () => dispatch(defaultUpdaterId(settingId), value)
    return Object.hasOwn(state.profileSettingsState.shared, settingId) ? update() : withSharedSettings(update)
  },

  /**
   * Replaces the own settings of a profile with restored ones, such as those
   * of a backup. They count as a new edit, so sync keeps them. Saved settings
   * that only a newer version knows stay, as this one can't restore them.
   * @param {{ profileId: string, settings: unknown }} payload
   * @returns {Promise<boolean>} whether they were saved
   */
  restoreProfileSettings: ({ commit }, { profileId, settings }) => {
    if (!canHaveOwnSettings(profileId) || !isPlainObject(settings)) return Promise.resolve(false)
    const id = profileSettingsId(profileId)
    const restored = sanitizeProfileSettings(settings)
    return settingWrites.track(id, () => runLockedSettingUpdate(id, async () => {
      const saved = await DBSettingHandlers.findValue(id)
      if (!isPlainObject(saved) && !await profileExists(profileId)) throw new Error('The profile no longer exists')
      const next = { ...profileSettingsOf(saved, key => !isProfileSpecificSetting(key)), ...restored }
      if (!isPlainObject(saved) || !areJsonValuesEqual(sanitizeProfileSettings(saved), restored)) {
        await saveSettingEdit(commit, id, () => DBSettingHandlers.upsert(id, next), Date.now(),
          changedProfileSettingEditTimeIds(id, sanitizeProfileSettings(saved), restored))
      }
      commit('setProfileOwnSettings', { profileId, settings: next })
    }))
  },

  /**
   * Saves the own settings of a profile from sync, unless they were edited
   * since sync read them, also back to the same value. Settings this device
   * doesn't sync keep their own value, also those only a newer version knows,
   * which this one can hold after going back to an older version.
   * @param {{ profileId: string, settings: Record<string, unknown> | null, previous: Record<string, unknown> | null, updatedAt: Record<string, unknown>, isSynced: (settingId: string) => boolean }} payload
   *   `previous` holds the synced settings as sync read them, null if the profile used the shared settings,
   *   and `updatedAt` the edit times sync read with them, see `syncServerSettingUpdatedAt`
   * @returns {Promise<boolean>} false if they were edited meanwhile
   */
  saveSyncedProfileSettings: ({ commit }, { profileId, settings, previous, updatedAt, isSynced }) => {
    if (!canHaveOwnSettings(profileId)) return Promise.resolve(false)
    const id = profileSettingsId(profileId)
    let saved = false
    return settingWrites.track(id, () => runLockedSettingUpdate(id, async () => {
      const current = await DBSettingHandlers.findValue(id)
      if (!areJsonValuesEqual(syncedProfileSettings(current, isSynced), previous)) return
      // Edits save their edit times before their value, inside the lock this holds.
      if (settingEditedBetween(updatedAt, await readSavedSettingEditTimes(), id)) return
      if (!isPlainObject(current) && !await profileExists(profileId)) return
      const next = isPlainObject(settings)
        ? {
            ...profileSettingsOf(current, key => !isProfileSpecificSetting(key) || !isSynced(key)),
            ...syncedProfileSettings(settings, isSynced),
          }
        : null
      await DBSettingHandlers.upsert(id, next)
      commit('setProfileOwnSettings', { profileId, settings: next })
      saved = true
    })).then(ok => ok && saved)
  },

  /** @param {Iterable<string>} settingIds settings that are not new are ignored */
  markNewSettingsSeen: async ({ dispatch, getters }, settingIds) => {
    const seen = [...settingIds].filter(settingId => getters.getUnseenNewSettings.has(settingId))
    if (seen.length > 0) await dispatch('updateSeenNewSettings', saved => [...new Set([...saved, ...seen])])
  },

  resetSettingToDefault: ({ dispatch }, settingKey) => {
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, settingKey)) {
      return
    }

    return dispatch(defaultUpdaterId(settingKey), structuredClone(DEFAULT_SETTINGS[settingKey]))
  },

  updateSettingsPassword: async ({ commit }, value) => {
    try {
      const hashedPassword = await hashPassword(value)

      await DBSettingHandlers.upsert('settingsPassword', hashedPassword)

      commit('setSettingsPassword', hashedPassword)
      return true
    } catch (errMessage) {
      console.error(errMessage)
      return false
    }
  },

  grabUserSettings: async ({ commit, dispatch, getters, state }, { deferSeenMarks = false } = {}) => {
    try {
      // Leaves out the sync server snapshot (and optionally large seen-mark
      // blobs on startup, which load in parallel with subscriptions).
      const withoutSeenMarks = deferSeenMarks && typeof DBSettingHandlers.findStartupSettings === 'function'
      const userSettings = withoutSeenMarks
        ? await DBSettingHandlers.findStartupSettings()
        : await DBSettingHandlers.find()
      // The full read includes the shared seen marks.
      if (!withoutSeenMarks && getDataScope() === null) seenMarksReadScope = null
      commitLoadedSyncServerSnapshot = value => commit('setSyncServerSnapshot', value)
      let landingPageToInitialize = null

      const settingsById = new Map(userSettings.map(entry => [entry._id, entry]))

      const alreadyTriggeredSideEffects = new Set()
      const sideEffectPromises = []

      // The icons load alongside the other settings' side effects. A pack that
      // cannot load is replaced by the other one, which is then saved.
      let iconPackApplied
      // `owner` is the profile whose own pack `value` is, or null for the shared one.
      const applyIconPack = (value, owner = null) => {
        iconPackApplied = dispatch(defaultSideEffectsTriggerId('iconPack'), value).then(async (resolvedValue) => {
          if (resolvedValue === value) return
          if (owner !== null) {
            await updateProfileSetting(commit, owner, 'iconPack', resolvedValue)
          } else {
            await DBSettingHandlers.upsert('iconPack', resolvedValue)
            commit('setIconPack', resolvedValue)
          }
        })
        // A failure is handled where the result is awaited below.
        iconPackApplied.catch(() => {})
      }

      // The default profile shows its own settings from the start, so their
      // side effects run once, with its values. Until the profiles load,
      // `applyActiveProfileSettings` keeps them.
      const profileSettings = collectProfileSettings(userSettings)
      const defaultProfile = settingsById.get('defaultProfile')?.value
      const startupProfile = canHaveOwnSettings(defaultProfile) && Object.hasOwn(profileSettings, defaultProfile)
        ? defaultProfile
        : null
      const startupProfileSettings = sanitizeProfileSettings(profileSettings[startupProfile])

      for (const { _id, value } of userSettings) {
        let resolvedValue = value
        const migrate = _id === 'syncServerUrl' ? migrateSyncServerUrl : _id === 'youTubeAccount' ? migrateYouTubeAccount : null
        const migratedValue = migrate ? migrate(value) : value
        if (migratedValue !== value) {
          try {
            resolvedValue = await withLock(`opentubex-setting-${_id}`, async () => {
              // Migrates what is saved now, as another window may have
              // migrated or replaced it since, so a new sign-in ID can't
              // replace one already in use.
              const saved = await DBSettingHandlers.findValue(_id)
              if (saved === undefined) return value
              const migratedSaved = migrate(saved)
              if (migratedSaved !== saved) await DBSettingHandlers.upsert(_id, migratedSaved)
              return migratedSaved
            })
          } catch (error) {
            console.error(`Failed to migrate ${_id}`, error)
          }
        }
        if (settingsWithSideEffects.includes(_id) && !Object.hasOwn(startupProfileSettings, _id)) {
          if (_id === 'iconPack') {
            applyIconPack(value)
          } else {
            sideEffectPromises.push(
              dispatch(defaultSideEffectsTriggerId(_id), value)
            )
          }
          alreadyTriggeredSideEffects.add(_id)
        }

        // A separate profile shows its own seen marks, see `grabSubscriptionSeenMarks`.
        const mutationId = defaultMutationId(_id)
        if (Object.hasOwn(mutations, mutationId) && shownSeenMarksSetting(_id, getDataScope()) !== null) {
          commit(mutationId, resolvedValue)
        }
      }

      // Settings split out of one that is still a setting, such as Auto Load
      // Comments from Auto Load Next Page, keep the value it gave them. Saving
      // it settles the choice, so a later change of that setting is not
      // copied. For sync, the copy keeps the edit time of that setting instead
      // of counting as a new edit, so a newer choice from another device wins.
      const savedEditTimes = settingsById.get('syncServerSettingUpdatedAt')?.value
      const lastEditOf = names => Math.max(...names.map(name => savedEditTimes?.[name]).filter(time => typeof time === 'number'))
      const savedValues = new Map(userSettings.map(({ _id, value }) => [_id, value]))
      for (const { setting, value, from } of splitOutSettingValues(savedValues)) {
        commit(defaultMutationId(setting), value)
        try {
          // Profiles with their own value of that setting keep it too.
          for (const [profileId, own] of Object.entries(profileSettings)) {
            const split = withSplitOutProfileSettings(own, Object.fromEntries(savedValues))
            if (Object.hasOwn(own, setting) || !Object.hasOwn(split, setting)) continue
            own[setting] = split[setting]
            const id = profileSettingsId(profileId)
            await withProfileSettingsLock(profileId, async () => {
              const name = profileSettingEditTimeId(id, setting)
              const editedAt = lastEditOf(from.map(key => profileSettingEditTimeId(id, key)))
              const saved = await DBSettingHandlers.findValue(id)
              // Another window may have saved a choice since, also to use the
              // shared value, which only leaves its edit time.
              if (!isPlainObject(saved)) {
                delete profileSettings[profileId]
              } else if (Object.hasOwn(saved, setting) || (await readSavedSettingEditTimes())[name] > editedAt) {
                profileSettings[profileId] = saved
              } else {
                const save = () => DBSettingHandlers.upsert(id, { ...saved, [setting]: own[setting] })
                await (Number.isFinite(editedAt) ? saveSettingEdit(commit, name, save, editedAt) : save())
              }
            })
          }
          await withSettingEditLock(setting, async () => {
            const saved = await DBSettingHandlers.findValue(setting)
            // Another window finished this since, and may have saved newer choices.
            if (saved !== undefined) {
              commit(defaultMutationId(setting), saved)
              const excluded = await DBSettingHandlers.findValue('syncServerSettingsExcluded')
              if (excluded !== undefined) commit('setSyncServerSettingsExcluded', excluded)
              return
            }
            const isExcluded = await dispatch('updateSyncServerSettingsExcluded', excluded =>
              from.some(id => excluded.includes(id)) && !excluded.includes(setting) ? [...excluded, setting] : excluded)
            if (!isExcluded) throw new Error('The settings excluded from sync were not saved')
            // Saved last, so the next start retries all of it after a failure.
            const editedAt = lastEditOf(from)
            const save = () => DBSettingHandlers.upsert(setting, value)
            await (Number.isFinite(editedAt) ? saveWithEditTime(commit, setting, save, editedAt) : save())
          })
        } catch (error) {
          console.error(`Failed to save ${setting}`, error)
        }
      }

      // Navigation lists saved before a page joined the default items lack
      // it, as do the default lists earlier versions saved for everyone, so
      // they gain it once.
      let savedNavigationItems = userSettings.find(entry => entry._id === 'navigationItems')?.value
      for (const [migrationSetting, pageId] of [
        [NAVIGATION_TWITCH_MIGRATION_SETTING, 'twitch'],
        [NAVIGATION_NOTES_MIGRATION_SETTING, 'notes'],
      ]) {
        if (userSettings.some(entry => entry._id === migrationSetting)) continue
        try {
          // A failed save leaves the marker unset, so the next launch retries.
          if (Array.isArray(savedNavigationItems) && !savedNavigationItems.includes(pageId)) {
            const items = [...savedNavigationItems, pageId]
            if (!await dispatch('updateNavigationItems', items)) {
              throw new Error('The navigation items were not saved')
            }
            savedNavigationItems = items
          }
          await DBSettingHandlers.upsert(migrationSetting, true)
        } catch (error) {
          console.error(`Failed to add the ${pageId} page to the saved navigation items`, error)
        }
      }

      const preferredCaptionLocaleEntry = settingsById.get('preferredCaptionLocale')
      if (
        preferredCaptionLocaleEntry &&
        preferredCaptionLocaleEntry.value !== state.preferredCaptionLocale
      ) {
        await dispatch('updatePreferredCaptionLocale', preferredCaptionLocaleEntry.value)
      }

      const hasLandingPage = userSettings.some(entry => entry._id === 'landingPage')
      let isFreshInstallation = false
      if (!hasLandingPage) {
        const profiles = await DBProfileHandlers.find()
        isFreshInstallation = userSettings.length === 0 && profiles.length === 0
        const resolvedLandingPage = resolveDefaultLandingPage(isFreshInstallation)
        commit('setLandingPage', resolvedLandingPage)
        landingPageToInitialize = isFreshInstallation
          ? resolvedLandingPage
          : null
      }

      // Nothing is new to a new user, or about settings that were already changed.
      if (!settingsById.has('seenNewSettings')) {
        const changed = [...settingsById.keys(), ...Object.values(profileSettings).flatMap(settings => Object.keys(settings))]
        await dispatch('markNewSettingsSeen', isFreshInstallation ? getters.getUnseenNewSettings : changed)
      }

      const keyboardShortcutsEntry = userSettings.find(entry => entry._id === 'keyboardShortcuts')
      if (keyboardShortcutsEntry) {
        const sanitizedShortcuts = sanitizeKeyboardShortcutOverrides(keyboardShortcutsEntry.value)
        if (sanitizedShortcuts !== keyboardShortcutsEntry.value) {
          await dispatch('updateKeyboardShortcuts', sanitizedShortcuts)
        }
      }

      const legacyPlaybackSpeedSyncEntry = settingsById.get('syncServerSyncPlaybackSpeeds')
      if (!settingsById.has(CHANNEL_SETTINGS_SYNC_MIGRATION_SETTING)) {
        try {
          if (legacyPlaybackSpeedSyncEntry?.value === false) {
            // A failed save leaves the marker unset, so the next launch retries.
            const saved = await dispatch('updateSyncServerSettingsExcluded', excluded =>
              Array.from(new Set([...excluded, 'channelPlaybackSpeeds'])))
            if (!saved) throw new Error('The settings excluded from sync were not saved')
          }
          await DBSettingHandlers.upsert(CHANNEL_SETTINGS_SYNC_MIGRATION_SETTING, true)
        } catch (error) {
          console.error('Failed to migrate saved channel settings sync', error)
        }
      }

      // The chapters and screenshot buttons used to sit on the control bar
      // before its customizable buttons, so saved control bars from before they
      // were customizable keep them there.
      if (!userSettings.some(entry => entry._id === CONTROL_BAR_BUTTONS_MIGRATION_SETTING)) {
        try {
          const savedButtons = userSettings.find(entry => entry._id === 'controlBarButtons')?.value
          if (Array.isArray(savedButtons)) {
            const added = ['chapters', 'screenshot'].filter(id => !savedButtons.includes(id))
            // A failed save leaves the marker unset, so the next launch retries.
            if (added.length > 0 && !await dispatch('updateControlBarButtons', [...added, ...savedButtons])) {
              throw new Error('The control bar buttons were not saved')
            }
          }
          await DBSettingHandlers.upsert(CONTROL_BAR_BUTTONS_MIGRATION_SETTING, true)
        } catch (error) {
          console.error('Failed to migrate the saved control bar buttons', error)
        }
      }

      // Existing logged-in sync users keep sync enabled; everyone else starts off
      // so the default server is not contacted until the user opts in.
      const hasSyncServerEnabledSetting = userSettings.some(entry => entry._id === 'syncServerEnabled')
      if (!hasSyncServerEnabledSetting) {
        const token = typeof state.syncServerToken === 'string' ? state.syncServerToken : ''
        await dispatch('updateSyncServerEnabled', token !== '')
      }

      commit('setProfileSettingsList', profileSettings)
      if (startupProfile !== null) commit('applyProfileSettings', planProfileSettings(state, startupProfile))
      // Also without own settings, so the main process forgets those a
      // reloaded window showed before.
      reportProfileSettings(state)

      for (const _id of settingsWithSideEffects) {
        if (!alreadyTriggeredSideEffects.has(_id)) {
          if (_id === 'iconPack') {
            applyIconPack(state[_id], Object.hasOwn(startupProfileSettings, 'iconPack') ? startupProfile : null)
          } else {
            sideEffectPromises.push(
              dispatch(defaultSideEffectsTriggerId(_id), state[_id])
            )
          }
        }
      }

      await Promise.allSettled(sideEffectPromises)
      await iconPackApplied
      return {
        hasExistingSettings: userSettings.some(({ _id }) => !TUTORIAL_STATE_SETTING_IDS.has(_id)),
        landingPageToInitialize,
        tutorialAudience: userSettings.find(({ _id }) => _id === TUTORIAL_AUDIENCE_SETTING_ID)?.value ?? null,
        lastUsedVersion: userSettings.find(({ _id }) => _id === LAST_USED_VERSION_SETTING_ID)?.value ?? null,
      }
    } catch (errMessage) {
      console.error(errMessage)
      // The renderer no longer preloads a default icon bundle before mounting.
      // Preserve usable fallback icons even when the settings datastore itself
      // cannot be read during startup.
      await sideEffectHandlers.iconPack(null, state.iconPack)
        .then(value => commit('setIconPack', value))
        .catch(console.error)
      return {
        hasExistingSettings: null,
        landingPageToInitialize: null,
        tutorialAudience: null,
        lastUsedVersion: null,
      }
    }
  },

  redirectHomeTabsToLandingPage: async ({ getters }) => {
    if (!process.env.IS_ELECTRON) { return }

    const landingRoute = { path: `/${getters.getLandingPage}` }
    const homeTabs = getters.getTabs.filter(tab => tab.route.path === '/home')
    const navigation = getTabNavigationService()
    await Promise.all(homeTabs.map(tab => navigation.replace(tab.id, landingRoute)))
  },

  // Separate, so the subscription cache sees subscriptions made in other
  // windows while the window starts before it drops unsubscribed channels.
  setupProfileListenerToSyncWindows: ({ commit }) => {
    if (process.env.IS_ELECTRON) {
      window.ftElectron.handleSyncProfiles((event, data) => {
        switch (event) {
          case SyncEvents.GENERAL.CREATE:
            commit('addProfileToList', data)
            break

          case SyncEvents.GENERAL.UPSERT:
            commit('upsertProfileToList', data)
            break

          case SyncEvents.PROFILES.ADD_CHANNEL:
            commit('addChannelToProfiles', data)
            break

          case SyncEvents.PROFILES.REMOVE_CHANNEL:
            commit('removeChannelFromProfiles', data)
            break

          case SyncEvents.GENERAL.DELETE:
            commit('removeProfileFromList', data)
            break

          default:
            if (!applySyncEvent(datastoreApi.profiles, event, data, commit)) console.error('profiles: invalid sync event received')
        }
      })
    }
  },

  // Should be a root action, but we'll tolerate
  setupListenersToSyncWindows: ({ commit, dispatch }) => {
    if (process.env.IS_ELECTRON) {
      const applySavedSetting = (settingId, value) => {
        // Other windows can show another profile's seen marks.
        const seenMarks = shownSeenMarksSetting(settingId, getDataScope())
        if (seenMarks !== undefined) {
          if (seenMarks !== null) commit(defaultMutationId(seenMarks), value)
          return
        }
        const profileId = profileIdFromSettingsId(settingId)
        if (profileId !== null) {
          commit('setProfileOwnSettings', { profileId, settings: isPlainObject(value) ? value : null })
          return
        }
        commit(defaultMutationId(settingId), value)
        // The active profile's own value keeps showing.
        if (!isSettingReplaced(settingId)) applySettingSideEffects({ dispatch }, settingId, value)
        if (settingId === 'syncServerEnabled') {
          dispatch('applySyncServerEnabled', value, { root: true })
        } else if (settingId === 'syncServerAutoSync') {
          dispatch(value ? 'startSyncServerAutoSync' : 'stopSyncServerAutoSync', null, { root: true })
        } else if (settingId === 'syncServerToken') {
          dispatch('applySyncServerToken', null, { root: true }).catch(error => {
            console.error('Failed to refresh sync after a token change in another window', error)
          })
        }
      }

      window.ftElectron.handleSyncSettings((event, data) => {
        switch (event) {
          case SyncEvents.GENERAL.UPSERT:
            // If this window is writing the setting too, either save can end
            // up last, so this window shows the saved value once its writes finish.
            settingWrites.savedElsewhere(data._id, saved => {
              if (saved !== undefined) applySavedSetting(data._id, saved)
            })
            applySavedSetting(data._id, data.value)
            break

          default:
            if (!applySyncEvent(datastoreApi.settings, event, data, commit)) console.error('settings: invalid sync event received')
        }
      })

      // Other windows can show another profile's data.
      window.ftElectron.handleSyncHistory((event, data, scope) => {
        if (scope !== getDataScope()) return
        switch (event) {
          case SyncEvents.GENERAL.UPSERT:
            commit('upsertToHistoryCache', data)
            break

          case SyncEvents.GENERAL.OVERWRITE: {
            const byId = Object.create(null)
            data.forEach(video => {
              byId[video.videoId] = video
            })

            // It comes pre-sorted, so we don't have to sort it here
            commit('setHistoryCacheSorted', data)
            commit('setHistoryCacheById', byId)
            break
          }

          case SyncEvents.HISTORY.UPDATE_WATCH_PROGRESS:
            commit('updateRecordWatchProgressInHistoryCache', data)
            break

          case SyncEvents.HISTORY.UPDATE_PLAYLIST:
            commit('updateRecordLastViewedPlaylistIdInHistoryCache', data)
            break

          case SyncEvents.GENERAL.DELETE:
            commit('removeFromHistoryCacheById', data)
            break

          case SyncEvents.GENERAL.DELETE_ALL:
            commit('setHistoryCacheSorted', [])
            commit('setHistoryCacheById', {})
            clearSeekHistories()
            break

          default:
            if (!applySyncEvent(datastoreApi.history, event, data, commit)) console.error('history: invalid sync event received')
        }
      })

      window.ftElectron.handleSyncWatchStats((event, data, scope) => {
        if (scope !== getDataScope()) return
        if (!applySyncEvent(datastoreApi.watchStats, event, data, commit)) console.error('watch stats: invalid sync event received')
      })

      window.ftElectron.handleSyncRecommendations(data => {
        if ((data?.scope ?? null) !== getDataScope()) return
        dispatch('receiveRecommendationUpdate', data).catch(error => console.error('Could not sync recommendation learning', error))
      })

      window.ftElectron.handleSyncSearchHistory((event, data, scope) => {
        if (scope !== getDataScope()) return
        switch (event) {
          case SyncEvents.GENERAL.UPSERT:
            commit('upsertSearchHistoryEntryToList', data)
            break

          case SyncEvents.GENERAL.OVERWRITE:
            // It comes pre-sorted, so we don't have to sort it here
            commit('setSearchHistoryEntries', data)
            break

          case SyncEvents.GENERAL.DELETE:
            commit('removeSearchHistoryEntryFromList', data)
            break

          case SyncEvents.GENERAL.DELETE_ALL:
            commit('setSearchHistoryEntries', [])
            break

          default:
            console.error('search history: invalid sync event received')
        }
      })

      // Keys name their profile, so the records of other data scopes match no
      // comments shown. Only clearing every pin sends no records, which nothing
      // shown needs. Installed by the first comment section instead, the
      // handler kept it and its watch page from being collected.
      window.ftElectron.handleSyncCommentPins((_event, records) => {
        if (Array.isArray(records)) emitCommentPinsChanged(records)
      })

      window.ftElectron.handleSyncPlaylists((event, data, scope) => {
        if (scope !== getDataScope()) return
        switch (event) {
          case SyncEvents.GENERAL.CREATE:
            commit('addPlaylists', data)
            break

          case SyncEvents.GENERAL.DELETE:
            commit('removePlaylist', data)
            break

          case SyncEvents.GENERAL.UPSERT:
            commit('upsertPlaylistToList', data)
            break

          case SyncEvents.PLAYLISTS.UPSERT_VIDEO:
            commit('addVideo', data)
            break

          case SyncEvents.PLAYLISTS.UPSERT_VIDEOS:
            commit('addVideos', data)
            break

          case SyncEvents.PLAYLISTS.DELETE_VIDEO:
            commit('removeVideo', data)
            break

          case SyncEvents.PLAYLISTS.DELETE_VIDEOS:
            commit('removeVideos', data)
            break

          default:
            if (!applySyncEvent(datastoreApi.playlists, event, data, commit)) console.error('playlists: invalid sync event received')
        }
      })

      window.ftElectron.handleSyncSubscriptionCache((event, data) => {
        switch (event) {
          case SyncEvents.SUBSCRIPTION_CACHE.UPDATE_VIDEOS_BY_CHANNEL:
            commit('updateVideoCacheByChannel', data)
            break

          case SyncEvents.SUBSCRIPTION_CACHE.UPDATE_LIVE_STREAMS_BY_CHANNEL:
            commit('updateLiveCacheByChannel', data)
            break

          case SyncEvents.SUBSCRIPTION_CACHE.UPDATE_SHORTS_BY_CHANNEL:
            commit('updateShortsCacheByChannel', data)
            break

          case SyncEvents.SUBSCRIPTION_CACHE.UPDATE_SHORTS_WITH_CHANNEL_PAGE_SHORTS_BY_CHANNEL:
            commit('updateShortsCacheWithChannelPageShorts', data)
            break

          case SyncEvents.SUBSCRIPTION_CACHE.UPDATE_COMMUNITY_POSTS_BY_CHANNEL:
            commit('updatePostsCacheByChannel', data)
            break

          case SyncEvents.GENERAL.DELETE_MULTIPLE:
            commit('clearCachesForManyChannels', data)
            break

          case SyncEvents.GENERAL.DELETE_ALL:
            commit('clearCaches', data)
            break

          default:
            if (!applySyncEvent(datastoreApi.subscriptionCache, event, data, commit)) console.error('subscription-cache: invalid sync event received')
        }
      })
    }
  }
}

/**********************/
/*
 * DO NOT TOUCH ANYTHING BELOW
 * (unless you plan to change the architecture of this module)
 */

const getters = {}
const mutations = {}
const actions = {}
const runSettingUpdate = createSettingUpdateQueue()
/** Saves a shared setting and shows it, unless a newer change of this window waits. */
const saveSetting = ({ commit, state }, settingId, value, show) => settingWrites.track(settingId, () => runSettingUpdate(settingId, async isLatest => {
  try {
    // Once its edit time is saved, the value must be saved too, even if a newer update replaced it.
    await saveSettingEdit(commit, settingId, () => DBSettingHandlers.upsert(settingId, value))
  } catch (error) {
    settingWrites.failed(settingId, saved => {
      if (saved !== undefined && !areJsonValuesEqual(saved, sharedSettingValue(state, settingId))) show(saved)
    })
    throw error
  }
  if (isLatest()) show(value)
}))
let pendingAutomaticDownloadRuleUpdate = Promise.resolve()

// Build default getters, mutations and actions for every setting id
for (const settingId of Object.keys(state)) {
  const getterId = defaultGetterId(settingId)
  const mutationId = defaultMutationId(settingId)
  const updaterId = defaultUpdaterId(settingId)
  // Resolves to whether the write was saved; superseded writes count as saved.
  const handleUpdateError = error => {
    console.error(error)
    if (['scheduledBackupEnabled', 'scheduledBackupInterval', 'scheduledBackupKeepCount'].includes(settingId)) throw error
    return false
  }

  getters[getterId] = (state) => state[settingId]
  // The shared value, see `assignSharedSetting`
  mutations[mutationId] = (state, value) => assignSharedSetting(state, settingId, value)

  const triggerId = settingsWithSideEffects.includes(settingId) ? defaultSideEffectsTriggerId(settingId) : null
  if (triggerId !== null) actions[triggerId] = sideEffectHandlers[settingId]

  // If setting has side effects, generate action to handle them. A switch
  // hands its handler the same value its mutation shows, as side effects
  // run on the saved value before that mutation.
  if (triggerId !== null) {
    const handler = sideEffectHandlers[settingId]
    const fallback = DEFAULT_SETTINGS[settingId]
    actions[triggerId] = typeof fallback === 'boolean'
      ? (context, value) => handler(context, settingBoolean(value, fallback))
      : handler
  }

  actions[updaterId] = (context, value) => {
    const { commit, dispatch } = context
    const target = settingTarget(settingId)
    if (target !== null) return updateProfileSetting(commit, target, settingId, value)
    return saveSetting(context, settingId, value, shown => {
      // The active profile's own value keeps showing.
      if (triggerId !== null && !isSettingReplaced(settingId)) dispatch(triggerId, shown)

      commit(mutationId, shown)
    }).then(() => true, handleUpdateError)
  }
}

for (const settingId of Object.keys(DEFAULT_SETTINGS)) {
  const ownUpdater = Object.hasOwn(customActions, defaultUpdaterId(settingId))
  if (!SHARED_ONLY_SETTINGS.has(settingId) && (!ownUpdater || PROFILE_ROUTED_CUSTOM_SETTINGS.has(settingId))) {
    PROFILE_SPECIFIC_SETTINGS.add(settingId)
  }
}

// Older versions keep the credentials in the instance URL, and sync and
// export it that way. Save them as their own setting instead.
const saveDefaultInvidiousInstance = actions.updateDefaultInvidiousInstance
actions.updateDefaultInvidiousInstance = async (context, value) => {
  const { instance, credentials } = splitInvidiousInstanceCredentials(value)
  if (credentials && !await context.dispatch('updateInvidiousInstanceCredentials', credentials)) return false
  return saveDefaultInvidiousInstance(context, instance)
}

// Add all custom data/logic to their respective objects
Object.assign(state, customState)
Object.assign(getters, customGetters)
Object.assign(mutations, customMutations)
Object.assign(actions, customActions)

for (const settingId of Object.keys(NEW_SETTINGS)) {
  const updaterId = defaultUpdaterId(settingId)
  const update = actions[updaterId]
  actions[updaterId] = (context, value) => {
    context.dispatch('markNewSettingsSeen', [settingId])
    return update(context, value)
  }
}

export default {
  state,
  getters,
  actions,
  mutations
}
