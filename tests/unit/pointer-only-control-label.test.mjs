import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'

const renderer = new URL('../../src/renderer/', import.meta.url)
const INTERACTIVE = new Set(['a', 'button', 'component', 'input', 'router-link', 'RouterLink'])
const INTERACTIVE_ROLE = /\b:?role="(?:button|link|tab|option|menuitem|checkbox|radio|switch|slider|textbox)"/

/** The opening tags of a source file, with the text each one wraps. */
function elements(source) {
  const found = []
  for (const match of source.matchAll(/<([A-Za-z][\w-]*)\b/g)) {
    let index = match.index + match[0].length
    let quote = null
    // Attribute values can hold '>', as in v-if="items.length > 1".
    while (index < source.length) {
      const char = source[index]
      if (quote !== null) {
        if (char === quote) quote = null
      } else if (char === '"' || char === "'") {
        quote = char
      } else if (char === '>') {
        break
      }
      index++
    }
    const close = source.indexOf(`</${match[1]}>`, index)
    found.push({
      name: match[1],
      attributes: source.slice(match.index, index),
      inner: close === -1 ? '' : source.slice(index + 1, close)
    })
  }
  return found
}

test('pointer-only controls are named or hidden from assistive technology', () => {
  // A control kept out of the tab order with tabindex="-1" is a pointer
  // duplicate of a keyboard path beside it, as the thumbnail links are.
  // Left exposed without a name, it still reaches a screen reader's list
  // of links and buttons, and voice control, as a nameless entry. The
  // same holds in the state where a bound tabindex drops to -1, as the
  // mini player's pointer layer does while it is not stashed: a name
  // bound away to undefined in that state names nothing, and only an
  // aria-hidden that can be true there hides it.
  const unnamed = []
  for (const entry of readdirSync(renderer, { recursive: true })) {
    if (!entry.endsWith('.vue')) continue
    const source = readFileSync(new URL(entry, renderer), 'utf8')
    for (const element of elements(source)) {
      if (!INTERACTIVE.has(element.name) && !INTERACTIVE_ROLE.test(element.attributes)) continue
      if (!/\b:?tabindex="[^"]*-1/.test(element.attributes)) continue
      if (/:?aria-hidden="[^"]*true/.test(element.attributes)) continue
      const names = [...element.attributes.matchAll(/\s:?(?:aria-label|aria-labelledby|title)="([^"]*)"/g)]
      if (names.some(([, value]) => value !== '' && !/\b(?:undefined|null)\b/.test(value))) continue
      // Visible text, an interpolation, or a named image names the control.
      const text = element.inner.replace(/<[^>]*>/g, ' ').trim()
      if (text !== '' || /\b:?alt="[^"]+"/.test(element.inner)) continue
      unnamed.push(`${entry} <${element.name}>`)
    }
  }
  assert.deepEqual(unnamed, [])
})
