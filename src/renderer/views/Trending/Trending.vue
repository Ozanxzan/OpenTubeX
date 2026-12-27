<template>
  <div
    class="trendingPage"
  >
    <FtCard
      class="card"
    >
      <div class="pageHeader">
        <div class="titleRow">
          <h2 class="pageTitle">
            <FtIcon
              :icon="['fas', 'fire']"
              class="trendingIcon"
            />
            {{ $t("Trending.Trending") }}
          </h2>
          <!-- Like the Subscriptions header, the tabs and the refresh widget move below the title together -->
          <div class="tabsControlsRow">
            <FtTabs
              class="trendingInfoTabs"
              :aria-label="$t('Trending.Trending Tabs')"
            >
              <!-- eslint-disable-next-line vuejs-accessibility/interactive-supports-focus -->
              <div
                v-for="(tab, index) in tabs"
                :id="`${trendingTabsId}-${tab.id}`"
                :key="tab.id"
                ref="tabElements"
                class="tab"
                role="tab"
                :aria-selected="currentTab === tab.id"
                :aria-controls="`${trendingTabsId}-panel`"
                :tabindex="currentTab === tab.id ? 0 : -1"
                :class="{ selectedTab: currentTab === tab.id }"
                @click="changeTab(tab.id)"
                @keydown.space.enter.exact.prevent="changeTab(tab.id)"
                @keydown.left.right.home.end="focusAdjacentTab(index, $event)"
              >
                <FtIcon
                  :icon="['fas', tab.icon]"
                  class="trendingIcon"
                />
                {{ tab.label }}
              </div>
            </FtTabs>
            <FtRefreshWidget
              class="headerRefreshWidget"
              :disable-refresh="isLoading[currentTab]"
              :last-refresh-timestamp="lastTrendingRefreshTimestamp"
              :title="$t('Trending.Trending')"
              @click="getTrendingInfo(true)"
            />
          </div>
        </div>
        <FtFixedBackground />
      </div>
      <div
        :id="`${trendingTabsId}-panel`"
        role="tabpanel"
        :aria-labelledby="`${trendingTabsId}-${currentTab}`"
        data-trending-panel
      >
        <FtLoader
          v-if="isLoading[currentTab]"
        />
        <FtStatusMessage
          v-else-if="currentErrorMessage"
          role="status"
          :tone="isBackendSupported ? 'error' : 'neutral'"
          :icon="isBackendSupported ? ['fas', 'circle-exclamation'] : ['fas', 'server']"
          :message="currentErrorMessage"
        >
          <FtRetryButton
            v-if="isBackendSupported"
            @click="getTrendingInfo(true)"
          />
        </FtStatusMessage>
        <FtElementList
          v-else-if="shownResults.length > 0"
          :key="currentTab"
          appear
          :data="shownResults"
        />
        <FtStatusMessage
          v-else-if="showsEmptyTrending"
          role="status"
          tone="neutral"
          :icon="['fas', 'fire']"
          :message="t('Subscriptions.RSS Feeds.Empty Feed Items')"
        />
      </div>
    </FtCard>
  </div>
</template>

