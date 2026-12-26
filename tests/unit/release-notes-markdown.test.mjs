import assert from 'node:assert/strict'
import test from 'node:test'

import { resolvePictureColorScheme } from '../../src/renderer/helpers/releaseNotesMarkdown.js'

test('shows the picture source for the app color scheme', () => {
  const html = '<p>before</p><picture><source media="(prefers-color-scheme: dark)" srcset="/dark.png 1x">' +
    '<source media="(prefers-color-scheme: light)" srcset="/light.png 1x">' +
    '<img alt="a > b" src="/light.png"></picture><p>after</p>'
  assert.equal(resolvePictureColorScheme(html, 'dark'), '<p>before</p><img alt="a > b" src="/dark.png"><p>after</p>')
  assert.equal(resolvePictureColorScheme(html, 'light'), '<p>before</p><img alt="a > b" src="/light.png"><p>after</p>')
})

test('reads pictures without rescanning unclosed markup', () => {
  // Repeated unclosed picture starts, pictures with no closing tag, and a
  // picture full of unclosed img starts are each read once, not once per
  // start
  assert.equal(resolvePictureColorScheme('<picture '.repeat(50_000), 'dark'), '<picture '.repeat(50_000))
  assert.equal(resolvePictureColorScheme('<picture>x'.repeat(50_000), 'dark'), '<picture>x'.repeat(50_000))
  assert.equal(resolvePictureColorScheme(`<picture>${'<img '.repeat(50_000)}</picture>`, 'dark'), '')
  // An img whose quoted value never closes does not hide a later img
  assert.equal(
    resolvePictureColorScheme('<picture><img alt="x <img src="/ok.png"></picture>', 'dark'),
    '<img src="/ok.png">'
  )
})
