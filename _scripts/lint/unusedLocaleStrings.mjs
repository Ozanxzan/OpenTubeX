// Fails on strings in en-US.yaml that nothing in the code names, so that a
// removed feature takes its strings along before every language translates them.
// A string counts as named when its full path, its own key, the start of its
// path in front of a dynamic part, or a group read with tm() is in the code
// or in the settings that the native Android app describes in JSON. It also
// fails on human translations whose placeholders no longer match
// en-US, in inactive locales too, so a Crowdin download cannot silently
// bring back a translation that drops a name or count the code passes in,
// and activating a locale cannot ship one either. In active locales it also
// fails on a plural form that names its count with a literal number while
// its plural category covers other counts too, such as Icelandic "one"
// covering 21 or Persian "one" covering 0, which would show that number
// for every count in the category. It also fails on a plural form that
// shows a literal 1 next to the count placeholder, which is the singular
// and plural forms merged without their separator, and on bidi embedding
// or override controls and stray byte-order marks, which reverse or
// invisibly pad the text around them, in en-US and the AI completions too,
// which render the same way.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { load } from 'js-yaml'

import { getPluralCategories, MULTIPLE_ONLY_PLURAL_PATHS } from '../../src/renderer/i18n/plurals.js'

const codeSource = execFileSync('git', [
  'ls-files', '--cached', '--others', '--exclude-standard',
  'src', '_scripts', 'android/app/src', 'ios', 'tvos'
], { encoding: 'utf8' })
  .split('\n')
  .filter(file => (/\.(?:js|mjs|vue|java|kt|swift)$/.test(file) || file.startsWith('_scripts/android/settings/')) && existsSync(file))
  .map(file => readFileSync(file, 'utf8'))
  .join('\n')
  .replaceAll("\\'", "'")
  .replaceAll('&quot;', '"')
// Shared starts of paths, like `const general = 'Settings.General Settings.'` for `${general}Locale Preference`
const prefixes = new Map(Array.from(codeSource.matchAll(/^const (\w+) = '([A-Z][^'\n]*\.)'$/gm), ([, name, prefix]) => [name, prefix]))
// Kotlin keeps the start of a path in a constant, as in "$SYNC.Sign In".
const constants = Array.from(codeSource.matchAll(/\bval (\w+) = "([A-Z][^"$\n]*)"/g))
const code = [codeSource.replaceAll(/\$\{(\w+)\}/g, (placeholder, name) => prefixes.get(name) ?? placeholder), ...Array.from(codeSource.matchAll(/"\$(\w+)(\.[^"\n]*")/g), ([, name, rest]) => (
  constants.filter(constant => constant[1] === name).map(constant => `"${constant[2]}${rest}`)
)).flat()].join('\n')

