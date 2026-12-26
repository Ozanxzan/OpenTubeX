<template>
  <Teleport
    v-if="settingsOverlayActive"
    :to="teleportTarget"
  >
    <ModalLeaveTransition>
      <div
        ref="prompt"
        class="prompt"
        :class="{ lockScroll }"
        tabindex="-1"
        :inert="inert"
        @vue:before-mount="preparePrompt"
        @vue:mounted="activatePrompt"
        @vue:before-unmount="deactivatePrompt"
        @pointerdown.stop
        @touchstart.stop
        @touchend.stop
        @dblclick.stop
        @click.stop="handleClick"
        @keydown.enter.exact.stop="($event.target === $event.currentTarget) && hide()"
        @keydown.space="stopPlainActivationKey"
        @keyup.space="stopPlainActivationKey"
        @keydown.left.right.capture="handleArrowKeys"
      >
        <FtCard
          ref="promptCard"
          v-overlay-scrollbars="!fixedLayout"
          :fixed-background="false"
          class="promptCard"
          :class="{ autosize, fixedLayout, reservesSpace: !!$slots.reserve, optionPrompt: !fixedLayout && !$slots.default, [theme]: true, [cardClass]: cardClass !== '' }"
          :inert="busy"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="id"
          :aria-describedby="!fixedLayout && !$slots.default && extraLabels.length > 0
            ? extraLabels.map((_, index) => `${id}-description-${index}`).join(' ')
            : undefined"
        >
          <slot
            name="label"
            :label-id="id"
          >
            <h2
              :id="id"
              class="center"
            >
              {{ label }}
            </h2>
          </slot>

          <template v-if="fixedLayout">
            <div
              ref="promptContentScroller"
              v-overlay-scrollbars="contentScrollable"
              :class="contentScrollable ? 'promptContentScroller' : 'promptManagedContent'"
            >
              <div
                ref="promptContent"
                class="promptContent"
              >
                <slot />
              </div>
            </div>
            <!-- Content that is never shown but gives the card its size, so
                 that the card stays in place when the content above changes -->
            <div
              v-if="$slots.reserve"
              class="promptReserve"
              aria-hidden="true"
              inert
            >
              <slot name="reserve" />
            </div>
            <div class="promptFixedFooter">
              <slot name="footer" />
            </div>
          </template>
          <slot v-else>
            <p
              v-for="(extraLabel, index) in extraLabels"
              :id="`${id}-description-${index}`"
              :key="extraLabel"
              class="center"
            >
              {{ extraLabel }}
            </p>
            <FtButtonGroup>
              <FtButton
                v-for="(option, index) in optionNames"
                :key="index"
                :label="option"
                :variant="optionVariants[index]"
                :text-color="optionButtonTextColor(index)"
                :background-color="optionButtonBackgroundColor(index)"
                :theme="isOptionDestructive(index) ? 'destructive' : ''"
                :icon="optionIcons[index] ?? (isOptionDestructive(index) ? ['fas', 'trash'] : null)"
                @click="click(optionValues[index])"
              />
            </FtButtonGroup>
          </slot>
        </FtCard>
      </div>
    </ModalLeaveTransition>
  </Teleport>
</template>

<script setup>
import { inject, nextTick, useId, useTemplateRef } from 'vue'

import { afterModalLeave, ModalLeaveTransition } from '../../helpers/modalTransition'
import { useFullscreenTeleportTarget } from '../../composables/useFullscreenTeleportTarget'
import { useScrollClamp } from '../../composables/useScrollClamp'
import { useSettingsOverlay } from '../../composables/useSettingsOverlay'
import { trapTabKey } from '../../helpers/focusTrap'
import { stopPlainActivationKey } from '../../helpers/gamepadInput'
import { holdRootClass } from '../../helpers/rootClasses'
import store from '../../store/index'

import FtCard from '../ft-card/ft-card.vue'
import FtButton from '../FtButton/FtButton.vue'
import FtButtonGroup from '../FtButtonGroup/FtButtonGroup.vue'
import { initialPromptFocusIndex, shouldTrapPromptTab } from './promptFocus'
import { lockBodyScroll, unlockBodyScroll } from './scrollLock'

