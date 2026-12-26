import assert from 'node:assert/strict'
import test from 'node:test'

import { boundedText, count, dateTimestamp, decodeEntities, httpsUrl, openingTags, removeAll, siteUrl, sortNewestFirst, stripTags, unixTimestamp } from '../../src/platforms/normalize.js'
import { platformRequest } from '../../src/platforms/request.js'

test('keeps https addresses without credentials, normalized', () => {
  assert.equal(httpsUrl('https://Images.Example.test/a b.jpg'), 'https://images.example.test/a%20b.jpg')
  for (const value of ['https://user:pass@images.example.test/a.jpg', 'https://user@images.example.test/a.jpg', 'http://images.example.test/a.jpg', 'not an address', undefined]) {
    assert.equal(httpsUrl(value), '', String(value))
  }
  // An absurd address within the response limit is left out whole, like
  // the thumbnail and avatar of a sub-only Twitch VOD; one at the cap is
  // a real length and stays, and percent-encoding must not expand a
  // shorter one past the cap either
  const atCap = `https://images.example.test/${'a'.repeat(2048 - 'https://images.example.test/'.length)}`
  assert.equal(atCap.length, 2048)
  assert.equal(httpsUrl(atCap), atCap)
  assert.equal(httpsUrl(`${atCap}a`), '')
  assert.equal(httpsUrl(`https://images.example.test/${'é'.repeat(400)}`), '')
  assert.equal(httpsUrl(`https://images.example.test/${'a'.repeat(100_000)}.jpg`), '')
})

test('reads only pages of the site on its default port', () => {
  const hosts = ['example.test', 'www.example.test']
  assert.equal(siteUrl(' https://WWW.Example.test:443/name ', hosts)?.pathname, '/name')
  assert.equal(siteUrl('http://example.test/name', hosts)?.pathname, '/name')
  assert.equal(siteUrl('example.test/name', hosts, { bareHost: true })?.pathname, '/name')
  assert.equal(siteUrl('example.test/name', hosts), null)
  for (const input of ['https://example.test:8443/name', 'https://user:pass@example.test/name', 'ftp://example.test/name', 'https://example.test.other.test/name']) {
    assert.equal(siteUrl(input, hosts, { bareHost: true }), null, input)
  }
  assert.equal(siteUrl('https://any.example.test/name', hostname => hostname.endsWith('.example.test'))?.hostname, 'any.example.test')
})

test('decodes character references and strips tags', () => {
  assert.equal(decodeEntities('Tom &amp; Jerry &#39;&#x1F600;&apos; &copy; & &#xD800;'), "Tom & Jerry '\u{1F600}' &copy; & &#xD800;")
  assert.equal(decodeEntities('&AMP; &LT; &QUOT;x&QUOT; &Lt;'), '& < "x" &Lt;')
  assert.equal(stripTags('<em class="keyword">Tom</em> and <b>Jerry</b>'), 'Tom and Jerry')
  // A tag runs to the next `>`, however many `<` it holds, and a `<` that
  // never closes is text, however long the run of them a response carries
  assert.equal(stripTags('<scr<script>ipt>ok'), 'ipt>ok')
  assert.equal(stripTags('a<b>c<d'), 'ac<d')
  assert.equal(stripTags('a > b'), 'a > b')
  assert.equal(stripTags('<'.repeat(100_000)), '<'.repeat(100_000))
  assert.equal(stripTags('a<b>c<d', ' '), 'a c<d')
})

test('finds opening tags without rescanning an unclosed page', () => {
  const html = '<p><LINK rel="icon" href="/a.png"><linkx href="/b.png"><meta property="og:image"><link href="/c.png"'
  assert.deepEqual([...openingTags(html, ['link', 'meta'])].map(({ tag }) => tag), [
    '<LINK rel="icon" href="/a.png">',
    '<meta property="og:image">'
  ])
  // A page of tag starts that never close one is read once, not once per start
  assert.deepEqual([...openingTags('<link '.repeat(100_000), ['link'])], [])
  // The Kelvin sign is not a `k` to a pattern without the unicode flag
  assert.deepEqual([...openingTags('<lin\u212a href="/a.png">', ['link'])], [])
})

test('decodes character references and removes tags that removing others joins', () => {
  assert.equal(decodeEntities('Tom &amp; Jerry &AMP; &#39;&#x1F600;&#00000085;&#x0000056;&#0;&apos; &copy; & &#xD800;'), "Tom & Jerry & '\u{1F600}UV&#0;' &copy; & &#xD800;")
  assert.equal(removeAll('<scr<script></script>ipt>alert(1)</script>ok', /<(script)\b[\s\S]*?<\/\1\s*>/gi), 'ok')
})

test('platform requests keep the cancellation of both signals and report it as cancellation', async () => {
  const initController = new AbortController()
  const callerController = new AbortController()
  let requestSignal
  const fetch = async (_url, init) => {
    requestSignal = init.signal
    // A body that never ends, as a real fetch ties it to the signal
    return new Response(new ReadableStream({
      start(controller) {
        init.signal.addEventListener('abort', () => controller.error(init.signal.reason), { once: true })
      }
    }))
  }
  const request = platformRequest(fetch, 'https://example.com', { platform: 'Example', init: { signal: initController.signal }, signal: callerController.signal })
  await Promise.resolve()
  initController.abort()
  await assert.rejects(request, { name: 'AbortError' })
  assert.equal(requestSignal.aborted, true)
})

