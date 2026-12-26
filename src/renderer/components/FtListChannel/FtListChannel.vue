<template>
  <div
    class="ft-list-channel ft-list-item"
    :class="{
      list: listType === 'list',
      grid: listType !== 'list',
      [appearance]: true
    }"
  >
    <div class="channelThumbnail">
      <component
        :is="enableChannelLinks ? 'router-link' : 'div'"
        :to="`/channel/${id}`"
        :data-tab-title="name"
        class="channelThumbnailLink"
        tabindex="-1"
        aria-hidden="true"
      >
        <FtRetryImage
          :fallback-icon="isGame ? ['fas', 'gamepad'] : ['fas', 'circle-user']"
          :src="thumbnail"
          :class="!isGame ? 'channelImage' : 'gameImage'"
          alt=""
        />
      </component>
    </div>
    <div
      ref="infoAndSubscribe"
      class="infoAndSubscribe"
    >
      <div class="info">
        <component
          :is="enableChannelLinks ? 'router-link' : 'span'"
          class="title"
          :to="`/channel/${id}`"
          :data-tab-title="name"
        >
          <h3
            class="h3Title"
            dir="auto"
          >
            <FtVerifiedBadge
              :name="name"
              :verified="data.authorVerified"
              :artist="data.authorVerifiedArtist"
            />
          </h3>
        </component>
        <div
          ref="metadataLine"
          class="infoLine"
          :class="{ metadataWrapped }"
        >
          <span
            v-if="showPlatformBadge"
            class="platformName"
          >
            <FtIcon
              :icon="['fab', 'youtube']"
            />
            {{ YOUTUBE_NAME }}
          </span>
          <component
            :is="enableChannelLinks ? 'router-link' : 'span'"
            v-if="handle !== null"
            class="handle"
            :class="{ hasMetadataSeparator: showPlatformBadge }"
            dir="auto"
            :to="`/channel/${id}`"
            :data-tab-title="name"
          >
            {{ handle }}
          </component>
          <span
            v-if="subscriberCount !== null && !hideChannelSubscriptions"
            class="subscriberCount"
            :class="{ hasMetadataSeparator: showPlatformBadge || handle !== null }"
          >
            {{ $t('Global.Counts.Subscriber Count', {count: formattedSubscriberCount}, subscriberCount) }}
          </span>
          <span
            v-if="handle == null && videoCount != null"
            class="videoCount"
            :class="{ hasMetadataSeparator: showPlatformBadge || (subscriberCount !== null && !hideChannelSubscriptions) }"
          >
            {{ $t('Global.Counts.Video Count', {count: formattedVideoCount}, videoCount) }}
          </span>
        </div>
        <div
          v-if="isAiSlopWarned"
          class="videoTagLine"
        >
          <span class="channelTag aiSlopTag">
            <FtIcon
              :icon="['fas', 'robot']"
            />
            {{ $t('Search Listing.Label.Possibly AI-generated') }}
          </span>
        </div>
        <p
          v-if="listType === 'list'"
          v-safer-html="description"
          class="description"
          dir="auto"
        />
      </div>
      <FtSubscribeButton
        v-if="!hideUnsubscribeButton"
        class="channelSubscribeButton"
        :channel-id="id"
        :channel-name="name"
        :channel-thumbnail="thumbnail"
        :channel-handle="handle"
        :compact="compactSubscribe"
      />
    </div>
  </div>
</template>

