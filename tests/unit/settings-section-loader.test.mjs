import assert from 'node:assert/strict'
import test from 'node:test'

import { createSettingsSectionLoader } from '../../src/renderer/helpers/settingsSectionLoader.js'

test('settings sections share one load and retry after a failure', async () => {
  const component = { name: 'GeneralSection' }
  const loaded = []
  let attempts = 0
  let release
  const loader = createSettingsSectionLoader({
    general: () => {
      attempts++
      if (attempts === 1) return Promise.reject(new Error('offline'))
      return new Promise(resolve => { release = () => resolve({ default: component }) })
    },
    privacy: () => Promise.resolve({ default: { name: 'PrivacySection' } })
  }, (sectionType, loadedComponent) => loaded.push([sectionType, loadedComponent]))

  await assert.rejects(loader.load('general'), /offline/)
  assert.equal(loader.get('general'), null)
  assert.equal(loader.request('general'), null)

  const first = loader.load('general')
  const second = loader.load('general')
  assert.equal(first, second)
  assert.equal(attempts, 2)
  release()
  assert.equal(await first, component)
  assert.equal(loader.get('general'), component)
  assert.deepEqual(loaded, [['general', component]])

  assert.equal(await loader.load('general'), component)
  assert.equal(attempts, 2)
  assert.equal((await loader.load('privacy')).name, 'PrivacySection')
})

test('settings section load retries when publishing it fails', async () => {
  const component = { name: 'GeneralSection' }
  let attempts = 0
  let publications = 0
  const loader = createSettingsSectionLoader({
    general: () => {
      attempts++
      return Promise.resolve({ default: component })
    }
  }, () => {
    publications++
    if (publications === 1) throw new Error('publish failed')
  })

  await assert.rejects(loader.load('general'), /publish failed/)
  assert.equal(loader.get('general'), null)
  assert.equal(loader.request('general'), null)
  assert.equal(await loader.load('general'), component)
  assert.equal(attempts, 2)
  assert.equal(publications, 2)
})
