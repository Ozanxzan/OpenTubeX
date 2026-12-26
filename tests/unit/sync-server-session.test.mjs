import assert from 'node:assert/strict'
import test from 'node:test'

import {
  SyncServerError,
  expiredSyncSession,
  isAccountDeletedError,
  isExpiredSessionReauthentication,
  isUnfinishedSyncDisconnect,
  isSessionExpiredError,
} from '../../src/renderer/helpers/sync-server-errors.js'

test('treats 401 as an expired session', () => {
  assert.equal(
    isSessionExpiredError(new SyncServerError('invalid or missing authentication token', 401)),
    true
  )
})

test('treats a token whose account was deleted as an expired session', () => {
  // Servers answer authenticated requests for a deleted account with 404.
  assert.equal(isSessionExpiredError(new SyncServerError("account doesn't exist", 404)), true)
  assert.equal(isSessionExpiredError(new SyncServerError("playlist doesn't exist", 404)), false)
})

test('only a missing account proves that the account was deleted', () => {
  assert.equal(isAccountDeletedError(new SyncServerError("account doesn't exist", 404)), true)
  // A revoked session also rejects the token, but the account may still exist.
  assert.equal(isAccountDeletedError(new SyncServerError('invalid or missing authentication token', 401)), false)
  assert.equal(isAccountDeletedError(new SyncServerError("playlist doesn't exist", 404)), false)
})

test('does not treat other sync server failures as an expired session', () => {
  // 403 is wrong credentials or someone else's resource, not a dead token
  assert.equal(isSessionExpiredError(new SyncServerError('invalid accountname or password', 403)), false)
  // 404 is an ordinary miss, e.g. a video not in the watch history
  assert.equal(isSessionExpiredError(new SyncServerError('not found', 404)), false)
  // rate limiting and quota errors are retryable or user-fixable
  assert.equal(isSessionExpiredError(new SyncServerError('too many requests', 429)), false)
  assert.equal(isSessionExpiredError(new SyncServerError('quota exceeded', 413)), false)
  assert.equal(isSessionExpiredError(new SyncServerError('server exploded', 500)), false)
})

test('preserves the baseline only when reauthenticating the same expired session', () => {
  const session = {
    expired: true,
    savedServerUrl: 'https://sync.example',
    savedUsername: 'alice',
    serverUrl: 'https://sync.example',
    username: 'alice',
  }

  assert.equal(isExpiredSessionReauthentication(session), true)
  assert.equal(isExpiredSessionReauthentication({ ...session, expired: false }), false)
  assert.equal(isExpiredSessionReauthentication({ ...session, serverUrl: 'https://other.example' }), false)
  assert.equal(isExpiredSessionReauthentication({ ...session, username: 'bob' }), false)
})

test('reads only a well-formed expired sync session record', () => {
  const read = syncServerExpiredSession => expiredSyncSession({ syncServerToken: '', syncServerExpiredSession })
  assert.deepEqual(read('["https://sync.example","alice"]'),
    { serverUrl: 'https://sync.example', username: 'alice' })
  // The same server in an unnormalized spelling still resumes its session
  assert.deepEqual(read('["https://sync.example/","alice"]'),
    { serverUrl: 'https://sync.example', username: 'alice' })
  // A JSON string is not a [serverUrl, username] pair, however it destructures
  assert.equal(read('"ab"'), null)
  assert.equal(read('["","alice"]'), null)
  assert.equal(read('["javascript:alert(1)","alice"]'), null)
  assert.equal(read('["https://sync.example",""]'), null)
  assert.equal(read('["https://sync.example"," alice "]'), null)
  assert.equal(read('["https://sync.example",42]'), null)
  assert.equal(read('not json'), null)
  assert.equal(read(''), null)
  assert.equal(expiredSyncSession({
    syncServerToken: 'saved-token',
    syncServerExpiredSession: '["https://sync.example","alice"]',
  }), null)
  // A saved token that is not a string is no token: it must not hide the
  // expired session the way a real token does.
  for (const syncServerToken of [null, 123, true, {}]) {
    assert.deepEqual(expiredSyncSession({
      syncServerToken,
      syncServerExpiredSession: '["https://sync.example","alice"]',
    }), { serverUrl: 'https://sync.example', username: 'alice' })
    assert.equal(isUnfinishedSyncDisconnect({
      syncServerToken,
      syncServerUsername: '',
      syncServerPrivacyMode: 'enhanced',
    }), true)
  }
  assert.equal(isUnfinishedSyncDisconnect({
    syncServerToken: 'saved-token',
    syncServerUsername: '',
    syncServerPrivacyMode: 'enhanced',
  }), false)
  // A string token keeps its exact value, spaces and all: it is a token.
  assert.equal(expiredSyncSession({
    syncServerToken: ' token ',
    syncServerExpiredSession: '["https://sync.example","alice"]',
  }), null)
  assert.equal(isUnfinishedSyncDisconnect({
    syncServerToken: ' token ',
    syncServerUsername: '',
    syncServerPrivacyMode: 'enhanced',
  }), false)
  // A saved username that is not a string is no username: it must not hide
  // the privacy key a disconnect left behind from the cleanup.
  for (const syncServerUsername of [null, 123, true, {}]) {
    assert.equal(isUnfinishedSyncDisconnect({
      syncServerToken: '',
      syncServerUsername,
      syncServerPrivacyMode: 'enhanced',
      syncServerPrivacyKey: 'saved-key',
    }), true)
  }
  // A real username, spaces and all, still means the session only expired.
  assert.equal(isUnfinishedSyncDisconnect({
    syncServerToken: '',
    syncServerUsername: ' alice ',
    syncServerPrivacyMode: 'enhanced',
    syncServerPrivacyKey: 'saved-key',
  }), false)
  // Corrupt privacy leftovers still count, so the cleanup clears them.
  assert.equal(isUnfinishedSyncDisconnect({
    syncServerToken: '',
    syncServerUsername: '',
    syncServerPrivacyMode: 123,
  }), true)
  assert.equal(isUnfinishedSyncDisconnect({
    syncServerToken: '',
    syncServerUsername: '',
    syncServerPrivacyMode: 'unknown',
    syncServerPrivacySalt: 123,
  }), true)
})
