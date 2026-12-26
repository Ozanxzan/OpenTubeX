<template>
  <div>
    <FtLoader
      v-if="isLoading"
      :fullscreen="true"
    />
    <FtStatusMessage
      v-else-if="!category"
      card
      class="card"
      v-bind="platformErrorAppearance(null, notFound)"
      :message="notFound ? t('Platforms.Category Not Found') : t('Platforms.Load Error', { platform: platform?.name ?? '' })"
    >
      <FtButton
        :label="t('User Playlists.SinglePlaylistView.Retry')"
        :icon="['fas', 'arrows-rotate']"
        variant="filled"
        theme="primary"
        @click="loadCategory"
      />
    </FtStatusMessage>
    <template v-else>
      <FtCard class="card">
        <div class="channelHeader">
          <FtRetryImage
            class="boxArt"
            :src="category.thumbnail"
            :fallback-icon="['fas', 'gamepad']"
            alt=""
          />
          <div class="channelInfo">
            <h2
              :id="headingId"
              class="channelName"
              dir="auto"
            >
              {{ category.name }}
            </h2>
            <p class="channelMeta">
              <span>
                <FtIcon
                  :icon="PLATFORM_ICONS[platform.id]"
                  aria-hidden="true"
                />
                {{ platform.name }}
              </span>
              <span v-if="category.viewerCount != null && !hideViews">
                {{ t('Global.Counts.Watching Count', { count: formatViewCount(category.viewerCount, shortenViewCounts) }, category.viewerCount) }}
              </span>
              <span v-if="category.followerCount != null && !hideChannelSubscriptions">
                {{ t('Platforms.Follower Count', { count: formatSubscriberCount(category.followerCount) }, category.followerCount) }}
              </span>
            </p>
            <ul
              v-if="category.tags"
              class="categoryTags"
              :aria-label="t('Platforms.Category Tags')"
            >
              <li
                v-for="tag in category.tags"
                :key="tag"
                class="tagChip"
                dir="auto"
              >
                {{ tag }}
              </li>
            </ul>
          </div>
          <div class="channelActions">
            <FtIconButton
              :title="t('Platforms.Open Website', { platform: platform.name })"
              :icon="['fas', 'arrow-up-right-from-square']"
              theme="base-no-default"
              :size="20"
              :padding="8"
              @click="openExternalLink(category.url)"
            />
          </div>
        </div>
        <template v-if="category.description">
          <p
            :id="descriptionId"
            ref="description"
            class="channelDescription"
            :class="{ expanded: descriptionExpanded }"
            dir="auto"
          >
            {{ category.description }}
          </p>
          <button
            v-if="descriptionExpanded || descriptionClamped"
            type="button"
            class="descriptionToggle"
            :aria-expanded="descriptionExpanded"
            :aria-controls="descriptionId"
            @click="descriptionExpanded = !descriptionExpanded"
          >
            {{ descriptionExpanded ? t('Description.Collapse Description') : t('Description.Expand Description') }}
            <FtIcon
              :icon="['fas', descriptionExpanded ? 'angle-up' : 'angle-down']"
              aria-hidden="true"
            />
          </button>
        </template>
        <FtTabs
          v-if="tabs.length > 1"
          class="channelTabs"
          role="tablist"
          :aria-labelledby="headingId"
        >
          <!-- eslint-disable-next-line vuejs-accessibility/interactive-supports-focus -- the tabs use a roving tabindex, which the rule can't see -->
          <div
            v-for="tab in tabs"
            :id="`${panelId}-${tab}`"
            :key="tab"
            :ref="element => setTabRef(tab, element)"
            class="tab"
            role="tab"
            :aria-selected="currentTab === tab"
            :aria-controls="panelId"
            :tabindex="currentTab === tab ? 0 : -1"
            :data-category-tab="tab"
            @click="changeTab(tab)"
            @keydown.space.enter.exact.prevent="changeTab(tab)"
            @keydown.left.right.home.end="focusNextTab(tab, $event)"
          >
            <FtIcon
              :icon="TAB_ICONS[tab]"
              class="tabIcon"
            />
            {{ tabLabels[tab] }}
          </div>
        </FtTabs>
      </FtCard>
      <FtCard
        :id="panelId"
        class="card"
        :role="tabs.length > 1 ? 'tabpanel' : undefined"
        :aria-labelledby="tabs.length > 1 ? `${panelId}-${currentTab}` : undefined"
      >
        <PlatformFilters
          v-if="tabOptions"
          :platform="platform"
          :options="tabOptions"
          :filters="filters"
          @change="updateQuery"
        />
        <FtLoader
          v-if="itemsLoading"
          class="items"
        />
        <FtStatusMessage
          v-else-if="itemsError"
          role="alert"
          :message="t('Platforms.Load Error', { platform: platform.name })"
        >
          <FtButton
            :label="t('User Playlists.SinglePlaylistView.Retry')"
            :icon="['fas', 'arrows-rotate']"
            variant="filled"
            theme="primary"
            @click="loadCategory"
          />
        </FtStatusMessage>
        <template v-else>
          <FtStatusMessage
            v-if="results.length === 0"
            tone="neutral"
            :icon="['fas', 'box-archive']"
            :message="t('Platforms.Empty Tab')"
          />
          <!-- Each tab and set of filters mounts its own list, so its items
               enter together instead of reflowing the previous ones -->
          <PlatformResultList
            :key="`${currentTab}:${filtersKey}`"
            class="items"
            appear
            :results="results"
            :show-categories="false"
          />
          <!-- A later page that failed loads again with the next page button -->
          <FtStatusMessage
            v-if="moreError"
            compact
            role="alert"
            :message="t('Platforms.Load Error', { platform: platform.name })"
          />
          <FtAutoLoadNextPageWrapper
            v-if="continuation !== null"
            :key="`${currentTab}:${filtersKey}:${autoLoadRevision}`"
            :loading="moreLoading"
            :paused="moreError || emptyPages >= MAX_EMPTY_PAGES"
            @load-next-page="loadMore"
          >
            <div
              class="getNextPage"
              role="button"
              tabindex="0"
              @click="loadMore"
              @keydown.enter.space.exact.prevent="loadMore"
            >
              <FtIcon :icon="['fas', 'magnifying-glass']" /> {{ t('Search Filters.Fetch more results') }}
            </div>
          </FtAutoLoadNextPageWrapper>
        </template>
      </FtCard>
    </template>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, shallowRef, ref, useId, useTemplateRef, watch, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { FtIcon } from '@opentubex/icons'

