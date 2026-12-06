'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDeveloperCredentialsService } = require('./developer-credentials');

function setup({ account = { id: 7, is_developer: 1, email: 'dev@hearth.invalid', username: 'hearth', password_hash: 'stored-hash' }, configuredPassword = '', existingEmail = null, passwordMatches = true } = {}) {
  const writes = [];
  const service = createDeveloperCredentialsService({
    db: { transaction: (callback) => callback },
    randomBytes: (size) => ({ toString: (encoding) => `secure-${size}-${encoding}` }),
    bcrypt: {
      hashSync: (password, rounds) => `hash:length-${password.length}:${rounds}`,
      compareSync: (password, hash) => passwordMatches && password === 'current-password' && hash === 'stored-hash'
    },
    selectUserById: { get: () => account },
    selectUserByEmail: { get: (email) => email === existingEmail ? { id: 99 } : null },
    updatePasswordHash: { run: (...args) => writes.push(['password', ...args]) },
    updateUserEmail: { run: (...args) => writes.push(['email', ...args]) },
    insertAdminAuditLog: { run: (...args) => writes.push(['audit', ...args]) },
    isValidEmail: (email) => /^[^\s@]+@[^\s@]+$/.test(email),
    configuredPassword
  });
  return { service, writes };
}

test('password rotation requires the current password and returns a one-time 24-byte credential', () => {
  const { service, writes } = setup();
  const result = service.rotatePassword(7, 'current-password');
  assert.equal(result.email, 'dev@hearth.invalid');
  assert.equal(result.username, 'hearth');
  assert.equal(result.password, 'secure-24-base64url');
  assert.deepEqual(writes, [
    ['password', 'hash:length-19:12', 7],
    ['audit', 7, 'developer.password.rotate', 7, '']
  ]);
});

test('password rotation rejects missing or incorrect current passwords', () => {
  const { service } = setup({ passwordMatches: false });
  assert.throws(() => service.rotatePassword(7, 'wrong-password'), { statusCode: 403 });
  assert.throws(() => service.rotatePassword(7, ''), { statusCode: 403 });
});

test('credential changes refuse non-developer accounts and environment-managed passwords', () => {
  const regular = setup({ account: { id: 8, is_developer: 0 } });
  assert.throws(() => regular.service.rotatePassword(8, 'current-password'), { statusCode: 404 });
  const managed = setup({ configuredPassword: 'configured-secret' });
  assert.throws(() => managed.service.rotatePassword(7, 'current-password'), { statusCode: 409 });
});

test('developer email changes require the current password and write an audit entry', () => {
  const { service, writes } = setup();
  assert.deepEqual(service.changeEmail(7, 'current-password', 'new@hearth.invalid'), { email: 'new@hearth.invalid' });
  assert.deepEqual(writes, [
    ['email', 'new@hearth.invalid', 7],
    ['audit', 7, 'developer.email.change', 7, 'new@hearth.invalid']
  ]);
});

test('developer email changes reject invalid and already-used addresses', () => {
  const invalid = setup();
  assert.throws(() => invalid.service.changeEmail(7, 'current-password', 'not-an-email'), { statusCode: 400 });
  const duplicate = setup({ existingEmail: 'taken@hearth.invalid' });
  assert.throws(() => duplicate.service.changeEmail(7, 'current-password', 'taken@hearth.invalid'), { statusCode: 409 });
});
