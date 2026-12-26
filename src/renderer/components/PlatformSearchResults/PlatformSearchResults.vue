<template>
  <div class="platformSearch">
    <FtLoader v-if="loading && results.length === 0" />
    <template v-else>
      <FtStatusMessage
        v-if="error"
        role="alert"
        :compact="results.length > 0"
        v-bind="platformErrorAppearance(error.cause)"
        :message="canPassBrowserCheck(error.cause) ? t('Platforms.Browser Check', { platform: platform.name }) : t('Platforms.Load Error', { platform: platform.name })"
      >
        <!-- Later pages try again with their next page button, unless a check fails them -->
        <PlatformRetryButton
          v-if="results.length === 0 || canPassBrowserCheck(error.cause)"
          :error="error.cause"
          variant="filled"
          theme="primary"
          @retry="search(error.more)"
        />
      </FtStatusMessage>
      <PlatformResultList
        appear
        :results="results"
      />
      <!-- After a failed page, the button tries again -->
      <FtAutoLoadNextPageWrapper
        v-if="continuation !== null"
        :key="`${searchKey}:${autoLoadRevision}`"
        :loading="loading"
        :paused="error !== null || emptyPages >= MAX_EMPTY_PAGES"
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
      <p
        v-else-if="error === null"
        class="searchStatus"
        role="status"
      >
        {{ t('Search Filters.There are no more results for this search') }}
      </p>
    </template>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { FtIcon } from '@opentubex/icons'

import FtAutoLoadNextPageWrapper from '../FtAutoLoadNextPageWrapper.vue'
import FtStatusMessage from '../FtStatusMessage/FtStatusMessage.vue'
import FtLoader from '../FtLoader/FtLoader.vue'
import PlatformResultList from '../PlatformResultList/PlatformResultList.vue'
import PlatformRetryButton from '../PlatformRetryButton/PlatformRetryButton.vue'

import store from '../../store/index'
import { canPassBrowserCheck, getPlatformFetch, platformErrorAppearance } from '../../helpers/platformFetch'
import { useAutoLoadRevision } from '../../composables/useAutoLoadRevision'
import { appendPlatformResults } from '../../../platforms/results'

const props = defineProps({
  /** @type {import('vue').PropType<import('../../../platforms/types').Platform>} */
  platform: {
    type: Object,
    required: true
  },
  query: {
    type: String,
    required: true
  },
  /** @type {import('vue').PropType<import('../../../platforms/types').PlatformSearchType>} */
  type: {
    type: String,
    required: true
  },
  /**
   * The filters that the platform takes for the type
   * @type {import('vue').PropType<Pick<import('../../../searchSettings').SearchSettings, 'prioritize' | 'time' | 'duration'>>}
   */
  filters: {
    type: Object,
    default: () => ({ prioritize: 'relevance', time: '', duration: '' })
  }
})

const { t } = useI18n()

/** @type {import('vue').ShallowRef<import('../../../platforms/types').PlatformResult[]>} */
const results = shallowRef([])
const continuation = ref(/** @type {string | null} */ (null))
const loading = ref(false)
/** What failed the last page, and whether it was a later one */
const error = shallowRef(/** @type {{ cause: unknown, more: boolean } | null} */ (null))
// Pages that add nothing still have a continuation, and automatic loading
// asks for the next one as soon as it shows. After this many in a row it
// waits for the button instead of paging without end, like SearchPage.
const MAX_EMPTY_PAGES = 5
const emptyPages = ref(0)
let generation = 0
/** @type {AbortController | null} */
let loadController = null

/** The filters, and the options the user chose for the platform's searches, such as the server that searches PeerTube */
const searchOptions = computed(() => ({
  ...props.platform.searchOptions?.(store.getters),
  sort: props.filters.prioritize,
  time: props.filters.time,
  duration: props.filters.duration
}))
const searchKey = computed(() => JSON.stringify([props.platform.id, props.query, props.type, searchOptions.value]))

/**
 * @param {boolean} more whether to load the next page
 */
async function search(more) {
  const current = ++generation
  // A search that moved on stops asking the platform, not only showing
  loadController?.abort()
  const controller = new AbortController()
  loadController = controller
  loading.value = true
  error.value = null
  if (!more) {
    results.value = []
    continuation.value = null
    emptyPages.value = 0
  }
  const requestedContinuation = more ? continuation.value : null
  try {
    const page = await props.platform.search(getPlatformFetch(props.platform.id), props.query, props.type, requestedContinuation, controller.signal, searchOptions.value)
    if (current !== generation) return
    const shownBefore = results.value.length
    results.value = more ? appendPlatformResults(results.value, page.results) : page.results
    emptyPages.value = results.value.length > shownBefore ? 0 : emptyPages.value + 1
    continuation.value = page.continuation
    // A repeated continuation asks for the same page again, and the wrapper
    // only rechecks a changed one, so wait for the button instead of
    // leaving its loader up with no way to ask again.
    if (continuation.value !== null && continuation.value === requestedContinuation) emptyPages.value = MAX_EMPTY_PAGES
  } catch (searchError) {
    if (current !== generation) return
    console.error('Failed to search', searchError)
    error.value = { cause: searchError, more }
  } finally {
    if (current === generation) loading.value = false
  }
}

const autoLoadRevision = useAutoLoadRevision(() => continuation.value)

function loadMore() {
  // Automatic loading is paused after empty pages, so a call then is the
  // button asking for more pages again.
  if (emptyPages.value >= MAX_EMPTY_PAGES) emptyPages.value = 0
  if (!loading.value && continuation.value !== null) search(true)
}

watch(searchKey, () => search(false), { immediate: true })
onBeforeUnmount(() => loadController?.abort())
</script>

<style scoped src="./PlatformSearchResults.css" />
