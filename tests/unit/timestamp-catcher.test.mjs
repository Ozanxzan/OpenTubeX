import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import { computed } from 'vue'
import { babelParse, parse } from 'vue/compiler-sfc'
import { threadCpuMilliseconds } from '../helpers/cpu-time.mjs'
import { findTextMatches } from '../../src/renderer/helpers/textSearch.js'

const source = await readFile(new URL('../../src/renderer/components/FtTimestampCatcher.vue', import.meta.url), 'utf8')
const script = parse(source).descriptor.scriptSetup.content
const setup = babelParse(script, { sourceType: 'module' }).program.body
  .filter(statement => statement.type !== 'ImportDeclaration')
  .map(statement => script.slice(statement.start, statement.end)).join('\n')

function displayText(inputHtml) {
  const context = vm.createContext({
    defineProps: () => ({ inputHtml, linkTabIndex: '0', highlight: '' }),
    defineEmits: () => () => {},
    useRouter: () => ({
      currentRoute: { value: { params: { id: 'video' }, path: '/watch/video', query: {} } },
      resolve: ({ path, query }) => ({ href: `#${path}?timestamp=${query.timestamp}` }),
    }),
    computed,
    findTextMatches,
  })
  vm.runInContext(setup, context)
  return vm.runInContext('displayText.value', context)
}

const link = (time, text) => `<a tabindex="0" href="#/watch/video?timestamp=${time}" data-time="${time}">${text}</a>`

test('links minute and hour timestamps', () => {
  assert.equal(
    displayText('Intro 0:05, part 12:34 and 1:02:03 until 10:00:00:00'),
    `Intro ${link(5, '0:05')}, part ${link(754, '12:34')} and ${link(3723, '1:02:03')} until ${link(36000, '10:00:00')}:00`
  )
})

test('scans long digit runs from remote text in linear time', () => {
  const digits = '1'.repeat(100_000)
  const started = threadCpuMilliseconds()
  assert.equal(displayText(`${digits} ${digits}:`), `${digits} ${digits}:`)
  const elapsed = threadCpuMilliseconds() - started
  assert.ok(elapsed < 1000, `scanning took ${Math.round(elapsed)} ms of CPU time`)
})

test('leaves times in tag attributes unchanged', () => {
  const linked = '<a href="http://192.168.0.1:8080/?t=12:34">website</a>'
  assert.equal(displayText(`${linked} from 0:05`), `${linked} from ${link(5, '0:05')}`)
})

test('leaves ratios, scores and impossible seconds as plain text', () => {
  assert.equal(
    displayText('Shot in 16:9, won 2:1, at 12:99 and 1:90:00, from 90:00'),
    `Shot in 16:9, won 2:1, at 12:99 and 1:90:00, from ${link(5400, '90:00')}`
  )
})

test('leaves times in plain link labels unchanged', () => {
  const linked = '<a href="https://example.com/watch/12:34">12:34</a>'
  assert.equal(displayText(`${linked} from 0:05`), `${linked} from ${link(5, '0:05')}`)
})

test('leaves times in link labels with nested tags unchanged', () => {
  const linked = '<a href="https://example.com/"><b>12:34</b> intro <span>1:02:03</span></a>'
  assert.equal(displayText(`${linked} from 0:05`), `${linked} from ${link(5, '0:05')}`)
})

test('leaves times in the label of links that show one instead of their URL', () => {
  const linked = '<a tabindex="0" href="https://www.youtube.com/watch?v=AAAAAAAAAAA" data-link-icon="youtube"><img src="data:image/svg+xml;charset=utf-8,%3Csvg%3E" alt="" width="18" height="18">A 10:00 timer</a>'
  assert.equal(displayText(`${linked} from 0:05`), `${linked} from ${link(5, '0:05')}`)
})
