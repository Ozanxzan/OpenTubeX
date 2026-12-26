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

test('a manifest stating mimeType and codecs only on Representations does not fail playback', async () => {
  const { manifestPreprocessorTXml } = await loadModule('src/renderer/helpers/player/utils.js', {
    i18n: { global: { locale: { value: 'en-US' } } },
  })
  const representation = attributes => ({ tagName: 'Representation', attributes, children: [] })
  // `contentType`, `mimeType` and `codecs` are optional on an AdaptationSet;
  // the audio set also has no codecs anywhere and a text set has no mimeType.
  const video = {
    tagName: 'AdaptationSet',
    attributes: {},
    children: [representation({ mimeType: 'video/mp4', codecs: 'avc1.640028', bandwidth: '1000000' })]
  }
  const audio = {
    tagName: 'AdaptationSet',
    attributes: {},
    children: [
      representation({ mimeType: 'audio/mp4', bandwidth: '64000' }),
      representation({ mimeType: 'audio/mp4', bandwidth: '128000' })
    ]
  }
  const text = {
    tagName: 'AdaptationSet',
    attributes: { contentType: 'text' },
    children: [representation({ bandwidth: '100' })]
  }
  const period = { tagName: 'Period', attributes: {}, children: [video, text, audio] }

  manifestPreprocessorTXml({ tagName: 'MPD', attributes: {}, children: [period] })

  // Audio still sorts ahead of video by codec and its Representations by
  // bitrate, and the text set stays last, instead of throwing.
  assert.deepEqual(period.children, [audio, video, text])
  assert.deepEqual(audio.children.map(child => child.attributes.bandwidth), ['128000', '64000'])
})

test('missing codecs sort last for their type and later Representations state the type', async () => {
  const { manifestPreprocessorTXml } = await loadModule('src/renderer/helpers/player/utils.js', {
    i18n: { global: { locale: { value: 'en-US' } } },
  })
  const representation = attributes => ({ tagName: 'Representation', attributes, children: [] })
  // No codecs anywhere: must not jump ahead of known audio/video codecs.
  const videoNoCodecs = {
    tagName: 'AdaptationSet',
    attributes: { mimeType: 'video/mp4' },
    children: [representation({ bandwidth: '1000000' })]
  }
  // The first Representation states neither mimeType nor codecs; the second does.
  const audio = {
    tagName: 'AdaptationSet',
    attributes: {},
    children: [
      representation({ bandwidth: '64000' }),
      representation({ mimeType: 'audio/webm', codecs: 'opus', bandwidth: '128000' })
    ]
  }
  const video = {
    tagName: 'AdaptationSet',
    attributes: {},
    children: [
      representation({ bandwidth: '500000' }),
      representation({ mimeType: 'video/mp4', codecs: 'avc1.640028', bandwidth: '1000000' })
    ]
  }
  const period = { tagName: 'Period', attributes: {}, children: [videoNoCodecs, video, audio] }

  manifestPreprocessorTXml({ tagName: 'MPD', attributes: {}, children: [period] })

  assert.deepEqual(period.children, [audio, video, videoNoCodecs])
  assert.deepEqual(audio.children.map(child => child.attributes.bandwidth), ['128000', '64000'])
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
