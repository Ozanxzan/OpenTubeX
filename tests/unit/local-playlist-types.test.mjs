import assert from 'node:assert/strict'
import test from 'node:test'
import { createLocalFeedParsers } from '../../src/renderer/helpers/api/local-feed-parsers.js'

const { parseLocalListPlaylist } = createLocalFeedParsers(() => false)

function lockup(contentType, iconName) {
  return {
    type: 'LockupView',
    content_type: contentType,
    content_id: 'PL-types',
    metadata: { title: { text: 'Playlist type' } },
    content_image: {
      primary_thumbnail: {
        image: [{ url: 'https://example.test/thumbnail.jpg' }],
        overlays: [{ is: () => true, badges: [{ text: '12 episodes', icon_name: iconName }] }]
      }
    }
  }
}

for (const [contentType, flag] of [['COURSE', 'isCourse'], ['ALBUM', 'isAlbum'], ['PODCAST', 'isPodcast']]) {
  test(`parses ${contentType} lockups with their playlist type and channel fallback`, () => {
    const result = parseLocalListPlaylist(lockup(contentType), 'UC-types', 'Type channel')
    assert.equal(result[flag], true)
    assert.equal(result.videoCount, 12)
    assert.equal(result.channelId, 'UC-types')
    assert.equal(result.channelName, 'Type channel')
  })
}

for (const [iconName, flag] of [['COURSE', 'isCourse'], ['music', 'isAlbum']]) {
  test(`recognizes ${iconName} badges on ordinary playlist lockups`, () => {
    assert.equal(parseLocalListPlaylist(lockup('PLAYLIST', iconName))[flag], true)
  })
}

for (const type of ['GridPlaylist', 'Playlist']) {
  test(`recognizes music overlays on ${type} without requiring overlays for ordinary playlists`, () => {
    const playlist = {
      type,
      id: 'PL-album',
      title: { text: 'Album' },
      thumbnails: [{ url: 'https://example.test/album.jpg' }],
      video_count: { text: '4' }
    }
    assert.equal(parseLocalListPlaylist(playlist).isAlbum, false)
    playlist.thumbnail_overlays = [{ icon_type: 'MUSIC' }]
    assert.equal(parseLocalListPlaylist(playlist).isAlbum, true)
    if (type === 'Playlist') {
      playlist.thumbnail_overlays = [{ icon_type: 'COURSE' }]
      assert.equal(parseLocalListPlaylist(playlist).isCourse, true)
    }
  })
}

test('keeps playlist cards with a single or missing thumbnail and no readable count', () => {
  const station = parseLocalListPlaylist({
    type: 'CompactStation',
    title: { text: 'Mix' },
    thumbnail: [{ url: 'https://example.test/only.jpg' }],
    endpoint: { payload: { playlistId: 'RD-mix' } },
    video_count: {}
  })
  assert.equal(station.thumbnail, 'https://example.test/only.jpg')
  assert.equal(station.videoCount, undefined)

  for (const type of ['GridPlaylist', 'Playlist']) {
    const playlist = parseLocalListPlaylist({
      type,
      id: 'PL-bare',
      title: { text: 'Bare' },
      thumbnails: [],
      video_count: {}
    })
    assert.equal(playlist.thumbnail, '')
    assert.equal(playlist.videoCount, undefined)
  }

  // An empty thumbnail renderer falls back to the playlist thumbnails.
  const rendered = parseLocalListPlaylist({
    type: 'Playlist',
    id: 'PL-rendered',
    title: { text: 'Rendered' },
    thumbnails: [{ url: 'https://example.test/fallback.jpg' }],
    thumbnail_renderer: { thumbnail: [] },
    video_count: { text: '2' }
  })
  assert.equal(rendered.thumbnail, 'https://example.test/fallback.jpg')
  assert.equal(rendered.videoCount, 2)

  // An empty thumbnail URL falls back the same way.
  const emptyUrl = parseLocalListPlaylist({
    type: 'CompactStation',
    title: { text: 'Mix' },
    thumbnail: [{ url: 'https://example.test/only.jpg' }, { url: '' }],
    endpoint: { payload: { playlistId: 'RD-mix' } },
    video_count: { text: '3' }
  })
  assert.equal(emptyUrl.thumbnail, 'https://example.test/only.jpg')
  assert.equal(parseLocalListPlaylist({
    type: 'Playlist',
    id: 'PL-rendered',
    title: { text: 'Rendered' },
    thumbnails: [{ url: 'https://example.test/fallback.jpg' }],
    thumbnail_renderer: { thumbnail: [{ url: '' }] },
    video_count: { text: '2' }
  }).thumbnail, 'https://example.test/fallback.jpg')

  // A lockup without a count badge shows no count either.
  const bare = lockup('PLAYLIST')
  delete bare.content_image.primary_thumbnail.overlays
  assert.equal(parseLocalListPlaylist(bare).videoCount, undefined)
})
