import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

import { normalizeSearchText } from '../../src/renderer/helpers/textSearch.js'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

function typeaheadHarness(selectNames, locale = 'en-US') {
  const source = read('src/renderer/components/FtSelect/FtSelect.vue')
  const code = source.slice(source.indexOf('function handleTypeahead'), source.indexOf('\n/**\n * Moves the selection'))
  const activeIndex = { value: 0 }
  const api = vm.runInNewContext(`let typeahead = ''\nlet typeaheadTimer = null\n${code}\n;({ handleTypeahead })`, {
    locale: { value: locale },
    props: { selectNames, multiple: false },
    dropdownShown: { value: true },
    activeIndex,
    scrollActiveOptionIntoView: () => {},
    selectOption: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
  })
  return {
    activeIndex,
    type(text) {
      for (const character of text) api.handleTypeahead(character)
    },
  }
}

test('select typeahead matches a word-final Greek sigma', () => {
  // Lowercasing each typed character on its own turns the final Σ into σ,
  // which never prefixes a name whose Σ lowercases whole to ς.
  const { activeIndex, type } = typeaheadHarness(['ΣΑΛΑ', 'ΣΑΣ ΚΑΛΑ', 'Beta'])
  type('ΣΑΣ')
  assert.equal(activeIndex.value, 1)
})

test('select typeahead sigma turns medial as typing continues', () => {
  const { activeIndex, type } = typeaheadHarness(['Alpha', 'ΣΑΣΑΛΑ'])
  type('ΣΑΣΑ')
  assert.equal(activeIndex.value, 1)
})

test('select typeahead still matches plain prefixes case-insensitively', () => {
  const { activeIndex, type } = typeaheadHarness(['Alpha', 'Beta'])
  type('BE')
  assert.equal(activeIndex.value, 1)
})

test('select typeahead and search case-fold with the resolved app locale', () => {
  // Turkish I lowercases to dotless ı, which default casing turns into i,
  // so a search for ı found nothing while the app language was Turkish
  // through the "system" setting. The stored setting can also hold an
  // imported value no formatter accepts, which threw RangeError instead.
  const { activeIndex, type } = typeaheadHarness(['İzmir', 'Işık'], 'tr')
  type('ı')
  assert.equal(activeIndex.value, 1)

  const source = read('src/renderer/components/FtSelect/FtSelect.vue')
  const code = source.slice(
    source.indexOf('const normalizedSelectNames'),
    source.indexOf('const dropdownSurface')
  )
  const { filteredOptions } = vm.runInNewContext(`${code}\n;({ filteredOptions })`, {
    computed: fn => ({ value: fn() }),
    locale: { value: 'tr' },
    normalizeSearchText,
    props: { selectNames: ['İzmir', 'Işık'] },
    search: { value: 'ı' },
    showSearch: { value: true },
  })
  assert.deepEqual([...filteredOptions.value].map(option => [option.name, option.index]), [['Işık', 1]])
})
