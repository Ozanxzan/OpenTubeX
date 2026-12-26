import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const code = readFileSync(new URL('../../src/renderer/helpers/fileSize.js', import.meta.url), 'utf8')
const utils = readFileSync(new URL('../../src/renderer/helpers/utils.js', import.meta.url), 'utf8')
const formatNumber = utils.slice(
  utils.indexOf('/** @type {Map<string, Intl.NumberFormat>} */'),
  utils.indexOf('/**\n * Formats a view count')
).replace('export function', 'function')
const locale = { value: 'en-US' }
const formatBytes = vm.runInNewContext(
  `${formatNumber}\n${code.replace(/^import.*$/m, '').replace('export function', 'function')}\nformatBytes`,
  { Intl, i18n: { global: { locale } } }
)

test('formatBytes promotes a value that rounds up to the next unit', () => {
  // Just under a unit boundary the rounded display must not read as
  // 1,024 of the smaller unit: a download a few bytes short of 1 MiB
  // showed as "1,024 KiB".
  assert.equal(formatBytes(1023), '1,023 B')
  assert.equal(formatBytes(1023.6), '1 KiB')
  assert.equal(formatBytes(1048063), '1,023 KiB')
  assert.equal(formatBytes(1048064), '1 MiB')
  assert.equal(formatBytes(1048575), '1 MiB')
  assert.equal(formatBytes(1073741823), '1 GiB')
  // Values that do not cross keep their unit and precision.
  assert.equal(formatBytes(0), '0 B')
  assert.equal(formatBytes(512), '512 B')
  assert.equal(formatBytes(1536), '1.5 KiB')
  assert.equal(formatBytes(10235), '10 KiB')
  assert.equal(formatBytes(NaN), '0 B')
  assert.equal(formatBytes(Infinity), '0 B')
  assert.equal(formatBytes(-5), '0 B')
})

test('formatBytes covers byte counts past TiB and follows the locale', () => {
  assert.equal(formatBytes(1024 ** 4), '1 TiB')
  assert.equal(formatBytes(1024 ** 5), '1 PiB')
  assert.equal(formatBytes(1024 ** 6), '1 EiB')
  assert.equal(formatBytes(Number.MAX_SAFE_INTEGER), '8 PiB')

  locale.value = 'de-DE'
  assert.equal(formatBytes(1536), '1,5 KiB')
  assert.equal(formatBytes(1048575), '1 MiB')
})
