import assert from 'node:assert/strict'
import test from 'node:test'
import { setUpComponent } from '../helpers/mount-component.mjs'

async function setUpPinSort(pinnedIds) {
  const { sortReplyNodesByPersonalPins, personalPinnedCommentIds } = await setUpComponent(
    'src/renderer/components/CommentSection/CommentSection.vue',
    { stand: { store: { getters: { getActiveProfile: {} } }, loadCommentPins: async () => ({ commentIds: new Set(), commentSnapshots: [] }) } }
  )
  let checks = 0
  class CountingSet extends Set {
    has(value) {
      checks++
      return super.has(value)
    }
  }
  personalPinnedCommentIds.value = new CountingSet(pinnedIds)
  return { sortReplyNodesByPersonalPins, checks: () => checks }
}

const node = (id, children = []) => ({ reply: { id }, children })

test('sorting replies by personal pins checks each reply once, even with a pin at the end of a long chain', async () => {
  const depth = 1000
  const { sortReplyNodesByPersonalPins, checks } = await setUpPinSort([`r${depth - 1}`])
  let chain = node(`r${depth - 1}`)
  for (let index = depth - 2; index >= 0; index--) chain = node(`r${index}`, [chain])

  const sorted = sortReplyNodesByPersonalPins([chain])

  assert.equal(sorted[0].reply.id, 'r0')
  assert.ok(checks() <= depth, `expected at most ${depth} pin checks, got ${checks()}`)
})

test('sorting replies by personal pins keeps pin-free lists and nodes identical', async () => {
  const { sortReplyNodesByPersonalPins, checks } = await setUpPinSort([])
  const nodes = [node('a', [node('a1')]), node('b')]

  assert.equal(sortReplyNodesByPersonalPins(nodes), nodes)
  assert.equal(checks(), 0)
})

test('sorting replies by personal pins moves pinned subtrees first, stably', async () => {
  const { sortReplyNodesByPersonalPins } = await setUpPinSort(['b1', 'd'])
  const a = node('a', [node('a1')])
  const b = node('b', [node('b1'), node('b2')])
  const c = node('c')
  const d = node('d')

  const sorted = sortReplyNodesByPersonalPins([a, b, c, d])

  assert.deepEqual(sorted.map(({ reply }) => reply.id), ['b', 'd', 'a', 'c'])
  // Subtrees without a pin keep their node, so they skip rendering.
  assert.equal(sorted[2], a)
  assert.equal(sorted[3], c)
  assert.deepEqual(sorted[0].children.map(({ reply }) => reply.id), ['b1', 'b2'])
})
