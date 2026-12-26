import assert from 'node:assert/strict'
import test from 'node:test'

import { buildProxyUrl, isConfiguredProxyChallenge, isNonPublicNetworkAddress, isOpenTubeXUrl } from '../../src/main/utils.js'

test('identifies network addresses which are unsafe for untrusted fetches', () => {
  for (const address of [
    '127.0.0.1',
    '10.0.0.1',
    '100.64.0.1',
    '169.254.169.254',
    '192.168.1.1',
    '::1',
    '[::ffff:127.0.0.1]',
    'fc00::1',
    'fe80::1',
    'not-an-address'
  ]) {
    assert.equal(isNonPublicNetworkAddress(address), true, address)
  }

  for (const address of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) {
    assert.equal(isNonPublicNetworkAddress(address), false, address)
  }
})

test('wraps IPv6 hosts in brackets', () => {
  assert.equal(buildProxyUrl({
    protocol: 'socks5',
    hostname: '::1',
    port: '9050'
  }), 'socks5://[::1]:9050')

  assert.equal(buildProxyUrl({
    protocol: 'http',
    hostname: '2001:db8::1',
    port: '8080',
    username: 'user',
    password: 'pass'
  }), 'http://user:pass@[2001:db8::1]:8080')

  // already bracketed hosts are left alone
  assert.equal(buildProxyUrl({
    protocol: 'socks5',
    hostname: '[::1]',
    port: '9050'
  }), 'socks5://[::1]:9050')
})

test('includes escaped proxy credentials', () => {
  assert.equal(buildProxyUrl({
    protocol: 'socks5',
    hostname: '127.0.0.1',
    port: '9050',
    username: 'user',
    password: 'p@ss:word'
  }), 'socks5://user:p%40ss%3Aword@127.0.0.1:9050')

  assert.equal(buildProxyUrl({
    protocol: 'socks5',
    hostname: '127.0.0.1',
    port: '9050',
    username: 'user'
  }), 'socks5://user:@127.0.0.1:9050')

  // a password without a username can't be represented, so it is ignored
  assert.equal(buildProxyUrl({
    protocol: 'socks5',
    hostname: '127.0.0.1',
    port: '9050',
    password: 'secret'
  }), 'socks5://127.0.0.1:9050')
})

// settings are only written to the database once they get changed,
// so unchanged proxy settings are missing entirely
test('falls back to the default proxy settings', () => {
  assert.equal(buildProxyUrl({}), 'socks5://127.0.0.1:9050')
  assert.equal(buildProxyUrl({ hostname: 'proxy.example.com' }), 'socks5://proxy.example.com:9050')
  assert.equal(buildProxyUrl({ protocol: 'http', port: '8080' }), 'http://127.0.0.1:8080')
  assert.equal(buildProxyUrl({ protocol: '', hostname: '', port: '' }), 'socks5://127.0.0.1:9050')
  assert.equal(buildProxyUrl({ username: 'user', password: 'pass' }), 'socks5://user:pass@127.0.0.1:9050')
  // A broken saved protocol shows as the default in its picker, so it
  // acts as the default here too instead of reaching the proxy as itself
  assert.equal(buildProxyUrl({ protocol: 'bogus' }), 'socks5://127.0.0.1:9050')
  assert.equal(buildProxyUrl({ protocol: 123 }), 'socks5://127.0.0.1:9050')
  assert.equal(buildProxyUrl({ protocol: 'SOCKS4' }), 'socks4://127.0.0.1:9050')
  assert.equal(buildProxyUrl({ protocol: ' https ' }), 'https://127.0.0.1:9050')
})

