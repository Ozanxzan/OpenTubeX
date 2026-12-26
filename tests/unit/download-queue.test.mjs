import assert from 'node:assert/strict'
import test from 'node:test'

import {
  combineDownloadSpeeds,
  createDownloadFileIndex,
  resumePendingDownload,
  updatePendingDownloadStatuses,
} from '../../src/main/downloadQueue.js'

test('updates only pending download statuses when pausing and resuming the queue', () => {
  const records = new Map([
    [1, { id: 1, status: 'queued' }],
    [2, { id: 2, status: 'paused' }],
    [3, { id: 3, status: 'completed' }],
  ])
  const pendingIds = [1, 2, 3]

  assert.deepEqual(updatePendingDownloadStatuses(records, pendingIds, 'paused'), [records.get(1)])
  assert.equal(records.get(1).status, 'paused')
  assert.equal(records.get(3).status, 'completed')

  assert.deepEqual(updatePendingDownloadStatuses(records, pendingIds, 'queued'), [records.get(1), records.get(2)])
  assert.equal(records.get(1).status, 'queued')
  assert.equal(records.get(2).status, 'queued')
  assert.equal(records.get(3).status, 'completed')
})

test('preserves an individual resume when a restarted download joins a paused queue', () => {
  const record = { id: 5, status: 'paused' }
  const individuallyResumedIds = new Set()

  assert.equal(resumePendingDownload(record, individuallyResumedIds, true), true)
  assert.equal(record.status, 'queued')
  assert.deepEqual([...individuallyResumedIds], [record.id])
})

test('adds the speeds of parallel playlist processes in yt-dlp units', () => {
  assert.equal(combineDownloadSpeeds(['  2.50MiB/s', '512.00KiB/s', null, 'Unknown B/s']), '3.00MiB/s')
  assert.equal(combineDownloadSpeeds([null, 'Unknown B/s']), null)
  assert.equal(combineDownloadSpeeds([`${'9'.repeat(400)}MiB/s`, '1.00MiB/s']), null)
  assert.equal(combineDownloadSpeeds(['0.00B/s']), '0.00B/s')
})

test('records each playlist file once and gives metadata to every file of its video', () => {
  const record = {
    destinations: ['/downloads/first.mp4'],
    files: [{ videoId: 'aaaaaaaaaaa', path: '/downloads/first.mp4' }],
    // A restarted playlist keeps the subtitles its earlier run wrote
    subtitleFiles: ['/downloads/first.en.vtt'],
  }
  const index = createDownloadFileIndex(record)

  assert.equal(index.addDestination('/downloads/first.mp4'), false)
  assert.equal(index.addDestination('/downloads/second.mp4'), true)
  assert.equal(index.addFile({ videoId: 'aaaaaaaaaaa', path: '/downloads/first.mp4' }), false)
  assert.equal(index.addFile({ videoId: 'aaaaaaaaaaa', path: '/downloads/second.mp4' }), true)
  assert.equal(index.hasSubtitle('/downloads/first.en.vtt'), true)
  assert.equal(index.hasSubtitle('/downloads/first.mp4'), true)
  assert.equal(index.addSubtitle('/downloads/first.mp4'), false)
  assert.equal(index.addSubtitle('/downloads/second.en.vtt'), true)
  assert.equal(index.addSubtitle('/downloads/second.en.vtt'), false)

  // Another video landing on a recorded path adds no file, and its metadata
  // must not land on the file already there
  assert.equal(index.addFile({ videoId: 'bbbbbbbbbbb', path: '/downloads/second.mp4' }), false)
  index.applyMetadata('bbbbbbbbbbb', { author: 'Other' })
  index.applyMetadata('aaaaaaaaaaa', { author: 'Channel' })
  assert.deepEqual(record.files.map(file => file.author), ['Channel', 'Channel'])
  assert.deepEqual(record.destinations, ['/downloads/first.mp4', '/downloads/second.mp4'])
  assert.deepEqual(record.subtitleFiles, ['/downloads/first.en.vtt', '/downloads/second.en.vtt'])
})

test('records a large playlist download in full', () => {
  const record = {}
  const index = createDownloadFileIndex(record)
  for (let i = 0; i < 20000; i++) {
    const path = `/downloads/Channel/video-${i}.mp4`
    index.addDestination(path)
    index.addFile({ videoId: `video-${i}`, path })
    index.applyMetadata(`video-${i}`, { author: 'Channel' })
  }
  assert.equal(record.destinations.length, 20000)
  assert.equal(record.files.length, 20000)
  assert.equal(record.files.at(-1).author, 'Channel')
})
