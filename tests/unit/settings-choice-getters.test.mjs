import assert from 'node:assert/strict'
import test from 'node:test'

import { loadModule } from '../helpers/load-module.mjs'

const { getApiOrder } = await import('../../src/apiBackends.js')
const { getters } = (await loadModule('src/renderer/store/modules/settings.js', {
  getApiOrder: (backend, fallback) => getApiOrder(backend, fallback, true),
})).default

test('an imported region no picker offers shows as the default region', () => {
  const region = (value, values = ['DE', 'ID', 'US']) =>
    getters.getRegion({ region: value }, {}, {}, { getRegionValues: values })

  assert.equal(region('ID'), 'ID')
  // A lowercase code still names its region, as Trending already uppercased it
  assert.equal(region(' id '), 'ID')
  assert.equal(region('XX'), 'US')
  assert.equal(region(''), 'US')
  assert.equal(region(123), 'US')
  assert.equal(region(null), 'US')
  // Before the region names load, a well-formed code is kept as it is
  assert.equal(region('XX', []), 'XX')
})

test('imported choices no picker offers show as their fallback', () => {
  assert.equal(getters.getContentLanguage({ contentLanguage: 'app' }), 'app')
  assert.equal(getters.getContentLanguage({ contentLanguage: 'id' }), 'id')
  assert.equal(getters.getContentLanguage({ contentLanguage: 'xx' }), 'en')
  assert.equal(getters.getContentLanguage({ contentLanguage: 123 }), 'en')

  assert.equal(getters.getAvoidTranslationLanguages({ avoidTranslationLanguages: 'readable' }), 'readable')
  assert.equal(getters.getAvoidTranslationLanguages({ avoidTranslationLanguages: 'some' }), 'all')

  assert.equal(getters.getPreferredVideoCodec({ preferredVideoCodec: 'vp9' }), 'vp9')
  assert.equal(getters.getPreferredVideoCodec({ preferredVideoCodec: 'h265' }), 'auto')
  assert.equal(getters.getFallbackVideoCodec({ fallbackVideoCodec: 'av1' }), 'av1')
  assert.equal(getters.getFallbackVideoCodec({ fallbackVideoCodec: null }), 'auto')

  assert.equal(getters.getBuiltInStreams({ builtInStreams: 'sabr' }), 'sabr')
  assert.equal(getters.getBuiltInStreams({ builtInStreams: 'dash' }), 'auto')

  // A choice in another case still names that choice, as with the region
  assert.equal(getters.getContentLanguage({ contentLanguage: 'ID' }), 'id')
  assert.equal(getters.getContentLanguage({ contentLanguage: 'en-gb' }), 'en-GB')
  assert.equal(getters.getPreferredVideoCodec({ preferredVideoCodec: 'AV1' }), 'av1')
  assert.equal(getters.getBuiltInStreams({ builtInStreams: 'SABR' }), 'sabr')
})

test('an imported avoid-translation choice no picker offers stays disabled', () => {
  const avoidTranslation = value => getters.getAvoidTranslation(
    { avoidTranslation: value, backendFallback: false },
    { getBackendPreference: 'local' }
  )

  assert.equal(avoidTranslation('watch_only'), 'watch_only')
  assert.equal(avoidTranslation('entire_app'), 'entire_app')
  assert.equal(avoidTranslation('sometimes'), 'disabled')
  assert.equal(avoidTranslation(true), 'disabled')
})
