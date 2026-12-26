<template>
  <button
    type="button"
    class="phonePanelButton phonePanelCard"
    aria-haspopup="dialog"
    :aria-expanded="expanded"
    @click="emit('open')"
    @keydown.space="stopPlainActivationKey"
    @keyup.space="stopPlainActivationKey"
  >
    <FtIcon
      :icon="icon"
    />
    <span class="phonePanelLabel">
      <span>{{ label }}</span>
      <span
        v-if="preview !== null"
        class="phonePanelPreview"
        dir="auto"
      >{{ preview }}</span>
    </span>
    <FtIcon
      :icon="['fas', 'angle-down']"
    />
  </button>
</template>

<script setup>
import { FtIcon } from '@opentubex/icons'

import { stopPlainActivationKey } from '../../helpers/gamepadInput'

defineProps({
  icon: { type: Array, required: true },
  label: { type: String, required: true },
  preview: { type: String, default: null },
  expanded: { type: Boolean, default: false }
})
const emit = defineEmits(['open'])
</script>

<style scoped src="./PhonePanelButton.css" />
<style scoped src="../phonePanelCard.css" />
