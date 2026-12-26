import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

// Divs acting as buttons, checkboxes and tabs: Vue key modifiers alone fire
// with Ctrl/Alt/Meta held, so Ctrl+Enter toggled the control and swallowed
// the shortcut. `.exact` keeps activation to the plain key.
const ACTIVATION_FILES = [
  'src/renderer/components/FtChannelBubble/FtChannelBubble.vue',
  'src/renderer/components/FtProfileBubble/FtProfileBubble.vue',
  'src/renderer/components/FtPlaylistSelector/FtPlaylistSelector.vue',
  'src/renderer/components/SideNavMoreOptions/SideNavMoreOptions.vue',
  'src/renderer/components/FtCommunityPoll/FtCommunityPoll.vue',
  'src/renderer/components/ChannelDetails/ChannelDetails.vue',
  'src/renderer/views/SearchPage/SearchPage.vue',
  'src/renderer/views/Hashtag/Hashtag.vue',
  'src/renderer/views/Channel/Channel.vue',
]

test('div controls do not activate on Ctrl/Alt/Meta+Enter or Space', () => {
  for (const file of ACTIVATION_FILES) {
    const handlers = read(file).match(/@keydown\.(?:enter\.space|space\.enter)[^=\s]*/g) ?? []
    assert.ok(handlers.length > 0, file)
    for (const handler of handlers) {
      assert.ok(handler.includes('.exact'), `${file}: ${handler}`)
    }
  }
})

test('context menu leaves modified keys to the browser and page', () => {
  const source = read('src/renderer/components/FtContextMenu/FtContextMenu.vue')
  const code = source.slice(source.indexOf('function handleKeydown'), source.indexOf('\nonMounted('))
  const calls = []
  const buttons = ['focus-first', 'focus-second'].map(name => ({ closest: () => null, focus: () => calls.push(name) }))
  const focused = { closest: () => null, getAttribute: () => null }
  const api = vm.runInNewContext(`${code}\n;({ handleKeydown })`, {
    isOpen: { value: true },
    close: () => calls.push('close'),
    restoreFocus: () => calls.push('restore'),
    document: { activeElement: focused, body: { dir: 'ltr' } },
    menuRef: { value: { contains: () => true, querySelectorAll: () => buttons } },
  })
  const press = (key, modifiers = {}) => {
    const event = {
      key,
      defaultPrevented: false,
      stopped: false,
      preventDefault() { this.defaultPrevented = true },
      stopPropagation() { this.stopped = true },
      ...modifiers,
    }
    api.handleKeydown(event)
    return event
  }

  for (const modifiers of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
    assert.equal(press('ArrowDown', modifiers).defaultPrevented, false)
    assert.equal(press('Escape', modifiers).defaultPrevented, false)
    press('Tab', modifiers)
  }
  assert.deepEqual(calls, [])

  // Plain keys still work: arrows move, Escape closes and restores focus.
  assert.equal(press('ArrowDown').defaultPrevented, true)
  press('Escape')
  assert.deepEqual(calls, ['focus-first', 'close', 'restore'])
})

test('bottom sheet close handle is a 48px touch target on coarse pointers', () => {
  const css = read('src/renderer/components/FtBottomSheet/FtBottomSheet.css')
  assert.match(css, /@media \(any-pointer: coarse\) \{\s*\.bottomSheetHandle \{\s*flex-basis: 48px;/)
})
