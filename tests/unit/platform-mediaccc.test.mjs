import assert from 'node:assert/strict'
import test from 'node:test'

import mediaccc from '../../src/platforms/mediaccc.js'
import { fakeFetch } from '../helpers/platform-fetch.mjs'

const API = 'https://api.media.ccc.de/public'

function conference(overrides = {}) {
  return {
    acronym: 'exc24',
    title: 'Example Conference 2024',
    slug: 'conferences/exc/2024',
    description: ' About the conference ',
    logo_url: 'https://static.example.test/media/exc/2024/../logo.svg',
    event_last_released_at: '2024-06-01T00:00:00.000+02:00',
    url: `${API}/conferences/exc24`,
    ...overrides
  }
}

function event(index, overrides = {}) {
  return {
    guid: `guid-${index}`,
    title: ` Talk ${index} `,
    frontend_link: `https://media.ccc.de/v/exc24-${index}-talk`,
    thumb_url: `https://static.example.test/media/exc/2024/${index}.jpg`,
    poster_url: `https://static.example.test/media/exc/2024/${index}_preview.jpg`,
    date: '2024-05-01T10:00:00.000+02:00',
    release_date: `2024-05-0${index}T00:00:00.000+02:00`,
    length: 1800 + index,
    view_count: 10 * index,
    conference_title: 'Example Conference 2024',
    conference_url: `${API}/conferences/exc24`,
    ...overrides
  }
}

test('reads conference acronyms from conference pages only', () => {
  const { parseChannelUrl } = mediaccc
  assert.equal(parseChannelUrl('https://media.ccc.de/c/exc24'), 'exc24')
  assert.equal(parseChannelUrl('https://media.ccc.de/c/ExC24/Some%20Track'), 'ExC24')
  assert.equal(parseChannelUrl('https://media.ccc.de/c/Two%20_Words'), 'Two _Words')
  assert.equal(parseChannelUrl('https://media.ccc.de/v/exc24-1-talk'), null)
  assert.equal(parseChannelUrl('https://media.ccc.de/c/..'), null)
  assert.equal(parseChannelUrl('https://media.ccc.de/c/a%2Fb'), null)
  assert.equal(parseChannelUrl('https://media.ccc.de.example.test/c/exc24'), null)
  assert.equal(parseChannelUrl('https://user@media.ccc.de/c/exc24'), null)
})

test('loads a conference with its talks newest first, and finds no unknown ones', async () => {
  const { fetch, requests } = fakeFetch(url => url.pathname.endsWith('/exc24')
    ? Response.json({ ...conference(), events: [event(1), event(3), { guid: 'no-link' }, event(4, { frontend_link: 'https://example.test/v/talk' }), event(2, { thumb_url: null, length: 0, duration: 95 })] })
    : new Response(null, { status: 404 }))

  const channel = await mediaccc.getChannel(fetch, 'exc24')
  assert.deepEqual(channel, {
    platform: 'mediaccc',
    id: 'exc24',
    name: 'Example Conference 2024',
    url: 'https://media.ccc.de/c/exc24',
    avatar: 'https://static.example.test/media/exc/logo.svg',
    description: 'About the conference'
  })
  assert.equal(requests[0].url.href, `${API}/conferences/exc24`)
  assert.equal(requests[0].init.credentials, 'omit')

  const page = await mediaccc.getChannelPage(fetch, channel, 'videos', null)
  assert.equal(page.continuation, null)
  assert.deepEqual(page.results.map(result => result.kind === 'item' && result.item.id), ['guid-3', 'guid-2', 'guid-1'])
  assert.deepEqual(page.results[0], {
    kind: 'item',
    item: {
      platform: 'mediaccc',
      id: 'guid-3',
      url: 'https://media.ccc.de/v/exc24-3-talk',
      title: 'Talk 3',
      author: 'Example Conference 2024',
      channelId: 'exc24',
      thumbnail: 'https://static.example.test/media/exc/2024/3.jpg',
      published: Date.parse('2024-05-03T00:00:00.000+02:00'),
      duration: 1803,
      viewCount: 30
    }
  })
  const second = page.results[1].kind === 'item' && page.results[1].item
  assert.equal(second.thumbnail, 'https://static.example.test/media/exc/2024/2_preview.jpg')
  assert.equal(second.duration, 95)

  assert.deepEqual((await mediaccc.getLatestItems(fetch, channel)).map(item => item.id), ['guid-3', 'guid-2', 'guid-1'])
  assert.equal(await mediaccc.getChannel(fetch, 'missing'), null)

  // The conference has its talks, so one request loads both
  let requestCount = requests.length
  const withPage = await mediaccc.getChannelWithPage(fetch, 'exc24', 'videos')
  assert.deepEqual(withPage.channel, channel)
  assert.deepEqual(await withPage.page, page)
  assert.equal(requests.length, requestCount + 1)
  assert.equal(await mediaccc.getChannelWithPage(fetch, 'missing', 'videos'), null)

  requestCount = requests.length
  assert.equal(await mediaccc.getChannel(fetch, '../events'), null)
  assert.equal(requests.length, requestCount)
})

