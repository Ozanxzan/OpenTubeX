import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import test from 'node:test'
import vm from 'node:vm'

import { composeLocaleMessages, resolveMessagesWithFallback, resolveSupportedLocale } from '../../src/localeComposition.js'

const require = createRequire(import.meta.url)
const ProcessLocalesPlugin = require('../../_scripts/rspack/ProcessLocalesPlugin.js')
const { rspack } = require('@rspack/core')

test('human base translations take priority over regional and base AI completions', () => {
  const regionalHuman = {
    Existing: 'regional human',
    Nested: { Regional: 'regional human' },
  }
  const baseHuman = {
    Existing: 'base human',
    Base: 'base human',
  }
  const regionalAI = {
    Existing: 'regional AI',
    Base: 'regional AI',
    Generated: 'regional AI',
  }
  const baseAI = {
    Generated: 'base AI',
    Last: 'base AI',
  }

  const result = composeLocaleMessages({
    locale: 'es-AR',
    humanMessages: new Map([
      ['es-AR', regionalHuman],
      ['es', baseHuman],
    ]),
    aiMessages: new Map([
      ['es-AR', regionalAI],
      ['es', baseAI],
    ]),
    includeAI: true,
  })

  assert.deepEqual(result, {
    Existing: 'regional human',
    Nested: { Regional: 'regional human' },
    Base: 'base human',
    Generated: 'regional AI',
    Last: 'base AI',
  })
  assert.deepEqual(regionalHuman, {
    Existing: 'regional human',
    Nested: { Regional: 'regional human' },
  })
})

test('AI locale processing emits separate assets without changing human percentages', async () => {
  const fixtureDirectory = await mkdtemp(path.join(tmpdir(), 'opentubex-locales-'))
  const humanDirectory = path.join(fixtureDirectory, 'human')
  const aiDirectory = path.join(fixtureDirectory, 'ai')
  try {
    await mkdir(humanDirectory)
    await mkdir(aiDirectory)
    await Promise.all([
      writeFile(path.join(humanDirectory, 'activeLocales.json'), '["en-US", "es"]'),
      writeFile(path.join(humanDirectory, 'en-US.yaml'), 'Locale Name: English\nOne: one\nTwo: two\n'),
      writeFile(path.join(humanDirectory, 'es.yaml'), 'Locale Name: Español\nOne: uno\n'),
      writeFile(path.join(aiDirectory, 'es.yaml'), 'Two: dos\n'),
    ])

    const humanPlugin = new ProcessLocalesPlugin({
      inputDir: humanDirectory,
      outputDir: 'static/locales',
    })
    const aiPlugin = new ProcessLocalesPlugin({
      activeLocales: humanPlugin.activeLocales,
      allowMissing: true,
      collectMetadata: false,
      inputDir: aiDirectory,
      localeSource: 'ai',
      outputDir: 'static/locales/ai',
    })

    assert.deepEqual(humanPlugin.localeTranslationPercentages, [100, 50])
    assert.deepEqual([...aiPlugin.locales.keys()], ['es'])

    const emittedAssets = new Map()
    await aiPlugin.processLocale(
      'es',
      aiPlugin.locales.get('es'),
      [],
      { watching: false, rspack },
      { emitAsset: (filename, source) => emittedAssets.set(filename, source.source()) }
    )

    assert.equal(emittedAssets.get('static/locales/ai/es.json'), '{"Two":"dos"}')
    assert.deepEqual(humanPlugin.localeTranslationPercentages, [100, 50])
  } finally {
    await rm(fixtureDirectory, { recursive: true, force: true })
  }
})

test('a catalog group named __proto__ does not write into Object.prototype', () => {
  // Locale catalogs come from translator and AI-completion files, so a
  // group with this name must be dropped, not merged into the prototype
  // every object in the app inherits from.
  const catalog = JSON.parse('{"__proto__":{"pollutedByLocale":"yes"},"Settings":{"__proto__":{"pollutedByLocale":"yes"},"Title":"Title"}}')
  const result = composeLocaleMessages({
    locale: 'es',
    humanMessages: new Map([['es', catalog]]),
  })
  const polluted = {}.pollutedByLocale
  delete Object.prototype.pollutedByLocale

  assert.equal(polluted, undefined)
  assert.deepEqual(result, { Settings: { Title: 'Title' } })
})

test('catalog keys named after Object.prototype members are kept as translations', () => {
  const catalog = JSON.parse('{"toString":"TS","constructor":{"Title":"CT"},"Settings":{"hasOwnProperty":"HOP"}}')
  const result = composeLocaleMessages({
    locale: 'es',
    humanMessages: new Map([['es', catalog]]),
  })

  assert.deepEqual(result, {
    toString: 'TS',
    constructor: { Title: 'CT' },
    Settings: { hasOwnProperty: 'HOP' },
  })
  assert.equal(resolveMessagesWithFallback([{ Settings: {} }], 'Settings.toString'), undefined)
  assert.equal(resolveMessagesWithFallback([catalog], 'Settings.hasOwnProperty'), 'HOP')
})

