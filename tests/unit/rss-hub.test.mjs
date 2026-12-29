import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  buildRssHubFeedUrl,
  fetchRssHubServices,
  normalizeRssHubInstance,
  parseRssHubInstanceList,
  parseRssHubNamespaces
} from '../../src/renderer/helpers/rssHub.js'

test('reads the public instances from the documentation component', () => {
  const source = `<script setup lang="ts">
const instances = [
  {
    url: 'https://rsshub.one.example',
    location: '🇩🇪',
    maintainer: 'One',
    maintainerUrl: 'https://one.example',
  },
  {
    url: 'https://two.example/rsshub/',
    location: '🇺🇸',
  },
  { url: 'https://rsshub.one.example', location: '🇩🇪' },
  { url: 'ftp://invalid.example', location: '' },
];
const getHost = (url: string) => new URL(url).host;
</script>`
  assert.deepEqual(parseRssHubInstanceList(source), [
    { url: 'https://rsshub.one.example', location: '🇩🇪' },
    { url: 'https://two.example/rsshub', location: '🇺🇸' }
  ])
})

test('accepts instance hosts without a scheme and keeps their path', () => {
  assert.equal(normalizeRssHubInstance(' rsshub.example.com/ '), 'https://rsshub.example.com')
  assert.equal(normalizeRssHubInstance('http://192.168.1.2:1200/'), 'http://192.168.1.2:1200')
  assert.equal(normalizeRssHubInstance('https://example.com/rsshub/?a=1'), 'https://example.com/rsshub')
  assert.equal(normalizeRssHubInstance('ftp://example.com'), null)
  assert.equal(normalizeRssHubInstance('https://user:pass@example.com'), null)
  assert.equal(normalizeRssHubInstance(''), null)
})

const namespaces = {
  twitch: {
    name: 'Twitch',
    url: 'www.twitch.tv',
    routes: {
      '/live/:login': {
        name: 'Live',
        example: '/twitch/live/riotgames',
        parameters: { login: 'Twitch username' },
        features: { requireConfig: false }
      },
      '/video/:login/:filter?': {
        name: 'Channel Video',
        example: '/twitch/video/riotgames/highlights',
        parameters: {
          login: 'Twitch username',
          filter: {
            description: 'Video type',
            options: [{ value: 'archive', label: 'Archive' }, { value: 'all', label: 'All' }],
            default: 'all'
          }
        }
      },
      '/top/:days?/:limit?': {
        name: 'Top',
        parameters: { days: { description: 'Days', default: 7 }, limit: { description: 'Limit', options: [{ value: 10 }], default: 0 } }
      }
    }
  },
  aaa: {
    name: 'Alpha',
    routes: {
      '/a/:id/:sort?/:page?': {
        name: 'List',
        parameters: { id: 'ID', sort: 'Sort order', page: 'Page' },
        features: { requireConfig: [{ name: 'KEY', optional: true }] }
      },
      '/b/:path{.+}': {
        name: 'List',
        parameters: { path: 'Path' },
        features: { requireConfig: [{ name: 'KEY' }] }
      }
    }
  },
  empty: { name: 'Empty', routes: {} }
}

test('lists the services of an instance by name', () => {
  const services = parseRssHubNamespaces(namespaces)
  assert.deepEqual(services.map(service => service.id), ['aaa', 'twitch'])

  const [alpha, twitch] = services
  assert.deepEqual(alpha.routes.map(route => [route.name, route.requiresConfig]), [
    ['List (/a/:id/:sort?/:page?)', false],
    ['List (/b/:path{.+})', true]
  ])
  assert.deepEqual(twitch.routes[1].parameters, [
    { name: 'login', description: 'Twitch username', options: [], default: '', optional: false, allowsSlashes: false, example: 'riotgames' },
    {
      name: 'filter',
      description: 'Video type',
      options: [{ value: 'archive', label: 'Archive' }, { value: 'all', label: 'All' }],
      default: 'all',
      optional: true,
      allowsSlashes: false,
      example: 'highlights'
    }
  ])
  // Values that are numbers in the response
  assert.deepEqual(twitch.routes[2].parameters.map(({ options, default: value }) => [options, value]), [
    [[], '7'],
    [[{ value: '10', label: '10' }], '0']
  ])
})

