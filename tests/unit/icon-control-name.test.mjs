import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'

const renderer = new URL('../../src/renderer/', import.meta.url)
// Children that render no text of their own, so a control wrapping only
// these (or nothing, like a color swatch) has no name from its contents.
// span and div are wrappers: any text inside them is checked separately.
const ICON_ONLY = new Set(['FtIcon', 'ft-icon', 'FtDeArrowLogo', 'FtRetryImage', 'img', 'svg', 'span', 'div'])
const CONTROLS = new Set(['a', 'button', 'router-link', 'RouterLink'])

/** The controls in a template, with the markup each one wraps. */
function elements(source) {
  // Only the template: script strings and regexes also contain '<a'.
  const template = source.split('<script')[0]
  const found = []
  for (const match of template.matchAll(/<([A-Za-z][\w-]*)\b/g)) {
    let index = match.index + match[0].length
    let quote = null
    // Attribute values can hold '>', as in v-if="items.length > 1".
    while (index < template.length) {
      const char = template[index]
      if (quote !== null) {
        if (char === quote) quote = null
      } else if (char === '"' || char === "'") {
        quote = char
      } else if (char === '>') {
        break
      }
      index++
    }
    const attributes = template.slice(match.index, index)
    // A div with role="button" is a button to assistive technology too.
    if (!CONTROLS.has(match[1]) && !/\brole="button"/.test(attributes)) continue
    const close = template.indexOf(`</${match[1]}>`, index)
    found.push({
      name: match[1],
      attributes,
      inner: attributes.endsWith('/') || close === -1 ? '' : template.slice(index + 1, close)
    })
  }
  return found
}

test('icon-only links and buttons carry an aria-label, not just a title', () => {
  // A title is only a last-resort accessible name: some screen readers
  // and voice control skip it, and a link whose image has alt="" and
  // whose text sits beside it has no name at all. The label is what
  // assistive technology and voice control reliably use, as the
  // neighbouring icon buttons already provide.
  const unnamed = []
  for (const entry of readdirSync(renderer, { recursive: true })) {
    if (!entry.endsWith('.vue')) continue
    const source = readFileSync(new URL(entry, renderer), 'utf8')
    for (const element of elements(source)) {
      if (/:?aria-(?:label|labelledby)="[^"]+"/.test(element.attributes)) continue
      if (/\baria-hidden="true"/.test(element.attributes)) continue
      if (/\bv-bind=/.test(element.attributes)) continue
      if (element.inner.replace(/<[^>]*>/g, ' ').trim() !== '') continue
      const children = [...element.inner.matchAll(/<([A-Za-z][\w-]*)/g)].map(([, name]) => name)
      if (!children.every(name => ICON_ONLY.has(name))) continue
      if (/\b:?alt="[^"]+"/.test(element.inner)) continue
      unnamed.push(`${entry} <${element.name}>`)
    }
  }
  assert.deepEqual(unnamed, [])
})
