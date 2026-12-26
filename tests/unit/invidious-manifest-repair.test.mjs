import assert from 'node:assert/strict'
import test from 'node:test'

import { loadModule } from '../helpers/load-module.mjs'

test('labels audio tracks from proxied Invidious manifests with relative stream URLs', async () => {
  const { repairInvidiousManifest } = await loadModule('src/renderer/helpers/player/utils.js', {
    i18n: { global: { locale: { value: 'en-US' } } },
  })
  // Invidious proxies Invidious companion streams on its own origin
  const baseUrl = '/companion/videoplayback?id=abc&amp;itag=140&amp;xtags=acont%3Doriginal%3Alang%3Den'
  const adaptationSet = {
    tagName: 'AdaptationSet',
    attributes: { mimeType: 'audio/mp4', label: '128k' },
    children: [
      { tagName: 'Role', attributes: { value: 'main' }, children: [] },
      {
        tagName: 'Representation',
        attributes: {},
        children: [{ tagName: 'BaseURL', attributes: {}, children: [baseUrl] }]
      }
    ]
  }

  repairInvidiousManifest([{ tagName: 'Period', attributes: {}, children: [adaptationSet] }])

  assert.equal(adaptationSet.attributes.lang, 'en')
  assert.equal(adaptationSet.attributes.label, 'English original')
  assert.equal(adaptationSet.children.find(child => child.tagName === 'Role').attributes.value, 'main')
})

test('an invalid language or stream URL in an Invidious manifest does not fail playback', async () => {
  const { repairInvidiousManifest } = await loadModule('src/renderer/helpers/player/utils.js', {
    i18n: { global: { locale: { value: 'en-US' } } },
  })
  const adaptationSet = baseUrl => ({
    tagName: 'AdaptationSet',
    attributes: { mimeType: 'audio/mp4' },
    children: [{
      tagName: 'Representation',
      attributes: {},
      children: [{ tagName: 'BaseURL', attributes: {}, children: [baseUrl] }]
    }]
  })
  // `Intl.DisplayNames` throws for `en_US`, and calls `und` "root".
  const invalid = adaptationSet('https://inv.example/videoplayback?xtags=acont%3Doriginal%3Alang%3Den_US')
  const undetermined = adaptationSet('https://inv.example/videoplayback?xtags=acont%3Ddubbed%3Alang%3DUND')
  const malformed = adaptationSet('http://[::1')

  repairInvidiousManifest([{
    tagName: 'Period',
    attributes: {},
    children: [invalid, undetermined, malformed]
  }])

  assert.equal(invalid.attributes.label, 'en_US original')
  assert.equal(undetermined.attributes.label, 'UND')
  assert.equal(malformed.attributes.label, undefined)
})

test('a BaseURL holding an element instead of text does not fail the manifest', async () => {
  const { repairInvidiousManifest } = await loadModule('src/renderer/helpers/player/utils.js', {
    i18n: { global: { locale: { value: 'en-US' } } },
  })
  const adaptationSet = {
    tagName: 'AdaptationSet',
    attributes: { mimeType: 'audio/mp4', label: '128k' },
    children: [{
      tagName: 'Representation',
      attributes: {},
      children: [{
        tagName: 'BaseURL',
        attributes: {},
        children: [{ tagName: 'SegmentURL', attributes: {}, children: [] }, 'https://example.com/audio?xtags=acont%3Doriginal%3Alang%3Den']
      }]
    }]
  }

  repairInvidiousManifest([{ tagName: 'Period', attributes: {}, children: [adaptationSet] }])

  // The text beside the element still names the track.
  assert.equal(adaptationSet.attributes.label, 'English original')
  assert.equal(adaptationSet.attributes.lang, 'en')
})
