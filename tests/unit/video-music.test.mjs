import assert from 'node:assert/strict'
import test from 'node:test'

import { Parser, YTNodes } from 'youtubei.js'

import { parseLocalVideoMusicTracks, parseVideoMusicTracks } from '../../src/renderer/helpers/video-music.js'

/**
 * Shape captured from a real `/next` response (video I8Kplsf1p5Q).
 * @param {object} [overrides]
 */
function rawMusicCard(overrides = {}) {
  return {
    videoAttributeViewModel: {
      image: { sources: [{ url: 'https://yt3.googleusercontent.com/album-art' }] },
      imageStyle: 'VIDEO_ATTRIBUTE_IMAGE_STYLE_SQUARE',
      title: 'Brighter Now (107315)',
      subtitle: 'Adrian Disch',
      secondarySubtitle: { content: 'Finding My Way' },
      orientation: 'VIDEO_ATTRIBUTE_ORIENTATION_HORIZONTAL',
      onTap: {
        innertubeCommand: {
          commandMetadata: { webCommandMetadata: { url: '/watch?v=Mwq5L8U7s98', webPageType: 'WEB_PAGE_TYPE_WATCH' } },
          watchEndpoint: { videoId: 'Mwq5L8U7s98' }
        }
      },
      sizingRule: 'VIDEO_ATTRIBUTE_SIZING_RULE_RESPONSIVE',
      overflowMenuOnTap: {
        innertubeCommand: {
          confirmDialogEndpoint: {
            content: {
              confirmDialogRenderer: {
                title: { runs: [{ text: 'Song credits' }] },
                dialogMessages: [{ runs: [{ text: 'Song', bold: true }, { text: ': ', bold: true }, { text: 'Brighter Now (107315)' }] }]
              }
            }
          }
        }
      },
      ...overrides
    }
  }
}

/**
 * @param {object[]} cards
 */
function musicSection(cards) {
  return new YTNodes.HorizontalCardList({
    cards,
    header: { richListHeaderRenderer: { title: { simpleText: 'Music' }, subtitle: { simpleText: `${cards.length} songs` } } }
  })
}

const chaptersSection = new YTNodes.HorizontalCardList({
  cards: [{
    macroMarkersListItemRenderer: {
      title: { simpleText: 'Intro' },
      timeDescription: { simpleText: '0:00' },
      thumbnail: { thumbnails: [] },
      onTap: { watchEndpoint: { videoId: 'I8Kplsf1p5Q', startTimeSeconds: 0 } }
    }
  }],
  header: { richListHeaderRenderer: { title: { simpleText: 'Chapters' } } }
})

/**
 * @param {object} options
 * @param {import('youtubei.js').Helpers.YTNode[]} [options.items]
 * @param {object[]} [options.musicTracks] YouTube.js' parsed older music section
 * @param {string} [options.panelIdentifier]
 */
function videoInfo({ items = [], musicTracks = [], panelIdentifier = 'engagement-panel-structured-description' }) {
  return {
    music_tracks: musicTracks,
    page: [
      {},
      {
        engagement_panels: [
          { panel_identifier: 'engagement-panel-comments-section', content: { items: [] } },
          { panel_identifier: panelIdentifier, content: { items } }
        ]
      }
    ]
  }
}

test('extracts the song, artist, album, album art and song video', () => {
  assert.deepEqual(parseLocalVideoMusicTracks(videoInfo({ items: [musicSection([rawMusicCard()])] })), [
    {
      title: 'Brighter Now (107315)',
      artist: 'Adrian Disch',
      album: 'Finding My Way',
      license: '',
      thumbnail: 'https://yt3.googleusercontent.com/album-art',
      videoId: 'Mwq5L8U7s98',
      channelId: undefined
    }
  ])
})

test('keeps a song that YouTube does not link to a video', () => {
  const card = rawMusicCard({ onTap: undefined })
  // YouTube leaves the key out when it doesn't know the album
  delete card.videoAttributeViewModel.secondarySubtitle

  const [track] = parseLocalVideoMusicTracks(videoInfo({ items: [musicSection([card])] }))

  assert.equal(track.videoId, undefined)
  assert.equal(track.album, '')
})

