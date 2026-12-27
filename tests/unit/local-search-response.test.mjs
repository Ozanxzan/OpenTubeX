import assert from 'node:assert/strict'
import test from 'node:test'
import { YT } from 'youtubei.js'

import { loadLocalApi } from '../helpers/local-api.mjs'

const { handleSearchResponse: normalize } = await loadLocalApi({ parseListItem: item => item })

function searchResponse(items) {
  return new YT.Search({}, {
    data: {
      contents: {
        twoColumnSearchResultsRenderer: {
          primaryContents: {
            sectionListRenderer: {
              contents: [
                { itemSectionRenderer: { contents: items } }
              ]
            }
          }
        }
      }
    }
  })
}

test('preserves YouTube age-confirmation search notices through the real parser', () => {
  const response = searchResponse([{
    backgroundPromoRenderer: {
      title: { runs: [{ text: 'Confirm your age' }] },
      bodyText: { runs: [{ text: 'These results may be inappropriate for some users.' }] },
      icon: { iconType: 'EMPTY_SEARCH' },
      ctaButton: {
        buttonRenderer: {
          text: { runs: [{ text: 'Sign in' }] },
          navigationEndpoint: { signInEndpoint: { hack: true } }
        }
      }
    }
  }])
  const result = normalize(response)
  assert.equal(result.results.length, 0)
  assert.equal(result.continuationData, null)
  assert.equal(result.searchNotice?.title, 'Confirm your age')
  assert.equal(result.searchNotice?.body, 'These results may be inappropriate for some users.')
  assert.equal(result.searchNotice?.requiresAuthentication, true)
})

test('identifies a localized sign-in notice without matching English text', () => {
  const result = normalize(searchResponse([{
    backgroundPromoRenderer: {
      title: { simpleText: 'Bestätige dein Alter' },
      bodyText: { simpleText: 'Diese Ergebnisse sind möglicherweise unangemessen.' },
      ctaButton: { buttonRenderer: { navigationEndpoint: { signInEndpoint: {} } } }
    }
  }]))
  assert.equal(result.searchNotice.title, 'Bestätige dein Alter')
  assert.equal(result.searchNotice.requiresAuthentication, true)
})

test('keeps genuine empty searches separate from authentication notices', () => {
  const result = normalize(searchResponse([]))
  assert.equal(result.results.length, 0)
  assert.equal(result.searchNotice, null)
})

test('does not offer authentication for unrelated YouTube search notices', () => {
  const result = normalize(searchResponse([{
    backgroundPromoRenderer: {
      title: { simpleText: 'No results found' }, bodyText: { simpleText: 'Try a different search.' }
    }
  }]))
  assert.equal(result.searchNotice.requiresAuthentication, false)
})

test('examines only a page of an oversized local search response', () => {
  const items = Array.from({ length: 150 }, (_, index) => ({
    videoRenderer: { videoId: `video-${index}`, title: { runs: [{ text: `Video ${index}` }] } }
  }))
  const result = normalize(searchResponse(items))
  // A search page holds a few dozen entries, like an Invidious page;
  // entries past the page bound are not parsed or rendered whole.
  assert.equal(result.results.length, 100)
  assert.equal(result.results[0].video_id, 'video-0')
  assert.equal(result.results[99].video_id, 'video-99')
})

test('parses a search continuation that has no header, as YouTube sends to mobile browsers', () => {
  const response = new YT.Search({}, {
    data: {
      onResponseReceivedCommands: [{
        appendContinuationItemsAction: {
          continuationItems: [{
            itemSectionRenderer: {
              contents: [{ videoRenderer: { videoId: 'AAAAAAAAAAA', title: { runs: [{ text: 'Placeholder video' }] } } }]
            }
          }]
        }
      }]
    }
  })
  const result = normalize(response)
  assert.equal(result.results.length, 1)
  assert.equal(result.results[0].video_id, 'AAAAAAAAAAA')
})
