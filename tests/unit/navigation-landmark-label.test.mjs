import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'

const renderer = new URL('../../src/renderer/', import.meta.url)

/** The opening tags of a source file, as written. */
function openingTags(source) {
  const tags = []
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
    tags.push({ name: match[1], text: source.slice(match.index, index) })
  }
  return tags
}

test('every navigation landmark has an accessible name', () => {
  // The app shell shows more than one navigation landmark at once, so an
  // unnamed one is indistinguishable from the others in a screen reader's
  // landmark list. A decorative preview may hide itself instead.
  const unnamed = []
  for (const entry of readdirSync(renderer, { recursive: true })) {
    if (!entry.endsWith('.vue')) continue
    const source = readFileSync(new URL(entry, renderer), 'utf8')
    for (const tag of openingTags(source)) {
      // A bound role can name the landmark too, as in :role="'navigation'"
      const boundRole = /:role="([^"]*)"/.exec(tag.text)?.[1]
      if (tag.name !== 'nav' && !/\brole="navigation"/.test(tag.text) &&
        !boundRole?.includes('navigation')) continue
      if (/\baria-hidden="true"/.test(tag.text)) continue
      const label = /(?:v-bind)?:?aria-label(?:ledby)?="([^"]+)"/.exec(tag.text)?.[1].trim()
      // An empty string literal, or a lookup of one, is a label in name only
      if (!label || /^(['"`])\s*\1$/.test(label) ||
        /^(?:undefined|null|t\(\s*(['"`])\s*\1\s*\))$/.test(label)) unnamed.push(entry)
    }
  }
  assert.deepEqual(unnamed, [])
})

test('only the app shell declares the main landmark', () => {
  // App.vue wraps every route in role="main", so a view adding its own
  // <main> leaves two main landmarks and landmark navigation cannot tell
  // which one is the page. StorageStartupError replaces the whole app
  // (mounted on its own in main.js), so its <main> is the only one then.
  const allowed = new Set(['App.vue', 'components/StorageStartupError/StorageStartupError.vue'])
  const extra = []
  for (const entry of readdirSync(renderer, { recursive: true })) {
    // Recursive readdir joins with the platform separator
    if (!entry.endsWith('.vue') || allowed.has(entry.replaceAll('\\', '/'))) continue
    const source = readFileSync(new URL(entry, renderer), 'utf8')
    for (const tag of openingTags(source)) {
      const boundRole = /:role="([^"]*)"/.exec(tag.text)?.[1]
      if (tag.name === 'main' || /\brole="main"/.test(tag.text) ||
        /(['"`])main\1/.test(boundRole ?? '')) extra.push(entry)
    }
  }
  assert.deepEqual(extra, [])
})