test('extracts every song in order and skips the chapters', () => {
  const second = rawMusicCard({ title: 'Closer (114563)', subtitle: 'ICELANDIA' })

  const tracks = parseLocalVideoMusicTracks(videoInfo({ items: [chaptersSection, musicSection([rawMusicCard(), second])] }))

  assert.deepEqual(tracks.map(track => track.title), ['Brighter Now (107315)', 'Closer (114563)'])
})

test('ignores attribute cards that are not square album art', () => {
  const card = rawMusicCard({ imageStyle: 'VIDEO_ATTRIBUTE_IMAGE_STYLE_PORTRAIT' })

  assert.deepEqual(parseLocalVideoMusicTracks(videoInfo({ items: [musicSection([card])] })), [])
})

/**
 * Shape captured from a real watch page in YouTube's newer description layout,
 * which credits the album in a hero card.
 */
/**
 * @param {object} [overrides]
 * @param {string} [overrides.title]
 * @param {string} [overrides.artist]
 * @param {string} [overrides.label]
 * @param {string} [overrides.thumbnail]
 * @param {unknown} [overrides.playlistId]
 */
function albumHeroCardSection({ title = 'Album Title', artist = 'Album Artist', label = 'Album', thumbnail = 'https://yt3.googleusercontent.com/album-cover', playlistId = 'OLAK5uy_album' } = {}) {
  const metadataRow = (content) => ({ metadataParts: [{ text: { content }, maxLines: 2 }], a11yLabel: content })
  return Parser.parseItem({
    itemSectionRenderer: {
      contents: [{
        cardViewModel: {
          cardStyle: 'CARD_STYLE_TONAL',
          background: {
            heroCardBackgroundViewModel: {
              image: { sources: [{ url: thumbnail, width: 0, height: 0 }], contentMode: 'CONTENT_MODE_SCALE_ASPECT_FILL' }
            }
          },
          bodyContent: {
            heroCardBodyViewModel: {
              bodyContent: {
                linearLayoutViewModel: {
                  items: [{ contentMetadataViewModel: { metadataRows: [metadataRow(title), metadataRow(artist)] } }],
                  linearLayoutContainerConfiguration: { justifyContent: 'JUSTIFY_CONTENT_FLEX_END' }
                }
              },
              topContent: {
                thumbnailBadgeViewModel: {
                  icon: { sources: [{ clientResource: { imageName: 'YTICON_FILL_AUDIO_S24' } }] },
                  text: label,
                  badgeStyle: 'THUMBNAIL_OVERLAY_BADGE_STYLE_DEFAULT'
                }
              }
            }
          },
          disableTopContentPadding: false,
          disableBodyContentPadding: true,
          accessibilityId: 'music_album_hero_card',
          rendererContext: {
            loggingContext: { loggingDirectives: { trackingParams: 'tracking', visibility: { types: '12' }, gestures: { types: '2' }, useGreenPath: true } },
            commandContext: {
              onTap: {
                innertubeCommand: {
                  commandMetadata: { webCommandMetadata: { url: '/playlist?list=OLAK5uy_album&playnext=1&index=1', webPageType: 'WEB_PAGE_TYPE_WATCH', rootVe: 3832 } },
                  watchPlaylistEndpoint: { playlistId }
                }
              }
            }
          }
        }
      }],
      trackingParams: 'tracking',
      sectionIdentifier: 'hero-card'
    }
  })
}

test('credits the album from the newer hero card layout', () => {
  assert.deepEqual(parseLocalVideoMusicTracks(videoInfo({ items: [chaptersSection, albumHeroCardSection()] })), [
    {
      title: 'Album Title',
      artist: 'Album Artist',
      album: '',
      license: '',
      thumbnail: 'https://yt3.googleusercontent.com/album-cover',
      videoId: undefined,
      channelId: undefined,
      label: 'Album',
      playlistId: 'OLAK5uy_album'
    }
  ])
})

