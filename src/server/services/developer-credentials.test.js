'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDeveloperCredentialsService } = require('./developer-credentials');

test('password rotation returns a one-time credential and stores only its hash', () => {
  const writes = [];
  const service = createDeveloperCredentialsService({
    db: { transaction: (callback) => callback },
    randomBytes: (size) => ({ toString: (encoding) => `secure-${size}-${encoding}` }),
    bcrypt: { hashSync: (password, rounds) => `hash:${password}:${rounds}` },
    selectUserById: { get: () => ({ id: 7, is_developer: 1, email: 'dev@hearth.local', username: 'hearth' }) },
    updatePasswordHash: { run: (...args) => writes.push(['password', ...args]) },
    insertAdminAuditLog: { run: (...args) => writes.push(['audit', ...args]) },
    fs: { writeFileSync: (...args) => writes.push(['file', ...args]), chmodSync: (...args) => writes.push(['chmod', ...args]) },
    path: { join: (...parts) => parts.join('/') }, dataDir: '/hearth-data'
  });
  const result = service.rotatePassword(7);
  assert.equal(result.email, 'dev@hearth.local');
  assert.equal(result.username, 'hearth');
  assert.equal(result.password, 'secure-24-base64url');
  assert.deepEqual(writes, [
    ['password', 'hash:secure-24-base64url:12', 7],
    ['audit', 7, 'developer.password.rotate', 7, ''],
    ['file', '/hearth-data/dev-account.txt', 'email: dev@hearth.local\\npassword: secure-24-base64url\\n', { mode: 0o600 }],
    ['chmod', '/hearth-data/dev-account.txt', 0o600]
  ]);
});

test('password rotation refuses non-developer accounts', () => {
  const service = createDeveloperCredentialsService({
    db: { transaction: (callback) => callback },
    randomBytes: () => ({ toString: () => 'secret' }),
    bcrypt: { hashSync: () => 'hash' },
    selectUserById: { get: () => ({ id: 8, is_developer: 0 }) },
    updatePasswordHash: { run: () => assert.fail('Must not update a regular account.') },
    insertAdminAuditLog: { run: () => {} }
  });
  assert.throws(() => service.rotatePassword(8), { statusCode: 404 });
});


test('password rotation is blocked when the password is managed by environment configuration', () => {
  const service = createDeveloperCredentialsService({
    configuredPassword: 'configured-secret',
    db: { transaction: (callback) => callback },
    randomBytes: () => ({ toString: () => 'secret' }),
    bcrypt: { hashSync: () => 'hash' },
    selectUserById: { get: () => ({ id: 7, is_developer: 1 }) },
    updatePasswordHash: { run: () => assert.fail('Must not replace an environment-managed password.') },
    insertAdminAuditLog: { run: () => {} },
    fs: { writeFileSync: () => {} }, path: { join: () => '' }, dataDir: ''
  });
  assert.throws(() => service.rotatePassword(7), { statusCode: 409 });
});
