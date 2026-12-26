import assert from 'node:assert/strict'
import test from 'node:test'

import { YTNodes } from 'youtubei.js'

import { parseLocalVideoDescriptionSections } from '../../src/renderer/helpers/video-description-sections.js'

/**
 * @param {string} category
 * @param {import('youtubei.js').Helpers.YTNode[]} items
 */
function videoInfo(category, items) {
  return {
    basic_info: { category },
    page: [{}, { engagement_panels: [{ panel_identifier: 'engagement-panel-structured-description', content: { items } }] }]
  }
}

// Shapes captured from real `/next` responses
const peopleSection = new YTNodes.VideoAttributesSectionView({
  headerTitle: 'People mentioned',
  headerSubtitle: '1 person',
  videoAttributeViewModels: [{
    videoAttributeViewModel: {
      image: { sources: [{ url: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:example' }] },
      imageStyle: 'VIDEO_ATTRIBUTE_IMAGE_STYLE_SQUARE',
      title: 'Example Person',
      subtitle: 'Example occupation (born 1970)',
      orientation: 'VIDEO_ATTRIBUTE_ORIENTATION_VERTICAL',
      onTap: { innertubeCommand: {} }
    }
  }]
})

const podcastSection = new YTNodes.VideoDescriptionCourseSection({
  sectionTitle: { simpleText: 'Explore the podcast' },
  mediaLockups: [{
    structuredDescriptionPlaylistLockupRenderer: {
      thumbnail: {
        thumbnails: [
          { url: 'https://i.ytimg.com/pl_c/PLexample/square_720.jpg', width: 720, height: 720 },
          { url: 'https://i.ytimg.com/pl_c/PLexample/square_240.jpg', width: 240, height: 240 }
        ]
      },
      title: { simpleText: 'Example Podcast' },
      shortBylineText: { simpleText: 'Example Channel' },
      videoCountShortText: { runs: [{ text: '1,234' }, { text: ' episodes' }] },
      navigationEndpoint: {
        commandMetadata: { webCommandMetadata: { url: '/playlist?list=PLexample', webPageType: 'WEB_PAGE_TYPE_PLAYLIST' } },
        browseEndpoint: { browseId: 'VLPLexample' }
      }
    }
  }]
})

test('extracts the people mentioned and the podcast of a video, also on gaming videos', () => {
  assert.deepEqual(parseLocalVideoDescriptionSections(videoInfo('Gaming', [peopleSection, podcastSection])), [
    {
      title: 'People mentioned',
      items: [{
        title: 'Example Person',
        details: ['Example occupation (born 1970)'],
        thumbnail: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:example',
        playlistId: undefined
      }]
    },
    {
      title: 'Explore the podcast',
      items: [{
        title: 'Example Podcast',
        details: ['Example Channel', '1,234 episodes'],
        thumbnail: 'https://i.ytimg.com/pl_c/PLexample/square_240.jpg',
        playlistId: 'PLexample'
      }]
    }
  ])
})

test('cuts absurd section, item, and detail text', () => {
  const big = 'x'.repeat(200_000)
  const people = new YTNodes.VideoAttributesSectionView({
    headerTitle: big,
    videoAttributeViewModels: [{
      videoAttributeViewModel: {
        image: { sources: [{ url: 'https://example.com/person.jpg' }] },
        imageStyle: 'VIDEO_ATTRIBUTE_IMAGE_STYLE_SQUARE',
        title: big,
        subtitle: big,
        onTap: { innertubeCommand: {} }
      }
    }]
  })
  const podcast = new YTNodes.VideoDescriptionCourseSection({
    sectionTitle: { simpleText: big },
    mediaLockups: [{
      structuredDescriptionPlaylistLockupRenderer: {
        thumbnail: { thumbnails: [{ url: 'https://example.com/podcast.jpg', width: 240, height: 240 }] },
        title: { simpleText: big },
        shortBylineText: { simpleText: big },
        videoCountShortText: { simpleText: big },
        navigationEndpoint: { browseEndpoint: { browseId: 'VLPLexample' } }
      }
    }]
  })

  const sections = parseLocalVideoDescriptionSections(videoInfo('Music', [people, podcast]))
  assert.deepEqual(sections.map(section => section.title.length), [500, 500])
  assert.deepEqual(sections.flatMap(section => section.items.map(item => item.title.length)), [500, 500])
  assert.deepEqual(sections.flatMap(section => section.items.flatMap(item => item.details.map(detail => detail.length))), [500, 500, 500])
})

test('keeps at most 100 section items across sections', () => {
  const people = new YTNodes.VideoAttributesSectionView({
    headerTitle: 'People mentioned',
    videoAttributeViewModels: Array.from({ length: 80 }, (_, index) => ({
      videoAttributeViewModel: {
        image: { sources: [{ url: 'https://example.com/person.jpg' }] },
        imageStyle: 'VIDEO_ATTRIBUTE_IMAGE_STYLE_SQUARE',
        title: `Person ${index}`,
        subtitle: 'Example occupation',
        onTap: { innertubeCommand: {} }
      }
    }))
  })
  const podcast = new YTNodes.VideoDescriptionCourseSection({
    sectionTitle: { simpleText: 'Explore the podcast' },
    mediaLockups: Array.from({ length: 80 }, (_, index) => ({
      structuredDescriptionPlaylistLockupRenderer: {
        thumbnail: { thumbnails: [{ url: 'https://example.com/podcast.jpg', width: 240, height: 240 }] },
        title: { simpleText: `Podcast ${index}` },
        shortBylineText: { simpleText: 'Example Channel' },
        videoCountShortText: { simpleText: '1 episode' },
        navigationEndpoint: { browseEndpoint: { browseId: `VLPLexample${index}` } }
      }
    }))
  })

  const sections = parseLocalVideoDescriptionSections(videoInfo('Music', [people, podcast]))
  assert.deepEqual(sections.map(section => section.items.length), [80, 20])
  assert.equal(sections[1].items.at(-1).title, 'Podcast 19')
})

test('examined games items spend the section item budget', () => {
  const section = (title, imageStyle, count) => new YTNodes.VideoAttributesSectionView({
    headerTitle: title,
    videoAttributeViewModels: Array.from({ length: count }, (_, index) => ({
      videoAttributeViewModel: {
        image: { sources: [{ url: 'https://example.com/image.jpg' }] },
        imageStyle,
        title: `${title} ${index}`,
        subtitle: 'Example',
        onTap: { innertubeCommand: {} }
      }
    }))
  })

  const sections = parseLocalVideoDescriptionSections(videoInfo('Gaming', [
    section('Games', 'VIDEO_ATTRIBUTE_IMAGE_STYLE_PORTRAIT', 80),
    section('People mentioned', 'VIDEO_ATTRIBUTE_IMAGE_STYLE_SQUARE', 80)
  ]))
  assert.deepEqual(sections.map(section => section.items.length), [20])
})

test('examines at most 32 structured description sections across types', () => {
  const emptyCourse = () => new YTNodes.VideoDescriptionCourseSection({
    sectionTitle: { simpleText: 'Explore the podcast' },
    mediaLockups: []
  })

  // Sections of another type spend the bound too, so the people
  // section past it is not reached however few items precede it
  assert.deepEqual(
    parseLocalVideoDescriptionSections(videoInfo('Music', [...Array.from({ length: 32 }, emptyCourse), peopleSection])),
    []
  )
  const sections = parseLocalVideoDescriptionSections(
    videoInfo('Music', [...Array.from({ length: 31 }, emptyCourse), peopleSection])
  )
  assert.deepEqual(sections.map(section => section.title), ['People mentioned'])
})
