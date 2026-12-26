import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

const downloads = read('src/renderer/views/Downloads/Downloads.vue')
const downloadsCss = read('src/renderer/views/Downloads/Downloads.css')
const ytDlpDownloads = read('src/main/ytDlpDownloads.js')
const automaticDownloads = read('src/renderer/helpers/automaticDownloads.js')

// Nothing caps the queue: automatic downloads enqueue every matching video
// and playlist downloads queue whole playlists, so the queued section can
// hold far more rows than a window shows. Canceled records are trimmed to
// 200 only in the saved history; the in-memory records the page renders
// keep every cancellation of the session. Both sections mounted every row
// at once, unlike the finished rows, which window, and the pinned rows in
// the side navigation, which page in by sentinel.
test('queued and canceled downloads render a page at a time', () => {
  assert.match(automaticDownloads, /for \(const video of candidates\) \{/)
  assert.match(ytDlpDownloads, /const MAX_SAVED_FILELESS_DOWNLOAD_RECORDS = 200/)
  assert.match(ytDlpDownloads, /const savedRecords = records\.filter/)

  assert.match(downloads, /v-for="\(download, index\) in displayedQueuedDownloads"/)
  assert.match(downloads, /v-for="\(download, index\) in displayedCanceledDownloads"/)
  assert.doesNotMatch(downloads, /v-for="\(download, index\) in queuedDownloads"/)
  assert.doesNotMatch(downloads, /v-for="download in canceledDownloads"/)

  assert.match(downloads, /const DOWNLOADS_PER_PAGE = 50/)
  assert.match(downloads, /displayedQueuedDownloads = computed\(\(\) => queuedDownloads\.value\.slice\(0, queuedLimit\.value\)\)/)
  assert.match(downloads, /displayedCanceledDownloads = computed\(\(\) => canceledDownloads\.value\.slice\(0, canceledLimit\.value\)\)/)
  assert.match(downloadsCss, /\.downloadLoadSentinel \{\s*block-size: 1px;/)
})

// The sections sit far apart with the finished section between them, so
// each pages on its own limit and sentinel; scrolling one must not render
// more of the other, and a shared sentinel key would let one sentinel
// reuse the other's element and its spent observer. The callbacks are
// named functions, so their identity stays stable and the visibility
// directive does not restart its observer on every render.
test('each paged section grows only itself', () => {
  assert.match(downloads, /v-if="hasMoreQueuedDownloads"/)
  assert.match(downloads, /v-if="hasMoreCanceledDownloads"/)
  const sentinelKeys = [...downloads.matchAll(/:key="`(\w+)-\$\{\w+Limit\}`"/g)].map(match => match[1])
  assert.deepEqual(sentinelKeys, ['queued', 'canceled'])
  assert.match(downloads, /v-visibility="\{ callback: onQueuedVisibilityChanged \}"/)
  assert.match(downloads, /v-visibility="\{ callback: onCanceledVisibilityChanged \}"/)
  assert.match(downloads, /function onQueuedVisibilityChanged\(isVisible\) \{\s*if \(isVisible\) queuedLimit\.value \+= DOWNLOADS_PER_PAGE/)
  assert.match(downloads, /function onCanceledVisibilityChanged\(isVisible\) \{\s*if \(isVisible\) canceledLimit\.value \+= DOWNLOADS_PER_PAGE/)
  assert.match(downloads, /import \{ vVisibility \} from '\.\.\/\.\.\/directives\/vVisibility\.js'/)
})

// Row actions and counts keep working on the full lists: the queue
// position and move bounds count every queued download, not just the
// rendered page, and the bulk actions still see all of them.
test('paging keeps row actions and section counts on the full lists', () => {
  assert.match(downloads, /v-if="queuedDownloads\.length > 0"/)
  assert.match(downloads, /v-if="canceledDownloads\.length > 0"/)
  assert.match(downloads, /:queue-position="index \+ 1"/)
  assert.match(downloads, /:can-move-later="index < queuedDownloads\.length - 1"/)
  assert.match(downloads, /@move="onQueuedMove\(download, index, \$event\)"/)
  // A pointer move later on the last rendered row can happen without focus
  // reaching it, so the move itself grows the page or the row would swap
  // past the rendered slice and vanish.
  assert.match(downloads, /function onQueuedMove\(download, index, direction\) \{\s*\/\/[^\n]*\n(?:\s*\/\/[^\n]*\n)*\s*if \(direction > 0\) onQueuedRowFocus\(index\)\s*controlDownload\(download\.id, 'move', direction\)/)
  assert.match(downloads, /@clear="clearDownload\(download\.id\)"/)
  assert.match(downloads, /@retry="retryDownload\(download\)"/)
})

// Keyboard focus reaching the last rendered row grows only that section
// while it still has unrendered rows, so tabbing on lands on the next row
// instead of skipping past it to the following section.
test('focus on the last rendered row loads the next page', () => {
  assert.match(downloads, /@focusin="onQueuedRowFocus\(index\)"/)
  assert.match(downloads, /@focusin="onCanceledRowFocus\(index\)"/)
  assert.match(downloads, /if \(index === displayedQueuedDownloads\.value\.length - 1 && hasMoreQueuedDownloads\.value\)/)
  assert.match(downloads, /if \(index === displayedCanceledDownloads\.value\.length - 1 && hasMoreCanceledDownloads\.value\)/)
})

// A grown limit does not outlive its list: an emptied section and the
// closed cached window both start from the first page again, instead of
// mounting a whole new batch at the old limit.
test('paged sections reset to the first page', () => {
  assert.match(downloads, /watch\(\(\) => queuedDownloads\.value\.length, count => \{\s*if \(count === 0\) queuedLimit\.value = DOWNLOADS_PER_PAGE/)
  assert.match(downloads, /watch\(\(\) => canceledDownloads\.value\.length, count => \{\s*if \(count === 0\) canceledLimit\.value = DOWNLOADS_PER_PAGE/)
  assert.match(downloads, /queuedLimit\.value = DOWNLOADS_PER_PAGE\s*canceledLimit\.value = DOWNLOADS_PER_PAGE/)
})
