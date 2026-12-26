import assert from 'node:assert/strict'
import test from 'node:test'
import {
  isLocalizedCountText,
  isLocalizedListText,
  isLocalizedRelativeTime,
  parseCompactNumber,
  parseInRequestLanguage,
  parseRelativeDay,
  parseYouTubeDate,
  setRequestLanguage,
  setYouTubeTextLanguage
} from '../../src/renderer/helpers/youtube-text.js'
import { calculatePublishedDate, parseViewCountText } from '../../src/renderer/helpers/feed-metadata.js'
import { resolveContentLanguage } from '../../src/renderer/helpers/content-language.js'

/** @param {string} language */
function inLanguage(t, language) {
  setYouTubeTextLanguage(language)
  t.after(() => setYouTubeTextLanguage('en'))
}

const DAY = 86_400_000

test('the content language follows the app language where YouTube offers it', () => {
  assert.equal(resolveContentLanguage('app', 'de-DE'), 'de')
  assert.equal(resolveContentLanguage('app', 'pt-BR'), 'pt')
  assert.equal(resolveContentLanguage('app', 'pt-PT'), 'pt-PT')
  assert.equal(resolveContentLanguage('app', 'he'), 'iw')
  assert.equal(resolveContentLanguage('app', 'es-MX'), 'es-419')
  assert.equal(resolveContentLanguage('app', 'tok'), 'en')
  assert.equal(resolveContentLanguage('ja', 'de-DE'), 'ja')
  assert.equal(resolveContentLanguage('xx', 'de-DE'), 'en')
})

test('parses relative publication times in the content language and in English', (t) => {
  inLanguage(t, 'de')
  const now = Date.now()
  t.mock.timers.enable({ apis: ['Date'], now })
  assert.equal(calculatePublishedDate('vor 3 Tagen'), now - 3 * DAY)
  assert.equal(calculatePublishedDate('Vor 2 Wochen live übertragen'), now - 14 * DAY)
  // Cached and background feeds stay English
  assert.equal(calculatePublishedDate('3 days ago'), now - 3 * DAY)
  assert.equal(calculatePublishedDate('35.538 Aufrufe'), undefined)

  setYouTubeTextLanguage('ja')
  assert.equal(calculatePublishedDate('11 時間前'), now - 11 * 3_600_000)
  // Spelled out amounts, such as "one hour ago"
  setYouTubeTextLanguage('ar')
  assert.equal(calculatePublishedDate('قبل ساعة واحدة'), now - 3_600_000)
  // YouTube's wording can differ from Intl's after the time unit
  setYouTubeTextLanguage('az')
  assert.equal(calculatePublishedDate('6 ay əvvəl'), now - 6 * 30 * DAY)
  // YouTube abbreviates units that Intl spells out
  assert.equal(isLocalizedRelativeTime('4 hft əvvəl'), true)
  assert.equal(isLocalizedRelativeTime('6 ay əvvəl'), true)
})

test('a corrupt relative time or premiere date is no publication date', (t) => {
  inLanguage(t, 'de')
  const now = Date.now()
  t.mock.timers.enable({ apis: ['Date'], now })
  // An absurd amount from an instance or Innertube must not become a
  // published time outside the Date range, let alone -Infinity, which
  // sorting compares as NaN and JSON caches as null
  assert.equal(calculatePublishedDate(`${'9'.repeat(400)} years ago`), undefined)
  assert.equal(calculatePublishedDate('1000000 years ago'), undefined)
  assert.equal(calculatePublishedDate(`vor ${'9'.repeat(400)} Jahren`), undefined)
  assert.equal(calculatePublishedDate('20 years ago'), now - 20 * 31_556_952_000)
  // An upcoming entry without a readable premiere date falls back to now,
  // as one without a premiere date at all does, instead of NaN
  assert.equal(calculatePublishedDate(undefined, false, true, new Date(NaN)), now)
  // A premiere still to come keeps its own time, not now
  assert.equal(calculatePublishedDate(undefined, false, true, new Date(now + DAY)), now + DAY)
})

test('parses abbreviated counts in the content language', (t) => {
  inLanguage(t, 'de')
  assert.equal(parseCompactNumber('1,2 Mio. Abonnenten'), 1_200_000)
  assert.equal(parseCompactNumber('35.538 Aufrufe'), null)
  assert.equal(parseCompactNumber('12 Kommentare'), null)
  // English counts, such as Invidious's, keep their decimal point
  assert.equal(parseCompactNumber('1.2M subscribers'), 1_200_000)
  assert.equal(parseViewCountText('35.538 Aufrufe'), 35538)

  setYouTubeTextLanguage('ja')
  assert.equal(parseCompactNumber('16万回視聴'), 160_000)
  // English abbreviations with the language's decimal separator
  setYouTubeTextLanguage('es')
  assert.equal(parseCompactNumber('7,9 K visualizaciones'), 7900)
  // Lakh, which Intl doesn't use for Tamil
  setYouTubeTextLanguage('ta')
  assert.equal(parseCompactNumber('1.4 லட்சம் பார்வைகள்'), 140_000)
  setYouTubeTextLanguage('ar')
  assert.equal(parseViewCountText('١٢٣ مشاهدة'), 123)
  // Plural forms of the abbreviation
  assert.equal(parseCompactNumber('3 آلاف مشاهدة'), 3000)
})