test('locale processing drops orphan keys named after Object.prototype members', async () => {
  const fixtureDirectory = await mkdtemp(path.join(tmpdir(), 'opentubex-locales-'))
  try {
    await Promise.all([
      writeFile(path.join(fixtureDirectory, 'activeLocales.json'), '["en-US", "es"]'),
      writeFile(path.join(fixtureDirectory, 'en-US.yaml'), 'Locale Name: English\nOne: one\n'),
      writeFile(
        path.join(fixtureDirectory, 'es.yaml'),
        'Locale Name: Español\nOne: uno\ntoString: orphan\nconstructor: orphan\n__proto__:\n  toString: orphan\n'
      ),
    ])

    const plugin = new ProcessLocalesPlugin({
      inputDir: fixtureDirectory,
      outputDir: 'static/locales',
    })
    const { json } = await plugin.prepareOutput('es', plugin.locales.get('es'))

    assert.equal(json, '{"Locale Name":"Español","One":"uno"}')
  } finally {
    await rm(fixtureDirectory, { recursive: true, force: true })
  }
})

test('resolveMessagesWithFallback fills messages the locale lacks within a subtree', () => {
  const enUS = { Settings: { General: { Title: 'Title', Limit: 'Limit titles', Empty: 'Empty' } } }
  const enGB = { Settings: { General: { Title: 'Title (GB)', Empty: '' } } }

  assert.deepEqual(resolveMessagesWithFallback([enGB, enUS], 'Settings.General'), {
    Title: 'Title (GB)',
    Limit: 'Limit titles',
    Empty: 'Empty',
  })
  assert.equal(resolveMessagesWithFallback([enGB, enUS], 'Settings.General.Limit'), 'Limit titles')
  assert.equal(resolveMessagesWithFallback([enGB, enUS], 'Settings.Missing'), undefined)
  assert.deepEqual(enGB, { Settings: { General: { Title: 'Title (GB)', Empty: '' } } })
})

test('every browser-extension locale defines language and direction', async () => {
  const localesRoot = path.resolve(import.meta.dirname, '../../browser-extension/_locales')
  const entries = await readdir(localesRoot, { withFileTypes: true })
  const localeDirs = entries.filter(entry => entry.isDirectory())
  assert.ok(localeDirs.length > 0)

  for (const dir of localeDirs) {
    const messages = JSON.parse(await readFile(path.join(localesRoot, dir.name, 'messages.json'), 'utf8'))
    assert.ok(typeof messages.language?.message === 'string' && messages.language.message.trim().length > 0, `${dir.name} must define language`)
    assert.ok(messages.direction?.message === 'ltr' || messages.direction?.message === 'rtl', `${dir.name} must define direction as ltr or rtl`)
  }
})

