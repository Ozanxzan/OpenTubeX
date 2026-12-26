import assert from 'node:assert/strict'
import test from 'node:test'

import { loadWatch } from '../helpers/watch.mjs'

const long = 'x'.repeat(100_000)
// The cut falls inside the emoji, which leaves no orphaned half behind
const splitEmoji = `${'z'.repeat(199)}🎉more`

const { methods } = await loadWatch({
  sponsorBlockSkipSegments: async () => [
    { description: long, segment: [0, 60] },
    { description: splitEmoji, segment: [60, 90] },
    { description: ' Community chapter ', segment: [90, 120] }
  ]
})

test('caps Innertube and description chapter titles at a display length, keeping real ones exact', () => {
  // finalizeChapters is the last step of both the Innertube markers and the
  // chapters read from the description, on the local and Invidious paths
  const chapters = methods.extractChaptersFromDescription(`0:00 ${long}\n1:00 ${splitEmoji}\n1:30 Real chapter`)
  methods.finalizeChapters(chapters, 120)
  assert.deepEqual(chapters.map(chapter => [chapter.title, chapter.startSeconds, chapter.endSeconds]), [
    ['x'.repeat(200), 0, 60],
    ['z'.repeat(199), 60, 90],
    ['Real chapter', 90, 120]
  ])
  assert.ok(chapters.every(chapter => Object.isFrozen(chapter)))
})

test('caps SponsorBlock community chapter titles the same way', async () => {
  const chapters = await methods.getSponsorBlockCommunityChapters.call(
    { useSponsorBlock: true, isLive: false, isPostLiveDvr: false, videoId: 'video' },
    120
  )
  assert.deepEqual(chapters.map(chapter => [chapter.title, chapter.startSeconds, chapter.endSeconds]), [
    ['x'.repeat(200), 0, 60],
    ['z'.repeat(199), 60, 90],
    ['Community chapter', 90, 120]
  ])
})
