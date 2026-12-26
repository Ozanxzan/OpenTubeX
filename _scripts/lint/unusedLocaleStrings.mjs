// Fails on strings in en-US.yaml that nothing in the code names, so that a
// removed feature takes its strings along before every language translates them.
// A string counts as named when its full path, its own key, the start of its
// path in front of a dynamic part, or a group read with tm() is in the code.
// It also fails on human translations in active locales whose placeholders
// no longer match en-US, so a Crowdin download cannot silently bring back a
// translation that drops a name or count the code passes in.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { load } from 'js-yaml'

const code = execFileSync('git', [
  'ls-files', '--cached', '--others', '--exclude-standard',
  'src', '_scripts', 'android/app/src', 'ios', 'tvos'
], { encoding: 'utf8' })
  .split('\n')
  .filter(file => /\.(?:js|mjs|vue|java|swift)$/.test(file) && existsSync(file))
  .map(file => readFileSync(file, 'utf8'))
  .join('\n')
  .replaceAll("\\'", "'")
  .replaceAll('&quot;', '"')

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
    if (typeof value === 'object') return findUnused(value, `${path}.`)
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
const activeLocales = JSON.parse(readFileSync('static/locales/activeLocales.json', 'utf8'))
const placeholderErrors = []

for (const locale of activeLocales) {
  if (locale === 'en-US') continue
  const messages = flatten(load(readFileSync(`static/locales/${locale}.yaml`, 'utf8')))
  for (const [path, value] of messages) {
    const sourceValue = source.get(path)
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
    const isPlural = withoutLiterals(sourceValue).includes(' | ') || PLURAL_TRANSLATION_PATHS.has(path)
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
    // first part unless the caller passes a plural choice for it.
    if (!withoutLiterals(sourceValue).includes(' | ') && withoutLiterals(value).includes(' | ') && !PLURAL_TRANSLATION_PATHS.has(path)) {
      placeholderErrors.push(`${locale}: ${path} has plural forms but en-US does not`)
    }
  }
}

if (placeholderErrors.length > 0) {
  console.error(`Fix these human translations so their placeholders match en-US:\n${placeholderErrors.join('\n')}`)
  process.exitCode = 1
}
