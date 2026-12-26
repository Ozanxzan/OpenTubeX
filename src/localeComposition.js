import { isRecord } from './sharedUtils.js'

/**
 * Return the base-language locale when it is available as a human catalog.
 *
 * @param {string} locale
 * @param {ReadonlyMap<string, unknown>} humanMessages
 * @returns {string | null}
 */
function getBaseLocale(locale, humanMessages) {
  const separatorIndex = locale.indexOf('-')
  if (separatorIndex === -1) return null

  const baseLocale = locale.slice(0, separatorIndex)
  return humanMessages.has(baseLocale) ? baseLocale : null
}

/**
 * The supported locale a stored language setting names, or null when it names
 * none. An exact supported locale wins over the fallback resolver, which maps
 * near matches such as `pt-br` or `de` to a supported locale; anything else,
 * including non-strings from an imported or synced setting, is rejected so it
 * never reaches Intl formatters, which throw on invalid locale tags.
 *
 * @param {unknown} value
 * @param {readonly string[]} activeLocales
 * @param {(locale: string) => string | null} resolveFallback
 * @returns {string | null}
 */
export function resolveSupportedLocale(value, activeLocales, resolveFallback) {
  if (typeof value !== 'string') return null
  return activeLocales.includes(value) ? value : resolveFallback(value)
}

/**
 * Empty translation values must behave like missing values because vue-i18n
 * does not fall back from an empty string.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
function hasTranslationValue(value) {
  if (isRecord(value)) {
    return Object.keys(value).length > 0
  }

  return value !== '' && value !== null && value !== undefined && value !== false
}

/**
 * Fill missing leaves in target without replacing existing translations.
 *
 * @param {Record<string, unknown>} target
 * @param {unknown} source
 */
function fillMissingMessages(target, source) {
  if (!isRecord(source)) return

  for (const [key, sourceValue] of Object.entries(source)) {
    // A catalog group named `__proto__` would otherwise be filled into
    // Object.prototype itself, since that is what target[key] resolves to.
    if (key === '__proto__' || !hasTranslationValue(sourceValue)) continue

    // Inherited members such as `toString` are not translations, so a
    // catalog key with that name still fills the target.
    const targetValue = Object.hasOwn(target, key) ? target[key] : undefined
    if (isRecord(sourceValue)) {
      if (!isRecord(targetValue)) {
        if (hasTranslationValue(targetValue)) continue
        target[key] = {}
      }

      fillMissingMessages(/** @type {Record<string, unknown>} */ (target[key]), sourceValue)
      if (Object.keys(/** @type {Record<string, unknown>} */ (target[key])).length === 0) {
        delete target[key]
      }
    } else if (!hasTranslationValue(targetValue)) {
      target[key] = typeof sourceValue === 'object' && sourceValue !== null
        ? structuredClone(sourceValue)
        : sourceValue
    }
  }
}

/**
 * Compose one locale without mutating any source catalog.
 *
 * Human translations have priority over generated completions. For regional
 * locales with an available base catalog, the base human catalog also has
 * priority over both generated catalogs.
 *
 * @param {{
 *   locale: string,
 *   humanMessages: ReadonlyMap<string, unknown>,
 *   aiMessages?: ReadonlyMap<string, unknown>,
 *   includeAI?: boolean
 * }} options
 * @returns {Record<string, unknown>}
 */
export function composeLocaleMessages({
  locale,
  humanMessages,
  aiMessages = new Map(),
  includeAI = false,
}) {
  const messages = {}
  const baseLocale = getBaseLocale(locale, humanMessages)

  fillMissingMessages(messages, humanMessages.get(locale))
  if (baseLocale) fillMissingMessages(messages, humanMessages.get(baseLocale))

  if (includeAI) {
    fillMissingMessages(messages, aiMessages.get(locale))
    if (baseLocale) fillMissingMessages(messages, aiMessages.get(baseLocale))
  }

  return messages
}

/**
 * Resolve a message subtree like vue-i18n's `tm`, but fill each message the
 * first catalog lacks from the later ones. `tm` falls back only when the whole
 * key is missing, while `t` falls back per message.
 *
 * @param {unknown[]} catalogs in fallback order
 * @param {string} key dot-separated message path
 * @returns {unknown}
 */
export function resolveMessagesWithFallback(catalogs, key) {
  const path = key.split('.')
  const resolved = {}
  for (const catalog of catalogs) {
    fillMissingMessages(resolved, {
      value: path.reduce((node, part) => (isRecord(node) && Object.hasOwn(node, part) ? node[part] : undefined), catalog)
    })
  }
  return resolved.value
}
