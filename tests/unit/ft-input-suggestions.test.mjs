import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { ref } from 'vue'

const source = readFileSync(new URL('../../src/renderer/components/FtInput/FtInput.vue', import.meta.url), 'utf8')
const code = source.slice(source.indexOf('async function updateVisibleDataList'), source.indexOf('\ndefineExpose'))

test('filtering suggestions reads each entry once per keystroke', async () => {
  // The RSSHub service picker hands FtInput tens of thousands of labels, so
  // this filter runs over all of them on every keystroke. Building an index
  // array for every entry, filtering it, and then mapping the survivors back
  // to their entries reads the matching entries a second time and allocates
  // an array the size of the whole list even when nothing matches.
  const entries = ['Alpha Service', 'beta thing', 'Gamma', 'delta service']
  let entryReads = 0
  const dataList = new Proxy(entries, {
    get(target, property, receiver) {
      if (typeof property === 'string' && /^\d+$/.test(property)) entryReads++
      return Reflect.get(target, property, receiver)
    }
  })
  let displayTextReads = 0
  const dataListProperties = entries.map((_, index) => ({
    get displayText() {
      displayTextReads++
      return index === 2 ? 'A Service Title' : 'unrelated'
    }
  }))
  const visibleDataList = ref([])
  const visibleDataListIndexes = ref([])
  const api = vm.runInNewContext(`${code}\n;({ updateVisibleDataList })`, {
    props: { dataList, dataListProperties },
    inputData: ref('SERVICE'),
    optionsList: ref(null),
    visibleDataList,
    visibleDataListIndexes,
    searchState: { selectedOption: -1, keyboardSelectedOptionIndex: -1 },
    resetSelectedOption() {},
    renderedRowCount: ref(40),
    ROW_BATCH_SIZE: 40,
    inputRef: ref(null),
    removalMade: ref(false),
    television: ref(false),
    restoreOverlayScrollTop() {},
    clampOverlayScrollTop() {},
    focusWithRemote() {},
    nextTick: async () => {},
  })

  await api.updateVisibleDataList()

  // Value matches keep their order, and a row can still match by the text it
  // shows instead of its value.
  assert.deepEqual([...visibleDataList.value], ['Alpha Service', 'Gamma', 'delta service'])
  assert.deepEqual([...visibleDataListIndexes.value], [0, 2, 3])
  assert.equal(entryReads, entries.length)
  // The shown text is only read for rows whose value did not already match,
  // as reading it can compute a label.
  assert.equal(displayTextReads, 2)
})

test('rows without shown text and an empty filter keep their indexes', async () => {
  const visibleDataList = ref([])
  const visibleDataListIndexes = ref([])
  const inputData = ref('alpha')
  const api = vm.runInNewContext(`${code}\n;({ updateVisibleDataList })`, {
    // A shorter properties list, entries without shown text, and an empty
    // entry must not break the filter or shift the surviving indexes.
    props: {
      dataList: ['', 'Alpha', 'beta', 'ALPHA two'],
      dataListProperties: [undefined, {}, { displayText: undefined }],
    },
    inputData,
    optionsList: ref(null),
    visibleDataList,
    visibleDataListIndexes,
    searchState: { selectedOption: -1, keyboardSelectedOptionIndex: -1 },
    resetSelectedOption() {},
    renderedRowCount: ref(40),
    ROW_BATCH_SIZE: 40,
    inputRef: ref(null),
    removalMade: ref(false),
    television: ref(false),
    restoreOverlayScrollTop() {},
    clampOverlayScrollTop() {},
    focusWithRemote() {},
    nextTick: async () => {},
  })

  await api.updateVisibleDataList()
  assert.deepEqual([...visibleDataList.value], ['Alpha', 'ALPHA two'])
  assert.deepEqual([...visibleDataListIndexes.value], [1, 3])

  inputData.value = '   '
  await api.updateVisibleDataList()
  assert.deepEqual([...visibleDataList.value], ['', 'Alpha', 'beta', 'ALPHA two'])
  assert.deepEqual([...visibleDataListIndexes.value], [0, 1, 2, 3])
})
