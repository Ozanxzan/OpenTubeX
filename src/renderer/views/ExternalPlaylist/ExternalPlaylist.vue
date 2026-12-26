<template>
  <div>
    <FtLoader
      v-if="isLoading"
      :fullscreen="true"
    />
    <FtStatusMessage
      v-else-if="!playlist"
      card
      class="card"
      v-bind="platformErrorAppearance(null, notFound)"
      :message="notFound ? t('Platforms.Playlist Not Found') : t('Platforms.Load Error', { platform: platform?.name ?? '' })"
    >
      <FtRetryButton @click="loadPlaylist" />
    </FtStatusMessage>
    <FtCard
      v-else
      class="card"
    >
      <div class="playlistHeader">
        <div class="playlistInfo">
          <h2
            class="playlistTitle"
            dir="auto"
          >
            {{ playlist.title }}
          </h2>
          <p class="playlistMeta">
            <span>
              <FtIcon
                :icon="PLATFORM_ICONS[platform.id]"
              />
              {{ platform.name }}
            </span>
            <component
              :is="channelRoute ? 'router-link' : 'span'"
              v-if="playlist.author"
              :to="channelRoute ?? undefined"
              :data-tab-title="playlist.author"
              dir="auto"
            >
              {{ playlist.author }}
            </component>
            <span v-if="playlist.itemCount != null">
              {{ t('Global.Counts.Video Count', { count: playlist.itemCount }, playlist.itemCount) }}
            </span>
          </p>
        </div>
        <FtIconButton
          :title="t('Platforms.Open Website', { platform: platform.name })"
          :icon="['fas', 'arrow-up-right-from-square']"
          theme="base-no-default"
          :size="20"
          :padding="8"
          @click="openExternalLink(playlist.url)"
        />
      </div>
      <!-- The next page button below tries again -->
      <FtStatusMessage
        v-if="moreError"
        compact
        :message="t('Platforms.Load Error', { platform: platform.name })"
      />
      <FtStatusMessage
        v-else-if="results.length === 0"
        tone="neutral"
        :icon="['fas', 'box-archive']"
        :message="t('Platforms.Empty Tab')"
      />
      <PlatformResultList
        :results="results"
        :hide-forbidden-titles="false"
      />
      <!-- After a failed page, the button tries again -->
      <FtAutoLoadNextPageWrapper
        v-if="continuation !== null"
        :key="autoLoadRevision"
        :loading="moreLoading"
        :paused="moreError || emptyPages >= MAX_EMPTY_PAGES"
        @load-next-page="loadMore"
      />
    </FtCard>
  </div>
</template>

<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { FtIcon } from '@opentubex/icons'

import FtAutoLoadNextPageWrapper from '../../components/FtAutoLoadNextPageWrapper.vue'
import FtRetryButton from '../../components/FtRetryButton.vue'
import FtCard from '../../components/ft-card/ft-card.vue'
import FtStatusMessage from '../../components/FtStatusMessage/FtStatusMessage.vue'
import FtIconButton from '../../components/FtIconButton/FtIconButton.vue'
import FtLoader from '../../components/FtLoader/FtLoader.vue'
import PlatformResultList from '../../components/PlatformResultList/PlatformResultList.vue'

import { getPlatformFetch, platformErrorAppearance } from '../../helpers/platformFetch'
import { usePagedResults } from '../../composables/usePagedResults'
import { rememberPlatformPageLink } from '../../helpers/platformPageLinks'
import { openExternalLink } from '../../helpers/utils'
import { useTabTitle } from '../../tabs/TabContext'
import { getPlatform } from '../../../platforms/index'
import { getPlatformChannelRoute, PLATFORM_ICONS } from '../../../platforms/routes'
import { platformResultKey } from '../../../platforms/results'

const { t } = useI18n()
const route = useRoute()
const setTabTitle = useTabTitle()

const platform = computed(() => getPlatform(route.query.platform))
const playlistId = computed(() => typeof route.query.id === 'string' ? route.query.id : '')