test('pages through talk search results and links them to their conference', async () => {
  const { fetch, requests } = fakeFetch(url => Response.json(
    { events: url.searchParams.get('page') === '1' ? [event(1), event(2, { conference_url: 'https://example.test/x' })] : [event(3)] },
    { headers: { total: '3', 'per-page': '2' } }
  ))

  const first = await mediaccc.search(fetch, ' security talk ', 'videos', null)
  assert.equal(requests[0].url.href, `${API}/events/search?q=security+talk&page=1`)
  assert.equal(first.continuation, '2')
  assert.deepEqual(first.results.map(result => result.kind === 'item' && [result.item.channelId, result.item.author]), [
    ['exc24', 'Example Conference 2024'],
    ['', 'Example Conference 2024']
  ])

  const second = await mediaccc.search(fetch, 'security talk', 'videos', first.continuation)
  assert.equal(requests[1].url.searchParams.get('page'), '2')
  assert.equal(second.continuation, null)
  assert.equal(second.results.length, 1)

  assert.equal(requests.length, 2)
})

test('searches conferences by title, acronym and path, newest first', async () => {
  const { fetch, requests } = fakeFetch(() => Response.json({
    conferences: [
      conference({ acronym: 'exc23', title: 'Example Conference 2023', event_last_released_at: '2023-06-01T00:00:00.000+02:00' }),
      conference(),
      conference({ acronym: 'other', title: 'Other Meetup', slug: 'meetups/other' }),
      conference({ acronym: '../x', title: 'Example Conference Broken' })
    ]
  }))

  const page = await mediaccc.search(fetch, 'EXAMPLE conference', 'channels', null)
  assert.equal(requests[0].url.href, `${API}/conferences`)
  assert.equal(page.continuation, null)
  assert.deepEqual(page.results.map(result => result.kind === 'channel' && result.channel.id), ['exc24', 'exc23'])
  const ids = async query => (await mediaccc.search(fetch, query, 'channels', null)).results.map(result => result.kind === 'channel' && result.channel.id)
  assert.deepEqual(await ids('exc23'), ['exc23'])
  assert.deepEqual(await ids('meetups'), ['other'])
})

test('pages conference search results instead of rendering them all at once', async () => {
  const conferences = Array.from({ length: 120 }, (_, index) => conference({
    acronym: `exc${index}`,
    title: `Example Conference ${index}`,
    event_last_released_at: new Date(Date.UTC(2024, 0, index + 1)).toISOString()
  }))
  const { fetch, requests } = fakeFetch(() => Response.json({ conferences }))

  const first = await mediaccc.search(fetch, 'example conference', 'channels', null)
  assert.equal(first.results.length, 50)
  assert.equal(first.continuation, '2')
  assert.equal(first.results[0].channel.id, 'exc119')

  // Another search in between does not evict this one's list
  const otherFirst = await mediaccc.search(fetch, 'conference', 'channels', null)
  assert.equal(otherFirst.results.length, 50)

  const second = await mediaccc.search(fetch, 'example conference', 'channels', first.continuation)
  assert.equal(second.results.length, 50)
  assert.equal(second.results[0].channel.id, 'exc69')
  assert.equal(second.continuation, '3')

  const third = await mediaccc.search(fetch, 'example conference', 'channels', second.continuation)
  assert.equal(third.results.length, 20)
  assert.equal(third.results.at(-1).channel.id, 'exc0')
  assert.equal(third.continuation, null)
  const otherSecond = await mediaccc.search(fetch, 'conference', 'channels', otherFirst.continuation)
  assert.equal(otherSecond.results.length, 50)
  // Later pages slice the list each first page downloaded
  assert.equal(requests.length, 2)

  assert.deepEqual(await mediaccc.search(fetch, 'example conference', 'channels', '0'), { results: [], continuation: null })
  assert.equal(requests.length, 2)
})

