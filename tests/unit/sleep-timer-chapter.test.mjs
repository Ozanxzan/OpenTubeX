import assert from 'node:assert/strict'
import test from 'node:test'

import { memoryStorage } from '../helpers/globals.mjs'
import { loadModule } from '../helpers/load-module.mjs'
import { mountComposable } from '../helpers/mount-component.mjs'

async function createTimer(t, stored = null, { paused = false, throwOnWrite = false } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const entries = new Map(stored ? [['OpenTubeX/sleepTimer', JSON.stringify(stored)]] : [])
  const storage = memoryStorage(entries)
  if (throwOnWrite) {
    storage.setItem = () => { throw new Error('storage unavailable') }
    storage.removeItem = () => { throw new Error('storage unavailable') }
  }
  const video = { currentTime: 9, playbackRate: 1, paused, seeking: false }
  let expired = 0
  const { useSleepTimer } = await loadModule('src/renderer/components/FtShakaVideoPlayer/opentubex/useSleepTimer.js', {
    sessionStorage: storage,
    isAppHidden: () => false,
    document: { addEventListener() {}, removeEventListener() {} },
    window: { addEventListener() {}, removeEventListener() {} },
  })
  const { bindings: timer, unmount } = mountComposable(() => useSleepTimer({
    getVideoId: () => 'video-one',
    getCurrentTime: () => video.currentTime,
    getPlaybackRate: () => video.playbackRate,
    isPaused: () => video.paused,
    isSeeking: () => video.seeking,
    onExpired: () => { expired++ },
    pausePlayback: () => { video.paused = true },
    seekTo: seconds => { video.currentTime = seconds },
  }))
  t.after(unmount)
  return { timer, video, entries, get expired() { return expired } }
}

test('stops just before the selected chapter ends and clears the one-shot timer', async t => {
  const player = await createTimer(t)
  player.timer.startEndOfChapter(10)
  assert.equal(player.timer.mode.value, 'end-of-chapter')
  assert.equal(JSON.parse(player.entries.get('OpenTubeX/sleepTimer')).endSeconds, 10)

  player.video.currentTime = 9.96
  t.mock.timers.tick(950)

  assert.equal(player.video.paused, true)
  assert.ok(player.video.currentTime < 10)
  assert.equal(player.timer.mode.value, null)
  assert.equal(player.expired, 1)
  assert.equal(player.entries.size, 0)
})

test('seeking past the selected chapter cancels its timer', async t => {
  const player = await createTimer(t)
  player.timer.startEndOfChapter(10)
  player.video.seeking = true
  player.timer.checkChapterBoundary()
  player.video.currentTime = 12
  player.video.seeking = false
  player.timer.handleSeeked()
  t.mock.timers.tick(2000)

  assert.equal(player.video.paused, false)
  assert.equal(player.timer.mode.value, null)
  assert.equal(player.expired, 0)
})

test('restores a chapter timer for the same video and suppresses autoplay at video end', async t => {
  const player = await createTimer(t, { mode: 'end-of-chapter', videoId: 'video-one', endSeconds: 10 })
  assert.equal(player.timer.mode.value, 'end-of-chapter')
  assert.equal(player.timer.consumeEndOfVideo(), true)
  assert.equal(player.expired, 1)
  assert.equal(player.entries.size, 0)
})

test('accepts durations between the presets in five minute steps', async t => {
  const player = await createTimer(t)
  player.timer.startDuration(7)
  player.timer.startDuration(125)
  assert.equal(player.timer.mode.value, null)

  player.video.paused = true
  player.timer.startDuration(90)
  assert.deepEqual(JSON.parse(player.entries.get('OpenTubeX/sleepTimer')), {
    mode: 'duration',
    durationMinutes: 90,
    remainingMs: 90 * 60_000,
  })
})

test('restores a duration between the presets', async t => {
  const player = await createTimer(t, { mode: 'duration', durationMinutes: 25, remainingMs: 60_000 })
  assert.equal(player.timer.mode.value, 'duration')
  assert.equal(player.timer.durationMinutes.value, 25)
})

test('a restored remaining time never exceeds the chosen duration', async t => {
  // A clock moved backwards (or a damaged entry) can leave a remaining time
  // far beyond the duration; an uncapped one overflows setTimeout and the
  // timer would expire at once instead of after the chosen minutes.
  const player = await createTimer(
    t,
    { mode: 'duration', durationMinutes: 5, remainingMs: 999_999_999 },
    { paused: true }
  )
  assert.equal(player.timer.mode.value, 'duration')
  assert.equal(player.timer.remainingMs.value, 5 * 60_000)
  assert.equal(JSON.parse(player.entries.get('OpenTubeX/sleepTimer')).remainingMs, 5 * 60_000)
})

test('storage that refuses writes does not stop the timer from expiring', async t => {
  const player = await createTimer(t, null, { throwOnWrite: true })
  player.timer.startDuration(5)
  assert.equal(player.timer.mode.value, 'duration')

  // Pausing and resuming also store the timer; neither may throw or lose it.
  player.timer.pauseCountdown()
  t.mock.timers.tick(5 * 60_000)
  assert.equal(player.expired, 0)
  player.timer.resumeCountdown()
  t.mock.timers.tick(5 * 60_000)

  assert.equal(player.video.paused, true)
  assert.equal(player.timer.mode.value, null)
  assert.equal(player.expired, 1)
})
