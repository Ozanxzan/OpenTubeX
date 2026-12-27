import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const source = readFileSync(
  new URL('../../src/renderer/components/Settings/General/TranslationSettings.vue', import.meta.url),
  'utf8'
)
const start = source.indexOf('function getLanguageName')
const end = source.indexOf('\nconst availableLanguages', start)
assert.notEqual(start, -1)
assert.notEqual(end, -1)

const getLanguageName = vm.runInNewContext(`${source.slice(start, end)}\ngetLanguageName`, {
  displayNames: {
    value: new Intl.DisplayNames(['en-US', 'en'], {
      type: 'language',
      languageDisplay: 'standard'
    })
  }
})

test('a stored translation model with a corrupt language code keeps its code as its name', () => {
  // listStoredModels only checks that the stored codes are strings, so a
  // corrupt model description can carry a code Intl.DisplayNames rejects.
  // Naming it must not throw: the sort in loadStoredModels would reject and
  // the model would never list, so it could not be deleted from Settings.
  assert.equal(getLanguageName('en'), 'English')
  assert.equal(getLanguageName('de'), 'German')
  assert.equal(getLanguageName('not a tag!'), 'not a tag!')
  assert.equal(getLanguageName('de_DE'), 'de_DE')
  assert.equal(getLanguageName(''), '')
})
