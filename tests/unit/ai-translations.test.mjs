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

test('AI overlays neither need nor keep keys the base locale translates by hand', async () => {
  const { cleanupOverlayText, validateOverlayMessages } = await import('../../_scripts/i18n/aiTranslations.mjs')
  const source = { Toggle: 'Play/Pause', Other: 'Other' }
  const baseHuman = { Toggle: 'Reproducir/Pausar' }

  // The base human catalog composes above the regional AI overlay, so the
  // key is covered without an AI entry and an AI entry for it never shows.
  assert.deepEqual(
    validateOverlayMessages('es-AR', source, {}, { Other: 'Otro' }, baseHuman),
    []
  )
  assert.match(
    validateOverlayMessages('es-AR', source, {}, { Toggle: 'Reproducir/Pausar', Other: 'Otro' }, baseHuman).join('\n'),
    /already has a human translation/
  )

  const { output, removedPaths } = cleanupOverlayText(
    'es-AR',
    'Toggle: Reproducir/Pausar\nOther: Otro\n',
    {},
    baseHuman
  )
  assert.deepEqual(removedPaths, ['Toggle'])
  assert.equal(output, 'Other: Otro\n')
})

test('native strings fall back to the base locale human catalog', async () => {
  const { loadTranslator } = await import('../../_scripts/i18n/nativeTranslations.mjs')

  // es-AR has no human entry for this key and its AI overlay no longer
  // carries one either, because the es human catalog covers it.
  assert.equal(
    loadTranslator('es-AR')('Color Picker', 'Invalid Color'),
    'Introduce un color hexadecimal válido'
  )

  // Inherited members and subtrees are not messages.
  assert.throws(() => loadTranslator('es-AR')('toString'), /Missing toString translation/)
  assert.throws(() => loadTranslator('es-AR')('Color Picker'), /Missing Color Picker translation/)
})
