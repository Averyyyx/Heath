'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readSessionIdentity, isSessionVersionCurrent } = require('./session-auth');

test('structured session identity preserves the account generation', () => {
  assert.deepEqual(readSessionIdentity({ id: 12, authVersion: 4 }), {
    id: 12, authVersion: 4, valid: true
  });
});

test('legacy numeric sessions remain valid only at generation zero', () => {
  const account = { id: 12, auth_version: 0 };
  assert.equal(isSessionVersionCurrent(12, account), true);
  assert.equal(isSessionVersionCurrent(12, { id: 12, auth_version: 1 }), false);
});

test('rotating the account generation invalidates old HTTP and socket session identities', () => {
  const oldSession = { id: 12, authVersion: 2 };
  assert.equal(isSessionVersionCurrent(oldSession, { id: 12, auth_version: 2 }), true);
  assert.equal(isSessionVersionCurrent(oldSession, { id: 12, auth_version: 3 }), false);
});

test('malformed or mismatched session identities are rejected', () => {
  const account = { id: 12, auth_version: 0 };
  assert.equal(isSessionVersionCurrent({ id: 'bad', authVersion: 0 }, account), false);
  assert.equal(isSessionVersionCurrent({ id: 12, authVersion: -1 }, account), false);
  assert.equal(isSessionVersionCurrent({ id: 13, authVersion: 0 }, account), false);
  assert.equal(isSessionVersionCurrent({ id: 12, authVersion: 0 }, null), false);
});
