'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeUser } = require('./users');

test('sanitized users never expose password hashes or two-factor secrets', () => {
  const user = {
    id: 7,
    username: 'yuna',
    password_hash: 'private-hash',
    twofa_secret: 'private-secret',
    twofa_enabled: 1
  };
  assert.deepEqual(sanitizeUser(user), { id: 7, username: 'yuna', twofa_enabled: 1, badges: [] });
  assert.equal(sanitizeUser(null), null);
});

test('sanitized developer accounts receive the protected developer badge', () => {
  const user = sanitizeUser({ id: 1, username: 'hearth', is_developer: 1, password_hash: 'secret', twofa_secret: 'secret' });
  assert.deepEqual(user.badges, ['dev']);
  assert.equal('is_developer' in user, false);
  assert.equal('password_hash' in user, false);
  assert.equal('twofa_secret' in user, false);
});

test('ordinary accounts cannot receive a developer badge from their user row', () => {
  const user = sanitizeUser({ id: 2, username: 'member', is_developer: 0 });
  assert.deepEqual(user.badges, []);
});

test('server-managed public badges survive sanitization while reserved badges cannot be forged', () => {
  const user = sanitizeUser({
    id: 3, username: 'member', is_developer: 0,
    badges: JSON.stringify(['confirmed', 'partner', 'dev', 'premium', 'unknown'])
  });
  assert.deepEqual(user.badges, ['confirmed', 'partner']);
});
