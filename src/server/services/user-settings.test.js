'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createUserSettingsService } = require('./user-settings');

function setup({ developer = false, premium = false } = {}) {
  const writes = [];
  const settings = { theme: 'system', accent: 'terracotta', background_url: '', reduce_motion: 0, badges: '["dev","premium"]' };
  const service = createUserSettingsService({
    db: { prepare: () => ({ get: () => premium ? { id: 2 } : null }) },
    insertUserSettings: { run: () => {} },
    selectUserSettings: { get: () => settings },
    selectUserById: { get: () => ({ id: 7, is_developer: developer ? 1 : 0 }) },
    updateUserSettings: { run: (...args) => writes.push(args) }
  });
  return { ...service, writes };
}

test('client settings cannot grant developer, premium, or arbitrary badges', () => {
  const { updateUserSettingsRecord, writes } = setup();
  const result = updateUserSettingsRecord(7, { theme: 'dark', badges: ['dev', 'premium', 'staff'] });
  assert.deepEqual(result.badges, []);
  assert.deepEqual(JSON.parse(writes[0][4]), []);
});

test('developer badge is derived from the protected user column', () => {
  const { updateUserSettingsRecord, writes } = setup({ developer: true });
  const result = updateUserSettingsRecord(7, { badges: [] });
  assert.deepEqual(result.badges, ['dev']);
  assert.deepEqual(JSON.parse(writes[0][4]), ['dev']);
});

test('premium badge is derived from an active subscription', () => {
  const { updateUserSettingsRecord } = setup({ premium: true });
  const result = updateUserSettingsRecord(7, { badges: ['dev'] });
  assert.deepEqual(result.badges, ['premium']);
});
