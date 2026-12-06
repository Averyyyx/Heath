'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { register } = require('./server-members');

const PERMISSIONS = { ADMIN: 1, MANAGE_SERVER: 1 << 1 };

function setup({ deny = false, ownerId = 1, actorPosition = 10, targetPosition = 1, targetExists = true } = {}) {
  const routes = new Map();
  const calls = [];
  const rooms = [];
  const app = new Proxy({}, { get: (_target, method) => (path, ...handlers) => routes.set(`${String(method).toUpperCase()} ${path}`, handlers) });
  register({
    PERMISSIONS, app, ensureAuthenticated: (_req, _res, next) => next(),
    ensurePermission: () => { if (deny) { const error = new Error('Forbidden'); error.statusCode = 403; throw error; } return PERMISSIONS.MANAGE_SERVER; },
    hasPermission: (permissions, required) => (permissions & required) === required,
    selectServerById: { get: () => ({ id: 3, owner_id: ownerId }) },
    selectServerMember: { get: () => targetExists ? ({ server_id: 3, user_id: 9 }) : null },
    selectMemberRoles: { all: (_serverId, userId) => [{ position: userId === 8 ? actorPosition : targetPosition }] },
    selectDefaultRole: { get: () => ({ position: 0 }) },
    db: { transaction: (callback) => callback, prepare: (sql) => ({ run: (...args) => calls.push({ sql, args }) }) },
    getUserRoom: (id) => `user:${id}`, getChannelRoom: (id) => `channel:${id}`,
    listChannelsForServer: { all: () => [{ id: 7 }, { id: 8 }] },
    io: { in: (room) => ({ socketsLeave: (channel) => rooms.push([room, channel]) }), to: () => ({ emit: () => {} }) },
    broadcastServerUpdate: () => calls.push({ broadcast: true })
  });
  return { routes, calls, rooms };
}

function invoke(handler, { memberId = '9', userId = 8 } = {}) {
  const result = { status: 200, payload: null };
  handler({ params: { serverId: '3', memberId }, user: { id: userId } }, {
    status(code) { result.status = code; return this; },
    json(payload) { result.payload = payload; return this; }
  });
  return result;
}

test('kick removes a lower-ranked member and clears their voice and channel sessions', () => {
  const { routes, calls, rooms } = setup();
  const result = invoke(routes.get('POST /api/servers/:serverId/members/:memberId/kick').at(-1));
  assert.equal(result.status, 200);
  assert.deepEqual(result.payload, { kicked: true, serverId: 3, memberId: 9 });
  assert.equal(calls.filter((call) => call.sql?.includes('DELETE FROM')).length, 3);
  assert.deepEqual(rooms, [['user:9', 'channel:7'], ['user:9', 'channel:8']]);
});

test('kick requires server management permission', () => {
  const { routes, calls } = setup({ deny: true });
  const result = invoke(routes.get('POST /api/servers/:serverId/members/:memberId/kick').at(-1));
  assert.equal(result.status, 403);
  assert.equal(calls.some((call) => call.sql?.includes('DELETE FROM')), false);
});

test('kick cannot target the owner, self, or a peer with an equal or higher role', () => {
  const route = () => setup().routes.get('POST /api/servers/:serverId/members/:memberId/kick').at(-1);
  assert.equal(invoke(route(), { memberId: '1' }).status, 400);
  assert.equal(invoke(route(), { memberId: '8' }).status, 400);
  const peer = setup({ targetPosition: 10 });
  assert.equal(invoke(peer.routes.get('POST /api/servers/:serverId/members/:memberId/kick').at(-1)).status, 403);
});

test('kick rejects malformed ids and members who already left', () => {
  const invalid = setup();
  assert.equal(invoke(invalid.routes.get('POST /api/servers/:serverId/members/:memberId/kick').at(-1), { memberId: 'NaN' }).status, 400);
  const missing = setup({ targetExists: false });
  assert.equal(invoke(missing.routes.get('POST /api/servers/:serverId/members/:memberId/kick').at(-1)).status, 404);
});

test('the space owner can remove a lower-ranked member', () => {
  const owner = setup({ ownerId: 8, actorPosition: 0, targetPosition: 100 });
  const result = invoke(owner.routes.get('POST /api/servers/:serverId/members/:memberId/kick').at(-1));
  assert.equal(result.status, 200);
  assert.equal(result.payload.kicked, true);
});

test('kick compares actor and owner ids consistently when database ids are strings', () => {
  const self = setup({ ownerId: 1 });
  const handler = self.routes.get('POST /api/servers/:serverId/members/:memberId/kick').at(-1);
  assert.equal(invoke(handler, { memberId: '9', userId: '9' }).status, 400);

  const owner = setup({ ownerId: '8', actorPosition: 0, targetPosition: 100 });
  const ownerHandler = owner.routes.get('POST /api/servers/:serverId/members/:memberId/kick').at(-1);
  assert.equal(invoke(ownerHandler, { userId: 8 }).status, 200);
});
