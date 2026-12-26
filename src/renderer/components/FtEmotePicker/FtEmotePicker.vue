<template>
  <div
    class="emotePicker"
    role="group"
    :aria-label="label"
  >
    <FtInput
      ref="searchInput"
      class="emotePickerSearch"
      variant="rounded"
      :icon="['fas', 'magnifying-glass']"
      input-type="search"
      :value="search"
      :label="t('Emote Picker.Search Emotes')"
      :placeholder="t('Emote Picker.Search Emotes')"
      :show-label="false"
      :show-action-button="false"
      @input="search = $event"
      @keydown="handleSearchKeydown"
    />
    <div
      ref="scroller"
      v-overlay-scrollbars
      class="emotePickerScroller"
    >
      <div
        ref="content"
        class="emotePickerContent"
        @keydown="handleGridKeydown"
      >
        <section
          v-for="section in displayedSections"
          :key="section.id"
          class="emotePickerSection"
        >
          <h4
            v-if="section.title"
            :id="`${idPrefix}-${section.id}`"
            class="emotePickerSectionTitle"
          >
            {{ section.title }}
          </h4>
          <div
            class="emotePickerGrid"
            role="group"
            :aria-labelledby="section.title ? `${idPrefix}-${section.id}` : null"
            :aria-label="section.title ? null : t('Emote Picker.Search Results')"
          >
            <button
              v-for="item in section.emotes"
              :key="item.key"
              type="button"
              class="emotePickerEmote"
              :class="{ locked: item.emote.locked }"
              :data-key="item.key"
              :tabindex="item.key === focusKey ? 0 : -1"
              :title="item.emote.label || item.emote.name"
              :aria-label="item.emote.label || item.emote.name"
              :aria-disabled="item.emote.locked && !selectLocked ? 'true' : undefined"
              @focus="focusKey = item.key"
              @click="choose(item.emote, item.source)"
            >
              <img
                class="emotePickerImage"
                :src="item.emote.src"
                :srcset="item.emote.srcset || undefined"
                alt=""
                loading="lazy"
                decoding="async"
                referrerpolicy="no-referrer"
              >
              <FtIcon
                v-if="item.emote.locked"
                class="emotePickerLock"
                :icon="['fas', 'lock']"
                aria-hidden="true"
              />
            </button>
          </div>
        </section>
        <p
          v-if="visibleSections.length === 0"
          class="emotePickerEmpty"
        >
          {{ t('Emote Picker.No Emotes Found') }}
        </p>
        <!-- A channel can offer thousands of emotes, so only a page of
             buttons mounts at a time. -->
        <FtAutoLoadNextPageWrapper
          v-if="hasMoreEmotes"
          :key="renderLimit"
          class="emotePickerLoadMore"
          @load-next-page="renderLimit += EMOTE_PAGE_SIZE"
        >
          <FtButton
            :label="t('Subscriptions.RSS Feeds.Load More Items')"
            :icon="['fas', 'arrow-down']"
            @click="loadMoreEmotes"
          />
        </FtAutoLoadNextPageWrapper>
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * A searchable grid of emotes, grouped in sections. It only reports the
 * chosen emote, so each user decides what choosing one does.
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { FtIcon } from '@opentubex/icons'
import FtInput from '../FtInput/FtInput.vue'
import FtAutoLoadNextPageWrapper from '../FtAutoLoadNextPageWrapper.vue'
import FtButton from '../FtButton/FtButton.vue'
import { isComposingKey } from '../../helpers/imeComposition'
import { restoreOverlayScrollTop } from '../../helpers/overlayScrollbars'
import { useScrollClamp } from '../../composables/useScrollClamp'

/**
 * @typedef {object} PickerEmote
 * @property {string} id unique within its section
 * @property {string} name what search matches and what chat sends
 * @property {string} src
 * @property {string} [srcset]
 * @property {boolean} [locked] shown with a lock, and only chosen with `selectLocked`
 * @property {string} [label] the accessible name and tooltip, the name by default
 * @typedef {{ id: string, title: string, emotes: PickerEmote[] }} PickerSection
 */

const props = defineProps({
  /** @type {import('vue').PropType<PickerSection[]>} */
  sections: { type: Array, required: true },
  /** The name of the picker for assistive technology */
  label: { type: String, required: true },
  /** Lets locked emotes be chosen, for example to pick one to unlock */
  selectLocked: { type: Boolean, default: false }
})
const emit = defineEmits(['select'])

const { t } = useI18n()
const idPrefix = useId()
const search = ref('')
const focusKey = ref('')
const searchInput = useTemplateRef('searchInput')
const scroller = useTemplateRef('scroller')
const content = useTemplateRef('content')

const visibleSections = computed(() => {
  const query = search.value.trim().toLowerCase()
  if (query === '') {
    return props.sections.flatMap(section => section.emotes.length === 0
      ? []
      : [{ id: section.id, title: section.title, emotes: section.emotes.map(emote => ({ emote, key: `${section.id}:${emote.id}`, source: section })) }])
  }
  // Like on Twitch, the matches of every section show together, without
  // headings: exact names first, then names that start with the search.
  const matches = props.sections.flatMap(section => section.emotes.flatMap(emote => {
    const name = emote.name.toLowerCase()
    const rank = name === query ? 0 : name.startsWith(query) ? 1 : name.includes(query) ? 2 : -1
    return rank === -1 ? [] : [{ emote, key: `${section.id}:${emote.id}`, source: section, rank }]
  }))
  if (matches.length === 0) return []
  // Sorting keeps the order of equal ranks.
  return [{ id: 'results', title: '', emotes: matches.sort((a, b) => a.rank - b.rank) }]
})

