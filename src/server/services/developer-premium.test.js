'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDeveloperPremiumService } = require('./developer-premium');

function setup({ active = false, enabled = true, plan = { id: 2 } } = {}) {
  const calls = [];
  let preference = enabled ? 1 : 0;
  let subscription = active ? { id: 9 } : null;
  const service = createDeveloperPremiumService({
    db: { transaction: (callback) => callback },
    selectDeveloperPremiumPreference: { get: () => ({ developer_premium_enabled: preference }) },
    updateDeveloperPremiumPreference: { run: (value, id) => { calls.push(['preference', value, id]); preference = value; } },
    selectDeveloperPremiumSubscription: { get: () => subscription },
    insertDeveloperPremiumSubscription: { run: (...args) => { calls.push(['insert', ...args]); subscription = { id: 9 }; } },
    cancelDeveloperPremiumSubscriptions: { run: (id) => { calls.push(['cancel', id]); subscription = null; } },
    selectPremiumPlanBySlug: { get: () => plan }
  });
  return { service, calls };
}

test('developer Plus is active by default when the free entitlement exists', () => {
  const { service } = setup({ active: true });
  assert.deepEqual(service.getState(7), { enabled: true, active: true });
});

test('developer can disable and later re-enable the free Plus entitlement', () => {
  const { service, calls } = setup({ active: true });
  assert.deepEqual(service.setEnabled(7, false), { enabled: false, active: false });
  assert.deepEqual(service.setEnabled(7, true), { enabled: true, active: true });
  assert.deepEqual(calls.map((call) => call[0]), ['preference', 'cancel', 'preference', 'insert']);
});

test('developer Plus toggle validates input and requires the plan when enabling', () => {
  const { service } = setup({ plan: null });
  assert.throws(() => service.setEnabled(7, 'true'), { statusCode: 400 });
  assert.throws(() => service.setEnabled(7, true), { statusCode: 503 });
});
