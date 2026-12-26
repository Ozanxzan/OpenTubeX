import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

// The playlist progress fill grows from the inline start, so in a
// right-to-left locale it starts at the right edge. Pointer and arrow
// input must measure from that same edge, like the native range sliders.
function loadProgressBar(direction) {
  const source = read('src/renderer/components/WatchVideoPlaylist/WatchVideoPlaylist.vue')
  const code = source.slice(
    source.indexOf('async function renderProgressBarPreview'),
    source.indexOf('/** @param {number} targetVideoIndex')
  )
  const bar = {
    direction,
    getBoundingClientRect: () => ({ left: 0, right: 200, width: 200 }),
    closest: () => null,
  }
  const jumps = []
  const previewVideoIndex = { value: 10 }
  const context = {
    showProgressBarPreview: { value: true },
    playlistProgressBar: { value: bar },
    progressBarPreview: { value: null },
    previewPointerClientX: 0,
    previewWrite: { schedule: callback => callback(), cancel() {} },
    previewVideoIndex,
    playlistVideoCount: { value: 20 },
    currentPlaylistPosition: { value: 10 },
    progressBarFocused: { value: false },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    nextTick: async () => {},
    watch: () => {},
    onBeforeUnmount: () => {},
    getComputedStyle: element => ({ direction: element.direction }),
    jumpToPlaylistVideo: index => jumps.push(index),
  }
  const api = vm.runInNewContext(
    `${code}\n;({ renderProgressBarPreview, positionProgressBarPreview, handleProgressBarKeydown, handleProgressBarClick })`,
    context
  )
  return { api, bar, context, jumps, previewVideoIndex }
}

const keyEvent = (key, currentTarget) => ({
  key,
  currentTarget,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  shiftKey: false,
  preventDefault() {},
})

test('playlist progress bar measures pointer input from the inline start in RTL', async () => {
  const { api, bar, context, jumps, previewVideoIndex } = loadProgressBar('rtl')

  // Near the right edge is the start of the playlist, near the left its end.
  context.previewPointerClientX = 190
  await api.renderProgressBarPreview()
  assert.equal(previewVideoIndex.value, 1)
  context.previewPointerClientX = 10
  await api.renderProgressBarPreview()
  assert.equal(previewVideoIndex.value, 19)

  api.handleProgressBarClick({ detail: 1, clientX: 190, currentTarget: bar })
  api.handleProgressBarClick({ detail: 1, clientX: 10, currentTarget: bar })
  assert.deepEqual(jumps, [1, 19])

  // The keyboard preview tooltip sits over the previewed segment, at the
  // right for the first video, and rendering it keeps that index.
  previewVideoIndex.value = 1
  api.positionProgressBarPreview()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(context.previewPointerClientX, 195)
  assert.equal(previewVideoIndex.value, 1)

  // ArrowLeft moves towards the end of the bar, ArrowRight back to its start.
  api.handleProgressBarKeydown(keyEvent('ArrowLeft', bar))
  assert.equal(previewVideoIndex.value, 2)
  api.handleProgressBarKeydown(keyEvent('ArrowRight', bar))
  assert.equal(previewVideoIndex.value, 1)
  api.handleProgressBarKeydown(keyEvent('ArrowUp', bar))
  assert.equal(previewVideoIndex.value, 2)
})

test('playlist progress bar keeps measuring from the left in LTR', async () => {
  const { api, bar, context, jumps, previewVideoIndex } = loadProgressBar('ltr')

  context.previewPointerClientX = 10
  await api.renderProgressBarPreview()
  assert.equal(previewVideoIndex.value, 1)
  context.previewPointerClientX = 190
  await api.renderProgressBarPreview()
  assert.equal(previewVideoIndex.value, 19)

  api.handleProgressBarClick({ detail: 1, clientX: 190, currentTarget: bar })
  assert.deepEqual(jumps, [19])

  previewVideoIndex.value = 1
  api.positionProgressBarPreview()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(context.previewPointerClientX, 5)
  assert.equal(previewVideoIndex.value, 1)

  api.handleProgressBarKeydown(keyEvent('ArrowRight', bar))
  assert.equal(previewVideoIndex.value, 2)
  api.handleProgressBarKeydown(keyEvent('ArrowLeft', bar))
  assert.equal(previewVideoIndex.value, 1)
})
