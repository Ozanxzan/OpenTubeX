import assert from 'node:assert/strict'
import test from 'node:test'
import { reactive, toRaw } from 'vue'

import { setUpComponent } from '../helpers/mount-component.mjs'

async function createParser () {
  let parses = 0
  class DOMParser {
    parseFromString (html) {
      parses++
      // The cache only needs to see that the parser ran; mark its output.
      return { body: { textContent: `parsed:${html}` } }
    }
  }
  const { getCommentPlainText, getCommentSearchText } = await setUpComponent('src/renderer/components/CommentSection/CommentSection.vue', { stand: { DOMParser, store: { getters: { getActiveProfile: {} } }, loadCommentPins: async () => [] } })
  return { getCommentPlainText, getCommentSearchText, parses: () => parses }
}

test('parses each HTML comment once while its text is unchanged', async () => {
  const { getCommentPlainText, parses } = await createParser()
  const comments = reactive([{ text: 'see <a>1:23</a>' }, { text: 'a &amp; b' }])

  assert.equal(getCommentPlainText(comments[0]), 'parsed:see <a>1:23</a>')
  assert.equal(getCommentPlainText(comments[1]), 'parsed:a &amp; b')
  assert.equal(getCommentPlainText(comments[0]), 'parsed:see <a>1:23</a>')
  assert.equal(getCommentPlainText(toRaw(comments)[0]), 'parsed:see <a>1:23</a>', 'raw and reactive views share one entry')
  assert.equal(parses(), 2)
})

test('skips DOMParser for plain text and missing text', async () => {
  const { getCommentPlainText, parses } = await createParser()

  assert.equal(getCommentPlainText(reactive({ text: 'see 1:23' })), 'see 1:23')
  assert.equal(getCommentPlainText(reactive({})), '')
  assert.equal(parses(), 0)
})

test('lowercases each comment search text once while its author and text are unchanged', async () => {
  const { getCommentSearchText } = await createParser()
  const comment = reactive({ author: 'Alice', text: 'Hello <b>World</b>' })

  const original = String.prototype.toLocaleLowerCase
  let lowercases = 0
  String.prototype.toLocaleLowerCase = function (...args) {
    lowercases++
    return original.apply(this, args)
  }
  try {
    assert.equal(getCommentSearchText(comment), 'alice parsed:hello <b>world</b>')
    assert.equal(getCommentSearchText(comment), 'alice parsed:hello <b>world</b>')
    assert.equal(getCommentSearchText(toRaw(comment)), 'alice parsed:hello <b>world</b>', 'raw and reactive views share one entry')
    assert.equal(lowercases, 1)

    comment.author = 'Bob'
    assert.equal(getCommentSearchText(comment), 'bob parsed:hello <b>world</b>')
    assert.equal(lowercases, 2)

    comment.text = 'Other <b>Text</b>'
    assert.equal(getCommentSearchText(comment), 'bob parsed:other <b>text</b>')
    assert.equal(lowercases, 3)
  } finally {
    String.prototype.toLocaleLowerCase = original
  }
})

test('re-parses a comment when its text changes', async () => {
  const { getCommentPlainText, parses } = await createParser()
  const comment = reactive({ text: '<b>before</b>' })

  assert.equal(getCommentPlainText(comment), 'parsed:<b>before</b>')
  comment.text = '<b>after</b>'
  assert.equal(getCommentPlainText(comment), 'parsed:<b>after</b>')
  assert.equal(parses(), 2)
})