test('platform responses are bounded and malformed JSON is no data', async () => {
  const oversized = async () => new Response(' '.repeat(16 * 1024 * 1024 + 1))
  await assert.rejects(
    platformRequest(oversized, 'https://example.com', { platform: 'Example' }),
    { name: 'ResponseTooLargeError' }
  )
  // A page in another charset keeps its text, as response.text() reads it
  const latin1 = async () => new Response(new Uint8Array([0x63, 0x61, 0x66, 0xe9]), { headers: { 'content-type': 'text/html; charset=iso-8859-1' } })
  assert.equal(await platformRequest(latin1, 'https://example.com', { platform: 'Example', as: 'text' }), 'café')
  const malformed = async () => new Response('not json')
  await assert.rejects(
    platformRequest(malformed, 'https://example.com', { platform: 'Example' }),
    { message: 'Example returned no data' }
  )
})

test('counts and timestamps a platform cannot really have are left out', () => {
  assert.equal(count(1234), 1234)
  // A fractional follower or viewer count is a whole one or none
  assert.equal(count(1.5), 1)
  assert.equal(count(0.5), 0)
  assert.equal(count(1e100), undefined)
  assert.ok(Object.is(count(-0), 0))
  assert.equal(count(-1), undefined)
  assert.equal(count('5'), undefined)
  // A day the month doesn't have is no date, not one in the next month
  assert.equal(dateTimestamp('2026-02-31T10:00:00Z'), null)
  assert.equal(dateTimestamp('2026-02-31t10:00:00z'), null)
  assert.equal(dateTimestamp('2023/02/29 10:00:00 +0000'), null)
  assert.equal(dateTimestamp('2026-2-31'), null)
  // An extended year rolls into the next month the same way, signed or not,
  // and a negative year follows the same leap rule
  assert.equal(dateTimestamp('+275760-02-31T00:00:00.000Z'), null)
  assert.equal(dateTimestamp('-271820-02-31T00:00:00.000Z'), null)
  assert.equal(dateTimestamp('+002026-02-31T00:00:00Z'), null)
  assert.equal(dateTimestamp('275760-02-31'), null)
  assert.equal(dateTimestamp('-000100-02-29T00:00:00Z'), null)
  assert.equal(dateTimestamp('+275760-02-29T00:00:00.000Z'), Date.parse('+275760-02-29T00:00:00.000Z'))
  assert.notEqual(dateTimestamp('-000400-02-29T00:00:00Z'), null)
  assert.equal(dateTimestamp('2024-02-29T10:00:00Z'), Date.UTC(2024, 1, 29, 10))
  // Valid dates in the shapes platforms send are still read
  assert.equal(dateTimestamp('2024-02-29'), Date.UTC(2024, 1, 29))
  assert.equal(dateTimestamp('2024-02-29T10:00:00+07:00'), Date.UTC(2024, 1, 29, 3))
  // RSS dates name the month, and roll into the next one the same way
  assert.equal(dateTimestamp('Mon, 31 Feb 2026 10:00:00 GMT'), null)
  assert.equal(dateTimestamp('31 April 2026'), null)
  assert.equal(dateTimestamp('February 31, 2026'), null)
  assert.equal(dateTimestamp('Thu, 29 Feb 2024 10:00:00 GMT'), Date.UTC(2024, 1, 29, 10))
  // A two-digit year reads as Date.parse reads it for the leap day
  assert.equal(dateTimestamp('Mon, 31 Feb 26 10:00:00 GMT'), null)
  assert.equal(dateTimestamp('Thu, 29 Feb 24 10:00:00 GMT'), Date.UTC(2024, 1, 29, 10))
  assert.equal(dateTimestamp('29 Feb 00'), Date.UTC(2000, 1, 29))
  assert.equal(dateTimestamp('29 Feb 50'), null)
  assert.equal(dateTimestamp('31 Feb, 2026'), null)
  // A time before the year is not a two-digit year: the asctime shape
  // keeps its leap day, and its impossible day is still no date
  assert.equal(dateTimestamp('Thu Feb 29 10:00:00 2024'), Date.parse('Thu Feb 29 10:00:00 2024'))
  assert.equal(dateTimestamp('Mon Feb 31 10:00:00 2026'), null)
  assert.equal(dateTimestamp('29 Feb 10:00:00 2024'), Date.parse('29 Feb 10:00:00 2024'))
  assert.equal(dateTimestamp('2024 Feb 29 10:00:00'), Date.parse('2024 Feb 29 10:00:00'))
  assert.notEqual(dateTimestamp('2024/02/29'), null)
  assert.equal(dateTimestamp('2024/02/29 10:00:00 +0000'), Date.UTC(2024, 1, 29, 10))
  assert.equal(unixTimestamp(1_700_000_000), 1_700_000_000_000)
  // Past the Date range these would sort first forever and format as nothing
  assert.equal(unixTimestamp(1e305), null)
  assert.equal(unixTimestamp(1e308), null)
  const items = [{ id: 'undated', published: null }, { id: 'new', published: 2 }, { id: 'bad', published: Infinity }, { id: 'old', published: 1 }]
  assert.deepEqual(sortNewestFirst(items).map(item => item.id), ['new', 'old', 'undated', 'bad'])
})

test('bounded text keeps what fits and cuts the rest without an orphaned half', () => {
  assert.equal(boundedText('x'.repeat(2000), 2000), 'x'.repeat(2000))
  assert.equal(boundedText('x'.repeat(100_000), 2000), 'x'.repeat(2000))
  // An emoji that ends exactly at the bound stays whole; one the cut splits
  // leaves no orphaned half behind
  assert.equal(boundedText(`${'x'.repeat(1998)}🎉`, 2000), `${'x'.repeat(1998)}🎉`)
  assert.equal(boundedText(`${'x'.repeat(1999)}🎉more`, 2000), 'x'.repeat(1999))
  assert.equal(boundedText('  About  ', 2000), 'About')
  for (const value of ['   ', {}, [], 42, null, undefined]) assert.equal(boundedText(value, 2000), '')
})