<script setup>
import FtTabs from '../../components/FtTabs/FtTabs.vue'
import { FtIcon } from '@opentubex/icons'
import { computed, nextTick, onMounted, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import FtRetryButton from '../../components/FtRetryButton.vue'
import FtCard from '../../components/ft-card/ft-card.vue'
import FtStatusMessage from '../../components/FtStatusMessage/FtStatusMessage.vue'
import FtFixedBackground from '../../components/FtFixedBackground/FtFixedBackground.vue'
import FtLoader from '../../components/FtLoader/FtLoader.vue'
import FtElementList from '../../components/FtElementList/FtElementList.vue'
import FtRefreshWidget from '../../components/FtRefreshWidget/FtRefreshWidget.vue'

import store from '../../store/index'
import { useTabContext } from '../../tabs/TabContext'

import { getRelativeTimeFromDate, showApiErrorToast } from '../../helpers/utils'
import { useTabToast } from '../../composables/useTabToast'
import { getLocalTrending } from '../../helpers/api/local'
import { useFeedRefreshShortcut } from '../../composables/useFeedRefreshShortcut'
import { useRelativeTimeClock } from '../../composables/useRelativeTimeClock'
import { getTabIndexForKey } from '../../helpers/tabKeyNavigation'
import { getSessionStorageItem, setSessionStorageItem } from '../../helpers/safeLocalStorage'

const { t } = useI18n()
const trendingTabsId = useId()
const showTabToast = useTabToast()

/** @type {import('vue').ComputedRef<'local' | 'invidious'>} */
const backendPreference = computed(() => {
  return store.getters.getBackendPreference
})

/** @type {import('vue').ComputedRef<boolean>} */
const backendFallback = computed(() => {
  return store.getters.getBackendFallback
})

const relativeTimeNow = useRelativeTimeClock()

const lastTrendingRefreshTimestamp = computed(() => {
  return getRelativeTimeFromDate(store.getters.getLastTrendingRefreshTimestamp[currentTab.value], true, true, relativeTimeNow.value)
})

/** @type {import('vue').ComputedRef<string>} */
const region = computed(() => {
  return store.getters.getRegion.toUpperCase()
})

/** @type {import('vue').ComputedRef<{ gaming: any[] | null, music: any[] | null, sports: any[] | null, podcasts: any[] | null }>} */
const trendingCache = computed(() => {
  return store.getters.getTrendingCacheForRegion(region.value)
})

const isLoading = ref({ gaming: false, music: false, sports: false, podcasts: false })
const errorMessages = ref({ gaming: null, music: null, sports: null, podcasts: null })

const { tabId } = useTabContext()
const currentTabStorageKey = tabId ? `Trending/${tabId}/currentTab` : 'Trending/currentTab'

/** @type {import('vue').Ref<'gaming' | 'music' | 'sports' | 'podcasts'>} */
const currentTab = ref('gaming')

const isBackendSupported = computed(() => {
  return process.env.SUPPORTS_LOCAL_API && (backendFallback.value || backendPreference.value === 'local')
})

const currentErrorMessage = computed(() => {
  if (!isBackendSupported.value) {
    return t('Trending.Unsupported Backend')
  }

  return errorMessages.value[currentTab.value]
})

const shownResults = computed(() => {
  return trendingCache.value[currentTab.value] ?? []
})

/** A tab that loaded with no videos shows an empty state instead of a blank
 * panel; a tab that has not loaded yet has a null cache and must not claim
 * to be empty. */
const showsEmptyTrending = computed(() => trendingCache.value[currentTab.value]?.length === 0)

// Restore last used tab so navigating into a video and back returns here
const lastCurrentTabId = getSessionStorageItem(currentTabStorageKey)
if (lastCurrentTabId !== null && Object.hasOwn(isLoading.value, lastCurrentTabId)) {
  currentTab.value = lastCurrentTabId
}

const cacheEntry = trendingCache.value[currentTab.value]

if (cacheEntry === null) {
  onMounted(() => {
    getTrendingInfo()
  })
}

function getTrendingInfo(refresh = false) {
  const category = currentTab.value

  if (isLoading.value[category]) {
    return
  }

  if (!isBackendSupported.value) {
    return
  }

  if (refresh) {
    store.commit('clearTrendingCache', category)
  }

  getTrendingInfoLocal(category)
}

/**
 * @param {'gaming' | 'music' | 'sports' | 'podcasts'} category
 */
async function getTrendingInfoLocal(category) {
  isLoading.value[category] = true
  errorMessages.value[category] = null

  const requestedRegion = region.value
  try {
    const results = await getLocalTrending(requestedRegion, category)

    // Results for a region changed while loading are stale and refetched below.
    if (requestedRegion === region.value) {
      store.commit('setTrendingCache', { value: results, page: category, region: requestedRegion })
      store.commit('setLastTrendingRefreshTimestamp', { page: category, timestamp: new Date() })

      if (currentTab.value === category) {
        nextTick(() => {
          // Only recover focus lost to the disabled refresh button; never take
          // it from an element the user moved to while the results loaded.
          const activeElement = document.activeElement
          if (currentTab.value === category && (activeElement === null || activeElement === document.body)) {
            focusTab(category)
          }
        })
      }
    }
  } catch (error) {
    console.error(error)
    // A failure for a region changed while loading is refetched below.
    if (requestedRegion === region.value) {
      errorMessages.value[category] = t('Trending.Load Error')

      if (currentTab.value === category) {
        const errorMessage = t('Local API Error (Click to copy)')
        showApiErrorToast(errorMessage, error, showTabToast)
      }
    }
  } finally {
    isLoading.value[category] = false
  }

  if (requestedRegion !== region.value && currentTab.value === category) {
    getTrendingInfo()
  }
}

const tabs = computed(() => [
  { id: 'gaming', icon: 'gamepad', label: t('Trending.Gaming') },
  { id: 'music', icon: 'music', label: t('Trending.Music') },
  { id: 'sports', icon: 'trophy', label: t('Trending.Sports') },
  { id: 'podcasts', icon: 'podcast', label: t('Channel.Podcasts.Podcasts') }
])
const tabElements = useTemplateRef('tabElements')

/**
 * @param {number} index
 * @param {KeyboardEvent} event
 */
function focusAdjacentTab(index, event) {
  // Alt/Cmd+arrows navigate back and forward, Ctrl/Shift+Home/End scroll the page or extend a selection
  if (event.altKey || event.ctrlKey || event.metaKey ||
    (event.shiftKey && (event.key === 'Home' || event.key === 'End'))) { return }

  event.preventDefault()
  store.dispatch('showOutlines')

  const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
  tabElements.value?.[getTabIndexForKey(event.key, index, tabs.value.length, rtl)]?.focus()
}

/**
 * @param {string} tab
 */
function focusTab(tab) {
  tabElements.value?.[tabs.value.findIndex(({ id }) => id === tab)]?.focus()
}

/**
 * @param {'gaming' | 'music' | 'sports' | 'podcasts'} tab
 */
function changeTab(tab) {
  if (tab === currentTab.value) {
    return
  }

  currentTab.value = tab

  // Save last used tab, restored when the view is mounted again
  setSessionStorageItem(currentTabStorageKey, tab)

  const cacheEntry = trendingCache.value[tab]

  if (cacheEntry === null && !isLoading.value[tab] && errorMessages.value[tab] === null) {
    getTrendingInfo()
  }
}

// Results cached for another region are stale, so a kept-alive page reloads.
// Errors from that region must not keep the other categories from loading.
watch(region, () => {
  errorMessages.value = { gaming: null, music: null, sports: null, podcasts: null }
  if (trendingCache.value[currentTab.value] === null) getTrendingInfo()
})

// A tab opened on an unsupported backend never loaded, so switching to a
// supported one would otherwise leave a blank panel with no loader or retry.
watch(isBackendSupported, (supported) => {
  if (supported && trendingCache.value[currentTab.value] === null) getTrendingInfo()
})

useFeedRefreshShortcut(() => !isLoading.value[currentTab.value], () => getTrendingInfo(true))
</script>

<style scoped src="../stickyPageHeader.css" />
<style scoped src="./Trending.css" />
