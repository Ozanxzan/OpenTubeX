function normalizeSearchText(text) {
  return text.trim().replaceAll(/\s+/g, ' ').toLocaleLowerCase()
}

export function filterTranscriptSegments(segments, query) {
  const normalizedQuery = normalizeSearchText(query)
  if (normalizedQuery === '') {
    return segments
  }

  const normalizedTexts = segments.map(segment => normalizeSearchText(segment.text))
  const transcript = normalizedTexts.join(' ')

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
    const segmentEnd = segmentStart + normalizedTexts[index].length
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