test('talk search ignores pagination headers that are not counts', async () => {
  const { fetch } = fakeFetch(() => Response.json(
    { events: [event(1)] },
    { headers: { total: '100', 'per-page': '-5' } }
  ))
  // The fifth page of 25 ends a total of 100; a negative page size never would
  assert.equal((await mediaccc.search(fetch, 'talk', 'videos', '5')).continuation, null)
})

test('pages a conference\'s talks instead of rendering them all at once', async () => {
  const events = Array.from({ length: 120 }, (_, index) => event(index + 1, {
    release_date: new Date(Date.UTC(2024, 0, index + 1)).toISOString()
  }))
  const { fetch, requests } = fakeFetch(() => Response.json({ ...conference(), events }))
  const channel = { platform: 'mediaccc', id: 'exc24', name: 'Example Conference 2024', url: 'https://media.ccc.de/c/exc24' }

  const first = await mediaccc.getChannelPage(fetch, channel, 'videos', null)
  assert.equal(first.results.length, 50)
  assert.equal(first.continuation, '2')
  assert.equal(first.results[0].item.id, 'guid-120')

  const second = await mediaccc.getChannelPage(fetch, channel, 'videos', first.continuation)
  assert.equal(second.results.length, 50)
  assert.equal(second.continuation, '3')
  assert.equal(second.results[0].item.id, 'guid-70')

  const third = await mediaccc.getChannelPage(fetch, channel, 'videos', second.continuation)
  assert.equal(third.results.length, 20)
  assert.equal(third.continuation, null)
  assert.equal(third.results.at(-1).item.id, 'guid-1')

  // Later pages reuse the list the API gave at once
  assert.equal(requests.length, 1)
  assert.deepEqual(await mediaccc.getChannelPage(fetch, channel, 'videos', '0'), { results: [], continuation: null })
  assert.equal(requests.length, 1)
})

test('keeps a conference list while it is being paged, then loads it again', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_700_000_000_000 })
  const events = Array.from({ length: 120 }, (_, index) => event(index + 1, {
    release_date: new Date(Date.UTC(2024, 0, index + 1)).toISOString()
  }))
  const { fetch, requests } = fakeFetch(() => Response.json({ ...conference(), events }))
  const channel = { platform: 'mediaccc', id: 'exc24', name: 'Example Conference 2024', url: 'https://media.ccc.de/c/exc24' }

  await mediaccc.getChannelPage(fetch, channel, 'videos', null)
  // Nine minutes between pages: each page renews the list, so the third
  // page still slices the first page's list instead of downloading it again
  t.mock.timers.setTime(1_700_000_000_000 + 9 * 60_000)
  await mediaccc.getChannelPage(fetch, channel, 'videos', '2')
  t.mock.timers.setTime(1_700_000_000_000 + 18 * 60_000)
  await mediaccc.getChannelPage(fetch, channel, 'videos', '3')
  assert.equal(requests.length, 1)
  // Left alone for over ten minutes, the next page loads the list again
  t.mock.timers.setTime(1_700_000_000_000 + 29 * 60_000)
  await mediaccc.getChannelPage(fetch, channel, 'videos', '2')
  assert.equal(requests.length, 2)
})

test('a slower first page does not replace a newer conference list', async () => {
  const talks = count => Array.from({ length: count }, (_, index) => event(index + 1, {
    release_date: new Date(Date.UTC(2024, 0, index + 1)).toISOString()
  }))
  const answers = []
  const fetch = () => new Promise(resolve => answers.push(resolve))
  const channel = { platform: 'mediaccc', id: 'race24', name: 'Example Conference 2024', url: 'https://media.ccc.de/c/race24' }

  const older = mediaccc.getChannelPage(fetch, channel, 'videos', null)
  const newer = mediaccc.getChannelPage(fetch, channel, 'videos', null)
  // The load that started second answers first, with one more talk
  answers[1](Response.json({ ...conference(), events: talks(121) }))
  await newer
  answers[0](Response.json({ ...conference(), events: talks(120) }))
  await older

  // The next page slices the newer list (121 talks), not the older one
  const second = mediaccc.getChannelPage(fetch, channel, 'videos', '2')
  assert.equal(answers.length, 2)
  assert.equal((await second).results[0].item.id, 'guid-71')
})