const props = defineProps({
  label: {
    type: String,
    default: ''
  },
  extraLabels: {
    type: Array,
    default: () => []
  },
  optionNames: {
    type: Array,
    default: () => []
  },
  optionValues: {
    type: Array,
    default: () => []
  },
  optionIcons: {
    type: Array,
    default: () => []
  },
  optionVariants: {
    type: Array,
    default: () => []
  },
  autosize: {
    type: Boolean,
    default: false
  },
  isFirstOptionDestructive: {
    type: Boolean,
    default: false
  },
  /** Marks this many leading options as destructive, for prompts with several. */
  destructiveOptionCount: {
    type: Number,
    default: 0
  },
  theme: {
    type: String,
    default: 'base'
  },
  cardClass: {
    type: String,
    default: ''
  },
  inert: {
    type: Boolean,
    default: false
  },
  busy: {
    type: Boolean,
    default: false
  },
  lockScroll: {
    type: Boolean,
    default: true
  },
  contentScrollable: { type: Boolean, default: true },
  fixedLayout: {
    type: Boolean,
    default: false
  },
  /**
   * Selector of the control in the prompt that takes the focus when it opens,
   * instead of its first button. For prompts whose content is the point, such
   * as filters, where a gamepad starting on the footer finds little to move to.
   */
  initialFocus: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['click'])
const settingsOverlayActive = useSettingsOverlay(() => emit('click', null))

const id = useId()
// A modal sheet above the prompt takes Escape, as in handleEscape.
const teleportTarget = useFullscreenTeleportTarget(() => emit('click', null),
  () => props.busy || !isTopmostPrompt() || document.querySelector('dialog:modal') !== null)

const promptCard = useTemplateRef('promptCard')
const promptContentScroller = useTemplateRef('promptContentScroller')
useScrollClamp(promptContentScroller, useTemplateRef('promptContent'))

defineExpose({ contentScroller: promptContentScroller })
const prompt = useTemplateRef('prompt')

let lastActiveElement = null
let scrollLocked = false
let registered = false
let releaseRootClass = null

function preparePrompt() {
  if (props.lockScroll && settingsOverlayActive.value) {
    lockBodyScroll()
    scrollLocked = true
  }
}

function activatePrompt() {
  if (!settingsOverlayActive.value || !prompt.value?.isConnected) return
  lastActiveElement = document.activeElement
  document.addEventListener('keydown', handleEscape, true)
  document.addEventListener('keydown', handleTabKey)
  store.commit('addOpenPrompt', id)
  registered = true
  // Lets app-wide overlays such as the connection status go below the prompt.
  releaseRootClass = holdRootClass('appPromptOpen')

  nextTick(() => {
    if (!settingsOverlayActive.value || !promptCard.value) return
    // Opening by key shows this focus, and opening by click or tap doesn't, see handleFocusIn in App.vue.
    const initialFocus = props.initialFocus ? promptCard.value.$el.querySelector(props.initialFocus) : null
    if (initialFocus instanceof HTMLElement) {
      initialFocus.focus()
    } else {
      const focusIndex = initialPromptFocusIndex(
        props.optionNames.length,
        Math.max(props.isFirstOptionDestructive ? 1 : 0, props.destructiveOptionCount)
      )
      // Every option is destructive: focus the prompt itself, whose Enter
      // cancels, instead of an option a held key could confirm.
      if (focusIndex < 0) prompt.value?.focus()
      else focusItem(focusIndex)
    }
  })
}

/**
 * @param {import('vue').VNode} vnode
 */
function deactivatePrompt(vnode) {
  document.removeEventListener('keydown', handleEscape, true)
  document.removeEventListener('keydown', handleTabKey)
  if (registered) {
    store.commit('removeOpenPrompt', id)
    registered = false
    // The prompt stays visible while its exit animation plays.
    afterModalLeave(vnode.el, releaseRootClass)
    releaseRootClass = null
    nextTick(() => {
      if (settingsOverlayActive.value) lastActiveElement?.focus({ preventScroll: true })
    })
  }
  if (scrollLocked) {
    unlockBodyScroll()
    scrollLocked = false
  }
}

/**
 * @param {number} index
 */
function isOptionDestructive(index) {
  return index < Math.max(props.isFirstOptionDestructive ? 1 : 0, props.destructiveOptionCount)
}

/**
 * @param {number} index
 */
function optionButtonTextColor(index) {
  if (isOptionDestructive(index)) {
    return 'var(--destructive-text-color)'
  } else if (index === 0) {
    return 'var(--text-with-main-color)'
  } else if (index < props.optionNames.length - 1) {
    return 'var(--text-with-accent-color)'
  } else {
    return null
  }
}

/**
 * @param {number} index
 */
function optionButtonBackgroundColor(index) {
  if (isOptionDestructive(index)) {
    return 'var(--destructive-color)'
  } else if (index === 0) {
    return 'var(--primary-color)'
  } else if (index < props.optionNames.length - 1) {
    return 'var(--accent-color)'
  } else {
    return null
  }
}

/**
 * @param {any} value
 */
function click(value) {
  if (props.busy) return
  emit('click', value)
}

function hide() {
  click(null)
}

// Clicks stop at the prompt so handlers outside it ignore them, which also
// hides them from the document link handler. Run that handler here instead.
const handleDocumentClick = inject('handleDocumentClick')

/**
 * @param {MouseEvent} event
 */
function handleClick(event) {
  if (event.target === event.currentTarget) hide()
  else handleDocumentClick(event)
}

/**
 * Queried on use, since content such as a pager can replace its buttons.
 * Disabled buttons cannot take focus, so they are skipped.
 * @returns {HTMLElement[]}
 */
function getPromptButtons() {
  return Array.from(promptCard.value?.$el.querySelectorAll(':is(.btn.ripple, .iconButton, .promptAction, .listItem:not(.disabled)):not(:disabled)') ?? [])
}

/**
 * @param {number} index
 * @param {HTMLElement[]} promptButtons
 */
function focusItem(index, promptButtons = getPromptButtons()) {
  if (promptButtons.length === 0) return

  if (index < 0) {
    index = promptButtons.length - 1
  } else if (index >= promptButtons.length) {
    index = 0
  }

  promptButtons[index]?.focus()
}

function isTopmostPrompt() {
  return [...document.querySelectorAll('.prompt:not([inert])')].at(-1) === prompt.value
}

/**
 * @param {KeyboardEvent} event
 */
function handleEscape(event) {
  if (event.target instanceof Element && event.target.closest('dialog[open]')) return
  // An open select closes its options first, after this capturing listener
  if (event.target instanceof Element && event.target.closest('.selectDropdownPanel, [role="combobox"][aria-expanded="true"]')) return
  if (event.key === 'Escape' && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey && !props.inert && !event.defaultPrevented && isTopmostPrompt()) {
    event.preventDefault()
    hide()
  }
}

/**
 * The prompt is modal, so Tab wraps inside it instead of reaching the page
 * behind it. This runs in the bubble phase, after a select list or menu
 * above the prompt has closed and returned the focus to its opener.
 * @param {KeyboardEvent} event
 */
function handleTabKey(event) {
  if (event.key !== 'Tab' || !prompt.value) return
  const active = document.activeElement
  const modal = document.querySelector('dialog:modal')
  if (shouldTrapPromptTab({
    inert: props.inert,
    topmost: isTopmostPrompt(),
    activeInside: active instanceof Element && prompt.value.contains(active),
    activeIsBody: active === null || active === document.body,
    activeInToast: active instanceof Element && active.closest('.toast-holder') !== null,
    modalAbove: modal !== null && !modal.contains(prompt.value),
  })) {
    // Toasts show above the prompt, so they join its Tab cycle.
    trapTabKey(event, prompt.value, document.querySelector('.toast-holder'))
  }
}

/**
 * @param {KeyboardEvent} event
 */
function handleArrowKeys(event) {
  const promptButtons = getPromptButtons()
  const currentIndex = promptButtons.indexOf(event.target)

  // Only react if a button was focused when the arrow key was pressed.
  // Alt/Cmd+arrows navigate back and forward.
  if (currentIndex === -1 || event.altKey || event.ctrlKey || event.metaKey) {
    return
  }

  event.preventDefault()

  const rtl = getComputedStyle(event.target).direction === 'rtl'
  const direction = ((event.key === 'ArrowLeft') !== rtl) ? -1 : 1
  focusItem(currentIndex + direction, promptButtons)
  store.dispatch('showOutlines')
}
</script>

<style scoped src="./FtPrompt.css" />