test('builds feed addresses from the route parameters', () => {
  const [alpha, twitch] = parseRssHubNamespaces(namespaces)
  const instance = 'https://rsshub.example/sub'

  assert.deepEqual(buildRssHubFeedUrl(instance, 'twitch', twitch.routes[1], { login: ' Some One ' }),
    { url: 'https://rsshub.example/sub/twitch/video/Some%20One', missing: [] })
  assert.deepEqual(buildRssHubFeedUrl(instance, 'twitch', twitch.routes[1], { login: 'Some One', filter: 'all' }),
    { url: 'https://rsshub.example/sub/twitch/video/Some%20One', missing: [] })
  assert.deepEqual(buildRssHubFeedUrl(instance, 'twitch', twitch.routes[1], { login: 'a/b', filter: 'archive' }),
    { url: 'https://rsshub.example/sub/twitch/video/a%2Fb/archive', missing: [] })
  assert.deepEqual(buildRssHubFeedUrl(instance, 'twitch', twitch.routes[1], { filter: 'archive' }),
    { url: null, missing: ['login'] })

  assert.deepEqual(buildRssHubFeedUrl(instance, 'twitch', twitch.routes[2], { limit: '10' }),
    { url: 'https://rsshub.example/sub/twitch/top/7/10', missing: [] })

  // An optional parameter before a filled one can't be left out
  assert.deepEqual(buildRssHubFeedUrl(instance, 'aaa', alpha.routes[0], { id: '1', page: '2' }),
    { url: null, missing: ['sort'] })
  assert.deepEqual(buildRssHubFeedUrl(instance, 'aaa', alpha.routes[0], { id: '1', sort: 'new', page: '2' }),
    { url: 'https://rsshub.example/sub/aaa/a/1/new/2', missing: [] })
  assert.deepEqual(buildRssHubFeedUrl(instance, 'aaa', alpha.routes[1], { path: 'x/y z' }),
    { url: 'https://rsshub.example/sub/aaa/b/x/y%20z', missing: [] })
})

test('reads namespace lists with malformed entries', () => {
  assert.deepEqual(parseRssHubNamespaces(null), [])
  assert.deepEqual(parseRssHubNamespaces([]), [])
  assert.deepEqual(parseRssHubNamespaces({ broken: null, empty: { routes: 'none' } }), [])
  const [service] = parseRssHubNamespaces({
    example: {
      name: 42,
      url: {},
      routes: {
        '/:id': {
          name: 9,
          example: 5,
          // Numeric defaults and option values are written by route authors
          // and read as strings; other types are malformed and dropped.
          parameters: { id: { description: 42, default: {}, options: [{ value: 'a', label: 'A' }, { value: {}, label: 'B' }, null] } },
          features: { requireConfig: [null] }
        },
        '/gone': null
      }
    }
  })
  assert.equal(service.name, 'example')
  assert.equal(service.url, '')
  assert.deepEqual(service.routes, [{
    path: '/:id',
    name: '/:id',
    parameters: [{ name: 'id', description: '', options: [{ value: 'a', label: 'A' }], default: '', optional: false, allowsSlashes: false, example: '' }],
    requiresConfig: true
  }])
})

test('a namespace list past the platform size cap is refused', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response('{}', {
    headers: { 'content-length': String(16 * 1024 * 1024 + 1) }
  })
  try {
    await assert.rejects(fetchRssHubServices('https://oversized.example'), /too large/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('service labels are counted in one pass, not searched per service', () => {
  // An instance can list tens of thousands of services within the size cap;
  // indexOf/lastIndexOf per label made labelling them quadratic and froze
  // the dialog before it could be searched.
  const prompt = readFileSync(
    new URL('../../src/renderer/components/Settings/Subscriptions/RssHubFeedPrompt.vue', import.meta.url),
    'utf8'
  )
  assert.doesNotMatch(prompt, /labels\.(?:indexOf|lastIndexOf)\(/)
  assert.match(prompt, /counts\.set\(label, \(counts\.get\(label\) \?\? 0\) \+ 1\)/)
  // Ranking runs on every keystroke over the same list, so it buckets the
  // four ranks in one pass instead of sorting every service.
  assert.doesNotMatch(prompt, /\.sort\(/)
  assert.match(prompt, /buckets\[rank\]\.push\(item\)/)
})
