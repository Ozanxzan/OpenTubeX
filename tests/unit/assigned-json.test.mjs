import assert from 'node:assert/strict'
import test from 'node:test'

import { extractAssignedJsonObject, extractCallJsonObject } from '../../src/renderer/helpers/assigned-json.js'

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

test('extracts call objects past terminators inside their strings', () => {
  const config = JSON.stringify({
    note: 'code }); and { braces',
    escaped: 'a quote: " and a slash: \\',
    nested: { PLAYER_JS_URL: '/s/player/abc/player_ias.vflset/en_US/base.js' }
  })
  assert.equal(extractCallJsonObject(`ytcfg.set(${config}); nextCall();`, 'ytcfg.set'), config)
  assert.equal(extractCallJsonObject(`window.ytcfg.set( ${config} );`, 'ytcfg.set'), config)

  const challenge = JSON.stringify({ challenge: 'x }) y', nested: { ok: true } })
  assert.equal(extractCallJsonObject(`window.ytAtN(${challenge});`, 'window.ytAtN'), challenge)
  // The attestation data is loose JSON, so its strings may be single-quoted
  const loose = "{'challenge':'x }) y'}"
  assert.equal(extractCallJsonObject(`window.ytAtN(${loose});`, 'window.ytAtN'), loose)
})

test('skips lookalike calls before the real config and challenge calls', () => {
  const config = '{"INNERTUBE_CONTEXT":{}}'
  assert.equal(
    extractCallJsonObject(`xytcfg.set({"fake":true}); foo.ytcfg.set({"fake":true}); foo . ytcfg.set({"fake":true}); x.window.ytcfg.set({"fake":true}); "ytcfg.set({\\"fake\\":true});"; ytcfg.set('KEY', {}); ytcfg.set(${config});`, 'ytcfg.set'),
    config
  )
  // The global object's other names are the same call, not lookalikes
  assert.equal(extractCallJsonObject(`globalThis.ytcfg.set(${config});`, 'ytcfg.set'), config)
  assert.equal(extractCallJsonObject(`self.ytcfg.set(${config});`, 'ytcfg.set'), config)
  const challenge = '{"challenge":"c"}'
  assert.equal(
    extractCallJsonObject(`foo.window.ytAtN({"fake":true}); xwindow.ytAtN({"fake":true}); window.ytAtN(${challenge});`, 'window.ytAtN'),
    challenge
  )
  assert.equal(extractCallJsonObject(`globalThis.window.ytAtN(${challenge});`, 'window.ytAtN'), challenge)
})

test('returns no call object for missing, incomplete, or non-object calls', () => {
  assert.equal(extractCallJsonObject('ytcfg.set("KEY", {});', 'ytcfg.set'), undefined)
  assert.equal(extractCallJsonObject('ytcfg.set({"open": true', 'ytcfg.set'), undefined)
  assert.equal(extractCallJsonObject('window.ytAtN({"challenge":"c"}', 'window.ytAtN'), undefined)
  assert.equal(extractCallJsonObject('const other = {};', 'ytcfg.set'), undefined)
})