test('falls back to the older music section layout', () => {
  const musicTracks = [
    { song: 'Song', artist: 'Artist', album: 'Album', license: 'Label (on behalf of Artist)', videoId: 'abcdefghijk', channelId: 'UC1234567890123456789012' },
    { song: undefined, artist: 'Empty track' }
  ]

  assert.deepEqual(parseLocalVideoMusicTracks(videoInfo({ items: [chaptersSection], musicTracks })), [
    {
      title: 'Song',
      artist: 'Artist',
      album: 'Album',
      license: 'Label (on behalf of Artist)',
      thumbnail: '',
      videoId: 'abcdefghijk',
      channelId: 'UC1234567890123456789012'
    }
  ])
})

test('handles a video without a structured description', () => {
  assert.deepEqual(parseLocalVideoMusicTracks(videoInfo({ panelIdentifier: 'engagement-panel-searchable-transcript' })), [])
  assert.deepEqual(parseLocalVideoMusicTracks({ page: [{}, {}] }), [])
})

test('normalises the Invidious music tracks', () => {
  assert.deepEqual(parseVideoMusicTracks([{ song: 'Song', artist: 'Artist', album: '', license: 'License' }, { song: '', artist: '', album: '', license: '' }]), [
    {
      title: 'Song',
      artist: 'Artist',
      album: '',
      license: 'License',
      thumbnail: '',
      videoId: undefined,
      channelId: undefined
    }
  ])
  assert.deepEqual(parseVideoMusicTracks(undefined), [])
})

test('cuts absurd credited fields like a title or display name, keeping legitimate ones whole', () => {
  const long = 'x'.repeat(100_000)
  const [cut] = parseVideoMusicTracks([{ song: long, artist: long, album: long, license: long }])
  assert.equal(cut.title.length, 500)
  assert.equal(cut.artist.length, 200)
  assert.equal(cut.album.length, 500)
  assert.equal(cut.license.length, 500)

  // A long song and album title, artist name and license line at the bound
  // stay exactly as credited
  const legit = { song: 's'.repeat(500), artist: 'a'.repeat(200), album: 'b'.repeat(500), license: 'l'.repeat(500) }
  const [kept] = parseVideoMusicTracks([legit])
  assert.equal(kept.title, legit.song)
  assert.equal(kept.artist, legit.artist)
  assert.equal(kept.album, legit.album)
  assert.equal(kept.license, legit.license)

  // A list or field in another shape reads as empty instead of throwing
  assert.deepEqual(parseVideoMusicTracks('not a list'), [])
  assert.deepEqual(parseVideoMusicTracks({ song: 'Song' }), [])
  assert.deepEqual(parseVideoMusicTracks([null, 'Song', { song: 42, artist: 'Artist' }]), [])
  const [partial] = parseVideoMusicTracks([{ song: 'Song', artist: {}, album: [], license: null }])
  assert.deepEqual([partial.title, partial.artist, partial.album, partial.license], ['Song', '', '', ''])
})

test('examines only the first hundred older-layout tracks, like an Invidious response', () => {
  const song = (index) => ({ song: `Song ${index}`, artist: 'Artist' })
  const many = parseVideoMusicTracks(Array.from({ length: 1_000_000 }, (_, index) => song(index)))
  assert.equal(many.length, 100)
  assert.equal(many.at(-1).title, 'Song 99')

  // Entries past the bound are not examined, so they cannot push past it
  const late = parseVideoMusicTracks([...Array.from({ length: 100 }, () => null), song(100)])
  assert.deepEqual(late, [])

  // A compilation crediting a hundred songs keeps every one
  assert.equal(parseVideoMusicTracks(Array.from({ length: 100 }, (_, index) => song(index))).length, 100)
})

