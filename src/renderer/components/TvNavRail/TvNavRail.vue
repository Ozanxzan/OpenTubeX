<template>
  <nav
    class="tvNavRail"
    data-navigation-rail
    :aria-label="t('Settings.General Settings.Navigation.Navigation')"
  >
    <!-- Scrolls at large UI Scale values, while Settings and the profile stay in place. -->
    <div
      v-overlay-scrollbars
      class="tvNavRailItems tvNavRailDestinations"
    >
      <button
        v-if="!store.getters.getHideSearchBar"
        type="button"
        class="tvNavItem tvSearchItem"
        :class="{ tvNavCurrent: currentSection === 'search' }"
        :aria-label="t('Search Bar.Search')"
        @click="openSearch"
      >
        <FtIcon
          class="tvNavIcon"
          :icon="['fas', 'magnifying-glass']"
        />
        <span class="tvNavLabel">{{ t('Search Bar.Search') }}</span>
      </button>
      <RouterLink
        v-for="item in navigationItems"
        :key="item.id"
        class="tvNavItem"
        :class="{ tvNavCurrent: currentSection === item.id }"
        :to="`/${item.id}`"
        :aria-label="item.label"
      >
        <FtIcon
          class="tvNavIcon"
          :icon="item.icon"
        />
        <span class="tvNavLabel">{{ item.label }}</span>
      </RouterLink>
      <template v-if="pinnedPlaylists.length > 0 || pinnedSubscriptionGroups.length > 0 || shownPinnedChannels.length > 0">
        <hr class="tvNavDivider">
        <RouterLink
          v-for="(playlist, index) in displayedPinnedPlaylists"
          :key="playlist._id"
          class="tvNavItem"
          :to="playlist.route"
          :aria-label="playlist.playlistName"
          :data-tab-title="playlist.playlistName"
          @focus="onPinnedFocus(index, displayedPinnedPlaylists.length, hasMorePinnedPlaylists)"
        >
          <FtRetryImage
            v-if="pinnedPlaylistThumbnail(playlist) != null"
            class="tvNavThumbnail"
            :class="{ blur: store.getters.getBlurThumbnails }"
            :src="pinnedPlaylistThumbnail(playlist)"
            :fallback-icon="['fas', 'list']"
            width="24"
            height="24"
            loading="lazy"
            alt=""
          />
          <FtIcon
            v-else
            class="tvNavIcon"
            :icon="['fas', 'list']"
          />
          <span
            class="tvNavLabel"
            dir="auto"
          >{{ playlist.playlistName }}</span>
        </RouterLink>
        <div
          v-if="hasMorePinnedPlaylists"
          :key="`pinned-playlists-${pinnedLimit}`"
          v-visibility="{ callback: onPinnedVisibilityChanged }"
          class="tvNavLoadSentinel"
          aria-hidden="true"
        />
        <RouterLink
          v-for="(group, index) in displayedPinnedSubscriptionGroups"
          :key="group.id"
          class="tvNavItem"
          :to="group.route"
          :aria-current="shownSubscriptionGroupId === group.id ? 'page' : null"
          :aria-label="group.name"
          :data-tab-title="group.name"
          @focus="onPinnedFocus(index, displayedPinnedSubscriptionGroups.length, hasMorePinnedSubscriptionGroups)"
        >
          <FtIcon
            class="tvNavIcon"
            :icon="group.icon"
          />
          <span
            class="tvNavLabel"
            dir="auto"
          >{{ group.name }}</span>
        </RouterLink>
        <div
          v-if="hasMorePinnedSubscriptionGroups"
          :key="`pinned-groups-${pinnedLimit}`"
          v-visibility="{ callback: onPinnedVisibilityChanged }"
          class="tvNavLoadSentinel"
          aria-hidden="true"
        />
        <RouterLink
          v-for="(channel, index) in displayedPinnedChannels"
          :key="channel.id"
          class="tvNavItem"
          :to="channel.route"
          :aria-label="channel.name"
          :data-tab-title="channel.name"
          @focus="onPinnedFocus(index, displayedPinnedChannels.length, hasMorePinnedChannels)"
        >
          <FtRetryImage
            v-if="channel.thumbnail != null"
            class="tvNavThumbnail tvNavChannelThumbnail"
            :src="channel.thumbnail"
            :fallback-icon="['fas', 'circle-user']"
            width="24"
            height="24"
            loading="lazy"
            alt=""
          />
          <FtIcon
            v-else
            class="tvNavIcon"
            :icon="['fas', 'circle-user']"
          />
          <span
            class="tvNavLabel"
            dir="auto"
          >{{ channel.name }}</span>
        </RouterLink>
        <div
          v-if="hasMorePinnedChannels"
          :key="`pinned-channels-${pinnedLimit}`"
          v-visibility="{ callback: onPinnedVisibilityChanged }"
          class="tvNavLoadSentinel"
          aria-hidden="true"
        />
      </template>
    </div>
    <div class="tvNavRailItems">
      <!-- Desktop windows keep their tabs, which the TV layout's tab bar can't show. -->
      <button
        v-if="IS_ELECTRON && store.getters.getTabs.length > 1"
        type="button"
        class="tvNavItem"
        :aria-label="t('Tab Organizer.Title')"
        @click="openTabOrganizer"
      >
        <FtIcon
          class="tvNavIcon"
          :icon="['fas', 'layer-group']"
        />
        <span class="tvNavLabel">{{ t('Tab Organizer.Title') }}</span>
      </button>
      <button
        ref="settingsButton"
        type="button"
        class="tvNavItem"
        :class="{ active: settingsWindowOpen }"
        data-settings-window-icon="settings"
        :aria-label="t('Settings.Settings')"
        @click="openSettings"
      >
        <FtIcon
          class="tvNavIcon"
          :icon="['fas', 'gear']"
        />
        <span class="tvNavLabel">{{ t('Settings.Settings') }}</span>
      </button>
      <div
        v-if="supportsNotificationHistory && showsInAppNotifications(store.getters.getNotificationMode)"
        class="tvNavItem tvProfileItem tvNotificationItem"
      >
        <FtNotificationCenter />
        <span
          class="tvNavLabel"
          aria-hidden="true"
        >{{ t('Notification Center.Notifications') }}</span>
      </div>
      <div class="tvNavItem tvProfileItem">
        <!-- The TV layout has no header, so the shortcuts moved there stay in the menu. -->
        <FtQuickSettingsMenu
          compact-header
          header-actions-overflow
        />
        <span
          class="tvNavLabel"
          dir="auto"
          aria-hidden="true"
        >{{ activeProfileName }}</span>
      </div>
    </div>
  </nav>
