function normalizeSearchText(text) {
  return text.trim().replaceAll(/\s+/g, ' ').toLocaleLowerCase()
}

// Searching re-normalizes and re-joins the whole transcript on every
// keystroke, which for a long video is megabytes of string work per typed
// character. Keep the joined normalized transcript per segments array until
// a segment's text changes; the WeakMap entry dies with the array it indexes,
// so a replaced transcript does not retain its normalized copy.
const transcriptIndexCache = new WeakMap()

function getTranscriptIndex(segments) {
  const cached = transcriptIndexCache.get(segments)
  if (cached !== undefined && cached.rawTexts.length === segments.length) {
    let unchanged = true
    for (let index = 0; index < segments.length; index++) {
      if (segments[index].text !== cached.rawTexts[index]) {
        unchanged = false
        break
      }
    }
    if (unchanged) {
      return cached
    }
  }

  const rawTexts = segments.map(segment => segment.text)
  const normalizedTexts = rawTexts.map(text => normalizeSearchText(text))
  const index = {
    rawTexts,
    normalizedLengths: normalizedTexts.map(text => text.length),
    transcript: normalizedTexts.join(' ')
  }
  transcriptIndexCache.set(segments, index)
  return index
}

export function filterTranscriptSegments(segments, query) {
  const normalizedQuery = normalizeSearchText(query)
  if (normalizedQuery === '') {
    return segments
  }

  const { normalizedLengths, transcript } = getTranscriptIndex(segments)

  // A segment matches when a query occurrence overlaps it, so the occurrence
  // must start in [segmentStart - query.length + 1, segmentEnd). Keeping only
  // the earliest occurrence at or after that lower bound decides the segment,
  // and jumping straight to the next segment's lower bound skips every
  // occurrence inside an already matched segment in one native scan instead
  // of materializing all of them, which for a query like "a" in a long
  // transcript is one object per character on every keystroke.
  const matchedSegments = []
  let matchStart = transcript.indexOf(normalizedQuery)
  let segmentStart = 0

  for (const [index, segment] of segments.entries()) {
    const segmentEnd = segmentStart + normalizedLengths[index]
    const earliestStart = segmentStart - normalizedQuery.length + 1

    if (matchStart !== -1 && matchStart < earliestStart) {
      matchStart = transcript.indexOf(normalizedQuery, earliestStart)
    }
    if (matchStart !== -1 && matchStart < segmentEnd) {
      matchedSegments.push(segment)
    }

    segmentStart = segmentEnd + 1
  }

  return matchedSegments
}
