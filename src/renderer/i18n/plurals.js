// vue-i18n only knows two built-in pluralization patterns: "singular | plural"
// and "zero | singular | plural". Neither fits languages that group numbers
// differently, e.g. Polish needs "1 komentarz | 2 komentarze | 5 komentarzy",
// where the second form also covers 22 and 23, but not 12 and 13.
//
// Intl.PluralRules knows the correct grouping for every locale, so we use it to
// pick the form whenever a translation provides exactly one form per plural
// category. Translations that provide a different number of forms keep using
// vue-i18n's built-in rule, so partially updated locales are unaffected.

// The order translations are written in, as used by CLDR and Weblate.
const PLURAL_CATEGORY_ORDER = ['zero', 'one', 'two', 'few', 'many', 'other']

// These messages are only shown for counts of at least two. Translations may
// therefore omit plural categories that cannot occur in that range, e.g. a
// Polish translation can provide "few | many" instead of "one | few | many".
export const MULTIPLE_ONLY_PLURAL_PATHS = [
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
]

// Categories are collected by sampling instead of using
// `resolvedOptions().pluralCategories`, because that also reports categories
// that only apply to fractions, which never occur in our counts.
const PLURAL_CATEGORY_SAMPLES = (() => {
  const samples = []

  // Every rule that groups small numbers is covered well before 200, e.g. Welsh
  // has a category that only applies to 6.
  for (let count = 0; count <= 200; count++) {
    samples.push(count)
  }

  // Some languages also have a category for large round numbers, e.g. French,
  // Spanish, Italian, Portuguese and Breton use "many" for whole millions.
  for (let exponent = 3; exponent <= 9; exponent++) {
    const power = 10 ** exponent

    samples.push(power, power * 2, power * 3)
  }

  return samples
})()

/**
 * The plural categories a locale uses for the counts we display, in the order translations write them.
 * @param {string} locale
 * @param {number} [minimum]
 * @returns {string[]}
 */
export function getPluralCategories(locale, minimum = 0) {
  const pluralRules = new Intl.PluralRules(locale)
  const categories = new Set(PLURAL_CATEGORY_SAMPLES
    .filter(count => count >= minimum)
    .map(count => pluralRules.select(count)))

  return PLURAL_CATEGORY_ORDER.filter(category => categories.has(category))
}

/**
 * The plural forms of a message. A literal interpolation such as `{'|'}`
 * is text vue-i18n renders as a pipe, not a separator between forms.
 * @param {string} message
 * @returns {string[]}
 */
function splitPluralForms(message) {
  const forms = []
  let start = 0
  for (const match of message.matchAll(/\{'[^']*'\}|\{"[^"]*"\}|\s*\|\s*/g)) {
    if (match[0].startsWith('{')) continue
    forms.push(message.slice(start, match.index))
    start = match.index + match[0].length
  }
  forms.push(message.slice(start))
  return forms
}

/**
 * Render a message outside vue-i18n, for the main process: literal
 * interpolations become their text and placeholders their values. Values
 * are inserted as they are, so a title containing `$&` or `{count}` does
 * not expand into the message around it.
 * @param {string} message
 * @param {Record<string, unknown>} [parameters]
 * @returns {string}
 */
export function interpolateMessage(message, parameters = {}) {
  return message.replaceAll(
    /\{'([^']*)'\}|\{"([^"]*)"\}|\{([A-Za-z][A-Za-z0-9_]*)\}/g,
    (match, singleQuoted, doubleQuoted, name) => {
      if (name === undefined) return singleQuoted ?? doubleQuoted
      return Object.hasOwn(parameters, name) ? String(parameters[name]) : match
    }
  )
}

/**
 * Expand abbreviated multiple-only messages to the locale's complete plural layout.
 * @param {string} locale
 * @param {Record<string, unknown>} messages
 * @returns {Record<string, unknown>}
 */