test('caps a channel description at what its page can show', async () => {
  const load = description => mediaccc.getChannel(
    fakeFetch(() => Response.json(conference({ description }))).fetch, 'exc24')
  assert.equal((await load('x'.repeat(2000))).description, 'x'.repeat(2000))
  assert.equal((await load('x'.repeat(100_000))).description, 'x'.repeat(2000))
  for (const description of ['   ', {}, 42]) assert.equal('description' in await load(description), false)
})

test('keeps only the page of talk search results that was asked for', async () => {
  const events = Array.from({ length: 5000 }, (_, index) => event(index + 1, {
    release_date: '2024-05-01T00:00:00.000+02:00'
  }))

  // A search page holds 25 talks, however many the answer names; the rest
  // belong to the next page, which the continuation still names
  const { fetch } = fakeFetch(() => Response.json({ events }, { headers: { total: '5000', 'per-page': '25' } }))
  const page = await mediaccc.search(fetch, 'talk', 'videos', null)
  assert.deepEqual(page.results.map(result => result.kind === 'item' && result.item.id),
    events.slice(0, 25).map(({ guid }) => guid))
  assert.equal(page.continuation, '2')

  // A `per-page` header naming a far larger page than search results come
  // in does not widen the page either
  const wide = fakeFetch(() => Response.json({ events }, { headers: { total: '5000', 'per-page': '5000' } }))
  const widePage = await mediaccc.search(wide.fetch, 'talk', 'videos', null)
  assert.equal(widePage.results.length, 25)
  assert.equal(widePage.continuation, '2')
})

test('keeps only the newest 10000 talks and conference search results it caches', async () => {
  // Both lists come whole and stay in a cache of four for their later
  // pages, so an answer naming far more than any conference or search
  // holds must not keep them all
  const events = Array.from({ length: 10_001 }, (_, index) => event(index + 1, {
    release_date: new Date(Date.UTC(2024, 0, 1) + index * 1000).toISOString()
  }))
  const talks = fakeFetch(() => Response.json({ ...conference(), events }))
  const channel = { platform: 'mediaccc', id: 'exc24', name: 'Example Conference 2024', url: 'https://media.ccc.de/c/exc24' }
  const first = await mediaccc.getChannelPage(talks.fetch, channel, 'videos', null)
  assert.equal(first.results[0].item.id, 'guid-10001')
  const last = await mediaccc.getChannelPage(talks.fetch, channel, 'videos', '200')
  assert.equal(last.results.length, 50)
  assert.equal(last.results.at(-1).item.id, 'guid-2')
  assert.equal(last.continuation, null)

  const conferences = Array.from({ length: 10_001 }, (_, index) => conference({
    acronym: `exc${index}`,
    title: `Example Conference ${index}`,
    event_last_released_at: new Date(Date.UTC(2024, 0, 1) + index * 1000).toISOString()
  }))
  const search = fakeFetch(() => Response.json({ conferences }))
  const found = await mediaccc.search(search.fetch, 'example conference', 'channels', null)
  assert.equal(found.results[0].channel.id, 'exc10000')
  const foundLast = await mediaccc.search(search.fetch, 'example conference', 'channels', '200')
  assert.equal(foundLast.results.length, 50)
  assert.equal(foundLast.results.at(-1).channel.id, 'exc1')
  assert.equal(foundLast.continuation, null)
})

test('drops talks whose GUID is not a GUID', async () => {
  const events = [
    event(1, { guid: 'x'.repeat(100_000) }),
    event(2, { guid: 'a\nb' }),
    event(3, { guid: 'c02bd379-1017-4bf2-88d0-cef5b8df9af0' }),
    event(4, { guid: 'import-79ae19c603ca8c97ea' })
  ]
  const { fetch } = fakeFetch(() => Response.json({ events }, { headers: { total: '4', 'per-page': '25' } }))
  const page = await mediaccc.search(fetch, 'talk', 'videos', null)
  assert.deepEqual(page.results.map(result => result.kind === 'item' && result.item.id),
    ['c02bd379-1017-4bf2-88d0-cef5b8df9af0', 'import-79ae19c603ca8c97ea'])
})
