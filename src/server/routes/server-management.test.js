'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { register } = require('./server-management');

function setup({ deny = false } = {}) {
  const routes = new Map();
  const permissionCalls = [];
  const insertCalls = [];
  const app = new Proxy({}, {
    get: (_target, method) => (path, ...handlers) => routes.set(`${String(method).toUpperCase()} ${path}`, handlers)
  });
  const ensurePermission = (serverId, userId, permission) => {
    permissionCalls.push([serverId, userId, permission]);
    if (deny) {
      const error = new Error('Insufficient permissions.');
      error.statusCode = 403;
      throw error;
    }
  };

  register({
    PERMISSIONS: { MANAGE_CHANNELS: 1 << 3 },
    app,
    ensureAuthenticated: (_req, _res, next) => next(),
    ensurePermission,
    ensureServerOwnership: () => { throw new Error('Channel management must use role permissions.'); },
    listChannelsForServer: { all: () => [] },
    insertChannel: { run: (...args) => { insertCalls.push(args); return { lastInsertRowid: 21 }; } },
    selectServerById: { get: (id) => ({ id }) },
    serializeServerEntity: (server) => ({ ...server, channels: [] }),
    broadcastServerUpdate: () => {}
  });

  return { routes, permissionCalls, insertCalls };
}

function invoke(handler, body) {
  const result = { status: 200, payload: null };
  handler({ params: { serverId: '3' }, body, user: { id: 8 } }, {
    status(code) { result.status = code; return this; },
    json(payload) { result.payload = payload; return this; }
  });
  return result;
}

test('channel creation authorizes members through MANAGE_CHANNELS', () => {
  const { routes, permissionCalls, insertCalls } = setup();
  const result = invoke(routes.get('POST /api/servers/:serverId/channels').at(-1), {
    name: 'dev-room', type: 'text', topic: 'Development'
  });

  assert.equal(result.status, 201);
  assert.deepEqual(permissionCalls, [[3, 8, 1 << 3]]);
  assert.equal(insertCalls.length, 1);
  assert.deepEqual(insertCalls[0].slice(0, 3), [3, 'text', 'dev-room']);
});

test('channel creation rejects members without MANAGE_CHANNELS', () => {
  const { routes, permissionCalls, insertCalls } = setup({ deny: true });
  const result = invoke(routes.get('POST /api/servers/:serverId/channels').at(-1), {
    name: 'dev-room', type: 'text', topic: ''
  });

  assert.equal(result.status, 403);
  assert.deepEqual(permissionCalls, [[3, 8, 1 << 3]]);
  assert.equal(insertCalls.length, 0);
});