const QUOTES = /['"`]/
const texts = new Set(code.split(/['"`\n]/))
const properties = new Set(Array.from(code.matchAll(/(\w+):/g), match => match[1]))
const groups = [
  ...Array.from(code.matchAll(/\btm\(\s*['"`]([^'"`]+)/g), match => `${match[1]}.`),
  ...Array.from(code.matchAll(/['"`]([A-Z][^'"`$\n]*\.)(?:\$\{|['"]\s*\+)/g), match => match[1])
]
const isNamed = text => text.split(QUOTES).every(part => texts.has(part))

/**
 * @param {Record<string, any>} messages
 * @param {string} [prefix]
 * @returns {string[]}
 */
function findUnused(messages, prefix = '') {
  return Object.entries(messages).flatMap(([key, value]) => {
    const path = prefix + key
    if (value !== null && typeof value === 'object') return findUnused(value, `${path}.`)
    return isNamed(path) || isNamed(key) || properties.has(key) || groups.some(group => path.startsWith(group)) ? [] : [path]
  })
}

const sourceMessages = load(readFileSync('static/locales/en-US.yaml', 'utf8'))
const unused = findUnused(sourceMessages)
if (unused.length > 0) {
  console.error(`Nothing uses these strings. Remove them from the files in static/locales and static/locales/ai:\n${unused.join('\n')}`)
  process.exitCode = 1
}

/**
 * @param {Record<string, any>} messages
 * @param {string} [prefix]
 * @param {Map<string, any>} [output]
 * @returns {Map<string, any>}
 */
function flatten(messages, prefix = '', output = new Map()) {
  for (const [key, value] of Object.entries(messages ?? {})) {
    const path = prefix + key
    if (value !== null && typeof value === 'object') flatten(value, `${path}.`, output)
    else output.set(path, value)
  }
  return output
}

// Literal interpolations such as {'|'} or {' | '} are text, not
// placeholders or plural separators, so they are removed before checking.
const withoutLiterals = text => text.replace(/\{'[^']*'\}|\{"[^"]*"\}/g, '')
const placeholders = text => new Set(
  Array.from(withoutLiterals(text).matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g), match => match[1])
)

// These translations may pluralize a string English keeps in one form;
// keep in step with TRANSLATION_ONLY_PLURAL_PATHS in
// _scripts/i18n/aiTranslations.mjs and MULTIPLE_ONLY_PLURAL_PATHS in
// src/renderer/i18n/plurals.js.
const PLURAL_TRANSLATION_PATHS = new Set([
  'Video.External Media.Dislikes',
  'Video.External Media.Reposts',
  'Video.External Media.Saves',
  'Settings.Theme Settings.Loaded Tab Icons With Failures',
  'Close Window Confirmation.Message',
  'Close Multiple Tabs Confirmation.Message',
  'Close Multiple Tabs Confirmation.Close Tabs',
  'Load Multiple Tabs Confirmation.Message',
  'Load Multiple Tabs Confirmation.Load Tabs',
  'Unload Multiple Tabs Confirmation.Message',
  'Unload Multiple Tabs Confirmation.Unload Tabs',
  'Context Menu.Close Multiple Tabs',
  'Context Menu.Duplicate Multiple Tabs',
  'Twitch Chat.Notices.Subscription Months'
])

// Older translations of this tooltip spell out both modifier keys instead
// of using the placeholder, which still tells the user the right keys.
const ALLOWED_MISSING_PLACEHOLDERS = new Map([
  ['Tooltips.Player Settings.Scroll Playback Rate Over Video Player', new Set(['modifier'])]
])

const source = flatten(sourceMessages)
const activeLocales = new Set(JSON.parse(readFileSync('static/locales/activeLocales.json', 'utf8')))
const localeFiles = dir => readdirSync(dir)
  .filter(file => file.endsWith('.yaml'))
  .map(file => file.slice(0, -'.yaml'.length))
// The AI completions render like the human translations, so the bidi and
// merged-plural checks cover them too; their placeholders and form counts
// are _scripts/i18n/aiTranslations.mjs's to check.
const allLocales = [
  ...localeFiles('static/locales').map(locale => ({ locale, file: `static/locales/${locale}.yaml`, ai: false })),
  ...localeFiles('static/locales/ai').map(locale => ({ locale: `ai/${locale}`, file: `static/locales/ai/${locale}.yaml`, ai: true }))
]
const placeholderErrors = []
const pluralCategoriesByLocale = new Map()

for (const { locale, file, ai } of allLocales) {
  const messages = flatten(load(readFileSync(file, 'utf8')))
  for (const [path, value] of messages) {
    // Checked even for strings only upstream has: they render as soon as
    // the string comes back, and an override reverses what follows it.
    if (typeof value === 'string' && /[\u202a-\u202e\u2066-\u2069\ufeff]/.test(value)) {
      placeholderErrors.push(`${locale}: ${path} contains a bidi embedding/override/isolate control or a byte-order mark`)
    }

    const sourceValue = source.get(path)
    // en-US is the source the other checks compare against; only the bidi
    // check above applies to it. The AI completions get that check and the
    // merged-plural one below, nothing else here.
    if (locale === 'en-US') continue
    if (ai) {
      const isPlural = typeof sourceValue === 'string' &&
        (withoutLiterals(sourceValue).includes('|') || PLURAL_TRANSLATION_PATHS.has(path))
      if (isPlural && typeof value === 'string' && value !== '') {
        placeholderErrors.push(...mergedPluralFormErrors(locale, path, sourceValue, value))
      }
      continue
    }
    // Strings only upstream has are kept for its merges, and empty strings
    // fall back like missing ones.
    if (typeof sourceValue !== 'string' || value === '' || value === null || value === undefined) continue
    if (typeof value !== 'string') {
      placeholderErrors.push(`${locale}: ${path} is a ${typeof value}, not a string`)
      continue
    }

    const expected = placeholders(sourceValue)
    const actual = placeholders(value)
    const allowedMissing = ALLOWED_MISSING_PLACEHOLDERS.get(path) ?? new Set()
    const missing = [...expected].filter(name => !actual.has(name) && !allowedMissing.has(name))
    // vue-i18n supplies {count} and {n} from the plural choice itself, so a
    // plural translation may show the count even when English does not.
    const isPlural = withoutLiterals(sourceValue).includes('|') || PLURAL_TRANSLATION_PATHS.has(path)
    const unexpected = [...actual].filter(name =>
      !expected.has(name) && !(isPlural && (name === 'count' || name === 'n')))
    if (missing.length > 0 || unexpected.length > 0) {
      placeholderErrors.push(
        `${locale}: ${path} placeholders differ from en-US` +
        (missing.length > 0 ? `, missing {${missing.join('}, {')}}` : '') +
        (unexpected.length > 0 ? `, unexpected {${unexpected.join('}, {')}}` : '')
      )
    }

    // A pipe in a string that is not plural makes vue-i18n show only the
    // first part unless the caller passes a plural choice for it. vue-i18n
    // splits on the pipe alone, so "Play|Pause" truncates too.
    if (!withoutLiterals(sourceValue).includes('|') && withoutLiterals(value).includes('|') && !PLURAL_TRANSLATION_PATHS.has(path)) {
      placeholderErrors.push(`${locale}: ${path} has plural forms but en-US does not`)
    }

    if (isPlural && activeLocales.has(locale)) {
      placeholderErrors.push(...literalCountErrors(locale, path, sourceValue, value))
    }

    if (isPlural) {
      placeholderErrors.push(...mergedPluralFormErrors(locale, path, sourceValue, value))
    }
  }
}

/**
 * A plural form that spells its count as a literal number, such as
 * "1 myndskeið", is only right when its category covers that count alone.
 * Icelandic "one" also covers 21 and Persian "one" also covers 0, so those
 * forms have to show the count placeholder a sibling form already uses.
 * @param {string} locale
 * @param {string} path
 * @param {string} sourceValue
 * @param {string} value
 * @returns {string[]}
 */
function pluralCategories(locale, minimum = 0) {
  const key = `${locale}:${minimum}`
  if (!pluralCategoriesByLocale.has(key)) {
    pluralCategoriesByLocale.set(key, getPluralCategories(locale, minimum))
  }
  return pluralCategoriesByLocale.get(key)
}

/**
 * A plural form that shows a literal 1 next to the count placeholder, such
 * as "Kanal 1 ! {count} kanal", is the singular and plural forms merged
 * without their separator, so a count of 1 shows both numbers. A source
 * form that itself pairs the two, such as "1 of {count}", is exempt.
 * @param {string} locale
 * @param {string} path
 * @param {string} sourceValue
 * @param {string} value
 * @returns {string[]}
 */
function mergedPluralFormErrors(locale, path, sourceValue, value) {
  const literalOne = /(?<![0-9٠-٩۰-۹])[1١۱](?![0-9٠-٩۰-۹])/
  const sourceForms = withoutLiterals(sourceValue).split(/\s*\|\s*/)
  // The count placeholder is the one the last source form carries and the
  // singular form, which spells the count out, does not.
  let countPlaceholders = [...placeholders(sourceForms.at(-1))]
    .filter(name => !placeholders(sourceForms[0]).has(name))
  if (countPlaceholders.length === 0) {
    // A source with several forms that all carry the count may pair it with
    // a literal 1 on purpose. A one-form source is a string only the
    // translation pluralizes, so its count placeholder, or the one
    // vue-i18n supplies, is the one a merged form would sit next to.
    if (sourceForms.length > 1) return []
    countPlaceholders = [...placeholders(sourceForms[0])]
      .filter(name => name === 'n' || name === 'count' || name.endsWith('Count'))
    if (countPlaceholders.length === 0) countPlaceholders = ['count', 'n']
  }
  if (sourceForms.some(form => literalOne.test(form) &&
    countPlaceholders.some(name => form.includes(`{${name}}`)))) return []

  return withoutLiterals(value).split(/\s*\|\s*/)
    .filter(form => literalOne.test(form) &&
      countPlaceholders.some(name => form.includes(`{${name}}`)))
    .map(form => `${locale}: ${path} form "${form}" shows a literal 1 next to {${countPlaceholders[0]}}; separate the plural forms with |`)
}

function literalCountErrors(locale, path, sourceValue, value) {
  const categories = pluralCategories(locale)
  const forms = withoutLiterals(value).split(/\s*\|\s*/)
  let formCategories = categories
  if (forms.length !== categories.length) {
    const multipleCategories = pluralCategories(locale, 2)
    if (!MULTIPLE_ONLY_PLURAL_PATHS.includes(path) || forms.length !== multipleCategories.length) return []
    formCategories = multipleCategories
  }

  const sourceForms = withoutLiterals(sourceValue).split(/\s*\|\s*/)
  // The count placeholder, not another one the last form also carries,
  // such as {name} in "{name}, {count} tabs".
  const shown = [...placeholders(sourceForms.at(-1))]
    .filter(name => forms.some(form => form.includes(`{${name}}`)))
  const countPlaceholder = shown.find(name => name === 'n' || name === 'count' || name.endsWith('Count')) ?? shown[0]
  const pluralRules = new Intl.PluralRules(locale)
  const minimum = MULTIPLE_ONLY_PLURAL_PATHS.includes(path) ? 2 : 0

  return forms.flatMap((form, index) => {
    if (countPlaceholder && form.includes(`{${countPlaceholder}}`)) return []
    if (!/(?<![0-9٠-٩۰-۹])[0-9٠-٩۰-۹]+(?![0-9٠-٩۰-۹])/.test(form)) return []

    const covered = []
    for (let count = minimum; count <= 200; count++) {
      if (pluralRules.select(count) === formCategories[index]) covered.push(count)
    }
    return covered.length > 1
      ? [`${locale}: ${path} "${formCategories[index]}" form names a literal number but also covers ${covered.slice(0, 4).join(', ')}; show {${countPlaceholder ?? 'count'}} instead`]
      : []
  })
}

if (placeholderErrors.length > 0) {
  console.error(`Fix these human translations so their placeholders match en-US:\n${placeholderErrors.join('\n')}`)
  process.exitCode = 1
}
