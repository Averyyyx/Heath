'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDevAccountSeeder } = require('./dev-account');

test('local developer seeder creates a Hearth identity and marks it server-side', () => {
  const calls = { inserts: [], profiles: [], db: [] };
  let user = null;
  const seeder = createDevAccountSeeder({
    process: { env: { HEARTH_DEV_ACCOUNT: 'true', HEARTH_DEV_PASSWORD: 'local-password', HOST: '127.0.0.1' } },
    path: { join: (...parts) => parts.join('/') },
    fs: { writeFileSync: () => assert.fail('Configured password must not write a credentials file.') },
    dataDir: '/local-data',
    REQUIRE_HTTPS: false,
    isDesktop: true,
    selectUserByEmail: { get: () => null },
    insertUser: { run: (...args) => { calls.inserts.push(args); return { lastInsertRowid: 5 }; } },
    bcrypt: { hashSync: (value) => `hash:${value}`, compareSync: () => true },
    generateHandleFromEmail: () => 'hearth',
    selectUserById: { get: () => user || (user = { id: 5, username: 'hearth', avatar_preset: 3 }) },
    markProfile: { run: (...args) => calls.profiles.push(args) },
    updatePasswordHash: { run: () => {} },
    selectPremiumPlanBySlug: { get: () => ({ id: 2 }) },
    db: { prepare: (sql) => ({
      get: () => null,
      run: (...args) => calls.db.push({ sql, args })
    }) },
    logger: { log: () => {}, warn: () => {} }
  });

  assert.equal(seeder.seedDevAccount(), true);
  assert.equal(calls.inserts.length, 1);
  assert.equal(calls.profiles[0][0], 'Hearth');
  assert.equal(calls.db.some((call) => call.sql.includes('SET is_developer = 1')), true);
  assert.equal(calls.db.some((call) => call.sql.includes('INSERT INTO premium_subscriptions')), true);
});

test('developer seeder refuses public HTTPS deployments', () => {
  const seeder = createDevAccountSeeder({
    process: { env: { HEARTH_DEV_ACCOUNT: 'true', HOST: '127.0.0.1', CLIENT_ORIGIN: 'https://hearth.example' } },
    path: { join: (...parts) => parts.join('/') },
    fs: { writeFileSync: () => {} },
    dataDir: '/local-data',
    REQUIRE_HTTPS: true,
    isDesktop: false,
    selectUserByEmail: { get: () => null },
    insertUser: { run: () => assert.fail('Public deployments must not create the developer account.') },
    bcrypt: { hashSync: (value) => value, compareSync: () => true },
    generateHandleFromEmail: () => 'hearth',
    selectUserById: { get: () => null },
    markProfile: { run: () => {} },
    updatePasswordHash: { run: () => {} },
    selectPremiumPlanBySlug: { get: () => null },
    db: { prepare: () => ({ get: () => null, run: () => {} }) },
    logger: { log: () => {}, warn: () => {} }
  });

  assert.equal(seeder.seedDevAccount(), false);
});


test('developer seeder respects a persisted disabled free Plus preference', () => {
  const calls = [];
  let user = { id: 5, username: 'hearth', avatar_preset: 0 };
  const seeder = createDevAccountSeeder({
    process: { env: { HEARTH_DEV_ACCOUNT: 'true', HEARTH_DEV_PASSWORD: 'local-password', HOST: '127.0.0.1' } },
    path: { join: (...parts) => parts.join('/') },
    fs: { writeFileSync: () => assert.fail('Configured password must not write a credentials file.') },
    dataDir: '/local-data',
    REQUIRE_HTTPS: false,
    isDesktop: true,
    selectUserByEmail: { get: () => user },
    insertUser: { run: () => assert.fail('Existing developer account must not be recreated.') },
    bcrypt: { hashSync: (value) => `hash:${value}`, compareSync: () => true },
    generateHandleFromEmail: () => 'hearth',
    selectUserById: { get: () => user },
    markProfile: { run: () => {} },
    updatePasswordHash: { run: () => {} },
    selectPremiumPlanBySlug: { get: () => ({ id: 2 }) },
    db: { prepare: (sql) => ({
      get: () => sql.includes('developer_premium_enabled') ? { developer_premium_enabled: 0 } : null,
      run: (...args) => calls.push({ sql, args })
    }) },
    logger: { log: () => {}, warn: () => {} }
  });
  assert.equal(seeder.seedDevAccount(), true);
  assert.equal(calls.some((call) => call.sql.includes('INSERT INTO premium_subscriptions')), false);
});
