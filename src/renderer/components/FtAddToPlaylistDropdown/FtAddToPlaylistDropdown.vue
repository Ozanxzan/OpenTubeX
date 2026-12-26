<template>
  <FtMobileSheet
    class="playlistMobileSheet"
    :below-player="belowPlayer"
    :enabled="phoneLayout"
    :bottom="!docked"
    :open="sheetOpen"
    :title="t('User Playlists.Save to')"
    @close="handleSheetClose"
    @closed="closeDropdown"
  >
    <div
      ref="root"
      class="addToPlaylistDropdown"
      :class="{ phonePlaylistPicker: phoneLayout }"
      :style="searchSize && !phoneLayout && { minInlineSize: searchSize.inlineSize }"
    >
      <p class="dropdownHeader">
        {{ t('User Playlists.Save to') }}
      </p>
      <FtInput
        class="playlistSearch"
        variant="rounded"
        :icon="['fas', 'magnifying-glass']"
        input-type="search"
        :value="search"
        :placeholder="t('User Playlists.AddVideoPrompt.Search in Playlists')"
        :show-label="false"
        :show-action-button="false"
        @input="search = $event"
      />
      <div
        ref="listScroller"
        v-overlay-scrollbars
        data-scrollbar-always-visible
        class="playlistList"
        :style="searchSize && { minBlockSize: searchSize.listBlockSize }"
      >
        <!-- The clamp measures this wrapper, so the Load more row below
             the list is part of the scroll range it keeps. -->
        <div ref="listWrap">
          <!-- Rows take focus in the listbox's place, one at a time. -->
          <!-- eslint-disable-next-line vuejs-accessibility/interactive-supports-focus -->
          <ul
            ref="listContent"
            class="playlistListContent"
            role="listbox"
            aria-multiselectable="true"
            :aria-label="t('User Playlists.Add to Playlist')"
            @keydown="handleListKeydown"
          >
            <!-- eslint-disable vuejs-accessibility/no-autofocus -->
            <!-- eslint-disable-next-line vuejs-accessibility/interactive-supports-focus -- the rows use a roving tabindex, which the rule can't see -->
            <li
              v-for="(playlist, index) in displayedPlaylists"
              :key="playlist._id"
              class="playlistRow"
              :class="{ refused: refusesVideo(playlist) }"
              role="option"
              :aria-selected="containedIds.has(playlist._id)"
              :aria-disabled="refusesVideo(playlist)"
              :aria-setsize="filteredPlaylists.length"
              :aria-posinset="index + 1"
              :tabindex="playlist._id === tabbablePlaylistId ? 0 : -1"
              :autofocus="playlist._id === televisionStartId"
              @click="togglePlaylist(playlist)"
              @focus="activePlaylistId = playlist._id"
              @keydown.enter.exact.prevent="togglePlaylist(playlist)"
              @keydown.space.exact.prevent="togglePlaylist(playlist)"
            >
              <FtRetryImage
                alt=""
                class="playlistThumbnail"
                :class="{ blur: store.getters.getBlurThumbnails }"
                :src="playlistThumbnail(playlist)"
                sizes="48px"
                loading="lazy"
              />
              <span class="playlistDetails">
                <span class="playlistName">{{ playlist.playlistName }}</span>
                <span
                  v-if="refusesVideo(playlist)"
                  class="videoCount"
                >{{ t('User Playlists.YouTube Playlists Only Take YouTube Videos') }}</span>
                <span
                  v-else
                  class="videoCount"
                >{{ t('Global.Counts.Video Count', { count: playlist.videos.length }, playlist.videos.length) }}</span>
              </span>
              <FtIcon
                class="stateIcon"
                :icon="containedIds.has(playlist._id) ? ['fas', 'bookmark'] : ['far', 'bookmark']"
                fixed-width
              />
            </li>
            <!-- eslint-enable vuejs-accessibility/no-autofocus -->
          </ul>
          <!-- Hundreds of playlists would mount hundreds of rows and
               thumbnails at once, so only a page mounts at a time. -->
          <FtAutoLoadNextPageWrapper
            v-if="hasMorePlaylists"
            :key="playlistPage"
            class="playlistLoadMore"
            @load-next-page="playlistPage++"
          >
            <FtButton
              :label="t('User Playlists.Load More Playlists')"
              :icon="['fas', 'arrow-down']"
              @click="loadMorePlaylists"
            />
          </FtAutoLoadNextPageWrapper>
        </div>
      </div>
      <button
        type="button"
        class="playlistRow createRow"
        @click="openCreatePlaylistPrompt"
      >
        <FtIcon
          :icon="['fas', 'plus']"
          fixed-width
        />
        <span>{{ t('User Playlists.Create New Playlist') }}</span>
      </button>
    </div>
  </FtMobileSheet>
</template>

