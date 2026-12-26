import sax from 'sax'
import { extractAssignedJsonObject } from '../assigned-json.js'
import { getLocalPremiereState } from '../premiere.js'
import { dateTimestamp } from '../../../platforms/normalize.js'

export { isRssUpcomingPremiereCandidate } from '../premiere.js'

// A channel feed lists the latest uploads, about fifteen entries. An
// instance answering with far more would otherwise be cached whole and
// swept entry by entry, premiere lookups included, so only the first
// entries are kept. Titles and the channel name render in cards and are
// cut like other feed titles and names; the cut can split an emoji, whose
// orphaned half is not text.
const MAX_SUBSCRIPTION_RSS_ENTRIES = 100
const MAX_RSS_TITLE_LENGTH = 500
const MAX_RSS_NAME_LENGTH = 200

function capRssText(text, maxLength) {
  return text.slice(0, maxLength).replace(/[\uD800-\uDBFF]$/, '')
}

/** Parse feed entries without DOM access or network enrichment. */
export function parseSubscriptionRss(rss, channelId) {
  const parser = sax.parser(true, { xmlns: true })
  const stack = []
  const videos = []
  let entry = null
  let name = null
  let feed = false
  let sawEntry = false
  parser.onopentag = node => {
    stack.push({ ...node, text: '' })
    if (stack.length === 1) {
      if (node.local !== 'feed') throw new Error('Invalid subscription RSS root')
      feed = true
    }
    if (node.local === 'entry' && stack.length === 2) entry = { viewCount: null }
    if (entry && node.local === 'statistics') {
      const views = Number.parseInt(node.attributes.views?.value, 10)
      if (Number.isFinite(views) && views >= 0) entry.viewCount = views
    }
    // Channel upload feeds link Shorts to /shorts/ instead of the watch page.
    if (entry && node.local === 'link' && stack.length === 3 && node.attributes.href?.value.startsWith('https://www.youtube.com/shorts/')) {
      entry.isShort = true
    }
  }
  parser.ontext = parser.oncdata = text => {
    if (stack.length) stack.at(-1).text += text
  }
  parser.onclosetag = () => {
    const node = stack.pop()
    if (entry) {
      if (node.local === 'videoId') entry.videoId = node.text.trim()
      if (node.local === 'title' && stack.at(-1)?.local === 'entry') entry.title = capRssText(node.text, MAX_RSS_TITLE_LENGTH)
      // dateTimestamp rejects a day the month doesn't have instead of
      // rolling it into the next month as Date.parse does; the text is
      // trimmed as the video ID is, because Date.parse rejects an ISO
      // date padded with the white space a pretty-printed feed adds
      if (node.local === 'published') entry.published = dateTimestamp(node.text.trim())
      if (node.local === 'entry' && stack.length === 1) {
        sawEntry = true
        // One malformed entry, such as an unparseable or impossible
        // publication date, is skipped like an entry whose video ID is far
        // longer than the eleven characters a real one has, instead of
        // failing the channel's whole feed
        if (videos.length < MAX_SUBSCRIPTION_RSS_ENTRIES &&
          entry.videoId && entry.videoId.length <= 64 &&
          typeof entry.title === 'string' && Number.isFinite(entry.published)) {
          videos.push(entry)
        }
        entry = null
      }
    } else if (node.local === 'name' && stack.at(-1)?.local === 'author') name = capRssText(node.text, MAX_RSS_NAME_LENGTH)
  }
  // sax rejects white space before an XML declaration.
  parser.write(rss.trim()).close()
  // A feed whose entries are all malformed is a broken response, not a
  // channel without videos, so it still fails and the caller keeps its cache
  if (!feed || name === null || (sawEntry && videos.length === 0)) throw new Error('Invalid subscription RSS feed')
  return {
    name,
    videos: videos.map(video => ({ ...video, authorId: channelId, author: name, type: 'video', lengthSeconds: '0:00', isRSS: true }))
  }
}

/** RSS does not identify upcoming videos; inspect the same watch-page fields in either process. */
export function parseRssUpcomingInfo(html) {
  // The video's own broadcast details, unlike the `isLive` of recommended videos
  if (!/"isUpcoming"\s*:\s*true/.test(html)) return { isUpcoming: false, isLive: /"isLiveNow"\s*:\s*true/.test(html) }
  const scheduledStart = html.match(/"scheduledStartTime"\s*:\s*"(\d+)"/)
  const playerResponse = extractAssignedJsonObject(html, 'ytInitialPlayerResponse')
  let isPremiere
  if (playerResponse) {
    try { isPremiere = getLocalPremiereState(JSON.parse(playerResponse).videoDetails) } catch {
      // The upcoming flag remains useful when the embedded player data is malformed.
    }
  }
  return {
    isUpcoming: true,
    isPremiere,
    premiereDate: scheduledStart && Number(scheduledStart[1]) > 0 && Number.isFinite(new Date(Number(scheduledStart[1]) * 1000).getTime())
      ? new Date(Number(scheduledStart[1]) * 1000)
      : undefined
  }
}
