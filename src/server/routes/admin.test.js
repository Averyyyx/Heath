'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { register } = require('./admin');

function setup() {
  const routes = new Map();
  const auth = () => {};
  const developer = () => {};
  const app = { get(path, ...handlers) { routes.set(path, handlers); } };
  register({
    app, ensureAuthenticated: auth, ensureDeveloper: developer,
    selectAdminOverview: { get: () => ({ total_users: 12, total_servers: 4, total_conversations: 8, active_voice_sessions: 2, active_subscriptions: 1 }) },
    listAdminUsers: { all: (...args) => {
      assert.deepEqual(args, ['yun', '%yun%', '%yun%', '%yun%', 25, 0]);
      return [{ id: 7, username: 'yuna', display_name: 'Yuna', email: 'yuna@example.com', created_at: 'today', is_developer: 1, password_hash: 'secret' }];
    } },
    countAdminUsers: { get: () => ({ count: 1 }) }
  });
  return { routes, auth, developer };
}

function invoke(chain, query = {}) {
  const result = { status: 200, payload: null };
  chain.at(-1)({ query }, {
    status(code) { result.status = code; return this; },
    json(payload) { result.payload = payload; return this; }
  });
  return result;
}

test('admin routes require both an authenticated session and developer authorization', () => {
  const { routes, auth, developer } = setup();
  for (const path of ['/api/admin/overview', '/api/admin/users']) {
    assert.equal(routes.get(path)[0], auth);
    assert.equal(routes.get(path)[1], developer);
  }
});

test('admin overview returns aggregate platform metrics', () => {
  const { routes } = setup();
  const result = invoke(routes.get('/api/admin/overview'));
  assert.equal(result.status, 200);
  assert.deepEqual(result.payload.overview, {
    total_users: 12, total_servers: 4, total_conversations: 8, active_voice_sessions: 2, active_subscriptions: 1
  });
});

test('admin user search returns only explicitly selected safe fields', () => {
  const { routes } = setup();
  const result = invoke(routes.get('/api/admin/users'), { q: 'yun' });
  assert.equal(result.status, 200);
  assert.equal(result.payload.total, 1);
  assert.deepEqual(result.payload.users[0], {
    id: 7, username: 'yuna', display_name: 'Yuna', email: 'yuna@example.com', created_at: 'today', badges: ['dev']
  });
  assert.equal(JSON.stringify(result.payload).includes('password_hash'), false);
});

test('admin user pagination rejects unsafe bounds', () => {
  const { routes } = setup();
  assert.equal(invoke(routes.get('/api/admin/users'), { limit: '1000' }).status, 400);
  assert.equal(invoke(routes.get('/api/admin/users'), { offset: '-1' }).status, 400);
});
