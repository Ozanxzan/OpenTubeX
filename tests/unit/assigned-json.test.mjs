import assert from 'node:assert/strict'
import test from 'node:test'

import { extractAssignedJsonObject } from '../../src/renderer/helpers/assigned-json.js'

test('extracts a multiline assigned JSON object', () => {
  const json = `{
    "videoDetails": {
      "isLive": true,
      "isLiveContent": false
    }
  }`

  assert.equal(
    extractAssignedJsonObject(`ytInitialPlayerResponse = ${json};`, 'ytInitialPlayerResponse'),
    json
  )
})

test('ignores braces and assignment terminators inside JSON strings', () => {
  const json = JSON.stringify({
    message: 'contains }; and { braces',
    escaped: 'a quote: " and a slash: \\',
    nested: { isLive: true }
  })

  assert.equal(
    extractAssignedJsonObject(`ytInitialPlayerResponse = ${json}; nextCall();`, 'ytInitialPlayerResponse'),
    json
  )
})

test('returns no object for missing or incomplete assignments', () => {
  assert.equal(extractAssignedJsonObject('const other = {};', 'ytInitialPlayerResponse'), undefined)
  assert.equal(extractAssignedJsonObject('ytInitialPlayerResponse = {"open": true', 'ytInitialPlayerResponse'), undefined)
})

test('extracts the bracket assignment form and skips longer identifiers', () => {
  const json = '{"contents":{"title":"code }; inside"}}'
  assert.equal(
    extractAssignedJsonObject(`window["ytInitialData"] = ${json};`, 'ytInitialData'),
    json
  )
  assert.equal(
    extractAssignedJsonObject(`var xytInitialData = {"fake":true}; var ytInitialData = ${json};`, 'ytInitialData'),
    json
  )
  assert.equal(
    extractAssignedJsonObject('"ytInitialData" = {"fake":true};', 'ytInitialData'),
    undefined
  )
  assert.equal(
    extractAssignedJsonObject(`foo["ytInitialData"] = {"fake":true}; var ytInitialData = ${json};`, 'ytInitialData'),
    json
  )
  assert.equal(
    extractAssignedJsonObject(`"ytInitialData"] = {"fake":true}; var ytInitialData = ${json};`, 'ytInitialData'),
    json
  )
  assert.equal(
    extractAssignedJsonObject(`window["ytInitialData'] = {"fake":true}; var ytInitialData = ${json};`, 'ytInitialData'),
    json
  )
})

test('skips non-assignment occurrences before the player response', () => {
  const json = '{"videoDetails":{"isLive":true}}'
  const source = `"ytInitialPlayerResponse is documented here"; ytInitialPlayerResponse = ${json};`

  assert.equal(extractAssignedJsonObject(source, 'ytInitialPlayerResponse'), json)
})