test('a broken saved proxy host or port acts as the default, never as another host', () => {
  // A host or port that is not text used to crash the builder outright
  assert.equal(buildProxyUrl({ hostname: 123, port: '9050' }), 'socks5://127.0.0.1:9050')
  assert.equal(buildProxyUrl({ hostname: {}, port: {} }), 'socks5://127.0.0.1:9050')
  assert.equal(buildProxyUrl({ hostname: null, port: null }), 'socks5://127.0.0.1:9050')

  // URL structure smuggled in either field made the part after the `@`
  // the proxy host, or broke the URL entirely
  assert.equal(buildProxyUrl({ hostname: '127.0.0.1@evil.example', port: '9050' }), 'socks5://127.0.0.1:9050')
  assert.equal(buildProxyUrl({ hostname: '127.0.0.1', port: '9050@evil.example' }), 'socks5://127.0.0.1:9050')
  assert.equal(buildProxyUrl({ hostname: 'proxy.example/path', port: '8080' }), 'socks5://127.0.0.1:8080')
  assert.equal(buildProxyUrl({ hostname: 'proxy.example:8080', port: '9050' }), 'socks5://127.0.0.1:9050')
  assert.equal(buildProxyUrl({ hostname: '127.0.0.1', port: '99999' }), 'socks5://127.0.0.1:9050')
  assert.equal(buildProxyUrl({ hostname: '127.0.0.1', port: '0' }), 'socks5://127.0.0.1:9050')
  assert.equal(buildProxyUrl({ hostname: '127.0.0.1', port: '-1' }), 'socks5://127.0.0.1:9050')

  // Hosts and ports that name a proxy keep working, in canonical form
  assert.equal(buildProxyUrl({ hostname: ' Proxy.Example ', port: ' 08080 ' }), 'socks5://proxy.example:8080')
  assert.equal(buildProxyUrl({ hostname: 'proxy_example.local', port: 8080 }), 'socks5://proxy_example.local:8080')
  assert.equal(buildProxyUrl({ hostname: 'localhost', port: '65535' }), 'socks5://localhost:65535')
  assert.equal(buildProxyUrl({ hostname: '[2001:0db8:0000:0000:0000:0000:0000:0001]', port: '8080' }), 'socks5://[2001:db8::1]:8080')

  // Punctuation a URL keeps in a host name is proxy-rule structure to
  // Chromium (`;` separates rules, `=` maps schemes) and an IDN error to
  // Android, and empty or over-long labels name no host at all
  for (const hostname of ['a;b.example', 'a=b.example', 'a,b.example', '*.example',
    'a..b', '.proxy.example', 'proxy.example..', '.', `${'a'.repeat(64)}.example`]) {
    assert.equal(buildProxyUrl({ hostname, port: '9050' }), 'socks5://127.0.0.1:9050', hostname)
  }

  // A trailing dot, an IDN name and a one-label LAN name keep working
  assert.equal(buildProxyUrl({ hostname: 'proxy.example.', port: '9050' }), 'socks5://proxy.example.:9050')
  assert.equal(buildProxyUrl({ hostname: 'münchen.de', port: '9050' }), 'socks5://xn--mnchen-3ya.de:9050')
  assert.equal(buildProxyUrl({ hostname: 'router', port: '9050' }), 'socks5://router:9050')
  assert.equal(buildProxyUrl({ hostname: '0x7f000001', port: '9050' }), 'socks5://127.0.0.1:9050')

  // Credentials that are not text are not sent as their string form
  assert.equal(buildProxyUrl({ username: {}, password: {} }), 'socks5://127.0.0.1:9050')
})

test('recognizes the configured development server origin', () => {
  const previousNodeEnv = process.env.NODE_ENV
  const previousPort = process.env.OPENTUBEX_DEV_SERVER_PORT

  try {
    process.env.NODE_ENV = 'development'
    process.env.OPENTUBEX_DEV_SERVER_PORT = '12345'

    assert.equal(isOpenTubeXUrl('http://localhost:12345/'), true)
    assert.equal(isOpenTubeXUrl('http://localhost:12345/index.html'), true)
    assert.equal(isOpenTubeXUrl('http://localhost:9080/'), false)
    assert.equal(isOpenTubeXUrl('http://127.0.0.1:12345/'), false)
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previousNodeEnv

    if (previousPort === undefined) delete process.env.OPENTUBEX_DEV_SERVER_PORT
    else process.env.OPENTUBEX_DEV_SERVER_PORT = previousPort
  }
})

test('only the enabled custom proxy receives the saved proxy credentials', () => {
  const settings = { useProxy: true, hostname: 'Proxy.Example', port: '3128' }
  assert.equal(isConfiguredProxyChallenge({ isProxy: true, host: 'proxy.example', port: 3128 }, settings), true)
  assert.equal(isConfiguredProxyChallenge({ isProxy: true, host: '::1', port: 9050 }, { useProxy: true, hostname: '[::1]', port: '' }), true)
  assert.equal(isConfiguredProxyChallenge({ isProxy: true, host: 'proxy.example', port: 3128 }, { ...settings, useProxy: false }), false)
  assert.equal(isConfiguredProxyChallenge({ isProxy: true, host: 'system-proxy.example', port: 3128 }, settings), false)
  assert.equal(isConfiguredProxyChallenge({ isProxy: true, host: 'proxy.example', port: 8080 }, settings), false)
  assert.equal(isConfiguredProxyChallenge({ isProxy: false, host: 'proxy.example', port: 3128 }, settings), false)
  // A saved host or port naming another host in its text authorizes only
  // the default proxy that actually runs, never that other host
  const broken = { useProxy: true, hostname: '127.0.0.1@evil.example', port: '9050@evil.example' }
  assert.equal(isConfiguredProxyChallenge({ isProxy: true, host: 'evil.example', port: 9050 }, broken), false)
  assert.equal(isConfiguredProxyChallenge({ isProxy: true, host: '127.0.0.1', port: 9050 }, broken), true)
  assert.equal(isConfiguredProxyChallenge(
    { isProxy: true, host: '127.0.0.1', port: 9050 },
    { useProxy: true, hostname: 123, port: {} }
  ), true)
})