test('en-US.yaml avoids Crowdin-incompatible YAML 1.1 boolean values and explicit keys', async () => {
  const enUsPath = path.resolve(import.meta.dirname, '../../static/locales/en-US.yaml')
  const lines = (await readFile(enUsPath, 'utf8')).split('\n')

  const unquotedYaml11Scalar = /^\s*[^:#]+:\s+(yes|no|on|off|true|false|y|n|null|~)\s*$/i
  const explicitMappingKey = /^\s*\?\s+/

  const offenders = []
  lines.forEach((line, index) => {
    if (unquotedYaml11Scalar.test(line)) {
      offenders.push(`line ${index + 1} (unquoted YAML 1.1 scalar): ${line.trim()}`)
    } else if (explicitMappingKey.test(line)) {
      offenders.push(`line ${index + 1} (explicit YAML mapping key): ${line.trim()}`)
    }
  })

  assert.deepEqual(offenders, [])
})

test('a stored locale resolves to a supported one or nothing', () => {
  const activeLocales = ['en-US', 'pt', 'pt-BR', 'de-DE']
  // Stands in for resolveSystemLocale, which maps near matches by language.
  const resolveFallback = locale => ({ 'pt-br': 'pt-BR', de: 'de-DE' })[locale] ?? null

  // An exact supported locale wins, even where the fallback would map it elsewhere.
  assert.equal(resolveSupportedLocale('pt', activeLocales, resolveFallback), 'pt')
  assert.equal(resolveSupportedLocale('pt-br', activeLocales, resolveFallback), 'pt-BR')
  assert.equal(resolveSupportedLocale('de', activeLocales, resolveFallback), 'de-DE')
  // Unsupported and non-string values from an imported or synced setting
  // resolve to nothing, so callers fall back instead of crashing Intl.
  assert.equal(resolveSupportedLocale('ms', activeLocales, resolveFallback), null)
  assert.equal(resolveSupportedLocale('../../etc', activeLocales, resolveFallback), null)
  assert.equal(resolveSupportedLocale(42, activeLocales, resolveFallback), null)
  assert.equal(resolveSupportedLocale(undefined, activeLocales, resolveFallback), null)
})

test('a system locale picks the catalog of its own written norm', async () => {
  // The module imports the locale list as JSON, which Node cannot load
  // without an import attribute, so run it with the list handed in.
  const code = await readFile(new URL('../../src/systemLocale.js', import.meta.url), 'utf8')
  const activeLocales = JSON.parse(await readFile(new URL('../../static/locales/activeLocales.json', import.meta.url), 'utf8'))
  const { resolveSystemLocale, resolveSystemLocales } = vm.runInNewContext(
    `${code.replace(/^import.*$/m, '').replaceAll('export function', 'function')}\n({ resolveSystemLocale, resolveSystemLocales })`,
    { activeLocales, Intl }
  )

  // The bare catalogs are Spain and Brazil, so Latin American Spanish and
  // European-norm Portuguese must not fall back to them.
  assert.equal(resolveSystemLocale('es-419'), 'es-MX')
  assert.equal(resolveSystemLocale('es-US'), 'es-MX')
  assert.equal(resolveSystemLocale('es-CO'), 'es-MX')
  assert.equal(resolveSystemLocale('pt-AO'), 'pt-PT')
  assert.equal(resolveSystemLocale('pt-MZ'), 'pt-PT')
  assert.equal(resolveSystemLocale('pt-GQ'), 'pt-PT')
  // Exact and bare locales keep their current catalogs.
  assert.equal(resolveSystemLocale('es'), 'es')
  assert.equal(resolveSystemLocale('es-ES'), 'es')
  assert.equal(resolveSystemLocale('es-AR'), 'es-AR')
  assert.equal(resolveSystemLocale('es-MX'), 'es-MX')
  assert.equal(resolveSystemLocale('pt'), 'pt-BR')
  assert.equal(resolveSystemLocale('pt-BR'), 'pt-BR')
  assert.equal(resolveSystemLocale('pt-PT'), 'pt-PT')
  // The grandfathered Norwegian tags name Bokmål and Nynorsk, which are
  // different written standards with a catalog each; Intl.Locale rejects
  // both tags, so neither may fall back to the bare `no` default.
  assert.equal(resolveSystemLocale('no-bok'), 'nb-NO')
  assert.equal(resolveSystemLocale('no-nyn'), 'nn')
  assert.equal(resolveSystemLocale('no'), 'nb-NO')
  assert.equal(resolveSystemLocale('nn-NO'), 'nn')
  // A stored setting is arbitrary text: `constructor` must resolve to
  // nothing, not to the inherited Object constructor in the map above.
  assert.equal(resolveSystemLocale('constructor'), null)
  // Browsers report every preferred language, not just the first: a first
  // language without a catalog must not hide the next one the user reads.
  assert.equal(resolveSystemLocales(['ms-MY', 'id']), 'id')
  assert.equal(resolveSystemLocales(['tl-PH', 'es-CO']), 'es-MX')
  assert.equal(resolveSystemLocales(['fr-CA', 'de']), 'fr-FR')
  assert.equal(resolveSystemLocales(['ms-MY', 'tl-PH']), null)
  assert.equal(resolveSystemLocales([]), null)
  assert.equal(resolveSystemLocales([42, null, 'de']), 'de-DE')
})

test('a locale key with no YAML value falls back instead of crashing the build', async () => {
  const fixtureDirectory = await mkdtemp(path.join(tmpdir(), 'opentubex-locales-'))
  try {
    await Promise.all([
      writeFile(path.join(fixtureDirectory, 'activeLocales.json'), '["en-US", "es"]'),
      writeFile(path.join(fixtureDirectory, 'en-US.yaml'), 'Locale Name: English\nOne: one\nTwo: two\n'),
      // Crowdin can deliver an untranslated key with no value at all, which
      // YAML loads as null; the lint already treats it like an empty string.
      writeFile(path.join(fixtureDirectory, 'es.yaml'), 'Locale Name: Español\nOne: uno\nTwo:\n'),
    ])

    const plugin = new ProcessLocalesPlugin({
      inputDir: fixtureDirectory,
      outputDir: 'static/locales',
    })
    const { json } = await plugin.prepareOutput('es', plugin.locales.get('es'))

    assert.equal(json, '{"Locale Name":"Español","One":"uno"}')
    assert.deepEqual(plugin.localeTranslationPercentages, [100, 50])
  } finally {
    await rm(fixtureDirectory, { recursive: true, force: true })
  }
})
