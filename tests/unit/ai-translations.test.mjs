import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import test from 'node:test'

const execFileAsync = promisify(execFile)

test('AI translation overlays cover every missing active-locale key', async () => {
  const { stdout } = await execFileAsync(
    process.execPath,
    ['_scripts/i18n/aiTranslations.mjs', 'validate', '--all'],
    { cwd: process.cwd(), maxBuffer: 1024 * 1024 }
  )

  assert.match(stdout, /zh-TW: \d+ AI translation entries are valid/)
})

test('AI validation rejects a bare pipe in a non-plural string', async () => {
  const { validateOverlayMessages } = await import('../../_scripts/i18n/aiTranslations.mjs')
  const source = { Toggle: 'Play/Pause' }

  // vue-i18n splits on the pipe alone, so this would show only "Putar".
  assert.match(
    validateOverlayMessages('id', source, {}, { Toggle: 'Putar|Jeda' }).join('\n'),
    /has a pipe/
  )
  assert.deepEqual(
    validateOverlayMessages('id', source, {}, { Toggle: "Putar{'|'}Jeda" }),
    []
  )

  // Inside a plural form a bare pipe is another choice to vue-i18n, even
  // though the spaced separators still count the right number of forms.
  assert.match(
    validateOverlayMessages(
      'de',
      { Count: '1 item | {count} items' },
      {},
      { Count: 'Eins|Zwei | {count} Dinge' }
    ).join('\n'),
    /has a pipe/
  )
})
