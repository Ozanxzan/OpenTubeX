import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createPluralRules,
  expandMultipleOnlyPluralMessages,
  interpolateMessage,
  selectPluralForm
} from '../../src/renderer/i18n/plurals.js'

test('multiple-only messages can omit unreachable plural categories', () => {
  const messages = {
    'Close Multiple Tabs Confirmation': {
      Message: 'few | many'
    },
    Global: {
      Counts: {
        'Comment Count': 'one | other'
      }
    }
  }

  expandMultipleOnlyPluralMessages('pl', messages)

  assert.equal(messages['Close Multiple Tabs Confirmation'].Message, 'few | few | many')
  assert.equal(messages.Global.Counts['Comment Count'], 'one | other')
  assert.equal(selectPluralForm('pl', messages['Close Multiple Tabs Confirmation'].Message, 2), 'few')
  assert.equal(selectPluralForm('pl', messages['Close Multiple Tabs Confirmation'].Message, 5), 'many')
})

test('multiple-only expansion respects categories reachable above one', () => {
  const englishMessages = {
    'Close Multiple Tabs Confirmation': {
      Message: 'multiple'
    }
  }
  const russianMessages = {
    'Close Multiple Tabs Confirmation': {
      Message: 'one | few | many'
    }
  }

  expandMultipleOnlyPluralMessages('en-US', englishMessages)
  expandMultipleOnlyPluralMessages('ru', russianMessages)

  assert.equal(englishMessages['Close Multiple Tabs Confirmation'].Message, 'multiple | multiple')
  assert.equal(russianMessages['Close Multiple Tabs Confirmation'].Message, 'one | few | many')
  assert.equal(selectPluralForm('ru', russianMessages['Close Multiple Tabs Confirmation'].Message, 21), 'one')
})

/** vue-i18n's built-in rule, which our rules fall back to. */
const builtInRule = (choice, choicesLength) => {
  choice = Math.abs(choice)

  return choicesLength === 2 ? (choice === 1 ? 0 : 1) : Math.min(choice, 2)
}

/**
 * @param {string} locale
 * @param {number} choicesLength
 * @param {number[]} counts
 * @returns {number[]}
 */
function selectForms(locale, choicesLength, counts) {
  const rule = createPluralRules([locale])[locale]

  return counts.map(count => rule(count, choicesLength, builtInRule))
}

test('plural rules pick the form each language groups the count under', () => {
  const counts = [1, 2, 3, 4, 5, 11, 12, 21, 22, 25, 112]

  // 1 komentarz | 2 komentarze | 5 komentarzy, where "few" also covers 22 but not 12
  assert.deepEqual(
    selectForms('pl', 3, counts),
    [0, 1, 1, 1, 2, 2, 2, 2, 1, 2, 2]
  )

  // Russian additionally groups 21 and 101 with 1
  assert.deepEqual(
    selectForms('ru', 3, counts),
    [0, 1, 1, 1, 2, 2, 2, 0, 1, 2, 2]
  )

  // Slovenian has a dedicated form for 2
  assert.deepEqual(
    selectForms('sl', 4, counts),
    [0, 1, 2, 2, 3, 3, 3, 3, 3, 3, 3]
  )

  // Japanese doesn't inflect for number at all
  assert.deepEqual(
    selectForms('ja', 1, counts),
    counts.map(() => 0)
  )

  // Arabic has distinct zero, singular, dual, few, many and other forms
  assert.deepEqual(
    selectForms('ar', 6, [0, 1, 2, 3, 11, 100]),
    [0, 1, 2, 3, 4, 5]
  )

  // English is unchanged: singular for 1, plural for everything else
  assert.deepEqual(
    selectForms('en-US', 2, [0, ...counts]),
    [1, 0, ...counts.slice(1).map(() => 1)]
  )
})

