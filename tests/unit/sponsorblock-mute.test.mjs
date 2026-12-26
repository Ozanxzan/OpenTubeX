import assert from 'node:assert/strict'
import test from 'node:test'

import { createSponsorBlockMuteController } from '../../src/renderer/helpers/player/sponsorBlockMute.js'

/** A controller over a player whose mute state is `player.muted`. */
function createPlayer(muted) {
  const player = { muted }
  const controller = createSponsorBlockMuteController({
    getMuted: () => player.muted,
    setMuted: value => { player.muted = value }
  })
  return { player, controller }
}

test('temporarily mutes while SponsorBlock sources are active', () => {
  const { player, controller } = createPlayer(false)

  controller.setSourceActive('segment', true)
  assert.equal(player.muted, true)
  assert.equal(controller.handleVolumeChange(), true)

  controller.setSourceActive('preview', true)
  controller.setSourceActive('segment', false)
  assert.equal(player.muted, true)

  controller.setSourceActive('preview', false)
  assert.equal(player.muted, false)
})

test('preserves a user mute override after the segment', () => {
  const { player, controller } = createPlayer(false)

  controller.setSourceActive('segment', true)
  controller.handleVolumeChange()
  player.muted = false
  assert.equal(controller.handleVolumeChange(), false)
  controller.setSourceSuppressed('segment', false)
  assert.equal(player.muted, false)

  controller.setSourceActive('segment', false)
  assert.equal(player.muted, false)
})

test('can reapply mute after a user override', () => {
  const { player, controller } = createPlayer(false)

  controller.setSourceActive('segment', true)
  controller.handleVolumeChange()
  player.muted = false
  controller.handleVolumeChange()

  controller.enforceMuted()
  assert.equal(player.muted, true)
  controller.handleVolumeChange()

  controller.setSourceActive('segment', false)
  assert.equal(player.muted, false)
})

test('restores a pre-existing mute after temporary segment unmute', () => {
  const { player, controller } = createPlayer(true)

  controller.setSourceActive('segment', true)
  controller.setSourceSuppressed('segment', true)
  assert.equal(player.muted, false)
  controller.handleVolumeChange()

  controller.setSourceActive('segment', false)
  assert.equal(player.muted, true)
})

test('changing only the volume during a segment does not keep its mute', () => {
  const { player, controller } = createPlayer(false)

  controller.setSourceActive('segment', true)
  controller.handleVolumeChange()
  // The viewer changes only the volume; the mute is still SponsorBlock's.
  controller.handleVolumeChange()

  controller.setSourceActive('segment', false)
  assert.equal(player.muted, false)
  assert.equal(controller.isMutedBySponsorBlock(), false)
})

test('a restored pre-existing mute is not its own after the segment', () => {
  const { player, controller } = createPlayer(true)

  controller.setSourceActive('segment', true)
  controller.setSourceSuppressed('segment', true)
  controller.handleVolumeChange()
  controller.setSourceSuppressed('segment', false)
  controller.handleVolumeChange()
  assert.equal(controller.isMutedBySponsorBlock(), true)

  // Restoring the viewer's mute changes nothing, so no volumechange follows.
  controller.setSourceActive('segment', false)
  assert.equal(player.muted, true)
  assert.equal(controller.isMutedBySponsorBlock(), false)
})

test('restoring a pre-existing mute on reset is not its own mute', () => {
  const { player, controller } = createPlayer(true)

  controller.setSourceActive('segment', true)
  controller.setSourceSuppressed('segment', true)
  controller.handleVolumeChange()

  controller.reset()
  assert.equal(player.muted, true)
  assert.equal(controller.handleVolumeChange(), true)
  assert.equal(controller.isMutedBySponsorBlock(), false)
})

test('a late volumechange does not revive ownership after restoring a pre-existing mute', () => {
  for (const end of ['segment', 'reset']) {
    const { player, controller } = createPlayer(true)

    controller.setSourceActive('segment', true)
    controller.setSourceSuppressed('segment', true)
    controller.handleVolumeChange()
    // SponsorBlock mutes again, but the segment ends before its volumechange.
    controller.setSourceSuppressed('segment', false)
    if (end === 'segment') {
      controller.setSourceActive('segment', false)
    } else {
      controller.reset()
    }

    assert.equal(player.muted, true)
    assert.equal(controller.handleVolumeChange(), true)
    assert.equal(controller.isMutedBySponsorBlock(), false)
  }

  // A new segment starting before that volumechange still rests on the
  // viewer's pre-existing mute, not SponsorBlock's.
  const { controller } = createPlayer(true)
  controller.setSourceActive('segment', true)
  controller.setSourceSuppressed('segment', true)
  controller.handleVolumeChange()
  controller.setSourceSuppressed('segment', false)
  controller.setSourceActive('segment', false)
  controller.setSourceActive('segment', true)
  assert.equal(controller.handleVolumeChange(), true)
  assert.equal(controller.isMutedBySponsorBlock(), false)
})

test('tells its own mute apart from the viewer muting', () => {
  const { player, controller } = createPlayer(false)

  controller.setSourceActive('segment', true)
  controller.handleVolumeChange()
  assert.equal(controller.isMutedBySponsorBlock(), true)

  // The viewer changes only the volume during the segment.
  controller.handleVolumeChange()
  assert.equal(controller.isMutedBySponsorBlock(), true)

  player.muted = false
  controller.handleVolumeChange()
  player.muted = true
  controller.handleVolumeChange()
  assert.equal(controller.isMutedBySponsorBlock(), false)
})

test('does not take a later mute for its own after the viewer unmuted right away', () => {
  for (const isReported of [true, false]) {
    const { player, controller } = createPlayer(false)

    // The viewer unmutes before the volumechange. The player only reports that if the volume changed too.
    controller.setSourceActive('segment', true)
    player.muted = false
    if (isReported) assert.equal(controller.handleVolumeChange(), false)
    controller.setSourceActive('segment', true)

    player.muted = true
    assert.equal(controller.handleVolumeChange(), false)
    assert.equal(controller.isMutedBySponsorBlock(), false)

    controller.setSourceActive('segment', false)
    assert.equal(player.muted, true)
  }
})
