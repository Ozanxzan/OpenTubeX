import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

function typeaheadHarness(selectNames) {
  const source = read('src/renderer/components/FtSelect/FtSelect.vue')
  const code = source.slice(source.indexOf('function handleTypeahead'), source.indexOf('\n/**\n * Moves the selection'))
  const activeIndex = { value: 0 }
  const api = vm.runInNewContext(`let typeahead = ''\nlet typeaheadTimer = null\n${code}\n;({ handleTypeahead })`, {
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
