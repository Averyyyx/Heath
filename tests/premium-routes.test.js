'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { register } = require('../src/server/routes/premium');

test('Hearth Plus checkout and confirmation remain unavailable until payment verification exists', () => {
  const handlers = new Map();
  const app = {
    get(path, ...chain) { handlers.set(`GET ${path}`, chain); },
    post(path, ...chain) { handlers.set(`POST ${path}`, chain); }
  };
  const auth = (_req, _res, next) => next();
  const ensureDeveloper = (_req, _res, next) => next();
  register({
    app,
    ensureAuthenticated: auth,
    ensureDeveloper,
    PREMIUM_BRAND: 'Hearth Plus',
    normalizeBadges: (value) => value,
    selectActiveSubscription: { get: () => null },
    selectPremiumBalance: { get: () => ({ available_cents: 0, pending_cents: 0 }) },
    selectPremiumPlans: { all: () => [] }
  });

  for (const path of ['/api/premium/checkout', '/api/premium/confirm']) {
    const chain = handlers.get(`POST ${path}`);
    assert.equal(chain[0], auth);
    const result = { status: 200, payload: null };
    chain[1]({ body: {}, user: { id: 7 }, headers: {} }, {
      status(code) { result.status = code; return this; },
      json(payload) { result.payload = payload; return this; }
    });
    assert.equal(result.status, 503);
    assert.match(result.payload.message, /payments are not configured/i);
  }
});
