'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { register } = require('../src/server/routes/premium');

function setup() {
  const handlers = {};
  const calls = [];
  const app = {
    get: (route, ...fns) => { handlers[`GET ${route}`] = fns[fns.length - 1]; },
    post: (route, ...fns) => { handlers[`POST ${route}`] = fns[fns.length - 1]; }
  };
  const plan = { id: 1, name: 'Plus', price_cents: 999, currency: 'USD' };
  const transactions = new Map();
  register({
    PREMIUM_BALANCE_TOKEN: '',
    PREMIUM_BRAND: 'Hearth Plus',
    app,
    ensureAuthenticated: (_req, _res, next) => next(),
    insertPremiumSubscription: { run: (...args) => calls.push(['subscription', ...args]) },
    insertPremiumTransaction: {
      run: (userId, planId) => {
        transactions.set(5, { id: 5, user_id: userId, plan_id: planId, status: 'pending', payment_intent: 'pi' });
        return { lastInsertRowid: 5 };
      }
    },
    normalizeBadges: (value) => value,
    randomBytes: () => Buffer.from('secret'),
    randomUUID: () => 'pi',
    selectActiveSubscription: { get: () => null },
    selectPremiumBalance: { get: () => null },
    selectPremiumPlanById: { get: () => plan },
    selectPremiumPlans: { all: () => [plan] },
    selectPremiumTransactionById: { get: (id) => transactions.get(id) },
    updatePremiumTransactionStatus: { run: (...args) => calls.push(['status', ...args]) }
  });
  return { handlers, calls };
}

function call(handler, body = {}, user = { id: 3 }) {
  const result = { status: 200, body: null };
  const res = {
    status(code) { result.status = code; return this; },
    json(payload) { result.body = payload; return this; }
  };
  handler({ body, user, headers: {} }, res);
  return result;
}

test('checkout and confirm answer 501 unless the sandbox flag is set', () => {
  delete process.env.HEARTH_PREMIUM_SANDBOX;
  const { handlers, calls } = setup();
  const checkout = call(handlers['POST /api/premium/checkout'], { planId: 1 });
  assert.equal(checkout.status, 501);
  assert.deepEqual(checkout.body, { message: 'Payments are not available yet.' });
  const confirm = call(handlers['POST /api/premium/confirm'], { transactionId: 5 });
  assert.equal(confirm.status, 501);
  assert.equal(calls.length, 0);
});

test('the checkout chain works only with HEARTH_PREMIUM_SANDBOX=true', () => {
  process.env.HEARTH_PREMIUM_SANDBOX = 'true';
  try {
    const { handlers, calls } = setup();
    assert.equal(call(handlers['POST /api/premium/checkout'], { planId: 1 }).status, 201);
    const confirm = call(handlers['POST /api/premium/confirm'], { transactionId: 5 });
    assert.equal(confirm.status, 200);
    assert.equal(confirm.body.subscription.status, 'active');
    assert.equal(calls.some((entry) => entry[0] === 'subscription'), true);
  } finally {
    delete process.env.HEARTH_PREMIUM_SANDBOX;
  }
});
