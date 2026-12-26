import assert from 'node:assert/strict'
import test from 'node:test'

import { YTNodes } from 'youtubei.js'

import { parseLocalVideoGames } from '../../src/renderer/helpers/video-games.js'

/**
 * Shape captured from a real `/next` response (video PzHN73RQPQs).
 * @param {object} [overrides]
 */
function rawGamesSection(overrides = {}) {
  return {
    headerTitle: 'Games',
    videoAttributeViewModels: [
      {
        videoAttributeViewModel: {
          image: {
            sources: [
              { url: 'https://yt3.ggpht.com/boxart=s112-w80-h112', width: 80, height: 112 },
              { url: 'https://yt3.ggpht.com/boxart=s224-w160-h224', width: 160, height: 224 }
            ]
          },
          imageStyle: 'VIDEO_ATTRIBUTE_IMAGE_STYLE_PORTRAIT',
          title: 'Hytale',
          subtitle: '2026',
          orientation: 'VIDEO_ATTRIBUTE_ORIENTATION_HORIZONTAL',
          onTap: {
            innertubeCommand: {
              browseEndpoint: { browseId: 'UCgQN2C6x-1AobLFMpewpAZw' }
            }
          },
          ...overrides
        }
      }
    ]
  }
}

/**
 * @param {object} options
 * @param {string} [options.category]
 * @param {import('youtubei.js').Helpers.YTNode[]} [options.items]
 * @param {string} [options.panelIdentifier]
 */
