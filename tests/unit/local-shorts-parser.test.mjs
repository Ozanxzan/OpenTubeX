import assert from 'node:assert/strict'
import test from 'node:test'
import { YTNodes } from 'youtubei.js'
import { createLocalFeedParsers } from '../../src/renderer/helpers/api/local-feed-parsers.js'

const { parseShort, parseLocalPlaylistVideos } = createLocalFeedParsers(() => false)

test('reads the title of slim Shorts lockups from their accessibility text', () => {
  // Shape of the Shorts on YouTube's hashtag pages, which omit the primary text.
  const short = new YTNodes.ShortsLockupView({
    entityId: 'shorts-shelf-item-slimshort1',
    accessibilityText: 'Pasta, quick and easy, 1.2 thousand views - play Short',
    onTap: { innertubeCommand: { reelWatchEndpoint: { videoId: 'slimshort1' } } },
    overlayMetadata: { secondaryText: { content: '1.2K views' } }
  })

  const parsed = parseShort(short)
  assert.equal(parsed.videoId, 'slimshort1')
  assert.equal(parsed.title, 'Pasta, quick and easy')
  assert.equal(parsed.viewCount, 1200)
})

test('reads slim Shorts lockups in a playlist from their accessibility text', () => {
  const short = new YTNodes.ShortsLockupView({
    entityId: 'shorts-shelf-item-slimshort2',
    accessibilityText: 'Pasta, quick and easy, 1.2 thousand views - play Short',
    onTap: { innertubeCommand: { reelWatchEndpoint: { videoId: 'slimshort2' } } },
    overlayMetadata: {}
  })

  const [parsed] = parseLocalPlaylistVideos([short])
  assert.equal(parsed.videoId, 'slimshort2')
  assert.equal(parsed.title, 'Pasta, quick and easy')
  assert.equal(parsed.viewCount, 1200)

  // An empty primary text falls back the same way, in a playlist and out.
  const emptyPrimary = new YTNodes.ShortsLockupView({
    entityId: 'shorts-shelf-item-slimshort3',
    accessibilityText: 'Pasta, quick and easy, 1.2 thousand views - play Short',
    onTap: { innertubeCommand: { reelWatchEndpoint: { videoId: 'slimshort3' } } },
    overlayMetadata: { primaryText: { content: '  ' } }
  })
  assert.equal(parseLocalPlaylistVideos([emptyPrimary])[0].title, 'Pasta, quick and easy')
  assert.equal(parseShort(emptyPrimary).title, 'Pasta, quick and easy')
})
