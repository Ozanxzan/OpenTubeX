import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

// A button that shows or hides a panel is a disclosure: it reports
// aria-expanded, never aria-pressed (that is for toggle states such as
// pinning or casting), and never both for the same state.
const panelToggles = [
  ['src/renderer/components/ChannelDetails/ChannelDetails.vue', 'searchExpanded'],
  ['src/renderer/components/TabBar/CapacitorPhoneTabSwitcher.vue', 'searchOpen'],
  ['src/renderer/components/TopNav/TopNav.vue', 'downloadsWindowOpen'],
  ['src/renderer/components/TopNav/TopNav.vue', 'settingsWindowOpen'],
  ['src/renderer/views/Watch/Watch.vue', 'shortsMetadataOpen'],
  ['src/renderer/views/Watch/Watch.vue', 'shortsCommentsOpen'],
  ['src/renderer/views/Watch/Watch.vue', 'showTranscript'],
  ['src/renderer/views/Watch/Watch.vue', 'showSidebarSponsorBlock'],
  ['src/renderer/components/WatchVideoInfo/WatchVideoInfo.vue', 'showFormatPrompt']
]

test('panel toggles report aria-expanded and not aria-pressed', () => {
  for (const [path, state] of panelToggles) {
    const source = read(path)
    assert.ok(source.includes(`:aria-expanded="${state}"`), `${path} ${state} expanded`)
    assert.ok(!source.includes(`:aria-pressed="${state}"`), `${path} ${state} not pressed`)
  }
})

test('toolbar panel actions keep expanded semantics in the toolbar and the More menu', () => {
  // SponsorBlock, live chat, transcript, metadata history, and formats on
  // Watch; live chat and transcript on ExternalMedia. Every panel action is
  // flagged, so its open state is not dropped or reported as a pressed
  // toggle in overflow.
  for (const [path, panels] of [
    ['src/renderer/components/WatchVideoInfo/WatchVideoInfo.vue', 5],
    ['src/renderer/views/ExternalMedia/ExternalMedia.vue', 2]
  ]) {
    const source = read(path)
    assert.ok(source.includes(':aria-expanded="toolbarActions[key].panel ? toolbarActions[key].active : null"'), path)
    assert.ok(!source.includes(':aria-pressed="toolbarActions[key].active"'), path)
    assert.equal((source.match(/panel: true,/g) ?? []).length, panels, `${path} panel flags`)
  }

  const toolbar = read('src/renderer/components/WatchVideoToolbar/WatchVideoToolbar.vue')
  assert.ok(toolbar.includes('panel: action.panel'), 'overflow keeps the panel flag')

  const more = read('src/renderer/components/WatchVideoMoreActions/WatchVideoMoreActions.vue')
  assert.ok(more.includes(':aria-expanded="action.panel ? action.active ?? null : null"'))
  assert.ok(more.includes(':aria-pressed="action.panel ? null : action.active ?? null"'))
})
