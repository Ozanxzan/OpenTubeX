import activeLocales from '../static/locales/activeLocales.json'

// CLDR treats Norwegian `no` as its own language, but its written default is Bokmål.
const LANGUAGE_ALIASES = { no: 'nb' }

// Intl.Locale rejects the grandfathered Norwegian tags, whose preferred
// values name the two written standards; without this, `no-nyn` would take
// the bare `no` default above and show Bokmål to a Nynorsk reader.
const GRANDFATHERED_LOCALES = { 'no-bok': 'nb', 'no-nyn': 'nn' }

// The bare `es` and `pt` catalogs are Spain and Brazil. Regions that follow
// the other written norm get that norm's catalog instead of the bare one:
// Latin American and US Spanish, and European-norm Portuguese.
const REGIONAL_CATALOGS = [
  { language: 'es', catalog: 'es-MX', regions: new Set(['419', 'AR', 'BO', 'CL', 'CO', 'CR', 'CU', 'DO', 'EC', 'GT', 'HN', 'MX', 'NI', 'PA', 'PE', 'PR', 'PY', 'SV', 'US', 'UY', 'VE']) },
  { language: 'pt', catalog: 'pt-PT', regions: new Set(['AO', 'CV', 'GQ', 'GW', 'MO', 'MZ', 'PT', 'ST', 'TL']) },
]

/**
 * The language, script and region of a locale, with likely subtags added,
 * such as `zh`, `Hant` and `HK` for `zh-HK`.
 * @param {string} localeName
 */
function localeParts(localeName) {
  const grandfathered = GRANDFATHERED_LOCALES[localeName.toLowerCase()]
  if (typeof grandfathered === 'string') return localeParts(grandfathered)

  try {
    const locale = new Intl.Locale(localeName)
    const language = LANGUAGE_ALIASES[locale.language] ?? locale.language
    const likely = new Intl.Locale(language, { script: locale.script, region: locale.region }).maximize()
    return { language, script: likely.script, region: likely.region, explicitRegion: locale.region }
  } catch {
    const [language, region] = localeName.toLowerCase().split('-')
    return { language: LANGUAGE_ALIASES[language] ?? language, script: undefined, region: region?.toUpperCase(), explicitRegion: region?.toUpperCase() }
  }
}

/**
 * The app locale that the "System" language setting uses for a system locale,
 * such as `de-DE` for `de`, or `null` if the language isn't available.
 * Locales in the system's script, such as Traditional Chinese for `zh-HK`, win
 * over the language alone.
 * @param {string} systemLocale such as `en_US`, `en-US` or `de`
 * @returns {string | null}
 */
export function resolveSystemLocale(systemLocale) {
  // POSIX names such as `de_DE.UTF-8` or `sr_RS@latin` carry an encoding or modifier.
  const system = localeParts(systemLocale.split(/[.@]/)[0].replaceAll('_', '-'))
  const sameLanguage = activeLocales
    .map((name) => ({ name, ...localeParts(name) }))
    .filter((locale) => locale.language === system.language)
  const sameScript = sameLanguage.filter((locale) => locale.script === system.script)
  const options = sameScript.length > 0 ? sameScript : sameLanguage

  const regional = REGIONAL_CATALOGS.find(
    entry => entry.language === system.language && entry.regions.has(system.region)
  )

  /** @param {(typeof options)[number]} locale */
  const rank = (locale) => {
    if (locale.explicitRegion && locale.explicitRegion === system.region) return 0
    if (locale.name === regional?.catalog) return 1
    if (!locale.explicitRegion) return 2
    return 3
  }

  options.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
  return options[0]?.name ?? null
}

/**
 * The app locale for the first of the system's preferred languages that has
 * a catalog, such as `id` for `['ms-MY', 'id']`, or `null` if none does.
 * Browsers report every preferred language; only reading the first would
 * show English to a user whose next language the app does speak.
 * @param {unknown[]} systemLocales in preference order
 * @returns {string | null}
 */
export function resolveSystemLocales(systemLocales) {
  for (const systemLocale of systemLocales) {
    if (typeof systemLocale !== 'string') continue
    const locale = resolveSystemLocale(systemLocale)
    if (locale !== null) return locale
  }
  return null
}