const EMOTE_PAGE_SIZE = 400
const renderLimit = ref(EMOTE_PAGE_SIZE)
// A new search is a new list, shown from its first match, not from
// wherever the previous list was scrolled to.
watch(search, async () => {
  renderLimit.value = EMOTE_PAGE_SIZE
  await nextTick()
  if (scroller.value) restoreOverlayScrollTop(scroller.value, 0)
})

const displayedSections = computed(() => {
  let remaining = renderLimit.value
  const displayed = []
  for (const section of visibleSections.value) {
    if (remaining <= 0) break
    displayed.push({ ...section, emotes: section.emotes.slice(0, remaining) })
    remaining -= section.emotes.length
  }
  return displayed
})
const hasMoreEmotes = computed(() =>
  visibleSections.value.reduce((total, section) => total + section.emotes.length, 0) > renderLimit.value)

// The Load more button remounts per page, so manual loading would
// otherwise drop the focus on the body.
async function loadMoreEmotes() {
  const firstNewIndex = renderLimit.value
  renderLimit.value += EMOTE_PAGE_SIZE
  await nextTick()
  focusButton(emoteButtons()[firstNewIndex])
}

// One emote is in the tab order, the first until another gets focus.
watch(displayedSections, sections => {
  const keys = sections.flatMap(section => section.emotes.map(item => item.key))
  if (!keys.includes(focusKey.value)) focusKey.value = keys[0] ?? ''
}, { immediate: true })

// Fewer emotes, or more of them per row, shorten the scroll range.
useScrollClamp(scroller, content)

/**
 * @param {PickerEmote} emote
 * @param {PickerSection} section
 */
function choose(emote, section) {
  if (emote.locked && !props.selectLocked) return
  emit('select', emote, section)
}

/** @returns {HTMLElement[]} */
function emoteButtons() {
  return content.value ? [...content.value.querySelectorAll('.emotePickerEmote')] : []
}

/**
 * @param {HTMLElement | undefined} button
 */
function focusButton(button) {
  if (!button) return
  focusKey.value = button.dataset.key ?? ''
  button.focus()
}

/**
 * Moves through the grid with the arrow keys, row by row as it is laid out.
 * @param {KeyboardEvent} event
 */
function handleGridKeydown(event) {
  // Ctrl/Alt/Meta+arrows and Ctrl/Shift+Home/End belong to the browser
  // and page; Shift+arrows still move, as on a native select.
  if (event.ctrlKey || event.altKey || event.metaKey ||
    (event.shiftKey && (event.key === 'Home' || event.key === 'End'))) return
  const buttons = emoteButtons()
  const index = buttons.indexOf(/** @type {HTMLElement} */ (event.target))
  if (index === -1) return
  const current = buttons[index].getBoundingClientRect()
  const rtl = getComputedStyle(buttons[index]).direction === 'rtl'
  /** @type {HTMLElement | undefined} */
  let next
  switch (event.key) {
    case 'ArrowRight':
      next = buttons[index + (rtl ? -1 : 1)]
      break
    case 'ArrowLeft':
      next = buttons[index + (rtl ? 1 : -1)]
      break
    case 'ArrowDown':
    case 'ArrowUp': {
      // The nearest emote in the next row, which can be in another section.
      // Rows stack in DOM order, so only that row's rects are read, not
      // every button's.
      const down = event.key === 'ArrowDown'
      const step = down ? 1 : -1
      const center = current.left + current.width / 2
      let rowTop = null
      /** @type {{ button: HTMLElement, rect: DOMRect } | undefined} */
      let best
      for (let i = index + step; i >= 0 && i < buttons.length; i += step) {
        const rect = buttons[i].getBoundingClientRect()
        if (rowTop === null) {
          if (down ? rect.top <= current.top + 1 : rect.top >= current.top - 1) continue
          rowTop = rect.top
        } else if (Math.abs(rect.top - rowTop) > 1) {
          break
        }
        if (!best || Math.abs(rect.left + rect.width / 2 - center) < Math.abs(best.rect.left + best.rect.width / 2 - center)) {
          best = { button: buttons[i], rect }
        }
      }
      if (!best) {
        if (!down) {
          event.preventDefault()
          searchInput.value?.focus()
        }
        return
      }
      next = best.button
      break
    }
    case 'Home':
      next = buttons[0]
      break
    case 'End':
      next = buttons.at(-1)
      break
    default:
      return
  }
  event.preventDefault()
  focusButton(next ?? buttons[index])
}

/**
 * Down moves from the search into the grid, and Enter chooses the first match
 * that can be chosen.
 * @param {KeyboardEvent} event
 */
function handleSearchKeydown(event) {
  // These keys pick and confirm candidates while an input method composes text.
  if (isComposingKey(event)) return
  // Modified Down/Enter are shortcuts or text selection in the search
  // field, as in the FtSelect search field, so they choose nothing.
  if (event.ctrlKey || event.altKey || event.metaKey ||
    (event.shiftKey && (event.key === 'ArrowDown' || event.key === 'Enter'))) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    focusButton(emoteButtons()[0])
  } else if (event.key === 'Enter') {
    for (const section of visibleSections.value) {
      const item = section.emotes.find(({ emote }) => !emote.locked || props.selectLocked)
      if (item) {
        event.preventDefault()
        choose(item.emote, item.source)
        return
      }
    }
  }
}

defineExpose({
  /** Focuses the search, for example when the picker opens */
  focus: () => nextTick(() => searchInput.value?.focus())
})
</script>

<style scoped src="./FtEmotePicker.css" />
