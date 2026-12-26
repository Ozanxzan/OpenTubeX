import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const {
  SHAKA_LOCALE_MAPPINGS,
  SHAKA_LOCALES_PREBUNDLED,
  SHAKA_LOCALES_TO_BE_BUNDLED
} = require('../../_scripts/rspack/getShakaLocales.js')

test('player controls use the regional variant the app locale names', () => {
  const mappings = new Map(SHAKA_LOCALE_MAPPINGS)

  // The app's "es" locale is Spain's, so Latin American locales must not
  // fall back to the base catalog by base language when shaka-player
  // ships es-419.
  assert.equal(mappings.get('es'), 'es')
  assert.equal(mappings.get('es-AR'), 'es-419')
  assert.equal(mappings.get('es-MX'), 'es-419')

  // The app's "pt" locale is Brazilian, like pt-BR, not European.
  assert.equal(mappings.get('pt'), 'pt-BR')
  assert.equal(mappings.get('pt-BR'), 'pt-BR')
  assert.equal(mappings.get('pt-PT'), 'pt-PT')

  // The older special cases still hold: Norwegian takes the macro
  // language catalog, Hebrew shaka-player's legacy code, and the
  // Chinese and English variants keep their own catalogs.
  assert.equal(mappings.get('nb-NO'), 'no')
  assert.equal(mappings.get('nn'), 'no')
  assert.equal(mappings.get('he'), 'iw')
  assert.equal(mappings.get('zh-CN'), 'zh')
  assert.equal(mappings.get('zh-TW'), 'zh-TW')
  assert.equal(mappings.get('en-US'), 'en')
  assert.equal(mappings.get('en-GB'), 'en-GB')
})

test('every mapped player locale is loaded, with no duplicate app locales', () => {
  const appLocales = SHAKA_LOCALE_MAPPINGS.map(([locale]) => locale)
  assert.equal(new Set(appLocales).size, appLocales.length)

  const loaded = new Set([...SHAKA_LOCALES_PREBUNDLED, ...SHAKA_LOCALES_TO_BE_BUNDLED])
  for (const [locale, shakaLocale] of SHAKA_LOCALE_MAPPINGS) {
    assert.ok(loaded.has(shakaLocale), `${locale} maps to ${shakaLocale}, which is never loaded`)
  }
})
