export function createSponsorBlockMuteController({ getMuted, setMuted }) {
  const sources = new Set()
  const suppressedSources = new Set()
  let mutedBeforeSponsorBlock = false
  let overridden = false
  let pendingMutedValue = null
  let pendingMutedBySponsorBlock = false
  // The mute state SponsorBlock last applied, to tell a volume-only change
  // (same state) from the viewer flipping the mute (different state)
  let appliedMutedValue = null
  // Whether the element's current mute came from SponsorBlock rather than the viewer
  let mutedBySponsorBlock = false

  // Restoring the viewer's own mute is not SponsorBlock muting, even though
  // SponsorBlock is the one applying it.
  function applyMuted(muted, ownedBySponsorBlock = muted) {
    appliedMutedValue = muted
    if (getMuted() === muted) {
      // No volumechange follows a no-op, so settle ownership here. A mute
      // SponsorBlock did not apply (the viewer's own) stays the viewer's.
      if (pendingMutedValue !== muted) {
        pendingMutedValue = null
        mutedBySponsorBlock = ownedBySponsorBlock && mutedBySponsorBlock
      } else {
        // The pending change is still SponsorBlock's to report, but restoring
        // the viewer's mute downgrades its ownership. A no-op never upgrades
        // the viewer's own mute to SponsorBlock's.
        pendingMutedBySponsorBlock = pendingMutedBySponsorBlock && ownedBySponsorBlock
      }
      return
    }

    pendingMutedValue = muted
    pendingMutedBySponsorBlock = ownedBySponsorBlock
    setMuted(muted)
  }

  // The player also calls this regularly during a segment
  function setSourceActive(source, active) {
    // The viewer undid the last change before its volumechange, which then never arrives
    if (pendingMutedValue !== null && getMuted() !== pendingMutedValue) {
      pendingMutedValue = null
      if (sources.size > 0) {
        overridden = true
      }
    }

    const wasActive = sources.size > 0
    const wasMutedBySponsorBlock = shouldMute()

    if (active) {
      sources.add(source)
    } else {
      sources.delete(source)
      suppressedSources.delete(source)
    }

    const isActive = sources.size > 0
    if (!wasActive && isActive) {
      mutedBeforeSponsorBlock = getMuted()
      overridden = false
      applyMuted(shouldMute())
    } else if (wasActive && !isActive) {
      if (!overridden) {
        applyMuted(mutedBeforeSponsorBlock, false)
      }
      mutedBySponsorBlock = false
      overridden = false
    } else if (isActive && wasMutedBySponsorBlock !== shouldMute() && !overridden) {
      applyMuted(shouldMute())
    }
  }

  function shouldMute() {
    return [...sources].some(source => !suppressedSources.has(source))
  }

  function handleVolumeChange() {
    const muted = getMuted()
    const isPendingChange = muted === pendingMutedValue
    // Otherwise the viewer changed it back, so a later change to that value is the viewer's too
    pendingMutedValue = null
    if (isPendingChange) {
      mutedBySponsorBlock = pendingMutedBySponsorBlock
      return true
    }

    // Changing only the volume keeps SponsorBlock's mute; unmuting ends it,
    // and so does any change once no source is active (the viewer re-muted
    // before the restore's volumechange arrived).
    if (!muted || sources.size === 0) {
      mutedBySponsorBlock = false
    }

    if (sources.size > 0 && muted !== appliedMutedValue) {
      overridden = true
    }
    return false
  }

  function enforceMuted() {
    if (sources.size === 0) {
      return
    }

    overridden = false
    applyMuted(true)
  }

  function setSourceSuppressed(source, suppressed) {
    if (!sources.has(source)) {
      suppressedSources.delete(source)
      return
    }

    if (suppressedSources.has(source) === suppressed) {
      return
    }

    if (suppressed) {
      suppressedSources.add(source)
    } else {
      suppressedSources.delete(source)
    }

    overridden = false
    applyMuted(shouldMute())
  }

  function reset() {
    const wasActive = sources.size > 0
    sources.clear()
    suppressedSources.clear()
    if (wasActive && !overridden) {
      applyMuted(mutedBeforeSponsorBlock, false)
    }
    mutedBySponsorBlock = false
    overridden = false
  }

  return {
    enforceMuted,
    handleVolumeChange,
    isMutedBySponsorBlock: () => mutedBySponsorBlock,
    reset,
    setSourceActive,
    setSourceSuppressed,
  }
}