</template>

<script setup>
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { FtIcon } from '@opentubex/icons'

import FtNotificationCenter from '../FtNotificationCenter/FtNotificationCenter.vue'
import FtQuickSettingsMenu from '../FtQuickSettingsMenu/FtQuickSettingsMenu.vue'
import FtRetryImage from '../FtRetryImage.vue'

import { vVisibility } from '../../directives/vVisibility.js'
import store from '../../store/index'
import { useNavigationItems } from '../../composables/useNavigationItems'
import { usePinnedNavigation } from '../../composables/usePinnedNavigation'
import { supportsNotificationHistory } from '../../helpers/notificationHistory'
import { showsInAppNotifications } from '../../../notificationModes'
import { translateProfileName } from '../../helpers/profileSwitching'

const { t } = useI18n()
const navigationItems = useNavigationItems()
const { pinnedChannels, pinnedPlaylists, pinnedPlaylistThumbnail, pinnedSubscriptionGroups, shownSubscriptionGroupId } = usePinnedNavigation()
// Without channel links, pinned channels lead nowhere.
const shownPinnedChannels = computed(() => store.getters.getDisableChannelLinks ? [] : pinnedChannels.value)

// Pins can number in the thousands after an import or sync, and every row is a
// link with a thumbnail, so render a page of each kind and grow it like the
// side navigation does: when a section's sentinel scrolls into view, or when
// the remote's focus reaches the last rendered pin, so the next press down
// lands on the next pin instead of skipping past the unrendered ones. The
// three sentinels are siblings here, unlike the side navigation's separate
// sections, so their remount keys name their section; a shared key would let
// one sentinel reuse another's element and its spent observer.
const PINNED_PER_PAGE = 50
const pinnedLimit = ref(PINNED_PER_PAGE)
const displayedPinnedPlaylists = computed(() => pinnedPlaylists.value.slice(0, pinnedLimit.value))
const displayedPinnedSubscriptionGroups = computed(() => pinnedSubscriptionGroups.value.slice(0, pinnedLimit.value))
const displayedPinnedChannels = computed(() => shownPinnedChannels.value.slice(0, pinnedLimit.value))
const hasMorePinnedPlaylists = computed(() => displayedPinnedPlaylists.value.length < pinnedPlaylists.value.length)
const hasMorePinnedSubscriptionGroups = computed(() => displayedPinnedSubscriptionGroups.value.length < pinnedSubscriptionGroups.value.length)
const hasMorePinnedChannels = computed(() => displayedPinnedChannels.value.length < shownPinnedChannels.value.length)