/** @type {import('vue').ShallowRef<import('../../../platforms/types').PlatformPlaylist | null>} */
const playlist = shallowRef(null)
// A playlist can hold the same item more than once
const { results, continuation, moreLoading, moreError, autoLoadRevision, startOver, loadMore: loadNextPage } = usePagedResults(
  async (next, signal) => (await platform.value.getPlaylist(getPlatformFetch(platform.value.id), playlistId.value, next, signal)).page,
  (shown, page) => [...shown, ...page]
)
const isLoading = ref(true)
const notFound = ref(false)
// Pages that add nothing still have a continuation, and automatic loading
// asks for the next one as soon as it shows. After this many in a row it
// waits for the button instead of paging without end, like
// PlatformSearchResults.
const MAX_EMPTY_PAGES = 5
const emptyPages = ref(0)
const channelRoute = computed(() => playlist.value?.channelId
  ? getPlatformChannelRoute(playlist.value.platform, playlist.value.channelId)
  : null)

// Keys of the results shown, kept as pages arrive so telling a page of
// repeats from one with something new never rescans the whole playlist
let shownResultKeys = new Set()

async function loadPlaylist() {
  const signal = startOver()
  isLoading.value = true
  notFound.value = false
  emptyPages.value = 0
  playlist.value = null
  shownResultKeys = new Set()
  if (!platform.value || !playlistId.value) {
    notFound.value = true
    setTabTitle(platform.value?.name ?? t('Playlist.Playlist Title Unavailable'))
    isLoading.value = false
    return
  }
  setTabTitle(platform.value.name, { placeholder: true })
  const pageRoute = route.fullPath
  try {
    const result = await platform.value.getPlaylist(getPlatformFetch(platform.value.id), playlistId.value, null, signal)
    if (signal.aborted) return
    playlist.value = result.playlist
    notFound.value = result.playlist === null
    results.value = result.page.results
    shownResultKeys = new Set(results.value.map(platformResultKey))
    emptyPages.value = results.value.length > 0 ? 0 : 1
    continuation.value = result.page.continuation
    if (result.playlist) {
      setTabTitle(result.playlist.title)
      rememberPlatformPageLink(pageRoute, result.playlist.url)
    }
  } catch (error) {
    if (signal.aborted) return
    console.error('Failed to load the playlist', error)
  } finally {
    if (!signal.aborted) isLoading.value = false
  }
}

async function loadMore() {
  // Automatic loading is paused after empty pages, so a call then is the
  // button asking for more pages again.
  if (emptyPages.value >= MAX_EMPTY_PAGES) emptyPages.value = 0
  if (moreLoading.value || continuation.value === null) return
  const requestedContinuation = continuation.value
  const shownBefore = shownResultKeys
  await loadNextPage()
  if (moreError.value) return
  // A playlist can hold the same item twice, so repeats still show, but a
  // page of nothing but repeats adds nothing new, like an empty one: fresh
  // continuations handing it back would otherwise page without end
  const addsNew = results.value.some(entry => !shownBefore.has(platformResultKey(entry)))
  shownResultKeys = new Set(results.value.map(platformResultKey))
  emptyPages.value = addsNew ? 0 : emptyPages.value + 1
  // A repeated continuation asks for the same page again, and the wrapper
  // only rechecks a changed one, so wait for the button instead of
  // leaving its loader up with no way to ask again.
  if (continuation.value !== null && continuation.value === requestedContinuation) {
    emptyPages.value = MAX_EMPTY_PAGES
  }
}

watch([() => route.query.platform, () => route.query.id], loadPlaylist, { immediate: true })
</script>

<style scoped src="../ExternalChannel/ExternalChannel.css" />
<style scoped>
.playlistHeader {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}

.playlistInfo {
  flex: 1;
  min-inline-size: 0;
}

.playlistTitle {
  margin-block-end: 0;
  overflow-wrap: anywhere;
}

.playlistMeta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin-block: 4px 16px;
  color: var(--tertiary-text-color);
}
</style>