test('links only video and channel IDs in the shape YouTube links', () => {
  const [track] = parseVideoMusicTracks([{
    song: 'Song',
    videoId: { id: 'abcdefghijk' },
    channelId: 42
  }])
  assert.equal(track.videoId, undefined)
  assert.equal(track.channelId, undefined)

  const [path] = parseVideoMusicTracks([{ song: 'Song', videoId: '../../watch', channelId: 'UC123' }])
  assert.equal(path.videoId, undefined)
  assert.equal(path.channelId, undefined)

  const [linked] = parseVideoMusicTracks([{
    song: 'Song',
    videoId: 'Mwq5L8U7s98',
    channelId: 'UC1234567890123456789012'
  }])
  assert.equal(linked.videoId, 'Mwq5L8U7s98')
  assert.equal(linked.channelId, 'UC1234567890123456789012')
})

test('caps the credited cards and cuts their fields like a title or display name', () => {
  const long = 'x'.repeat(100_000)
  const giantArt = `https://example.com/${'a'.repeat(100_000)}`
  const card = () => rawMusicCard({
    title: long,
    subtitle: long,
    secondarySubtitle: { content: long },
    image: { sources: [{ url: giantArt }] },
    onTap: { innertubeCommand: { watchEndpoint: { videoId: { id: 'Mwq5L8U7s98' } } } }
  })

  const tracks = parseLocalVideoMusicTracks(videoInfo({ items: [musicSection(Array.from({ length: 1000 }, card))] }))

  assert.equal(tracks.length, 100)
  assert.equal(tracks[0].title.length, 500)
  assert.equal(tracks[0].artist.length, 200)
  assert.equal(tracks[0].album.length, 500)
  assert.equal(tracks[0].thumbnail, '')
  assert.equal(tracks[0].videoId, undefined)

  // Album art at the media bound and credited fields at theirs stay whole
  const art = `https://example.com/${'a'.repeat(8192 - 'https://example.com/'.length)}`
  const [kept] = parseLocalVideoMusicTracks(videoInfo({
    items: [musicSection([rawMusicCard({
      title: 't'.repeat(500),
      subtitle: 'a'.repeat(200),
      secondarySubtitle: { content: 'b'.repeat(500) },
      image: { sources: [{ url: art }] }
    })])]
  }))
  assert.equal(kept.title.length, 500)
  assert.equal(kept.artist.length, 200)
  assert.equal(kept.album.length, 500)
  assert.equal(kept.thumbnail, art)
  assert.equal(kept.videoId, 'Mwq5L8U7s98')
})

test('cuts the hero card fields and links only a playlist ID in shape', () => {
  const long = 'x'.repeat(100_000)
  const [track] = parseLocalVideoMusicTracks(videoInfo({
    items: [albumHeroCardSection({
      title: long,
      artist: long,
      label: long,
      thumbnail: `https://example.com/${'a'.repeat(100_000)}`,
      playlistId: { id: 'OLAK5uy_album' }
    })]
  }))

  assert.equal(track.title.length, 500)
  assert.equal(track.artist.length, 200)
  assert.equal(track.label.length, 200)
  assert.equal(track.thumbnail, '')
  assert.equal(track.playlistId, undefined)
})

test('reads a structured description in another shape as no music instead of throwing', () => {
  assert.deepEqual(parseLocalVideoMusicTracks(null), [])
  assert.deepEqual(parseLocalVideoMusicTracks(undefined), [])
  assert.deepEqual(parseLocalVideoMusicTracks({}), [])
  assert.deepEqual(parseLocalVideoMusicTracks({ page: null }), [])
  assert.deepEqual(parseLocalVideoMusicTracks({ page: [null, { engagement_panels: 'panels' }] }), [])
  assert.deepEqual(parseLocalVideoMusicTracks({
    page: [{}, { engagement_panels: [{ panel_identifier: 'engagement-panel-structured-description', content: { items: 'sections' } }] }]
  }), [])
  assert.deepEqual(parseLocalVideoMusicTracks({
    music_tracks: 'tracks',
    page: [{}, { engagement_panels: [null, { panel_identifier: 'engagement-panel-structured-description', content: { items: [null, 'section', {}] } }] }]
  }), [])
})

