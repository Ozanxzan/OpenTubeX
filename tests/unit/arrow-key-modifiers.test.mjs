import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'

const renderer = new URL('../../src/renderer/', import.meta.url)

test('arrow and Tab handlers that preventDefault only take the plain key', () => {
  // Vue applies .prevent before the handler runs, so a binding without
  // .exact also swallows Ctrl/Alt/Meta/Shift combinations: Ctrl+ArrowUp
  // on the queue drag handle reordered the queue instead of reaching its
  // shortcut, and Ctrl+Tab in the More sheet moved focus instead of
  // switching tabs. Plain-key handlers use .exact, and traps that also
  // take Shift+Tab preventDefault inside the handler after their guard,
  // as trapTabKey does.
  const unguarded = []
  for (const entry of readdirSync(renderer, { recursive: true })) {
    if (!entry.endsWith('.vue')) continue
    const source = readFileSync(new URL(entry, renderer), 'utf8')
    for (const [binding] of source.matchAll(/(?:@|v-on:)keydown\.[\w.-]+/g)) {
      const modifiers = binding.slice(binding.indexOf('keydown.') + 'keydown.'.length).split('.')
      const keys = modifiers.filter(modifier =>
        ['up', 'down', 'left', 'right', 'arrow-up', 'arrow-down', 'arrow-left', 'arrow-right', 'tab'].includes(modifier))
      if (keys.length === 0 || !modifiers.includes('prevent') || modifiers.includes('exact')) continue
      unguarded.push(`${entry} ${binding}`)
    }
  }
  assert.deepEqual(unguarded, [])
})
