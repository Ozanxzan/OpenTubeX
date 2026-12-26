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
    { description: ' Community chapter ', segment: [90, 120] },
    // Past the 120 seconds the title test asks about, so only the count
    // test below, with a longer video, reads these
    ...Array.from({ length: 600 }, (_, index) => ({
      description: `Chapter ${index}`,
      segment: [120 + index, 121 + index]
    })),
    // Replaces Chapter 496 at its start, the last one the cap keeps below
    { description: 'Replacement chapter', segment: [616, 617] }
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

test('does not read ratios, scores or impossible seconds as chapters', () => {
  const chapters = methods.extractChaptersFromDescription(
    '0:00 Intro\n16:9 Widescreen version\n2:1 Final score\n12:99 Bonus\n1:90:00 Later\n90:00 Real chapter'
  )
  assert.deepEqual(chapters.map(chapter => [chapter.title, chapter.startSeconds]), [
    ['Intro', 0],
    ['Real chapter', 5400]
  ])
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

test('keeps at most 500 chapters from the description, the markers and SponsorBlock', async () => {
  // Every chapter is an overlay row, a seek bar marker and a thumbnail
  // load, checked on every timeupdate; the podcast and Twitch caps are 500
  const description = Array.from({ length: 600 }, (_, index) =>
    `${Math.floor(index / 60)}:${String(index % 60).padStart(2, '0')} Chapter ${index}`).join('\n')
  const fromDescription = methods.extractChaptersFromDescription(description)
  // Reading stops at the cap instead of building the whole list first
  assert.equal(fromDescription.length, 500)
  methods.finalizeChapters(fromDescription, 600)
  assert.deepEqual(fromDescription.at(-1), { title: 'Chapter 499', startSeconds: 499, endSeconds: 600 })

  // The Innertube markers reach finalizeChapters as a built list
  const markers = Array.from({ length: 600 }, (_, index) => ({
    title: `Chapter ${index}`, startSeconds: index, endSeconds: 0
  }))
  methods.finalizeChapters(markers, 600)
  assert.equal(markers.length, 500)
  assert.deepEqual(markers.at(-1), { title: 'Chapter 499', startSeconds: 499, endSeconds: 600 })

  const community = await methods.getSponsorBlockCommunityChapters.call(
    { useSponsorBlock: true, isLive: false, isPostLiveDvr: false, videoId: 'video' },
    100_000
  )
  assert.equal(community.length, 500)
  assert.deepEqual(community.at(-1), { title: 'Replacement chapter', startSeconds: 616, endSeconds: 617 })

  // A chapter replacing the last kept one at its own start is still read
  // past the cap, and the one after it is not
  const replaced = methods.extractChaptersFromDescription(
    `${description.split('\n').slice(0, 500).join('\n')}\n8:19 Replacement chapter\n8:20 Chapter 500`
  )
  assert.equal(replaced.length, 500)
  assert.deepEqual(replaced.at(-1), { title: 'Replacement chapter', startSeconds: 499, endSeconds: 0 })
})
