import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'

const renderer = new URL('../../src/renderer/', import.meta.url)

/** The attributes of every FtInput tag in a source file, as written. */
function ftInputAttributes(source) {
  const tags = []
  for (const match of source.matchAll(/<FtInput\b/g)) {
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
    tags.push(source.slice(match.index, index))
  }
  return tags
}

test('every FtInput action button has an accessible name', () => {
  // FtInput shows its icon-only action button unless told not to, and names
  // it from action-button-label alone, which defaults to empty: a caller
  // that shows the button without the label leaves a nameless button in
  // the tab order.
  const unnamed = []
  for (const entry of readdirSync(renderer, { recursive: true })) {
    if (!entry.endsWith('.vue')) continue
    const source = readFileSync(new URL(entry, renderer), 'utf8')
    for (const tag of ftInputAttributes(source)) {
      if (/:show-action-button="false"/.test(tag)) continue
      const label = /:action-button-label="([^"]+)"/.exec(tag)?.[1].trim()
      // An empty string literal is a label in name only
      if (!label || /^(['"`])\s*\1$/.test(label)) unnamed.push(entry)
    }
  }
  assert.deepEqual(unnamed, [])
})
