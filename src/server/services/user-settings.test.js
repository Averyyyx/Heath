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
    updateUserSettings: { run: (...args) => { writes.push(args); settings.theme = args[0]; settings.accent = args[1]; settings.background_url = args[2]; settings.reduce_motion = args[3]; } }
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


test('free accounts can save the built-in Hearth palette', () => {
  const { updateUserSettingsRecord, writes } = setup();
  const result = updateUserSettingsRecord(7, { theme: 'light', accent: 'hearth' });
  assert.equal(result.theme, 'light');
  assert.equal(result.accent, 'hearth');
  assert.equal(writes[0][1], 'hearth');
});

test('premium palettes are rejected server-side without an active subscription', () => {
  const { updateUserSettingsRecord, writes } = setup();
  assert.throws(
    () => updateUserSettingsRecord(7, { theme: 'dark', accent: 'ocean' }),
    { statusCode: 403 }
  );
  assert.equal(writes.length, 0);
});

test('active Hearth Plus subscribers can save premium palettes', () => {
  const { updateUserSettingsRecord, writes } = setup({ premium: true });
  const result = updateUserSettingsRecord(7, { theme: 'system', accent: 'sage' });
  assert.equal(result.accent, 'sage');
  assert.equal(writes[0][1], 'sage');
});


test('background URL and reduced-motion preferences persist and round-trip', () => {
  const { updateUserSettingsRecord, writes } = setup();
  const result = updateUserSettingsRecord(7, {
    theme: 'dark', accent: 'hearth',
    background_url: '  https://cdn.example.test/hearth.jpg  ',
    reduce_motion: true
  });
  assert.equal(result.background_url, 'https://cdn.example.test/hearth.jpg');
  assert.equal(result.reduce_motion, true);
  assert.equal(writes[0][2], 'https://cdn.example.test/hearth.jpg');
  assert.equal(writes[0][3], 1);
});

test('user settings reject unsafe background schemes and malformed accessibility values', () => {
  const { updateUserSettingsRecord, writes } = setup();
  assert.throws(() => updateUserSettingsRecord(7, { background_url: 'javascript:alert(1)' }), { statusCode: 400 });
  assert.throws(() => updateUserSettingsRecord(7, { background_url: 12 }), { statusCode: 400 });
  assert.throws(() => updateUserSettingsRecord(7, { reduce_motion: 'yes' }), { statusCode: 400 });
  assert.equal(writes.length, 0);
});

test('expired Hearth Plus subscriptions do not unlock premium palettes', () => {
  let subscriptionQuery = '';
  const writes = [];
  const settings = { theme: 'system', accent: 'hearth', background_url: '', reduce_motion: 0, badges: '[]' };
  const service = createUserSettingsService({
    db: { prepare: (sql) => { subscriptionQuery = sql; return { get: () => null }; } },
    insertUserSettings: { run: () => {} },
    selectUserSettings: { get: () => settings },
    selectUserById: { get: () => ({ id: 7, is_developer: 0 }) },
    updateUserSettings: { run: (...args) => writes.push(args) }
  });
  assert.match(subscriptionQuery, /renews_at IS NULL OR renews_at > CURRENT_TIMESTAMP/);
  assert.throws(() => service.updateUserSettingsRecord(7, { theme: 'dark', accent: 'graphite' }), { statusCode: 403 });
  assert.equal(writes.length, 0);
});

test('subscriptions without a renewal date remain valid until cancelled', () => {
  let subscriptionQuery = '';
  const settings = { theme: 'system', accent: 'hearth', background_url: '', reduce_motion: 0, badges: '[]' };
  const service = createUserSettingsService({
    db: { prepare: (sql) => { subscriptionQuery = sql; return { get: () => ({ id: 3 }) }; } },
    insertUserSettings: { run: () => {} },
    selectUserSettings: { get: () => settings },
    selectUserById: { get: () => ({ id: 7, is_developer: 0 }) },
    updateUserSettings: { run: (_theme, accent) => { settings.accent = accent; } }
  });
  assert.match(subscriptionQuery, /renews_at IS NULL OR renews_at > CURRENT_TIMESTAMP/);
  assert.equal(service.updateUserSettingsRecord(7, { accent: 'plum' }).accent, 'plum');
});


test('gradient palettes are rejected server-side without an active subscription', () => {
  const { updateUserSettingsRecord, writes } = setup();
  assert.throws(
    () => updateUserSettingsRecord(7, { theme: 'dark', accent: 'ember-gradient' }),
    { statusCode: 403 }
  );
  assert.equal(writes.length, 0);
});

test('active Hearth Plus subscribers can save gradient palettes', () => {
  const { updateUserSettingsRecord, writes } = setup({ premium: true });
  const result = updateUserSettingsRecord(7, { theme: 'dark', accent: 'coast-gradient' });
  assert.equal(result.accent, 'coast-gradient');
  assert.equal(writes[0][1], 'coast-gradient');
});