test('plural rules fall back when a translation does not cover every form', () => {
  const counts = [0, 1, 2, 5, 22]
  const fallback = counts.map(count => builtInRule(count, 2))

  // Polish and Arabic translations that only provide a singular and a plural
  // keep behaving the way they did before the rules were introduced.
  assert.deepEqual(selectForms('pl', 2, counts), fallback)
  assert.deepEqual(selectForms('ar', 2, counts), fallback)

  // As do messages that still use vue-i18n's "zero | singular | plural" rule.
  assert.deepEqual(
    selectForms('en-US', 3, [0, 1, 2, 5]),
    [0, 1, 2, 2]
  )

  // The main process keeps such a translation too, instead of discarding
  // it for the English fallback message.
  assert.equal(selectPluralForm('pl', '1 pobieranie | {count} pobierania', 1), '1 pobieranie')
  assert.equal(selectPluralForm('pl', '1 pobieranie | {count} pobierania', 2), '{count} pobierania')
  assert.equal(selectPluralForm('ar', 'one | other', 5), 'other')
  assert.equal(selectPluralForm('en-US', 'zero | one | other', 0), 'zero')
  assert.equal(selectPluralForm('not a locale', 'one | other', 2), 'other')
})

test('plural rules never return a fractional or NaN form index', () => {
  // A fractional count from a platform response falls in a category the
  // integer forms don't cover, such as Polish "other", and the built-in
  // rule would hand vue-i18n the fraction itself as the form index.
  assert.deepEqual(selectForms('pl', 3, [0.5, 1.5, 2.5, Number.NaN]), [2, 2, 2, 2])
  assert.deepEqual(selectForms('cs', 3, [1.5]), [2])
  // The same for a translation that doesn't cover every form
  assert.deepEqual(selectForms('ar', 3, [0.5, 1.5, Number.NaN]), [0, 1, 2])
  // And in the main process, where a fractional category used to discard
  // the translation for the English fallback message.
  assert.equal(selectPluralForm('pl', 'one | few | many', 1.5), 'many')
})

test('plural rules never pick the singular for a missing or infinite count', () => {
  // A platform response can carry 1e999, which JSON reads as Infinity.
  // vue-i18n only accepts finite numbers as the plural choice and passes
  // -1 for anything else, which selected the "one" form, so a channel with
  // an infinite video count read as one video in Arabic, whose translation
  // provides two of its six forms. The same held for NaN and null counts.
  assert.deepEqual(selectForms('ar', 2, [-1, Infinity, -Infinity, Number.NaN]), [1, 1, 1, 1])
  assert.deepEqual(selectForms('en-US', 3, [-1, Infinity]), [2, 2])
  assert.deepEqual(selectForms('pl', 3, [-1, Infinity]), [2, 2])
  assert.equal(selectPluralForm('pl', 'one | few | many', Infinity), 'many')
  assert.equal(selectPluralForm('pl', 'one | few | many', -1), 'many')
  // Finite counts are unchanged.
  assert.deepEqual(selectForms('ar', 2, [0, 1, 5]), [1, 0, 1])
  assert.deepEqual(selectForms('en-US', 3, [0, 1, 5]), [0, 1, 2])
})

test('plural forms may omit the spaces around the separator', () => {
  assert.equal(selectPluralForm('en-US', '1 video|{count} videos', 1), '1 video')
  assert.equal(selectPluralForm('en-US', '1 video|{count} videos', 2), '{count} videos')

  const messages = {
    'Close Multiple Tabs Confirmation': {
      Message: 'few|many'
    }
  }
  expandMultipleOnlyPluralMessages('pl', messages)
  assert.equal(messages['Close Multiple Tabs Confirmation'].Message, 'few | few | many')
})

test('a literal pipe in a plural form is text, not another form', () => {
  assert.equal(selectPluralForm('en-US', "one {'|'} x | {count} {'|'} y", 1), "one {'|'} x")
  assert.equal(selectPluralForm('en-US', "one {'|'} x | {count} {'|'} y", 2), "{count} {'|'} y")

  const messages = {
    'Close Multiple Tabs Confirmation': {
      Message: "few {'|'} x | many {'|'} y"
    }
  }
  expandMultipleOnlyPluralMessages('pl', messages)
  assert.equal(messages['Close Multiple Tabs Confirmation'].Message, "few {'|'} x | few {'|'} x | many {'|'} y")
})

test('main-process messages insert values as they are', () => {
  assert.equal(
    interpolateMessage("Done {'|'} {title} ({count}) {missing}", { title: "a $& $$ $' {count}", count: 2 }),
    "Done | a $& $$ $' {count} (2) {missing}"
  )
})
