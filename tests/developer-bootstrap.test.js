'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDeveloperBootstrapService } = require('../src/server/services/developer-bootstrap');

test('uses the persisted local password when creating the protected developer account', () => {
  const password = 'local-development-password-that-is-never-committed';
  let insertedUser;
  const db = {
    transaction(callback) { return () => callback(); },
    prepare(sql) {
      if (sql.trimStart().startsWith('SELECT id FROM users WHERE is_developer')) {
        return { get: () => null };
      }
      if (sql.trimStart().startsWith('UPDATE users SET is_developer')) {
        return { run() {} };
      }
      if (sql.trimStart().startsWith('INSERT INTO premium_subscriptions')) {
        return { run() {} };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    }
  };
  const service = createDeveloperBootstrapService({
    db,
    randomBytes() { throw new Error('A persisted password must be used'); },
    bcrypt: { hashSync(value, rounds) { assert.equal(rounds, 12); return `hash:${value}`; } },
    selectUserByEmail: { get: () => null },
    insertUser: { run(...args) { insertedUser = args; return { lastInsertRowid: 7 }; } },
    markProfile: { run() {} },
    selectUserById: { get: () => ({ id: 7, username: 'developer' }) },
    generateHandleFromEmail: () => 'developer',
    selectPremiumPlanBySlug: { get: () => ({ id: 2 }) },
    isValidEmail: () => true,
    configuredEmail: 'dev@hearth.private',
    configuredPassword: password
  });

  const credentials = service.createDeveloperAccount();
  assert.equal(credentials.email, 'dev@hearth.private');
  assert.equal(credentials.password, password);
  assert.equal(insertedUser[2], `hash:${password}`);
});
