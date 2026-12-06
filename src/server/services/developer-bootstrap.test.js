'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDeveloperBootstrapService } = require('./developer-bootstrap');

function setup({ configuredEmail = '', existingDeveloper = null, existingEmail = null, plan = { id: 2 } } = {}) {
  const calls = [];
  let user = null;
  let developerExists = Boolean(existingDeveloper);
  const service = createDeveloperBootstrapService({
    db: {
      prepare(sql) {
        return {
          get: () => sql.startsWith('SELECT id FROM users WHERE is_developer = 1') && developerExists ? { id: 7 } : null,
          run: (...args) => {
            calls.push({ sql, args });
            if (sql.includes('UPDATE users SET is_developer = 1')) developerExists = true;
          }
        };
      },
      transaction(callback) { return () => callback(); }
    },
    randomBytes: (size) => ({ toString: (encoding) => encoding === 'hex' ? '0123456789abcdef' : 'P'.repeat(32) }),
    bcrypt: { hashSync: (password, rounds) => `hash:length-${password.length}:${rounds}` },
    selectUserByEmail: { get: (email) => email === existingEmail ? { id: 4 } : null },
    insertUser: { run: (...args) => { calls.push({ insert: args }); return { lastInsertRowid: 7 }; } },
    markProfile: { run: (...args) => calls.push({ profile: args }) },
    selectUserById: { get: () => user || (user = { id: 7, username: 'hearth' }) },
    generateHandleFromEmail: () => 'hearth',
    selectPremiumPlanBySlug: { get: () => plan },
    isValidEmail: (email) => /^[^\s@]+@[^\s@]+$/.test(email),
    configuredEmail
  });
  return { service, calls };
}

test('bootstrap creates a unique invalid-domain developer identity and one-time 24-byte password', () => {
  const { service, calls } = setup();
  const result = service.createDeveloperAccount();
  assert.equal(result.email, 'dev-0123456789abcdef@hearth.invalid');
  assert.equal(result.password.length, 32);
  assert.equal(calls[0].insert[2], `hash:length-${result.password.length}:12`);
  assert.equal(calls.some((call) => call.sql?.includes('is_developer = 1, developer_premium_enabled = 1')), true);
  const premium = calls.find((call) => call.sql?.includes('INSERT INTO premium_subscriptions'));
  assert.deepEqual(premium.args.slice(0, 2), [7, 2]);
  assert.match(premium.sql, /renews_at,\s*metadata\)\s*VALUES[\s\S]*NULL/);
  assert.equal(JSON.stringify(calls).includes(result.password), false);
  assert.throws(() => service.createDeveloperAccount(), { statusCode: 409 });
});

test('bootstrap refuses a second developer account', () => {
  const { service } = setup({ existingDeveloper: { id: 7 } });
  assert.throws(() => service.createDeveloperAccount(), { statusCode: 409 });
});

test('bootstrap refuses a duplicate configured email and a missing Plus plan', () => {
  const duplicate = setup({ configuredEmail: 'dev@hearth.invalid', existingEmail: 'dev@hearth.invalid' });
  assert.throws(() => duplicate.service.createDeveloperAccount(), { statusCode: 409 });
  const noPlan = setup({ plan: null });
  assert.throws(() => noPlan.service.createDeveloperAccount(), { statusCode: 503 });
});
