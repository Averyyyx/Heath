'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { register } = require('./premium');

test('Hearth Plus checkout cannot be self-confirmed without a payment provider', async (t) => {
  const routes = new Map();
  const ensureAuthenticated = (_req, _res, next) => next();
  const ensureDeveloper = (_req, _res, next) => next();
  const app = {
    get(path, ...handlers) { routes.set(`GET ${path}`, handlers); },
    post(path, ...handlers) { routes.set(`POST ${path}`, handlers); }
  };

  register({
    app,
    ensureAuthenticated,
    ensureDeveloper,
    PREMIUM_BRAND: 'Hearth',
    normalizeBadges: (value) => JSON.parse(value || '[]'),
    selectActiveSubscription: { get: () => null },
    selectPremiumBalance: { get: () => ({ available_cents: 0, pending_cents: 0 }) },
    selectPremiumPlans: { all: () => [] }
  });

  const balanceRoute = routes.get('GET /api/admin/premium/balance');
  assert.equal(balanceRoute[0], ensureAuthenticated);
  assert.equal(balanceRoute[1], ensureDeveloper);


  for (const path of ['/api/premium/checkout', '/api/premium/confirm']) {
    await t.test(path, () => {
      const handlers = routes.get(`POST ${path}`);
      assert.equal(handlers.length, 2);
      assert.equal(handlers[0], ensureAuthenticated);

      let statusCode = 200;
      let payload;
      const response = {
        status(code) { statusCode = code; return this; },
        json(value) { payload = value; return this; }
      };

      handlers[1]({ body: { transactionId: 1, planId: 1 }, user: { id: 1 } }, response);
      assert.equal(statusCode, 503);
      assert.match(payload.message, /payments are not configured/i);
    });
  }
});