<script setup>
import FtInput from '../FtInput/FtInput.vue'
import { FtIcon } from '@opentubex/icons'
import { computed, inject, nextTick, onBeforeUnmount, ref, shallowRef, toRaw, useTemplateRef, watch } from 'vue'
import FtMobileSheet from '../FtMobileSheet/FtMobileSheet.vue'
import FtAutoLoadNextPageWrapper from '../FtAutoLoadNextPageWrapper.vue'
import FtButton from '../FtButton/FtButton.vue'
import { useListPagination } from '../../composables/useListPagination'
import FtRetryImage from '../FtRetryImage.vue'
import { usePhoneLayout } from '../../composables/usePhoneLayout'
import { useScrollClamp } from '../../composables/useScrollClamp'
import { useI18n } from 'vue-i18n'

import store from '../../store/index'
import { filterPlaylistsBySearch } from '../../helpers/localSearch'
import { getSavedVideoThumbnailUrl, showToast } from '../../helpers/utils'
import { playlistTakesVideo } from '../../helpers/externalMediaHistory'

import thumbnailPlaceholder from '../../assets/img/thumbnail_placeholder.svg'
import { nextListboxOptionIndex } from '../../helpers/listboxKeyNavigation'

const props = defineProps({
  belowPlayer: { type: Boolean, default: true },
  forceSheet: { type: Boolean, default: false },
  videoData: {
    type: Object,
    required: true
  }
})

const { locale, t } = useI18n()
const emit = defineEmits(['closed'])
const compactLayout = usePhoneLayout()
const phoneLayout = computed(() => props.forceSheet || compactLayout.value)
const search = ref('')
const closeIconDropdown = inject('closeIconDropdown', () => {})
function closeDropdown() {
  closeIconDropdown()
  emit('closed')
}
const sheetOpen = ref(true)
// Outside phones the sheet only wraps the dropdown, but it still takes Escape.
function handleSheetClose() {
  if (phoneLayout.value) {
    sheetOpen.value = false
  } else {
    closeDropdown()
  }
}
// On the watch page the sheet docks below the player like its other panels;
// elsewhere it is a bottom sheet that grows with the playlists
const docked = props.belowPlayer && inject('phonePanelPlayer', null) !== null
const listScroller = useTemplateRef('listScroller')
const listWrap = useTemplateRef('listWrap')
const listContent = useTemplateRef('listContent')
useScrollClamp(listScroller, listWrap)
const processedSearch = computed(() => search.value.trim())
const filteredPlaylists = computed(() => filterPlaylistsBySearch(playlists.value, search.value, locale.value))

// The dropdown and bottom sheet size themselves to their rows, so keep the size they had before
// searching instead of letting them shrink and move around while typing. The docked sheet has a
// fixed size already.
const root = useTemplateRef('root')
/** @type {import('vue').Ref<{ inlineSize: string, listBlockSize: string } | null>} */
const lockedSearchSize = ref(null)
const searchSize = computed(() => phoneLayout.value && docked ? null : lockedSearchSize.value)

// The kept size no longer fits a resized window
function releaseSearchSize() {
  lockedSearchSize.value = null
}
window.addEventListener('resize', releaseSearchSize)
onBeforeUnmount(() => window.removeEventListener('resize', releaseSearchSize))

// The watcher runs before the DOM updates, so this measures the rows shown before searching
watch(processedSearch, (processedSearch_) => {
  if (processedSearch_ === '') {
    lockedSearchSize.value = null
  } else if (lockedSearchSize.value === null && root.value && listScroller.value) {
    lockedSearchSize.value = {
      inlineSize: getComputedStyle(root.value).inlineSize,
      listBlockSize: getComputedStyle(listScroller.value).blockSize,
    }
  }
})

const allPlaylists = computed(() => store.getters.getAllPlaylists)

// Freeze the row order while the dropdown is open,
// otherwise toggling a playlist bumps its lastUpdatedAt and makes the rows jump around
const sortedPlaylistIds = () => allPlaylists.value
  .slice()
  .sort((a, b) => (b.lastUpdatedAt ?? 0) - (a.lastUpdatedAt ?? 0))
  .map((playlist) => playlist._id)
const initialOrder = shallowRef(sortedPlaylistIds())
// Startup reads the playlists after the first paint, so the order is frozen once they are read.
if (store.state.playlists.playlistsDeferred) {
  store.dispatch('ensurePlaylistsLoaded')
    .then(async () => {
      initialOrder.value = sortedPlaylistIds()
      // The picker may have opened before it had a playlist to start on. Leave
      // the focus alone once it moved into the picker, such as to the search.
      await nextTick()
      if (root.value?.contains(document.activeElement)) return
      listContent.value?.querySelector('[autofocus]')?.focus({ preventScroll: true })
    })
    .catch(console.error)
}

const playlists = computed(() => {
  const playlistsById = new Map(allPlaylists.value.map((playlist) => [playlist._id, playlist]))

  const rows = []
  for (const id of initialOrder.value) {
    const playlist = playlistsById.get(id)
    if (playlist != null) {
      rows.push(playlist)
      playlistsById.delete(id)
    }
  }

  // Playlists created while the dropdown is open go at the end
  rows.push(...playlistsById.values())

  return rows
})

