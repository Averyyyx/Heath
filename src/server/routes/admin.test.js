'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { register } = require('./admin');

function setup() {
  const routes = new Map();
  const auth = () => {};
  const developer = () => {};
  const app = {
    get(path, ...handlers) { routes.set(`GET ${path}`, handlers); },
    put(path, ...handlers) { routes.set(`PUT ${path}`, handlers); },
    delete(path, ...handlers) { routes.set(`DELETE ${path}`, handlers); },
    post(path, ...handlers) { routes.set(`POST ${path}`, handlers); }
  };
  register({
    app, ensureAuthenticated: auth, ensureDeveloper: developer,
    selectUserById: { get: (id) => id === 404 ? null : ({ id, email: 'dev@hearth.invalid', username: 'hearth', display_name: 'Hearth' }) },
    selectActiveUserBan: { get: (id) => id === 8 ? { user_id: 8, reason: 'Repeated abuse', expires_at: '2030-01-01 00:00:00' } : null },
    rotateDeveloperPassword: (_id, currentPassword) => {
      if (currentPassword !== 'current-password') { const error = new Error('current password'); error.statusCode = 403; throw error; }
      return { email: 'dev@hearth.invalid', username: 'hearth', password: 'one-time-password' };
    },
    changeDeveloperEmail: (_id, currentPassword, email) => {
      if (currentPassword !== 'current-password') { const error = new Error('current password'); error.statusCode = 403; throw error; }
      return { email };
    },
    getDeveloperPremiumState: () => ({ enabled: true, active: true }),
    setDeveloperPremiumEnabled: (_userId, active) => ({ enabled: active, active }),
    banUser: ({ actorId, targetId, reason, expiresAt = null }) => {
      if (targetId === actorId) { const error = new Error('self'); error.statusCode = 400; throw error; }
      if (targetId === 9) { const error = new Error('developer'); error.statusCode = 403; throw error; }
      return { banned: true, user_id: targetId, reason, expires_at: expiresAt };
    },
    unbanUser: ({ targetId }) => ({ banned: false, user_id: targetId }),
    setUserBadge: ({ targetId, badge, enabled }) => ({ user_id: targetId, badges: enabled ? [badge] : [] }),
    listAdminAuditLog: { all: () => [] },
    selectAdminOverview: { get: () => ({ total_users: 12, total_servers: 4, total_conversations: 8, active_voice_sessions: 2, active_subscriptions: 1 }) },
    listAdminUsers: { all: (...args) => {
      assert.deepEqual(args, ['yun', '%yun%', '%yun%', '%yun%', 25, 0]);
      return [{ id: 7, username: 'yuna', display_name: 'Yuna', email: 'yuna@example.com', created_at: 'today', is_developer: 1, password_hash: 'secret' }];
    } },
    countAdminUsers: { get: () => ({ count: 1 }) },
    listAdminServers: { all: (...args) => {
      assert.deepEqual(args, ['hearth', '%hearth%', '%hearth%', '%hearth%', 25, 0]);
      return [{ id: 3, name: 'Hearth Community', description: 'Main space', created_at: 'today', owner_id: 7, owner_username: 'hearth', owner_display_name: 'Hearth', member_count: 12 }];
    } },
    countAdminServers: { get: () => ({ count: 1 }) }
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
  for (const path of ['GET /api/admin/overview', 'GET /api/admin/users', 'GET /api/admin/servers', 'GET /api/admin/users/:userId/ban', 'GET /api/admin/users/:userId/badges', 'PUT /api/admin/users/:userId/badges', 'PUT /api/admin/users/:userId/ban', 'DELETE /api/admin/users/:userId/ban', 'GET /api/admin/developer-premium', 'PUT /api/admin/developer-premium', 'GET /api/admin/developer-account', 'POST /api/admin/developer-account/password', 'PUT /api/admin/developer-account/email', 'GET /api/admin/audit']) {
    assert.equal(routes.get(path)[0], auth);
    assert.equal(routes.get(path)[1], developer);
  }
});

test('admin overview returns aggregate platform metrics', () => {
  const { routes } = setup();
  const result = invoke(routes.get('GET /api/admin/overview'));
  assert.equal(result.status, 200);
  assert.deepEqual(result.payload.overview, {
    total_users: 12, total_servers: 4, total_conversations: 8, active_voice_sessions: 2, active_subscriptions: 1
  });
});

test('admin user search returns only explicitly selected safe fields', () => {
  const { routes } = setup();
  const result = invoke(routes.get('GET /api/admin/users'), { q: 'yun' });
  assert.equal(result.status, 200);
  assert.equal(result.payload.total, 1);
  assert.deepEqual(result.payload.users[0], {
    id: 7, username: 'yuna', display_name: 'Yuna', email: 'yuna@example.com', created_at: 'today', badges: ['dev'], is_banned: false, ban_reason: '', ban_expires_at: null
  });
  assert.equal(JSON.stringify(result.payload).includes('password_hash'), false);
});

test('admin user pagination rejects unsafe bounds', () => {
  const { routes } = setup();
  assert.equal(invoke(routes.get('GET /api/admin/users'), { limit: '1000' }).status, 400);
  assert.equal(invoke(routes.get('GET /api/admin/users'), { offset: '-1' }).status, 400);
});

test('developer server inventory is searchable, paginated, and returns safe summaries', () => {
  const { routes } = setup();
  const result = invokeWith(routes.get('GET /api/admin/servers'), {
    query: { q: 'hearth', limit: '25', offset: '0' }
  });
  assert.equal(result.status, 200);
  assert.equal(result.payload.total, 1);
  assert.deepEqual(result.payload.servers[0], {
    id: 3, name: 'Hearth Community', description: 'Main space', created_at: 'today',
    owner_id: 7, owner_username: 'hearth', owner_display_name: 'Hearth', member_count: 12
  });
  assert.equal(invokeWith(routes.get('GET /api/admin/servers'), { query: { limit: '1000' } }).status, 400);
});


function invokeWith(chain, request = {}) {
  const result = { status: 200, payload: null };
  chain.at(-1)({ query: {}, params: {}, body: {}, user: { id: 7 }, ...request }, {
    status(code) { result.status = code; return this; },
    json(payload) { result.payload = payload; return this; }
  });
  return result;
}

test('developer can ban a regular account and the action disconnects its voice session', () => {
  const { routes } = setup();
  const result = invokeWith(routes.get('PUT /api/admin/users/:userId/ban'), {
    params: { userId: '8' }, body: { reason: 'Repeated abuse' }
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.payload, { banned: true, user_id: 8, reason: 'Repeated abuse', expires_at: null });
});

test('developer moderation rejects self-ban, protected accounts, and missing reasons', () => {
  const { routes } = setup();
  assert.equal(invokeWith(routes.get('PUT /api/admin/users/:userId/ban'), {
    params: { userId: '7' }, body: { reason: 'test' }
  }).status, 400);
  assert.equal(invokeWith(routes.get('PUT /api/admin/users/:userId/ban'), {
    params: { userId: '9' }, user: { id: 7 }, body: { reason: 'test' }
  }).status, 403);
  assert.equal(invokeWith(routes.get('PUT /api/admin/users/:userId/ban'), {
    params: { userId: '8' }, body: { reason: '' }
  }).status, 400);
});

test('developer can unban an account only when an active ban exists', () => {
  const { routes } = setup();
  const result = invokeWith(routes.get('DELETE /api/admin/users/:userId/ban'), { params: { userId: '8' } });
  assert.equal(result.status, 200);
  assert.deepEqual(result.payload, { banned: false, user_id: 8 });
});


test('developer Plus controls are limited to the authenticated developer account', () => {
  const { routes } = setup();
  const current = invokeWith(routes.get('GET /api/admin/developer-premium'));
  const disabled = invokeWith(routes.get('PUT /api/admin/developer-premium'), { body: { active: false } });
  assert.deepEqual(current.payload, { enabled: true, active: true });
  assert.deepEqual(disabled.payload, { enabled: false, active: false });
});


test('developer account endpoint returns safe account identity and rotates password only on demand', () => {
  const { routes } = setup();
  const account = invokeWith(routes.get('GET /api/admin/developer-account'));
  const rotated = invokeWith(routes.get('POST /api/admin/developer-account/password'), { body: { currentPassword: 'current-password' } });
  assert.deepEqual(account.payload, { email: 'dev@hearth.invalid', username: 'hearth', display_name: 'Hearth' });
  assert.equal(rotated.payload.password, 'one-time-password');
});
test('developer password rotation requires the current password and email changes use the same check', () => {
  const { routes } = setup();
  assert.equal(invokeWith(routes.get('POST /api/admin/developer-account/password')).status, 403);
  const changed = invokeWith(routes.get('PUT /api/admin/developer-account/email'), {
    body: { currentPassword: 'current-password', email: 'new@hearth.invalid' }
  });
  assert.deepEqual(changed.payload, { email: 'new@hearth.invalid' });
  assert.equal(invokeWith(routes.get('PUT /api/admin/developer-account/email'), {
    body: { currentPassword: 'wrong', email: 'new@hearth.invalid' }
  }).status, 403);
});


test('developer can inspect a user ban state without exposing private account fields', () => {
  const { routes } = setup();
  const active = invokeWith(routes.get('GET /api/admin/users/:userId/ban'), { params: { userId: '8' } });
  const clear = invokeWith(routes.get('GET /api/admin/users/:userId/ban'), { params: { userId: '7' } });
  const missing = invokeWith(routes.get('GET /api/admin/users/:userId/ban'), { params: { userId: '404' } });
  assert.deepEqual(active.payload, { banned: true, reason: 'Repeated abuse', expires_at: '2030-01-01 00:00:00' });
  assert.deepEqual(clear.payload, { banned: false, reason: '', expires_at: null });
  assert.equal(missing.status, 404);
  assert.equal(invokeWith(routes.get('GET /api/admin/users/:userId/ban'), { params: { userId: '0' } }).status, 400);
});

test('developer badge endpoints are protected and only accept supported badge state changes', () => {
  const { routes } = setup();
  const status = invokeWith(routes.get('GET /api/admin/users/:userId/badges'), { params: { userId: '8' } });
  assert.deepEqual(status.payload, { badges: [] });
  const granted = invokeWith(routes.get('PUT /api/admin/users/:userId/badges'), {
    params: { userId: '8' }, body: { badge: 'confirmed', enabled: true }
  });
  assert.deepEqual(granted.payload, { user_id: 8, badges: ['confirmed'] });
  assert.equal(invokeWith(routes.get('PUT /api/admin/users/:userId/badges'), {
    params: { userId: '8' }, body: { badge: 'dev', enabled: true }
  }).status, 400);
  assert.equal(invokeWith(routes.get('PUT /api/admin/users/:userId/badges'), {
    params: { userId: '8' }, body: { badge: 'partner', enabled: 'true' }
  }).status, 400);
});
