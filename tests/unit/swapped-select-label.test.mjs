import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'

const renderer = new URL('../../src/renderer/', import.meta.url)

test('the icon button that replaces a narrow select names the selected value', () => {
  // On narrow headers the select is hidden and only its icon button remains,
  // so a title naming just the field ("Platform", "Sort By") leaves a screen
  // reader user unable to tell which value is chosen, while the wide select
  // announces label and value. The button's title is its accessible name, so
  // it must carry the value too. A button replaces a select when its plain
  // title is that select's placeholder in the same file, however the swap is
  // wired (a swapped-focus composable, a phone-layout switch, plain CSS).
  const unnamed = []
  for (const entry of readdirSync(renderer, { recursive: true })) {
    if (!entry.endsWith('.vue')) continue
    const source = readFileSync(new URL(entry, renderer), 'utf8')
    const placeholders = new Set(
      [...source.matchAll(/<FtSelect\b[^>]*>/gs)]
        .map(match => /:placeholder="\$?t\('([^']+)'\)"/.exec(match[0])?.[1])
        .filter(Boolean)
    )
    if (placeholders.size === 0) continue
    for (const match of source.matchAll(/<FtIconButton\b[^>]*>/gs)) {
      if (!match[0].includes('dropdown-options')) continue
      const title = /:title="\$?t\('([^']+)'\)"/.exec(match[0])?.[1]
      if (title && placeholders.has(title)) unnamed.push(entry)
    }
  }
  assert.deepEqual(unnamed, [])
})
