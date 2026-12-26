import { YTNodes } from 'youtubei.js'
import { limitMediaList, MAX_DESCRIPTION_SECTIONS, MAX_ENGAGEMENT_PANELS, MAX_SUMMARY_PARAGRAPHS, MAX_WATCH_RESULTS } from '../../mediaLimits.js'
import { boundEntryTextValue, MAX_ENTRY_DESCRIPTION_LENGTH } from './api/invidious-feed-parsers.js'

/**
 * Extract YouTube's summary of a video from its parsed watch-next response,
 * excluding the summaries of recommendations.
 * @param {any} next
 * @returns {string[]}
 */
export function parseLocalVideoSummary(next) {
  const contents = next?.contents
  const node = contents?.is_node ? contents.item() : null
  const watch = node?.is(YTNodes.TwoColumnWatchNextResults) ? node : null
  const description = limitMediaList(next?.engagement_panels, MAX_ENGAGEMENT_PANELS).find(panel =>
    panel?.panel_identifier === 'engagement-panel-structured-description'
  )?.content
  const items = [...limitMediaList(watch?.results, MAX_WATCH_RESULTS), ...limitMediaList(description?.items, MAX_DESCRIPTION_SECTIONS)]
  const summary = items.find(item =>
    item.type === 'ExpandableMetadata' && item.expanded_content?.type === 'VideoSummaryContentView'
  )?.expanded_content

  // Only the first paragraphs are examined, like the results and panels
  // above, so an absurd summary is not swept or rendered whole
  return limitMediaList(summary?.paragraphs, MAX_SUMMARY_PARAGRAPHS)
    .map(paragraph => boundEntryTextValue(paragraph.text?.text?.trim(), MAX_ENTRY_DESCRIPTION_LENGTH))
    .filter(text => typeof text === 'string' && text.length > 0)
}