function loadMorePinned() {
  pinnedLimit.value += PINNED_PER_PAGE
}

/** @param {boolean} isVisible */
function onPinnedVisibilityChanged(isVisible) {
  if (isVisible) loadMorePinned()
}

/**
 * Only the focused section's own remainder grows the page: the last pin of a
 * section that is already fully rendered leads to the next section, and
 * growing there would render another page on every pass over it.
 * @param {number} index
 * @param {number} renderedCount
 * @param {boolean} hasMore
 */
function onPinnedFocus(index, renderedCount, hasMore) {
  if (index === renderedCount - 1 && hasMore) loadMorePinned()
}

// Another profile's pins start from the first page again, like the side navigation.
watch(() => store.getters.getActiveProfile._id, () => {
  pinnedLimit.value = PINNED_PER_PAGE
})

const route = useRoute()

// Pages that the rail has no item for show under the section they belong to.
const currentSection = computed(() => {
  const [, section] = route.path.split('/')
  if (section === 'search') return 'search'
  if (section === 'playlist') return route.query.playlistType === 'user' ? 'userplaylists' : null
  if (section === 'channel') return 'subscribedchannels'
  return section === '' ? store.getters.getLandingPage : section
})
const settingsWindowOpen = computed(() => store.getters.getSettingsWindowOpen &&
  !['about', 'downloads'].includes(store.getters.getSettingsWindowView))
const activeProfileName = computed(() => translateProfileName(store.getters.getActiveProfile, t))

const IS_ELECTRON = process.env.IS_ELECTRON

function openTabOrganizer() {
  window.dispatchEvent(new Event('opentubex:open-tab-organizer'))
}

// The header's search, with its suggestions and history, opens over the page.
function openSearch() {
  window.dispatchEvent(new Event('opentubex:focus-search'))
}

const settingsButton = useTemplateRef('settingsButton')
let settingsOpenedHere = false

function openSettings() {
  settingsOpenedHere = true
  store.dispatch('openSettingsWindowFromIcon')
}

// A remote has no pointer to pick up where it was, so closing Settings returns to its button.
watch(() => store.getters.getSettingsWindowOpen, open => {
  if (open || !settingsOpenedHere) return
  settingsOpenedHere = false
  // The window leaves with a transition, which takes its focus along at the end.
  const returnFocus = (frames) => {
    if (document.querySelector('.settingsWindow') !== null) {
      if (frames > 0) requestAnimationFrame(() => returnFocus(frames - 1))
    } else if (document.activeElement === null || document.activeElement === document.body) {
      settingsButton.value?.focus({ focusVisible: true })
    }
  }
  returnFocus(120)
})
</script>

<style scoped src="./TvNavRail.css" />