function videoInfo(options) {
  const { items = [], panelIdentifier = 'engagement-panel-structured-description' } = options

  // an explicit `category: undefined` has to survive, so it can't be a destructuring default
  const category = 'category' in options ? options.category : 'Gaming'

  return {
    basic_info: { category },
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

test('extracts the game, its release year, box art and channel', () => {
  const section = new YTNodes.VideoAttributesSectionView(rawGamesSection())

  assert.deepEqual(parseLocalVideoGames(videoInfo({ items: [section] })), [
    {
      title: 'Hytale',
      subtitle: '2026',
      // the largest box art, youtubei.js sorts the thumbnails descending
      thumbnail: 'https://yt3.ggpht.com/boxart=s224-w160-h224',
      channelId: 'UCgQN2C6x-1AobLFMpewpAZw'
    }
  ])
})

test('ignores the games section on videos that are not categorised as gaming', () => {
  const section = new YTNodes.VideoAttributesSectionView(rawGamesSection())

  assert.deepEqual(parseLocalVideoGames(videoInfo({ category: 'Music', items: [section] })), [])
  assert.deepEqual(parseLocalVideoGames(videoInfo({ category: undefined, items: [section] })), [])
})

test('handles a video without a structured description', () => {
  assert.deepEqual(parseLocalVideoGames(videoInfo({ panelIdentifier: 'engagement-panel-searchable-transcript' })), [])
  assert.deepEqual(parseLocalVideoGames({ basic_info: { category: 'Gaming' }, page: [{}, {}] }), [])
})

test('keeps a game that has no box art or channel', () => {
  const section = new YTNodes.VideoAttributesSectionView(rawGamesSection({
    image: { contentPreviewImageViewModel: {} },
    subtitle: undefined,
    onTap: undefined
  }))

  assert.deepEqual(parseLocalVideoGames(videoInfo({ items: [section] })), [
    {
      title: 'Hytale',
      subtitle: '',
      thumbnail: '',
      channelId: undefined
    }
  ])
})

test('extracts every game of a video that lists more than one', () => {
  const raw = rawGamesSection()
  raw.videoAttributeViewModels.push({
    videoAttributeViewModel: {
      image: { sources: [{ url: 'https://yt3.ggpht.com/other=s224', width: 160, height: 224 }] },
      title: 'Minecraft',
      subtitle: '2011',
      onTap: { innertubeCommand: { browseEndpoint: { browseId: 'UCq6aw03lNILzV96UvEAASfQ' } } }
    }
  })

  const games = parseLocalVideoGames(videoInfo({ items: [new YTNodes.VideoAttributesSectionView(raw)] }))

  assert.deepEqual(games.map(game => game.title), ['Hytale', 'Minecraft'])
  assert.equal(games[1].channelId, 'UCq6aw03lNILzV96UvEAASfQ')
})

test('ignores the people mentioned in a gaming video', () => {
  const raw = rawGamesSection({ imageStyle: 'VIDEO_ATTRIBUTE_IMAGE_STYLE_SQUARE', title: 'Example Person', onTap: undefined })
  raw.headerTitle = 'People mentioned'

  assert.deepEqual(parseLocalVideoGames(videoInfo({ items: [new YTNodes.VideoAttributesSectionView(raw)] })), [])
})

test('cuts absurd game title and subtitle text', () => {
  const big = 'x'.repeat(200_000)
  const section = new YTNodes.VideoAttributesSectionView(rawGamesSection({ title: big, subtitle: big }))

  const [game] = parseLocalVideoGames(videoInfo({ items: [section] }))
  assert.equal(game.title.length, 500)
  assert.equal(game.subtitle.length, 500)
})

test('keeps at most 100 games across sections', () => {
  const section = (offset, count) => new YTNodes.VideoAttributesSectionView({
    headerTitle: 'Games',
    videoAttributeViewModels: Array.from({ length: count }, (_, index) => ({
      videoAttributeViewModel: {
        image: { sources: [{ url: 'https://example.com/boxart.jpg', width: 160, height: 224 }] },
        imageStyle: 'VIDEO_ATTRIBUTE_IMAGE_STYLE_PORTRAIT',
        title: `Game ${offset + index}`,
        subtitle: '2026',
        onTap: { innertubeCommand: {} }
      }
    }))
  })

  const games = parseLocalVideoGames(videoInfo({ items: [section(0, 80), section(80, 80)] }))
  assert.equal(games.length, 100)
  assert.equal(games.at(-1).title, 'Game 99')
})

test('examines at most 32 structured description sections across types', () => {
  const people = () => new YTNodes.VideoAttributesSectionView(
    rawGamesSection({ imageStyle: 'VIDEO_ATTRIBUTE_IMAGE_STYLE_SQUARE', title: 'Example Person', onTap: undefined })
  )
  const games = new YTNodes.VideoAttributesSectionView(rawGamesSection())

  assert.deepEqual(parseLocalVideoGames(videoInfo({ items: [...Array.from({ length: 32 }, people), games] })), [])
  assert.deepEqual(
    parseLocalVideoGames(videoInfo({ items: [...Array.from({ length: 31 }, people), games] })).map(game => game.title),
    ['Hytale']
  )
})

test('examined non-games items spend the games item budget', () => {
  const section = (title, imageStyle, count) => new YTNodes.VideoAttributesSectionView({
    headerTitle: title,
    videoAttributeViewModels: Array.from({ length: count }, (_, index) => ({
      videoAttributeViewModel: {
        image: { sources: [{ url: 'https://example.com/image.jpg', width: 160, height: 224 }] },
        imageStyle,
        title: `${title} ${index}`,
        subtitle: '2026',
        onTap: { innertubeCommand: {} }
      }
    }))
  })

  const games = parseLocalVideoGames(videoInfo({
    items: [
      section('People mentioned', 'VIDEO_ATTRIBUTE_IMAGE_STYLE_SQUARE', 80),
      section('Games', 'VIDEO_ATTRIBUTE_IMAGE_STYLE_PORTRAIT', 80)
    ]
  }))
  assert.equal(games.length, 20)
  assert.equal(games.at(-1).title, 'Games 19')
  assert.deepEqual(parseLocalVideoGames(videoInfo({
    items: [
      section('People mentioned', 'VIDEO_ATTRIBUTE_IMAGE_STYLE_SQUARE', 100),
      section('Games', 'VIDEO_ATTRIBUTE_IMAGE_STYLE_PORTRAIT', 1)
    ]
  })), [])
})