const PLAYLIST_PAGE_SIZE = 100
const {
  page: playlistPage,
  displayedItems: displayedPlaylists,
  hasMore: hasMorePlaylists,
  loadMore: loadMorePlaylists,
} = useListPagination(filteredPlaylists, {
  pageSize: PLAYLIST_PAGE_SIZE,
  append: true,
  resetOn: () => search.value,
  scrollTarget: listScroller,
  // The Load more button remounts per page, so manual loading would
  // otherwise drop the focus on the body.
  focusItem: index => listContent.value?.children[index]?.focus(),
})

const videoThumbnail = computed(() => {
  return getSavedVideoThumbnailUrl(
    props.videoData,
    store.getters.getBackendPreference,
    store.getters.getCurrentInvidiousInstanceUrl,
    store.getters.getThumbnailPreference
  )
})

const containedIds = computed(() => {
  const videoId = props.videoData.videoId

  return new Set(
    allPlaylists.value
      // Reading the list tracks its replacement; its raw videos skip a proxy for each
      .filter((playlist) => toRaw(playlist.videos).some((video) => video.videoId === videoId))
      .map((playlist) => playlist._id)
  )
})

/**
 * @param {object} playlist
 */
function playlistThumbnail(playlist) {
  if (store.getters.getThumbnailPreference === 'hidden') return thumbnailPlaceholder
  if (playlist.customThumbnail) return playlist.customThumbnail
  if (playlist.videos.length === 0) {
    return thumbnailPlaceholder
  }

  return getSavedVideoThumbnailUrl(playlist.videos[0], store.getters.getBackendPreference, store.getters.getCurrentInvidiousInstanceUrl) ?? thumbnailPlaceholder
}

/**
 * Playlists synced with YouTube only take YouTube videos. A copy saved there
 * already can still be removed.
 * @param {object} playlist
 */
function refusesVideo(playlist) {
  return !containedIds.value.has(playlist._id) && !playlistTakesVideo(playlist, props.videoData.videoId)
}

/**
 * A TV remote starts on the first playlist, as typing a search takes it many
 * presses. Only among the rows already shown: an autofocus row inserted by
 * a later page would steal the focus while scrolling to it.
 */
const televisionStartId = computed(() => store.getters.getTelevision
  ? filteredPlaylists.value.slice(0, PLAYLIST_PAGE_SIZE).find(playlist => !refusesVideo(playlist))?._id
  : null)

// A page of rows is one Tab stop, as in a listbox: arrows move between
// rows, and Tab returns to the row last focused. A row the search filtered
// out hands the stop back to the first row shown.
const activePlaylistId = ref(null)
const tabbablePlaylistId = computed(() =>
  displayedPlaylists.value.some(playlist => playlist._id === activePlaylistId.value)
    ? activePlaylistId.value
    : televisionStartId.value ?? displayedPlaylists.value[0]?._id ?? null)

/** @param {KeyboardEvent} event */
function handleListKeydown(event) {
  const rows = listContent.value?.children ?? []
  const currentRow = event.target instanceof Element ? event.target.closest('.playlistRow') : null
  const next = nextListboxOptionIndex(event, Array.from(rows).indexOf(currentRow), rows.length)
  if (next === -1) return
  event.preventDefault()
  // The key moved within the list, so page shortcuts for it, such as the
  // player's volume on the arrows, must not take it as well
  event.stopPropagation()
  rows[next]?.focus()
}

/**
 * @param {object} playlist
 */
async function togglePlaylist(playlist) {
  if (refusesVideo(playlist)) return
  const playlistName = playlist.playlistName

  if (containedIds.value.has(playlist._id)) {
    const removed = await store.dispatch('removeVideo', {
      _id: playlist._id,
      // Remove all playlist items with the same videoId
      videoId: props.videoData.videoId,
    })

    showToast({
      message: removed
        ? t('Video.Video has been removed from {playlistName}', { playlistName })
        : t('Video.There was a problem removing the video from {playlistName}', { playlistName }),
      image: videoThumbnail.value,
      icon: removed ? ['fas', 'trash'] : ['fas', 'circle-exclamation'],
    })
  } else {
    // Concurrent activations are collapsed by the store, so a rapid second
    // click (or the quick bookmark button) cannot append a duplicate entry
    const saved = await store.dispatch('addVideo', {
      _id: playlist._id,
      // The action mutates the passed object, so hand it a copy
      videoData: { ...props.videoData },
    })

    showToast({
      message: saved
        ? t('Video.Video has been saved to {playlistName}', { playlistName })
        : t('Video.There was a problem saving the video to {playlistName}', { playlistName }),
      image: videoThumbnail.value,
      icon: saved ? ['fas', 'bookmark'] : ['fas', 'circle-exclamation'],
    })
  }
}

function openCreatePlaylistPrompt() {
  closeDropdown()
  store.dispatch('showCreatePlaylistPrompt', {
    title: store.getters.getNewPlaylistDefaultProperties.title || '',
    // The new playlist is created with this video already in it
    videos: [{ ...props.videoData }],
  })
}
</script>

<style scoped lang="scss" src="./FtAddToPlaylistDropdown.scss" />
