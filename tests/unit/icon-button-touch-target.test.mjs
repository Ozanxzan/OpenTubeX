import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

// FtIconButton rests at 40px (36px for the platform headers), below the
// 48px touch target. Sparse callers grow it on coarse pointers; dense
// toolbars and thumbnail overlays deliberately keep the small size.
test('sparse FtIconButton callers are 48px touch targets on coarse pointers', () => {
  const cases = [
    // Open-website in the external channel, category, and playlist headers
    ['src/renderer/views/ExternalChannel/ExternalChannel.css',
      /\.channelActions :deep\(\.iconButton\),\s*\.playlistHeader :deep\(\.iconButton\) \{/],
    // Filter toggle beside the search field in the add-to-playlist prompt
    ['src/renderer/components/FtPlaylistAddVideoPrompt/FtPlaylistAddVideoPrompt.css',
      /\.controlsRow :deep\(\.iconButton\) \{/],
    // Save/delete template beside the select in the download prompt
    ['src/renderer/components/WatchVideoDownloadPrompt/WatchVideoDownloadPrompt.css',
      /\.templateActionButton :deep\(\.iconButton\) \{/],
    // Copy/translate in the description card's corner
    ['src/renderer/components/WatchVideoDescription/WatchVideoDescription.css',
      /\.descriptionActions :deep\(\.iconButton\) \{/],
  ]

  for (const [path, selector] of cases) {
    const css = read(path)
    const media = css.match(/@media \(any-pointer: coarse\), \(width <= 680px\) \{([\s\S]*?)\n\}/g)
    assert.ok(media?.some(block => selector.test(block) &&
      /box-sizing: border-box;\s*min-inline-size: var\(--phone-touch-target, 48px\);\s*min-block-size: var\(--phone-touch-target, 48px\);/.test(block)),
    `${path} grows its icon button to the touch target`)
  }
})

// A tablet with a mouse or trackpad reports a fine primary pointer, so
// (pointer: coarse) would leave the kebab, its menu rows, and the watch
// toolbar small while every any-pointer control around them grows.
test('kebab button and menu grow for any coarse pointer, not just the primary', () => {
  for (const path of [
    'src/renderer/components/FtIconButton/FtIconButtonBase.scss',
    'src/renderer/components/FtIconButton/FtIconButton.scss',
    'src/renderer/components/FtCommunityPost/FtCommunityPost.scss',
    'src/renderer/components/WatchVideoToolbar/WatchVideoToolbar.css',
  ]) {
    const css = read(path)
    assert.match(css, /@media \(any-pointer: coarse\), \(width <= 680px\)/, path)
    assert.doesNotMatch(css, /@media \(pointer: coarse\)/, path)
  }
})

// The phone header grows its profile-side buttons to 48px, but the menu,
// history arrows, and logo on the other side rested at 40px.
test('phone header navigation side is a 48px touch target', () => {
  const css = read('src/renderer/components/TopNav/TopNav.scss')
  assert.match(css, /\.navBackButton,\s*\.navForwardButton,\s*\.menuButton,\s*\.logo \{[^}]*min-inline-size: 48px;\s*min-block-size: 48px;/)
  assert.match(css, /\.navIconButton :deep\(\.iconButton\) \{[^}]*inline-size: 48px;\s*block-size: 48px;/)
  // The grown arrows plus the wordmark overflow a narrow header.
  assert.match(css, /@container top-nav \(inline-size <= 340px\) \{\s*\.phoneLayout \.logo \.logoText \{\s*display: none;/)
})

test('description text reserves the grown buttons width', () => {
  const css = read('src/renderer/components/WatchVideoDescription/WatchVideoDescription.css')
  assert.match(css, /\.videoDescription \{\s*--description-actions-space: var\(--phone-touch-target, 48px\);/)
  assert.match(css, /\.videoDescription:has\(\.descriptionTranslationButton\) \{\s*--description-actions-space: calc\(var\(--phone-touch-target, 48px\) \* 2 \+ 4px\);/)
  assert.match(css, /\.descriptionStatus \{\s*min-block-size: var\(--phone-touch-target, 48px\);/)
})
