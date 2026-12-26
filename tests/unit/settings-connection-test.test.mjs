import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

import { boundEntryTextValue } from '../../src/renderer/helpers/api/invidious-feed-parsers.js'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

function deferred() {
  let resolve
  const promise = new Promise(_resolve => { resolve = _resolve })
  return { promise, resolve }
}

function loadYatteeTest(checkYatteeServer) {
  const source = read('src/renderer/components/Settings/Advanced/AlternativeProvidersSettings.vue')
  const code = source.slice(
    source.indexOf('async function testYatteeConnection'),
    source.indexOf('\n/**', source.indexOf('async function testYatteeConnection'))
  )
  const refs = {
    yatteeConnectionTesting: { value: false },
    yatteeConnectionStatus: { value: '' },
    yatteeServerUrl: { value: 'https://a.example' },
    yatteeUsername: { value: 'user' },
    yatteePassword: { value: 'secret' },
  }
  const api = vm.runInNewContext(`${code}\n;({ testYatteeConnection })`, {
    ...refs,
    t: (key, params) => params ? `${key}:${params.version}` : key,
    normalizeServerUrl: value => value.trim().replace(/\/$/, ''),
    createYatteeAuthorization: (username, password) => `${username}:${password}`,
    checkYatteeServer,
    getYatteeConnectionErrorMessage: () => 'error',
    IS_CAPACITOR: false,
    IS_IOS: false,
    capacitorHttpFetch: async () => {},
    fetch: async () => {},
  })
  return { ...api, refs }
}

test('a Yattee connection result is dropped when the server changes during the test', async () => {
  const pending = deferred()
  const { testYatteeConnection, refs } = loadYatteeTest(() => pending.promise)

  const testing = testYatteeConnection()
  // Typing a different server clears the status, as the input handler does.
  refs.yatteeServerUrl.value = 'https://b.example'
  refs.yatteeConnectionStatus.value = ''
  pending.resolve({ ok: true, version: '1.0.9' })
  await testing

  assert.equal(refs.yatteeConnectionStatus.value, '')
  assert.equal(refs.yatteeConnectionTesting.value, false)
})

test('a Yattee connection result still shows when nothing changed', async () => {
  const { testYatteeConnection, refs } = loadYatteeTest(async () => ({ ok: true, version: '1.0.9' }))

  await testYatteeConnection()

  assert.match(refs.yatteeConnectionStatus.value, /Connected:1\.0\.9/)
})

function loadProxyTest(fetchFunction, overrides = {}) {
  const source = read('src/renderer/components/Settings/Advanced/ProxySettings.vue')
  const code = source.slice(
    source.indexOf('async function testProxy'),
    source.indexOf('\n</script>', source.indexOf('async function testProxy'))
  )
  const refs = {
    isLoading: { value: false },
    dataAvailable: { value: false },
    proxyIp: { value: '' },
    proxyCountry: { value: '' },
    proxyRegion: { value: '' },
    proxyCity: { value: '' },
    useProxy: { value: true },
    proxyProtocol: { value: 'socks5' },
    proxyHostname: { value: '127.0.0.1' },
    proxyPort: { value: '9050' },
    proxyUsername: { value: '' },
    proxyPassword: { value: '' },
    proxyTestUrl: { value: 'https://ipwho.is/' },
    ...overrides,
  }
  const toasts = []
  const api = vm.runInNewContext(`${code}\n;({ testProxy })`, {
    ...refs,
    proxyTestGeneration: 0,
    debouncedEnableProxy: { cancel() {} },
    enableProxy: async () => {},
    IS_CAPACITOR: false,
    fetch: fetchFunction,
    capacitorHttpFetch: fetchFunction,
    readLimitedText: async response => response.text(),
    MAX_PLATFORM_RESPONSE_BYTES: 16 * 1024 * 1024,
    boundEntryTextValue,
    showToast: toast => toasts.push(toast),
    t: key => key,
    disableProxy() { refs.dataAvailable.value = false },
    console,
  })
  return { ...api, refs, toasts }
}

const proxyResponse = body => new Response(JSON.stringify(body), { status: 200 })

test('a proxy test result is dropped when the proxy changes during the test', async () => {
  const pending = deferred()
  const { testProxy, refs } = loadProxyTest(() => pending.promise)

  const testing = testProxy()
  refs.proxyHostname.value = '192.0.2.1'
  pending.resolve(proxyResponse({ ip: '203.0.113.1', country: 'A', region: 'B', city: 'C' }))
  await testing

  assert.equal(refs.dataAvailable.value, false)
  assert.equal(refs.proxyIp.value, '')
  assert.equal(refs.isLoading.value, false)
})

test('an older proxy test does not overwrite a newer one', async () => {
  // The older test is superseded before it sends its request, so only the
  // newer one fetches
  const answer = deferred()
  let requests = 0
  const { testProxy, refs } = loadProxyTest(() => {
    requests++
    return answer.promise
  })

  const older = testProxy()
  const newer = testProxy()
  answer.resolve(proxyResponse({ ip: '203.0.113.2', country: 'New', region: '', city: '' }))
  await newer
  await older
  assert.equal(requests, 1)

  assert.equal(refs.proxyIp.value, '203.0.113.2')
  assert.equal(refs.proxyCountry.value, 'New')
  assert.equal(refs.isLoading.value, false)
})

test('proxy test fields from the answer are bounded text', async () => {
  const { testProxy, refs } = loadProxyTest(async () => proxyResponse({
    ip: '1'.repeat(100000),
    country: { name: 'Nowhere' },
    region: 42,
    city: 'Town'
  }))

  await testProxy()

  assert.equal(refs.dataAvailable.value, true)
  assert.equal(refs.proxyIp.value.length, 200)
  assert.equal(refs.proxyCountry.value, '')
  assert.equal(refs.proxyRegion.value, '')
  assert.equal(refs.proxyCity.value, 'Town')
})

test('a proxy test sends no request when the proxy is off', async () => {
  let requests = 0
  const { testProxy, refs } = loadProxyTest(async () => {
    requests++
    return proxyResponse({ ip: '203.0.113.1' })
  }, { useProxy: { value: false } })

  await testProxy()

  assert.equal(requests, 0)
  assert.equal(refs.dataAvailable.value, false)
  assert.equal(refs.isLoading.value, false)
})