test('examines at most 100 cards in one section without starving the next', () => {
  const portrait = () => rawMusicCard({ imageStyle: 'VIDEO_ATTRIBUTE_IMAGE_STYLE_PORTRAIT' })

  assert.deepEqual(
    parseLocalVideoMusicTracks(videoInfo({ items: [musicSection([...Array.from({ length: 100 }, portrait), rawMusicCard()])] })),
    []
  )
  assert.deepEqual(
    parseLocalVideoMusicTracks(videoInfo({ items: [musicSection([...Array.from({ length: 99 }, portrait), rawMusicCard()])] }))
      .map(track => track.title),
    ['Brighter Now (107315)']
  )
  // A chapters section with more cards than the bound does not spend
  // the music section's bound
  assert.deepEqual(
    parseLocalVideoMusicTracks(videoInfo({
      items: [musicSection(Array.from({ length: 1000 }, portrait)), musicSection([rawMusicCard()])]
    })).map(track => track.title),
    ['Brighter Now (107315)']
  )
})

test('examines at most 100 hero section contents in one section', () => {
  const hero = albumHeroCardSection()
  const [heroCard] = hero.contents

  hero.contents = [...Array.from({ length: 100 }, () => ({})), heroCard]
  assert.deepEqual(parseLocalVideoMusicTracks(videoInfo({ items: [hero] })), [])

  hero.contents = [...Array.from({ length: 99 }, () => ({})), heroCard]
  assert.equal(parseLocalVideoMusicTracks(videoInfo({ items: [hero] }))[0].title, 'Album Title')
})

test('examines at most 32 engagement panels', () => {
  const info = videoInfo({ items: [musicSection([rawMusicCard()])] })
  const [comments, description] = info.page[1].engagement_panels

  info.page[1].engagement_panels = [...Array.from({ length: 31 }, () => comments), description]
  assert.equal(parseLocalVideoMusicTracks(info).length, 1)

  info.page[1].engagement_panels = [...Array.from({ length: 32 }, () => comments), description]
  assert.deepEqual(parseLocalVideoMusicTracks(info), [])
})

test('examines at most 32 structured description sections across types', () => {
  const music = musicSection([rawMusicCard()])

  assert.deepEqual(
    parseLocalVideoMusicTracks(videoInfo({ items: [...Array.from({ length: 32 }, () => chaptersSection), music] })),
    []
  )
  assert.deepEqual(
    parseLocalVideoMusicTracks(videoInfo({ items: [...Array.from({ length: 31 }, () => chaptersSection), music] }))
      .map(track => track.title),
    ['Brighter Now (107315)']
  )
})

test('examines at most 32 hero card body items and 32 metadata parts', () => {
  const heroWith = (mutate) => {
    const hero = albumHeroCardSection()
    mutate(hero.contents[0].body_content.body_content)
    return parseLocalVideoMusicTracks(videoInfo({ items: [hero] }))
  }

  // Body items past the bound are not examined for the metadata
  assert.deepEqual(heroWith(body => {
    body.items = [...Array.from({ length: 32 }, () => ({})), ...body.items]
  }), [])
  assert.equal(heroWith(body => {
    body.items = [...Array.from({ length: 31 }, () => ({})), ...body.items]
  })[0].title, 'Album Title')

  // Metadata parts past the bound are not joined into the title, so
  // empty parts spend it, and a part is cut before the join
  const withParts = parts => heroWith(body => {
    body.items[0].metadata_rows[0].metadata_parts = parts
  })
  const part = text => ({ text: { text } })
  assert.deepEqual(withParts([...Array.from({ length: 32 }, () => part('')), part('Album Title')]), [])
  assert.equal(withParts([...Array.from({ length: 31 }, () => part('')), part('Album Title')])[0].title, 'Album Title')
  assert.equal(withParts([part('x'.repeat(100_000)), part('Album Title')])[0].title.length, 500)
})