import FtAutoLoadNextPageWrapper from '../../components/FtAutoLoadNextPageWrapper.vue'
import FtButton from '../../components/FtButton/FtButton.vue'
import FtCard from '../../components/ft-card/ft-card.vue'
import FtStatusMessage from '../../components/FtStatusMessage/FtStatusMessage.vue'
import FtIconButton from '../../components/FtIconButton/FtIconButton.vue'
import FtLoader from '../../components/FtLoader/FtLoader.vue'
import FtRetryImage from '../../components/FtRetryImage.vue'
import FtTabs from '../../components/FtTabs/FtTabs.vue'
import PlatformFilters from '../../components/PlatformFilters/PlatformFilters.vue'
import PlatformResultList from '../../components/PlatformResultList/PlatformResultList.vue'

import store from '../../store/index'
import { useAutoLoadRevision } from '../../composables/useAutoLoadRevision'
import { usePlatformFilters } from '../../composables/usePlatformFilters'
import { getPlatformFetch, platformErrorAppearance } from '../../helpers/platformFetch'
import { rememberPlatformPageLink } from '../../helpers/platformPageLinks'
import { getTabIndexForKey } from '../../helpers/tabKeyNavigation'
import { formatSubscriberCount, formatViewCount, openExternalLink } from '../../helpers/utils'
import { useTabTitle } from '../../tabs/TabContext'
import { getPlatform, PLATFORM_ICONS } from '../../../platforms/index'
import { appendPlatformResults } from '../../../platforms/results'

/** @typedef {import('../../../platforms/types').PlatformCategoryTab} PlatformCategoryTab */

/** @type {Record<PlatformCategoryTab, string[]>} */
const TAB_ICONS = {
  live: ['fas', 'tower-broadcast'],
  videos: ['fas', 'video'],
  clips: ['fas', 'film']
}

const { t } = useI18n()
const route = useRoute()
const setTabTitle = useTabTitle()
const headingId = useId()
const panelId = useId()
const descriptionId = useId()

