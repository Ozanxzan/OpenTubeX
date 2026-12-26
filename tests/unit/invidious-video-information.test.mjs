import assert from 'node:assert/strict'
import test from 'node:test'

import { loadModule } from '../helpers/load-module.mjs'

async function getVideoInformation (response) {
  const { invidiousGetVideoInformation } = await loadModule('src/renderer/helpers/api/invidious.js', {
    store: { getters: {} },
    invidiousAPICall: async () => structuredClone(response),
  })
  return invidiousGetVideoInformation('jNQXAC9IVRw')
}

test('a missing YouTube microformat does not mark Invidious videos as age restricted', async () => {
  const video = await getVideoInformation({ isFamilyFriendly: false, genre: '', allowedRegions: [] })
  assert.equal(video.isFamilyFriendly, null)
})

test('Invidious family-friendly flags backed by a microformat are kept', async () => {
  for (const isFamilyFriendly of [true, false]) {
    const video = await getVideoInformation({ isFamilyFriendly, genre: 'Film & Animation', allowedRegions: ['US'] })
    assert.equal(video.isFamilyFriendly, isFamilyFriendly)
  }
})

test('a video response in another shape is an error, so the other backend can answer', async () => {
  await assert.rejects(getVideoInformation(null))
  await assert.rejects(getVideoInformation('not a video'))
})

test('video fields in another shape read as empty', async () => {
  const video = await getVideoInformation({ title: 42, authorThumbnails: {}, recommendedVideos: [null, { videoId: 'a' }] })
  assert.equal(video.title, '')
  assert.deepEqual(video.authorThumbnails, [])
  assert.deepEqual(video.recommendedVideos.map(recommended => recommended.videoId), ['a'])
})

test('music tracks and storyboards examine only a legitimate list', async () => {
  const track = { song: 'Song', artist: 'Artist', album: 'Album', license: '' }
  const board = {
    url: 'https://example.com/storyboard.jpg',
    templateUrl: 'https://example.com/storyboard/$M.jpg',
    width: 160,
    height: 90,
    count: 100,
    interval: 5000,
    storyboardWidth: 5,
    storyboardHeight: 5,
    storyboardCount: 4
  }
  const HUGE = 100_000
  const video = await getVideoInformation({
    musicTracks: Array.from({ length: HUGE }, () => track),
    storyboards: Array.from({ length: HUGE }, () => board)
  })
  assert.equal(video.musicTracks.length, 100)
  assert.deepEqual(video.musicTracks[0], track)
  assert.equal(video.storyboards.length, 16)
  assert.deepEqual(video.storyboards[0], board)

  // The examined entries are capped, so a valid entry past a hostile head
  // of invalid ones is not reached by sweeping the whole list
  const late = await getVideoInformation({
    musicTracks: [...Array.from({ length: 100 }, () => null), track],
    storyboards: [...Array.from({ length: 16 }, () => null), board]
  })
  assert.deepEqual(late.musicTracks, [])
  assert.deepEqual(late.storyboards, [])

  // A sheet address past the bound is dropped, the entry itself is kept
  const longUrl = `https://example.com/${'a'.repeat(2048)}`
  const dropped = await getVideoInformation({
    storyboards: [{ ...board, url: longUrl, templateUrl: longUrl }]
  })
  assert.equal(dropped.storyboards[0].url, '')
  assert.equal(dropped.storyboards[0].templateUrl, '')

  // A long compilation's credits and the usual storyboard levels stay whole
  const legit = await getVideoInformation({
    musicTracks: Array.from({ length: 50 }, (_, index) => ({ ...track, song: `Song ${index}` })),
    storyboards: Array.from({ length: 4 }, () => board)
  })
  assert.equal(legit.musicTracks.length, 50)
  assert.equal(legit.musicTracks.at(-1).song, 'Song 49')
  assert.deepEqual(legit.storyboards, Array.from({ length: 4 }, () => board))

  // The credited fields are cut like a title or display name at the same
  // boundary, so an absurd one is not retained in the video object whole,
  // while fields at the bound and absent fields stay as sent
  const long = 'x'.repeat(100_000)
  const credited = await getVideoInformation({
    musicTracks: [
      { song: long, artist: long, album: long, license: long },
      { song: 's'.repeat(500), artist: 'a'.repeat(200), album: 'b'.repeat(500), license: 'l'.repeat(500) },
      { song: 42, artist: {}, album: null },
    ]
  })
  assert.deepEqual(credited.musicTracks.map(({ song, artist, album, license }) => [song.length, artist.length, album.length, license?.length]), [
    [500, 200, 500, 500],
    [500, 200, 500, 500],
    [0, 0, 0, undefined],
  ])
  assert.equal(credited.musicTracks[1].song, 's'.repeat(500))
  assert.equal(credited.musicTracks[1].artist, 'a'.repeat(200))
})
