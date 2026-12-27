import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const navigationPreview = readFileSync(
  new URL('../../src/renderer/components/Settings/Appearance/InterfaceCustomizer/NavigationPreview.vue', import.meta.url),
  'utf8'
)

// A restored backup only has to name each subscribed channel by a string ID,
// so a hand-edited or corrupt one can leave a numeric or object thumbnail in
// the profile. The Settings navigation preview mapped those straight into
// `channel.thumbnail?.replace(...)`, which throws for a non-string and breaks
// the preview's render, even though the side navigation it mirrors already
// falls back to no thumbnail for the same entry.
test('navigation preview tolerates corrupt subscription thumbnails', () => {
  assert.match(navigationPreview, /const thumbnail = typeof channel\.thumbnail === 'string' && channel\.thumbnail\.trim\(\) !== '' \? channel\.thumbnail\.replace\(\/=s\\d\+\/, '=s35'\) : null/)
  assert.doesNotMatch(navigationPreview, /thumbnail\?\.replace/)
  // A channel whose ID names a placeholder must not share its key
  assert.match(navigationPreview, /key: `channel-\$\{channel\.id\}`/)
})
