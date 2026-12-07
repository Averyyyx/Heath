'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { register } = require('./auth-session');

function setup(ban) {
  const routes = new Map();
  const app = {
    get(path, ...handlers) { routes.set(`GET ${path}`, handlers); },
    post(path, ...handlers) { routes.set(`POST ${path}`, handlers); }
  };
  register({
    app,
    githubReady: false,
    passport: { authenticate: () => (_req, _res, next) => next && next() },
    sanitizeUser: (user) => user || null,
    session: {},
    selectActiveUserBan: { get: (id) => id === 8 ? ban : null }
  });
  return routes;
}

function invoke(chain, req) {
  const result = { payload: null };
  chain.at(-1)(req, { json(payload) { result.payload = payload; } });
  return result.payload;
}

test('blocked sessions receive the reason, expiry and appeal information after reload', () => {
  const routes = setup({ user_id: 8, reason: 'Abuse', expires_at: '2030-01-01 00:00:00' });
  const payload = invoke(routes.get('GET /api/auth/session'), {
    user: null,
    session: { passport: { user: { id: 8, authVersion: 1 } } }
  });
  assert.equal(payload.user, null);
  assert.deepEqual(payload.banNotice, {
    reason: 'Abuse',
    expiresAt: '2030-01-01 00:00:00',
    appeal: 'Если вы считаете блокировку ошибочной, обратитесь к команде Hearth через официальный канал поддержки.'
  });
});

test('unbanned legacy sessions do not receive a stale ban notice', () => {
  const routes = setup(null);
  const payload = invoke(routes.get('GET /api/auth/session'), {
    user: null,
    session: { passport: { user: 8 } }
  });
  assert.deepEqual(payload, { user: null, banNotice: null });
});