const platform = computed(() => getPlatform(route.query.platform))
const categoryId = computed(() => typeof route.query.id === 'string' ? route.query.id : '')
const hideViews = computed(() => store.getters.getHideVideoViews)
const shortenViewCounts = computed(() => store.getters.getShortenViewCounts)
const hideChannelSubscriptions = computed(() => store.getters.getHideChannelSubscriptions)

const tabs = computed(() => /** @type {PlatformCategoryTab[]} */ (Object.keys(platform.value?.categoryTabs ?? { live: null })))
// The tab stays in the address, so back and reload return to it
const currentTab = computed(() => tabs.value.includes(/** @type {any} */ (route.query.tab)) ? /** @type {PlatformCategoryTab} */ (route.query.tab) : tabs.value[0])
const tabOptions = computed(() => platform.value?.categoryTabs?.[currentTab.value])
const tabLabels = computed(() => ({
  live: t('Global.Live'),
  videos: t('Global.Videos'),
  clips: t('Subscriptions.Platforms.Clips')
}))

const { filters, filtersKey, updateQuery } = usePlatformFilters(platform, tabOptions)

/**
 * @param {PlatformCategoryTab} tab
 */
function changeTab(tab) {
  if (tab === currentTab.value) return
  // The languages apply to every tab, the other filters only to their own
  updateQuery({ tab: tab === tabs.value[0] ? undefined : tab, sort: undefined, type: undefined, tag: undefined })
}

/** @type {Map<string, HTMLElement>} */
const tabRefs = new Map()

/**
 * @param {string} tab
 * @param {unknown} element
 */
function setTabRef(tab, element) {
  if (element instanceof HTMLElement) tabRefs.set(tab, element)
  else tabRefs.delete(tab)
}

/**
 * @param {PlatformCategoryTab} tab
 * @param {KeyboardEvent} event
 */
function focusNextTab(tab, event) {
  // Alt+Left and Alt+Right navigate back and forward, as do Cmd+Left and
  // Cmd+Right, and Ctrl/Shift+Home and Ctrl/Shift+End scroll to the page's ends or extend a selection
  if (event.altKey || event.ctrlKey || event.metaKey ||
    (event.shiftKey && (event.key === 'Home' || event.key === 'End'))) return
  event.preventDefault()
  const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
  const next = tabs.value[getTabIndexForKey(event.key, tabs.value.indexOf(tab), tabs.value.length, rtl)]
  changeTab(next)
  tabRefs.get(next)?.focus()
}

const description = useTemplateRef('description')
const descriptionExpanded = ref(false)
// Only descriptions longer than their collapsed lines can expand
const descriptionClamped = ref(false)
watchEffect(onCleanup => {
  const element = description.value
  if (!element || descriptionExpanded.value) return
  const observer = new ResizeObserver(() => {
    descriptionClamped.value = element.scrollHeight > element.clientHeight
  })
  observer.observe(element)
  onCleanup(() => observer.disconnect())
})

/** @type {import('vue').ShallowRef<import('../../../platforms/types').PlatformCategory | null>} */
const category = shallowRef(null)
/** @type {import('vue').ShallowRef<import('../../../platforms/types').PlatformResult[]>} */
const results = shallowRef([])
/** The next page of the tab's items, null after the last */
const continuation = ref(/** @type {string | null} */ (null))
const isLoading = ref(true)
const itemsLoading = ref(false)
const itemsError = ref(false)
const moreLoading = ref(false)
const moreError = ref(false)
const notFound = ref(false)
// Pages that add nothing still have a continuation, and automatic loading
// asks for the next one as soon as it shows. After this many in a row it
// waits for the button instead of paging without end, like
// PlatformSearchResults.
const MAX_EMPTY_PAGES = 5
const emptyPages = ref(0)

let loadGeneration = 0
/** @type {AbortController | null} */
let loadController = null
/** The platform and ID of the category last loaded */
let loadedKey = ''