test('a corrupt abbreviated count is no count, not Infinity', () => {
  // An absurd digit run from an instance or Innertube must not become
  // Infinity, which sorting compares as NaN and JSON caches as null;
  // the plain-number fallback must not revive it either
  const absurd = '9'.repeat(400)
  assert.equal(parseCompactNumber(`${absurd}M subscribers`), null)
  assert.ok(Number.isNaN(parseViewCountText(`${absurd}M views`)))
  assert.ok(Number.isNaN(parseViewCountText(`${absurd} views`)))
  // A merely huge but finite count still parses
  assert.ok(Number.isFinite(parseCompactNumber(`${'9'.repeat(20)}M subscribers`)))
  // A digit run this long used to make the patterns backtrack quadratically
  // and never finish; it is no count, and it must not swallow or invent one
  const endless = '9'.repeat(100_000)
  assert.equal(parseCompactNumber(`${endless}M subscribers`), null)
  assert.equal(parseCompactNumber(`12 ${endless}M subscribers`), null)
  assert.equal(parseCompactNumber(`1.2M subscribers ${endless}`), 1_200_000)
})

test('parses dates in the content language', (t) => {
  inLanguage(t, 'de')
  assert.equal(parseYouTubeDate('Geplant für: 29.11.26, 16:25'), new Date(2026, 10, 29, 16, 25).getTime())
  assert.equal(parseYouTubeDate('Am 03.06.2008 beigetreten'), new Date(2008, 5, 3).getTime())
  assert.equal(parseYouTubeDate('Joined Jun 3, 2008'), new Date(2008, 5, 3).getTime())
  assert.equal(parseYouTubeDate('vor 3 Tagen'), null)
  // Date would read this as March 4
  assert.equal(parseYouTubeDate('Geplant für: 03.04.26, 16:25'), new Date(2026, 3, 3, 16, 25).getTime())

  setYouTubeTextLanguage('fr')
  assert.equal(parseYouTubeDate('Dernière modification le 17 juil. 2026'), new Date(2026, 6, 17).getTime())
  // Hebrew attaches "ב" to the month
  setYouTubeTextLanguage('iw')
  assert.equal(parseYouTubeDate('עודכן לאחרונה ב-17 ביוני 2014'), new Date(2014, 5, 17).getTime())
  // Gregorian dates where the locale's own calendar is another
  setYouTubeTextLanguage('fa')
  assert.equal(parseYouTubeDate('عضویت از 3 ژوئن 2008'), new Date(2008, 5, 3).getTime())
  setYouTubeTextLanguage('ko')
  assert.equal(parseYouTubeDate('예정일: 26. 11. 29. 16:25'), new Date(2026, 10, 29, 16, 25).getTime())
  setYouTubeTextLanguage('vi')
  assert.equal(parseYouTubeDate('Đã lên lịch xuất bản vào 16:25 29/11/26'), new Date(2026, 10, 29, 16, 25).getTime())
  setYouTubeTextLanguage('en')
  assert.equal(parseYouTubeDate('Scheduled for 11/29/26, 4:25 PM'), new Date(2026, 10, 29, 16, 25).getTime())
})

test('recognizes today and yesterday, counts and bylines in the content language', (t) => {
  inLanguage(t, 'de')
  assert.equal(parseRelativeDay('Heute aktualisiert'), 0)
  assert.equal(parseRelativeDay('Updated yesterday'), -1)
  assert.equal(parseRelativeDay('vor 1 Tag aktualisiert'), null)
  setYouTubeTextLanguage('ja')
  assert.equal(parseRelativeDay('今日更新'), 0)
  setYouTubeTextLanguage('de')

  assert.equal(isLocalizedCountText('87 aktive Zuschauer'), true)
  assert.equal(isLocalizedCountText('Geplant für: 29.11.26, 16:25'), false)
  assert.equal(isLocalizedCountText('vor 3 Tagen'), false)
  // Time unit abbreviations alone don't make counts and names relative times
  assert.equal(isLocalizedRelativeTime('12M views'), false)
  assert.equal(isLocalizedRelativeTime('2 Minute Papers'), false)

  assert.equal(isLocalizedListText('Kanal A und Kanal B'), true)
  assert.equal(isLocalizedListText('Undine'), false)
})

test('parses a response in the language it was requested in after the content language changed', (t) => {
  // The setting changed from German to French while a German response loaded
  inLanguage(t, 'fr')
  const now = Date.now()
  t.mock.timers.enable({ apis: ['Date'], now })
  const innertube = { session: { lang: 'de' } }
  assert.equal(parseInRequestLanguage(innertube, () => calculatePublishedDate('vor 3 Tagen')), now - 3 * DAY)
  // A response keeps its session, such as a continuation that a cached search restored
  assert.equal(parseInRequestLanguage({ actions: innertube }, () => parseCompactNumber('1,2 Mio. Aufrufe')), 1_200_000)
  // Comments keep their session private, so their loader remembers its language
  const comments = setRequestLanguage({}, innertube.session.lang)
  assert.equal(parseInRequestLanguage(comments, () => parseCompactNumber('1,2 Mio. Aufrufe')), 1_200_000)
  assert.equal(calculatePublishedDate('vor 3 Tagen'), undefined)
})

test('parses counts and relative times in texts too long to cache', (t) => {
  inLanguage(t, 'de')
  const padding = 'x'.repeat(500)
  assert.equal(parseCompactNumber(`1,2 Mio. Aufrufe ${padding}`), 1_200_000)
  const now = Date.now()
  t.mock.timers.enable({ apis: ['Date'], now })
  assert.equal(calculatePublishedDate(`vor 3 Tagen ${padding}`), now - 3 * DAY)
  // A numeric view count from an instance is already the count
  assert.equal(parseViewCountText(524_000), 524_000)
  assert.ok(Number.isNaN(parseViewCountText(-1)))
  assert.ok(Number.isNaN(parseViewCountText(null)))
})