export function expandMultipleOnlyPluralMessages(locale, messages) {
  const categories = getPluralCategories(locale)
  const multipleCategories = getPluralCategories(locale, 2)

  if (categories.length === multipleCategories.length) return messages

  for (const path of MULTIPLE_ONLY_PLURAL_PATHS) {
    const keys = path.split('.')
    const messageKey = keys.pop()
    let parent = messages

    for (const key of keys) {
      if (parent[key] == null || typeof parent[key] !== 'object') {
        parent = null
        break
      }
      parent = parent[key]
    }

    if (parent == null || typeof parent[messageKey] !== 'string') continue

    const forms = splitPluralForms(parent[messageKey])
    if (forms.length !== multipleCategories.length) continue

    const formsByCategory = new Map(multipleCategories.map((category, index) => [category, forms[index]]))
    parent[messageKey] = categories
      .map(category => formsByCategory.get(category) ?? forms[0])
      .join(' | ')
  }

  return messages
}

/**
 * Select a plural form without vue-i18n, for translations used in the main process.
 * @param {string} locale
 * @param {string} message
 * @param {number} choice
 * @returns {string}
 */
export function selectPluralForm(locale, message, choice) {
  const forms = splitPluralForms(message)
  if (forms.length === 1) return message

  // A missing or infinite count is not a singular either.
  if (choice === -1 || !Number.isFinite(Number(choice))) return forms.at(-1)

  let categories = null
  try {
    categories = getPluralCategories(locale)
  } catch {
    // Intl doesn't recognise the locale, so vue-i18n's built-in rule is used.
  }

  if (categories !== null && forms.length === categories.length) {
    const index = categories.indexOf(new Intl.PluralRules(locale).select(Math.abs(choice)))
    // Fractions fall in a category the integer forms don't cover, such as
    // Polish "other"; the last form takes those, as in the renderer rule.
    return forms[index === -1 ? forms.length - 1 : index]
  }

  // A translation that does not cover every form keeps vue-i18n's built-in
  // rule, as in the renderer, instead of being discarded for the fallback
  // locale's message.
  const count = Math.abs(Math.trunc(choice))
  return forms[forms.length === 2 ? (count === 1 ? 0 : 1) : Math.min(count, 2)]
}

/**
 * @param {string} locale
 * @returns {import('vue-i18n').PluralizationRule}
 */
function createPluralRule(locale) {
  // Resolved on first use: every locale gets a rule when the app starts, but
  // only the active locale and its fallbacks are ever asked.
  /** @type {{ pluralRules: Intl.PluralRules, categories: string[] } | undefined} */
  let resolved

  return (choice, choicesLength, defaultRule) => {
    // vue-i18n only accepts finite numbers as the plural choice and passes
    // -1 for anything else: no count, or a NaN or infinite count from a
    // platform response. That is not a singular, so it takes the last form
    // instead of the "one" form -1 would otherwise select.
    if (choice === -1 || !Number.isFinite(Number(choice))) return choicesLength - 1

    if (resolved === undefined) {
      try {
        resolved = { pluralRules: new Intl.PluralRules(locale), categories: getPluralCategories(locale) }
      } catch (error) {
        // Intl doesn't recognise the locale, so vue-i18n's built-in rule is used.
        console.error(`Unable to create plural rules for locale: "${locale}"`, error)
        resolved = null
      }
    }

    // Only translations that cover every category can be mapped reliably.
    // The built-in rule returns the choice itself below two, so a fractional
    // count from a platform response would reach vue-i18n as a fractional
    // form index and throw; it only ever sees whole counts.
    if (resolved === null || choicesLength !== resolved.categories.length) {
      return defaultRule(Math.trunc(choice), choicesLength)
    }

    const index = resolved.categories.indexOf(resolved.pluralRules.select(Math.abs(choice)))

    // Fractions and NaN fall in a category, such as Polish "other", that
    // the integer categories above don't include. The last form is the one
    // for counts without a form of their own, so it takes those too.
    return index === -1 ? choicesLength - 1 : index
  }
}

/**
 * @param {string[]} locales
 * @returns {Record<string, import('vue-i18n').PluralizationRule>}
 */
export function createPluralRules(locales) {
  return Object.fromEntries(locales.map(locale => [locale, createPluralRule(locale)]))
}
