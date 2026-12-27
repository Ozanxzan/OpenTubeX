import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test('vertical tab bar resize handle is a keyboard-operable splitter', () => {
  const source = read('src/renderer/components/TabBar/TabBar.vue')
  const handle = source.match(/<div[^>]*class="tabBarResizeHandle"[^>]*\/>/s)?.[0] ?? ''

  // A labelled separator that only answers the pointer leaves keyboard
  // users no way to resize the vertical tab bar, unlike the panel
  // resize handle. It must take focus, report its value range, and
  // answer arrow keys.
  assert.ok(handle.includes('tabindex="0"'), handle)
  assert.ok(handle.includes(':aria-valuemin="MIN_VERTICAL_TAB_BAR_WIDTH"'), handle)
  assert.ok(handle.includes(':aria-valuemax="MAX_VERTICAL_TAB_BAR_WIDTH"'), handle)
  assert.ok(handle.includes(':aria-valuenow="store.getters.getVerticalTabBarWidth"'), handle)
  assert.ok(handle.includes('@keydown="handleResizeKeydown"'), handle)

  const handler = source.match(/function handleResizeKeydown\(event\) \{[\s\S]*?\n\}/)?.[0] ?? ''
  // Modified arrows stay shortcuts, as on the panel resize handle.
  assert.ok(handler.includes('event.altKey || event.ctrlKey || event.metaKey'), handler)
  assert.ok(handler.includes("event.shiftKey && (event.key === 'Home' || event.key === 'End')"), handler)
  assert.ok(handler.includes("event.key === 'Home'"), handler)
  assert.ok(handler.includes("event.key === 'End'"), handler)
  // Arrows move the handle itself, so on a right-hand bar ArrowLeft widens.
  assert.ok(handler.includes("tabBarPosition.value === 'right'"), handler)
  assert.ok(handler.includes("store.dispatch('updateVerticalTabBarWidth'"), handler)

  const css = read('src/renderer/components/TabBar/TabBar.css')
  assert.ok(css.includes('.tabBarResizeHandle:focus-visible'), 'focus is visible')
})
