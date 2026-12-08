'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { register } = require('./server-danger-zone');

function setup({ ownerId = 1 } = {}) {
  const routes = new Map();
  const calls = [];
  const removedFiles = [];
  const emitted = [];
  const leftRooms = [];
  const app = new Proxy({}, { get: (_target, method) => (route, ...handlers) => routes.set(String(method).toUpperCase() + ' ' + route, handlers) });
  const server = { id: 7, owner_id: ownerId, name: 'Studio' };
  const db = {
    transaction(callback) { return callback; },
    prepare(sql) {
      return {
        get: (...args) => sql.includes('SELECT user_id FROM server_members') ? (args[1] === 2 ? { user_id: 2 } : null) : null,
        all: () => sql.includes('FROM server_members') ? [{ user_id: 1 }, { user_id: 2 }]
          : sql.includes('FROM channels') ? [{ id: 8 }]
          : sql.includes('FROM server_attachments') ? [{ path: 'stored-image.png' }] : [],
        run: (...args) => { calls.push({ sql, args }); return { changes: 1 }; }
      };
    }
  };
  const io = {
    to: (room) => ({ emit: (event, payload) => emitted.push({ room, event, payload }) }),
    in: (room) => ({ socketsLeave: (channelRoom) => leftRooms.push({ room, channelRoom }) })
  };
  register({
    app, db, ensureAuthenticated: (_req, _res, next) => next(),
    ensureServerOwnership: (id, userId) => {
      if (id !== server.id) throw Object.assign(new Error('Not found'), { statusCode: 404 });
      return server;
    },
    selectServerById: { get: () => server },
    broadcastServerUpdate: () => {},
    io, getUserRoom: (id) => 'user:' + id, getChannelRoom: (id) => 'channel:' + id,
    removeFileSafe: async (file) => removedFiles.push(file),
    uploadsDir: '/hearth/uploads', path
  });
  return { routes, calls, removedFiles, emitted, leftRooms, server };
}

function response() {
  const result = { status: 200, payload: null };
  return { result, res: { status(code) { result.status = code; return this; }, json(payload) { result.payload = payload; return this; } } };
}

test('only the current owner can transfer ownership', () => {
  const { routes, calls, server } = setup();
  const { result, res } = response();
  routes.get('POST /api/servers/:serverId/transfer-ownership').at(-1)(
    { params: { serverId: '7' }, body: { newOwnerId: 2 }, user: { id: 3 } }, res
  );
  assert.equal(result.status, 403);
  assert.equal(calls.length, 0);
  assert.equal(server.owner_id, 1);
});

test('ownership transfer requires a current member and records the action', () => {
  const { routes, calls, server, emitted } = setup();
  const { result, res } = response();
  routes.get('POST /api/servers/:serverId/transfer-ownership').at(-1)(
    { params: { serverId: '7' }, body: { newOwnerId: 2 }, user: { id: 1 } }, res
  );
  assert.equal(result.status, 200);
  assert.equal(calls.some((call) => call.sql.includes('UPDATE servers SET owner_id')), true);
  assert.equal(calls.some((call) => call.sql.includes('INSERT INTO server_audit_log')), true);
  assert.equal(server.owner_id, 1);
  assert.equal(emitted.length, 2);
});

test('deleting a server requires an exact name confirmation and removes related records', async () => {
  const { routes, calls, removedFiles, emitted, leftRooms } = setup();
  const { result, res } = response();
  await routes.get('POST /api/servers/:serverId/delete').at(-1)(
    { params: { serverId: '7' }, body: { confirmName: 'Studio' }, user: { id: 1 } }, res
  );
  assert.equal(result.status, 200);
  for (const table of ['message_reactions', 'message_pins', 'channel_read_states', 'channel_permission_overrides', 'voice_sessions', 'server_attachments', 'server_messages', 'server_invites', 'server_bans', 'server_member_roles', 'server_roles', 'channels', 'server_members', 'server_settings', 'servers']) {
    assert.equal(calls.some((call) => call.sql.includes('DELETE FROM ' + table)), true, table);
  }
  assert.deepEqual(removedFiles.map((file) => file.replaceAll('\\', '/')), ['/hearth/uploads/stored-image.png']);
  assert.equal(emitted.filter((item) => item.event === 'server:leave').length, 2);
  assert.equal(leftRooms.length, 2);
});

test('server deletion rejects a mismatched confirmation name', async () => {
  const { routes, calls } = setup();
  const { result, res } = response();
  await routes.get('POST /api/servers/:serverId/delete').at(-1)(
    { params: { serverId: '7' }, body: { confirmName: 'Wrong' }, user: { id: 1 } }, res
  );
  assert.equal(result.status, 400);
  assert.equal(calls.length, 0);
});

test('a non-owner cannot delete a server even if ownership lookup succeeds', async () => {
  const { routes, calls } = setup();
  const { result, res } = response();
  await routes.get('POST /api/servers/:serverId/delete').at(-1)(
    { params: { serverId: '7' }, body: { confirmName: 'Studio' }, user: { id: 3 } }, res
  );
  assert.equal(result.status, 403);
  assert.equal(calls.length, 0);
});
