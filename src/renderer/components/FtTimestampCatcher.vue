<template>
  <!-- eslint-disable-next-line vuejs-accessibility/click-events-have-key-events -->
  <p
    v-safer-html="displayText"
    dir="auto"
    @click="catchTimestampClick"
  />
</template>

<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'

import { vSaferHtml } from '../directives/vSaferHtml.js'
import { findTextMatches } from '../helpers/textSearch.js'

const props = defineProps({
  inputHtml: {
    type: String,
    default: ''
  },
  linkTabIndex: {
    type: String,
    default: '0'
  },
  highlight: {
    type: String,
    default: ''
  }
})

const router = useRouter()
const route = router.currentRoute.value
// External media has no video ID, so its timestamps link back to the same page
const timestampPath = route.params.id ? `/watch/${route.params.id}` : route.path
const timestampQuery = route.params.id ? {} : route.query

function highlightHtmlText(inputHtml, query) {
  const normalizedQuery = query.trim().toLocaleLowerCase()
  if (normalizedQuery === '') {
    return inputHtml
  }
  if (!inputHtml.includes('&') && !inputHtml.toLocaleLowerCase().includes(normalizedQuery)) {
    return inputHtml
  }

  const document = new DOMParser().parseFromString(inputHtml, 'text/html')
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const textNodes = []
  let textNode = walker.nextNode()

  while (textNode !== null) {
    textNodes.push(textNode)
    textNode = walker.nextNode()
  }

  for (const node of textNodes) {
    const text = node.textContent ?? ''
    // findTextMatches lowercases the whole text, so a word-final Σ
    // matches ς, and maps offsets back when lowercasing lengthens a
    // character, as with İ.
    const matches = findTextMatches(text, normalizedQuery)

    if (matches.length === 0) {
      continue
    }

    const fragment = document.createDocumentFragment()
    let start = 0
    for (const [matchIndex, matchEnd] of matches) {
      fragment.append(text.slice(start, matchIndex))

      const mark = document.createElement('mark')
      mark.textContent = text.slice(matchIndex, matchEnd)
      fragment.append(mark)

      start = matchEnd
    }
    fragment.append(text.slice(start))
    node.replaceWith(fragment)
  }

  return document.body.innerHTML
}

/** @type {import('vue').ComputedRef<string>} */
const displayText = computed(() => {
  const placeholder = '__OTX_TIMESTAMP_PLACEHOLDER__'
  let resolvedUrlTemplate = null
  // Tags are kept as they are, so times in attributes such as `href` stay intact.
  // So are links that show a label instead of their URL (see `processDescriptionHtml` in `WatchVideoDescription`),
  // so that a video titled `A 10:00 timer` opens that video instead of seeking.
  // Starting only at the beginning of a number keeps long digit runs in remote text from taking quadratic time.
  // Seconds are always two digits below 60, so ratios and scores such as
  // `16:9` and `2:1` stay plain text, and a time inside a link label does
  // not nest one anchor inside another.
  const timestampHtml = props.inputHtml.replaceAll(/<a\b[^<>]* data-link-icon="[a-z\d]+">(?:<img\b[^<>]*>)?[^<]*<\/a>|<a\b[^<>]*>(?:[^<]|<(?!\/?a\b)[^<>]*>)*<\/a>|<[^<>]*>|(?<!\d)(?<!\d:)(?:(\d+):([0-5]\d)|(\d+)):([0-5]\d)(?!\d)/gi, (timestamp, hours, hourMinutes, plainMinutes, seconds) => {
    const minutes = hourMinutes ?? plainMinutes
    if (minutes === undefined) {
      return timestamp
    }

    let time = 60 * Number(minutes) + Number(seconds)

    if (hours) {
      time += 3600 * Number(hours)
    }

    if (resolvedUrlTemplate === null) {
      resolvedUrlTemplate = router.resolve({
        path: timestampPath,
        query: {
          ...timestampQuery,
          timestamp: placeholder
        }
      }).href
    }
    const url = resolvedUrlTemplate.replace(/([?&]timestamp=)[^&#]*/, `$1${time}`)

    // Adding the URL lets the user open the video in a new window at this timestamp
    return `<a tabindex="${props.linkTabIndex}" href="${url}" data-time="${time}">${timestamp}</a>`
  })

  return highlightHtmlText(timestampHtml, props.highlight)
})

const emit = defineEmits(['timestamp-event'])

/**
 * @param {PointerEvent} event
 */
function catchTimestampClick(event) {
  // Only the primary button seeks: a middle click opens the href in a new
  // tab through `auxclick`, and a right click opens the context menu.
  if (event.button !== 0) {
    return
  }

  const target = event.target instanceof Element
    ? event.target.closest('a[data-time]')
    : null

  // Modified clicks (Ctrl/Cmd or Shift, including Ctrl+Enter on the focused
  // link) open the timestamp href in a new tab or window instead of seeking.
  // A timestamp anchor without an href (remote markup can carry `data-time`
  // alone, or have its href stripped by the sanitizer) has nothing to open,
  // so it still seeks.
  if ((event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) &&
    target?.getAttribute('href')) {
    return
  }

  if (target?.dataset.time) {
    const timeSeconds = parseInt(target.dataset.time)

    if (!isNaN(timeSeconds)) {
      event.preventDefault()

      emit('timestamp-event', timeSeconds)
      window.scrollTo(0, 0)
    }
  }
}
</script>
