<template>
  <FtSettingsSection
    :title="$t('Settings.Return YouTube Dislike Settings.Return YouTube Dislike Settings')"
    :icon="['fas', 'thumbs-down']"
  >
    <div class="settingsRows">
      <FtSettingSwitchRow
        setting="useReturnYouTubeDislikes"
        :title="$t('Settings.Return YouTube Dislike Settings.Enable Return YouTube Dislike')"
        :description="$t('Settings.Return YouTube Dislike Settings.Enable Return YouTube Dislike Description')"
        :icon="['fas', 'thumbs-down']"
      />
    </div>
    <FtAdvancedSettings
      v-if="useReturnYoutubeDislikes"
    >
      <FtFlexBox>
        <FtInput
          ref="returnYoutubeDislikesUrlInput"
          :icon="['fas', 'link']"
          :label="$t('Settings.Return YouTube Dislike Settings.Return YouTube Dislike Url')"
          placeholder="https://ryd-proxy.kavin.rocks"
          :supporting-text="$t('Form Inputs.Default Value', { value: 'https://ryd-proxy.kavin.rocks' })"
          :show-action-button="false"
          :show-label="true"
          :data-list="returnYoutubeDislikesInstances"
          :value="returnYoutubeDislikesUrl"
          setting-key="returnYouTubeDislikesUrl"
          @input="handleUpdateReturnYouTubeDislikesUrl"
          @blur="handleReturnYouTubeDislikesUrlBlur"
        />
      </FtFlexBox>
    </FtAdvancedSettings>
  </FtSettingsSection>
</template>

<script setup>
import { computed, useTemplateRef } from 'vue'

import FtSettingSwitchRow from '../../FtSettingSwitchRow/FtSettingSwitchRow.vue'
import FtSettingsSection from '../../FtSettingsSection/FtSettingsSection.vue'
import FtInput from '../../FtInput/FtInput.vue'
import FtFlexBox from '../../ft-flex-box/ft-flex-box.vue'
import FtAdvancedSettings from '../../FtAdvancedSettings/FtAdvancedSettings.vue'

import store from '../../../store/index'
import { getRYDInstances } from '../../../helpers/returnyoutubedislike'
import { normalizeServerUrl } from '../../../../apiBackends'

/** @type {import('vue').ComputedRef<boolean>} */
const useReturnYoutubeDislikes = computed(() => store.getters.getUseReturnYouTubeDislikes)

/** @type {import('vue').ComputedRef<string>} */
const returnYoutubeDislikesUrl = computed(() => store.getters.getReturnYouTubeDislikesUrl)

const returnYoutubeDislikesInstances = getRYDInstances()

const returnYoutubeDislikesUrlInputRef = useTemplateRef('returnYoutubeDislikesUrlInput')

/**
 * @param {string} value
 */
function handleUpdateReturnYouTubeDislikesUrl(value) {
  const cleaned = normalizeServerUrl(value).replace(/\/votes$/i, '')
  // While typing, an address that is not HTTP(S) yet keeps the saved server.
  if (cleaned === '' && value.trim() !== '') return
  store.dispatch('updateReturnYouTubeDislikesUrl', cleaned)
}

/** @param {string} value */
function handleReturnYouTubeDislikesUrlBlur(value) {
  if (normalizeServerUrl(value) === '' && value.trim() !== '') {
    returnYoutubeDislikesUrlInputRef.value?.setText(returnYoutubeDislikesUrl.value)
  }
}
</script>