async function loadCategory() {
  const generation = ++loadGeneration
  loadController?.abort()
  const controller = new AbortController()
  loadController = controller
  // Other tabs and filters reload the items below the category, which stays
  const key = `${platform.value?.id}:${categoryId.value}`
  const sameCategory = category.value !== null && key === loadedKey
  loadedKey = key
  if (!sameCategory) {
    isLoading.value = true
    category.value = null
    descriptionExpanded.value = false
  }
  notFound.value = false
  itemsLoading.value = true
  itemsError.value = false
  results.value = []
  continuation.value = null
  moreLoading.value = false
  moreError.value = false
  emptyPages.value = 0
  if (!platform.value?.getCategory || !categoryId.value) {
    notFound.value = true
    category.value = null
    setTabTitle(platform.value?.name ?? t('Platforms.Category Name Unavailable'))
    isLoading.value = false
    itemsLoading.value = false
    return
  }
  if (!sameCategory) setTabTitle(platform.value.name, { placeholder: true })
  const pageRoute = route.fullPath
  try {
    const fetch = getPlatformFetch(platform.value.id)
    const result = await platform.value.getCategory(fetch, categoryId.value, currentTab.value, filters.value, null, controller.signal)
    if (generation !== loadGeneration) return
    notFound.value = result === null
    category.value = result?.category ?? null
    if (result) {
      results.value = itemResults(result.items)
      emptyPages.value = results.value.length > 0 ? 0 : 1
      continuation.value = result.continuation
      setTabTitle(result.category.name)
      rememberPlatformPageLink(pageRoute, result.category.url)
    }
  } catch (error) {
    if (generation !== loadGeneration) return
    console.error('Failed to load the category', error)
    itemsError.value = true
  } finally {
    if (generation === loadGeneration) {
      isLoading.value = false
      itemsLoading.value = false
    }
  }
}

/**
 * @param {import('../../../platforms/types').PlatformItem[]} items
 */
function itemResults(items) {
  return items.map(item => ({ kind: /** @type {const} */ ('item'), item }))
}

const autoLoadRevision = useAutoLoadRevision(() => continuation.value)

/** Loads the next page of the tab's items below the ones it shows */
async function loadMore() {
  // Automatic loading is paused after empty pages, so a call then is the
  // button asking for more pages again.
  if (emptyPages.value >= MAX_EMPTY_PAGES) emptyPages.value = 0
  if (moreLoading.value || continuation.value === null || !platform.value?.getCategory) return
  const generation = loadGeneration
  moreLoading.value = true
  moreError.value = false
  const requestedContinuation = continuation.value
  try {
    const fetch = getPlatformFetch(platform.value.id)
    const result = await platform.value.getCategory(fetch, categoryId.value, currentTab.value, filters.value, requestedContinuation, loadController?.signal)
    if (generation !== loadGeneration) return
    const shownBefore = results.value.length
    if (result) results.value = appendPlatformResults(results.value, itemResults(result.items))
    emptyPages.value = results.value.length > shownBefore ? 0 : emptyPages.value + 1
    continuation.value = result?.continuation ?? null
    // A repeated continuation asks for the same page again, and the wrapper
    // only rechecks a changed one, so wait for the button instead of
    // leaving its loader up with no way to ask again.
    if (continuation.value !== null && continuation.value === requestedContinuation) emptyPages.value = MAX_EMPTY_PAGES
  } catch (error) {
    if (generation !== loadGeneration) return
    console.error('Failed to load more of the category', error)
    moreError.value = true
  } finally {
    if (generation === loadGeneration) moreLoading.value = false
  }
}

onBeforeUnmount(() => loadController?.abort())

watch([() => route.query.platform, () => route.query.id, currentTab, filtersKey], loadCategory, { immediate: true })
</script>

<style scoped src="../ExternalChannel/ExternalChannel.css" />
<style scoped>
/* With a single action, it stays beside the name, which wraps instead */
.channelHeader {
  flex-wrap: nowrap;
  align-items: flex-start;
}

.channelInfo {
  flex-basis: 0;
  align-self: center;
}

.boxArt {
  flex: none;
  inline-size: 72px;
  aspect-ratio: 3 / 4;
  border-radius: var(--shape-corner-small);
  object-fit: cover;
  font-size: 72px;
}

.categoryTags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-block: 8px 0;
  margin-inline: 0;
  padding: 0;
  list-style: none;
}

.tagChip {
  padding-block: 2px;
  padding-inline: 10px;
  border-radius: var(--shape-corner-full);
  background-color: var(--search-bar-color);
  font-size: 13px;
  line-height: 20px;
}

.channelDescription.expanded {
  display: block;
}

.descriptionToggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-block-start: 4px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--primary-text-color);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.descriptionToggle:hover,
.descriptionToggle:focus-visible {
  text-decoration: underline;
}

/* With the list items' own padding, their thumbnails sit as far below the
   filters as the filters' labels below the card's edge */
.items {
  margin-block-start: calc(10px * var(--ui-density));
}
</style>