<script setup>
import FtRetryImage from '../FtRetryImage.vue'
import { FtIcon } from '@opentubex/icons'
import { computed, inject, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { isRendered } from '../../helpers/rendered'
import { useMetadataWrapped } from '../../composables/useMetadataWrapped'

import FtSubscribeButton from '../FtSubscribeButton/FtSubscribeButton.vue'
import FtVerifiedBadge from '../FtVerifiedBadge/FtVerifiedBadge.vue'
import { vSaferHtml } from '../../directives/vSaferHtml'

import store from '../../store/index'
import { useListType } from '../../composables/useListType'

import { isOnAiSlopList } from '../../helpers/aiSlopList'
import { youtubeImageUrlToInvidious } from '../../helpers/api/invidious'
import { getOriginalChannelName } from '../../helpers/api/local'
import { observeResize, unobserveResize } from '../../helpers/sharedResizeObserver'
import { platformBadgesKey } from '../../helpers/subscribedBadges'
import { labeledSubscribeButtonWidth } from '../../helpers/subscribeButton'
import { formatNumber, formatSubscriberCount } from '../../helpers/utils'

const YOUTUBE_NAME = 'YouTube'
const showPlatformBadge = inject(platformBadgesKey, false)

const props = defineProps({
  data: {
    type: Object,
    required: true
  },
  appearance: {
    type: String,
    required: true
  }
})

const listType = useListType()

/** @type {import('vue').ComputedRef<boolean>} */
const hideChannelSubscriptions = computed(() => {
  return store.getters.getHideChannelSubscriptions
})

/** @type {import('vue').ComputedRef<boolean>} */
const hideUnsubscribeButton = computed(() => {
  return store.getters.getHideUnsubscribeButton
})

/** Channels on the AiSList warnlist are labelled instead of being hidden */
const isAiSlopWarned = computed(() => isOnAiSlopList(store.getters.getAiSlopWarnedChannels, {
  authorId: props.data.id ?? props.data.authorId
}))

const enableChannelLinks = computed(() => !store.getters.getDisableChannelLinks)

const metadataWrapped = useMetadataWrapped(useTemplateRef('metadataLine'))

const infoAndSubscribe = useTemplateRef('infoAndSubscribe')
const compactSubscribe = ref(false)
/** @type {Element[]} */
let observedSubscribeElements = []

/** Drops the subscribe label when the button group would overflow the card, like in narrow grid columns. */
function updateSubscribeLayout() {
  if (!infoAndSubscribe.value || !isRendered(infoAndSubscribe.value)) return
  const buttonList = infoAndSubscribe.value.querySelector('.buttonList')
  const button = buttonList?.querySelector('.subscribeButton')
  if (!button) return
  const available = infoAndSubscribe.value.getBoundingClientRect().width
  if (available <= 0) return
  const style = getComputedStyle(buttonList)
  const width = buttonList.getBoundingClientRect().width + (Number.parseFloat(style.marginInlineStart) || 0) +
    (Number.parseFloat(style.marginInlineEnd) || 0) + labeledSubscribeButtonWidth(button) - button.getBoundingClientRect().width
  const compact = width > available + 0.5
  if (compact !== compactSubscribe.value) compactSubscribe.value = compact
}

function unobserveSubscribeElements() {
  for (const element of observedSubscribeElements) {
    unobserveResize(element)
  }
  observedSubscribeElements = []
}

function observeSubscribeButton() {
  unobserveSubscribeElements()
  const buttonList = infoAndSubscribe.value?.querySelector('.buttonList')
  if (buttonList) {
    const targets = [infoAndSubscribe.value, buttonList]
    // The hidden label of the compact button changes width without resizing the group.
    const label = buttonList.querySelector('.subscribeLabel')
    if (label) targets.push(label)
    for (const target of targets) {
      observeResize(target, updateSubscribeLayout)
    }
    observedSubscribeElements = targets
  }
  updateSubscribeLayout()
}

watch(hideUnsubscribeButton, observeSubscribeButton, { flush: 'post' })

onMounted(observeSubscribeButton)

onBeforeUnmount(unobserveSubscribeElements)

const id = ref('')
const thumbnail = ref('')
const name = ref('')
/** @type {import('vue').Ref<number | null>} */
const subscriberCount = ref(null)
/** @type {import('vue').Ref<number | null>} */
const videoCount = ref(null)
/** @type {import('vue').Ref<string | null>} */
const handle = ref(null)
const description = ref('')
const isGame = ref(null)

// A refreshed list reuses the card for the same channel, so parse again
// when its data is replaced instead of keeping the first result's fields.
watch(() => props.data, parseData, { immediate: true })

watch([() => props.data, () => store.getters.getAvoidTranslation], ([data, preference], _, onCleanup) => {
  if (!process.env.SUPPORTS_LOCAL_API || data.dataSource !== 'local') return
  name.value = typeof data.name === 'string' ? data.name : ''
  if (preference !== 'entire_app' || data.isGame) return

  let active = true
  onCleanup(() => { active = false })
  getOriginalChannelName(data.id).then(originalName => {
    if (!active || !originalName) return
    name.value = originalName
    if (store.getters.getSubscribedChannelIdSet.has(data.id)) {
      store.dispatch('updateSubscriptionDetails', { channelId: data.id, channelName: originalName })
    }
  })
}, { immediate: true })

const formattedSubscriberCount = computed(() => {
  if (subscriberCount.value != null) {
    return formatSubscriberCount(subscriberCount.value)
  }

  return ''
})

const formattedVideoCount = computed(() => {
  if (videoCount.value != null) {
    return formatNumber(videoCount.value)
  }

  return ''
})

function parseData() {
  id.value = ''
  thumbnail.value = ''
  name.value = ''
  subscriberCount.value = null
  videoCount.value = null
  handle.value = null
  description.value = ''
  isGame.value = null

  if (process.env.SUPPORTS_LOCAL_API && props.data.dataSource === 'local') {
    parseLocalData()
  } else {
    parseInvidiousData()
  }
}

function parseLocalData() {
  // Game and grid channel results can leave any of these out, and their
  // counts come out NaN when the text holds no number.
  thumbnail.value = typeof props.data.thumbnail === 'string' ? props.data.thumbnail : ''
  name.value = typeof props.data.name === 'string' ? props.data.name : ''
  id.value = typeof props.data.id === 'string' ? props.data.id : ''
  subscriberCount.value = Number.isFinite(props.data.subscribers) ? props.data.subscribers : null
  videoCount.value = Number.isFinite(props.data.videos) ? props.data.videos : null
  handle.value = typeof props.data.handle === 'string' && props.data.handle !== '' ? props.data.handle : null
  description.value = typeof props.data.descriptionShort === 'string' ? props.data.descriptionShort : ''
  isGame.value = props.data.isGame === true
}

function parseInvidiousData() {
  // Search and popular results are only checked for their type, so an
  // instance can leave any of these fields out or send another shape.
  const thumbnails = Array.isArray(props.data.authorThumbnails) ? props.data.authorThumbnails : []
  // Can be prefixed with `https://` or `//` (protocol relative)
  /** @type {string | null} */
  const thumbnailUrl = thumbnails.findLast(thumbnail => typeof thumbnail?.url === 'string')?.url ?? null

  thumbnail.value = youtubeImageUrlToInvidious(thumbnailUrl)

  name.value = typeof props.data.author === 'string' ? props.data.author : ''
  id.value = typeof props.data.authorId === 'string' ? props.data.authorId : ''
  subscriberCount.value = Number.isFinite(props.data.subCount) ? props.data.subCount : null

  if (typeof props.data.channelHandle === 'string' && props.data.channelHandle !== '') {
    handle.value = props.data.channelHandle
  } else if (Number.isFinite(props.data.videoCount)) {
    videoCount.value = props.data.videoCount
  }

  description.value = typeof props.data.description === 'string' ? props.data.description : ''
}
</script>

<style scoped lang="scss" src="./FtListChannel.scss" />
