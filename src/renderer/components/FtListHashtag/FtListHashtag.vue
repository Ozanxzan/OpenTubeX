<template>
  <div
    class="ft-list-hashtag ft-list-item"
    :class="{
      list: listType === 'list',
      grid: listType !== 'list',
      [appearance]: true
    }"
  >
    <div class="channelThumbnail">
      <router-link
        class="channelThumbnailLink"
        tabindex="-1"
        aria-hidden="true"
        :to="url"
      >
        <FtIcon
          class="hashtagImage"
          :icon="['fas', 'hashtag']"
        />
      </router-link>
    </div>
    <div class="info">
      <router-link
        class="title"
        :to="url"
      >
        <h3
          class="h3Title"
          dir="auto"
        >
          {{ title }}
        </h3>
      </router-link>
      <div class="infoLine">
        <span
          v-if="channelCount"
          class="channelCount"
        >
          {{ $t('Global.Counts.Channel Count', {count: formattedChannelCount}, channelCount) }}
        </span>
        <span
          v-if="videoCount"
          class="videoCount"
        >
          <template v-if="channelCount"> • </template>
          {{ $t('Global.Counts.Video Count', {count: formattedVideosCount}, videoCount) }}
        </span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { FtIcon } from '@opentubex/icons'
import { computed } from 'vue'

import { useListType } from '../../composables/useListType'

import { formatNumber } from '../../helpers/utils'
import { isRoundedNumber } from '../../helpers/viewCounts'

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

// Search results are only checked for their type, so an instance can leave
// any of these fields out or send another shape: a non-string title crashed
// on substring below, and a count that is not a finite positive number
// showed its label with no number in it.
/** @type {string} */
const title = typeof props.data.title === 'string' ? props.data.title : ''
/** @type {number | null} */
const channelCount = Number.isFinite(props.data.channelCount) && props.data.channelCount > 0
  ? props.data.channelCount
  : null
/** @type {number | null} */
const videoCount = Number.isFinite(props.data.videoCount) && props.data.videoCount > 0
  ? props.data.videoCount
  : null
/** @type {string} */
const url = `/hashtag/${encodeURIComponent(title.substring(1))}`

const formattedChannelCount = computed(() => {
  return formatNumber(channelCount, channelCount != null && isRoundedNumber(channelCount) ? { notation: 'compact' } : undefined)
})

const formattedVideosCount = computed(() => {
  return formatNumber(videoCount, videoCount != null && isRoundedNumber(videoCount) ? { notation: 'compact' } : undefined)
})
</script>

<style scoped lang="scss" src="./FtListHashtag.scss" />
