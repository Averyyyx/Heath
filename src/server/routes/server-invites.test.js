'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { register } = require('./server-invites');

function setup({ banned = false, member = null, invite = null, deny = false, ownerId = 1, inviteUpdateChanges = 1 } = {}) {
  const routes = new Map();
  const calls = [];
  const rooms = [];
  const events = [];
  let isBanned = banned;
  let transactionMode = 'deferred';
  const inviteRow = invite || {
    id: 4, server_id: 3, owner_id: 1, token_hash: '', expires_at: '2099-01-01 00:00:00',
    max_uses: 0, uses: 0, revoked_at: null
  };
  const db = {
    prepare(sql) {
      return {
        get: (...args) => {
          if (sql.includes('FROM server_invites i')) return inviteRow;
          if (sql.includes('FROM server_bans')) return isBanned ? { server_id: 3, user_id: 8 } : undefined;
          if (sql.includes('SELECT id FROM server_invites')) return { id: 4 };
          if (sql.includes('SELECT 1 FROM server_bans')) return isBanned ? { 1: 1 } : undefined;
          return undefined;
        },
        run: (...args) => { calls.push({ sql, args }); return { changes: sql.includes('UPDATE server_invites SET uses') ? inviteUpdateChanges : 1 }; },
        all: () => []
      };
    },
    transaction(callback) {
      const run = callback;
      run.immediate = () => { transactionMode = 'immediate'; return callback(); };
      return run;
    }
  };
  const app = new Proxy({}, { get: (_target, method) => (path, ...handlers) => routes.set(`${String(method).toUpperCase()} ${path}`, handlers) });
  register({
    PERMISSIONS: { MANAGE_SERVER: 2, ADMIN: 1 }, app, db,
    ensureAuthenticated: (_req, _res, next) => next(),
    ensurePermission: () => { if (deny) { const error = new Error('Forbidden'); error.statusCode = 403; throw error; } return 2; },
    friendActionLimiter: (_req, _res, next) => next(),
    randomBytes: () => Buffer.alloc(32, 1),
    selectServerById: { get: () => ({ id: 3, owner_id: ownerId }) },
    selectServerMember: { get: () => member },
    selectDefaultRole: { get: () => ({ position: 0 }) },
    selectMemberRoles: { all: () => [{ position: 10 }] },
    serializeServerEntity: (server, userId) => ({ id: server.id, userId }),
    broadcastServerUpdate: () => {},
    getChannelRoom: (id) => `channel:${id}`, getUserRoom: (id) => `user:${id}`,
    io: { in: (room) => ({ socketsLeave: (channel) => rooms.push([room, channel]) }), to: (room) => ({ emit: (event, payload) => events.push({ room, event, payload }) }) },
    listChannelsForServer: { all: () => [{ id: 7 }, { id: 8 }] }
  });
  return { routes, calls, rooms, events, setBanned: (value) => { isBanned = value; }, getTransactionMode: () => transactionMode };
}

function invoke(handler, { params = {}, body = {}, userId = 8 } = {}) {
  const result = { status: 200, payload: null };
  handler({ params, body, user: { id: userId } }, {
    status(code) { result.status = code; return this; },
    json(payload) { result.payload = payload; return this; }
  });
  return result;
}

test('invite creation stores only a token hash and returns the raw token once', () => {
  const { routes, calls } = setup();
  const result = invoke(routes.get('POST /api/servers/:serverId/invites').at(-1), {
    params: { serverId: '3' }, body: { expiresInHours: 24, maxUses: 5 }
  });
  assert.equal(result.status, 201);
  assert.equal(result.payload.invite.token.length, 43);
  const insert = calls.find((call) => call.sql.includes('INSERT INTO server_invites'));
  assert.ok(insert);
  assert.notEqual(insert.args[1], result.payload.invite.token);
  assert.equal(insert.args[4], 5);
});

test('invite creation validates expiration and use limits', () => {
  const { routes, calls } = setup();
  const handler = routes.get('POST /api/servers/:serverId/invites').at(-1);
  assert.equal(invoke(handler, { params: { serverId: '3' }, body: { expiresInHours: 0 } }).status, 400);
  assert.equal(invoke(handler, { params: { serverId: '3' }, body: { maxUses: -1 } }).status, 400);
  assert.equal(calls.length, 0);
});

test('workspace bans block invite redemption without creating membership', () => {
  const { routes, calls } = setup({ banned: true });
  const result = invoke(routes.get('POST /api/invites/:token/join').at(-1), {
    params: { token: 'A'.repeat(43) }
  });
  assert.equal(result.status, 403);
  assert.equal(calls.some((call) => call.sql.includes('INSERT INTO server_members')), false);
});

test('invite redemption rejects malformed tokens before database mutation', () => {
  const { routes, calls } = setup();
  const result = invoke(routes.get('POST /api/invites/:token/join').at(-1), { params: { token: 'short' } });
  assert.equal(result.status, 400);
  assert.equal(calls.length, 0);
});

test('invite redemption rejects users who are already members', () => {
  const { routes, calls } = setup({ member: { server_id: 3, user_id: 8 } });
  const result = invoke(routes.get('POST /api/invites/:token/join').at(-1), {
    params: { token: '0123456789abcdef0123456789abcdef01234567890' }
  });
  assert.equal(result.status, 409);
  assert.equal(calls.length, 0);
});

test('invite listing and revocation are scoped to the current workspace', () => {
  const { routes, calls } = setup();
  const list = invoke(routes.get('GET /api/servers/:serverId/invites').at(-1), { params: { serverId: '3' } });
  assert.equal(list.status, 200);
  assert.deepEqual(list.payload.invites, []);
  const revoke = invoke(routes.get('DELETE /api/servers/:serverId/invites/:inviteId').at(-1), {
    params: { serverId: '3', inviteId: '4' }
  });
  assert.equal(revoke.status, 200);
  assert.equal(revoke.payload.revoked, true);
  assert.ok(calls.some((call) => call.sql.includes('UPDATE server_invites') && call.args[0] === 4 && call.args[1] === 3));
});

test('revoking an invite requires workspace management permission', () => {
  const { routes } = setup({ deny: true });
  const result = invoke(routes.get('DELETE /api/servers/:serverId/invites/:inviteId').at(-1), {
    params: { serverId: '3', inviteId: '4' }
  });
  assert.equal(result.status, 403);
});


test('ban compares actor and owner ids consistently when database ids are strings', () => {
  const self = setup({ member: { server_id: 3, user_id: 9 } });
  const ban = self.routes.get('POST /api/servers/:serverId/members/:memberId/ban').at(-1);
  assert.equal(invoke(ban, { params: { serverId: '3', memberId: '9' }, userId: '9' }).status, 400);

  const owner = setup({ ownerId: '8', member: { server_id: 3, user_id: 9 } });
  const ownerBan = owner.routes.get('POST /api/servers/:serverId/members/:memberId/ban').at(-1);
  const result = invoke(ownerBan, { params: { serverId: '3', memberId: '9' }, userId: 8 });
  assert.equal(result.status, 200);
  assert.equal(result.payload.banned, true);
  assert.ok(owner.calls.some((call) => call.sql.includes('INSERT INTO server_bans')));
});

test('invite redemption reserves a use with a conditional update before creating membership', () => {
  const harness = setup({ invite: { id: 4, server_id: 3, max_uses: 1, uses: 0 } });
  const { routes, calls } = harness;
  const result = invoke(routes.get('POST /api/invites/:token/join').at(-1), {
    params: { token: 'A'.repeat(43) }
  });
  assert.equal(result.status, 201);
  assert.equal(harness.getTransactionMode(), 'immediate');
  const reserveIndex = calls.findIndex((call) => call.sql.includes('UPDATE server_invites SET uses = uses + 1'));
  const insertIndex = calls.findIndex((call) => call.sql.includes('INSERT INTO server_members'));
  assert.ok(reserveIndex >= 0);
  assert.ok(insertIndex > reserveIndex);
  const reservation = calls[reserveIndex];
  assert.match(reservation.sql, /revoked_at IS NULL/);
  assert.match(reservation.sql, /julianday\(expires_at\) > julianday\('now'\)/);
  assert.match(reservation.sql, /uses < max_uses/);
});

test('an invite that loses its final use during redemption cannot create membership', () => {
  const { routes, calls } = setup({ inviteUpdateChanges: 0 });
  const result = invoke(routes.get('POST /api/invites/:token/join').at(-1), {
    params: { token: 'A'.repeat(43) }
  });
  assert.equal(result.status, 404);
  assert.equal(calls.some((call) => call.sql.includes('INSERT INTO server_members')), false);
});

test('removing a workspace ban allows a later valid invite redemption', () => {
  const harness = setup({ banned: true });
  const token = 'A'.repeat(43);
  const join = harness.routes.get('POST /api/invites/:token/join').at(-1);
  assert.equal(invoke(join, { params: { token } }).status, 403);

  const unban = harness.routes.get('DELETE /api/servers/:serverId/bans/:memberId').at(-1);
  const unbanned = invoke(unban, { params: { serverId: '3', memberId: '8' }, userId: 1 });
  assert.equal(unbanned.status, 200);
  assert.equal(unbanned.payload.unbanned, true);
  assert.ok(harness.calls.some((call) => call.sql.includes('DELETE FROM server_bans') && call.args[0] === 3 && call.args[1] === 8));

  harness.setBanned(false);
  const joined = invoke(join, { params: { token } });
  assert.equal(joined.status, 201);
  assert.equal(joined.payload.joined, true);
});

test('banning removes voice, role and membership records and disconnects channel rooms', () => {
  const harness = setup({ member: { server_id: 3, user_id: 9 } });
  const ban = harness.routes.get('POST /api/servers/:serverId/members/:memberId/ban').at(-1);
  const result = invoke(ban, { params: { serverId: '3', memberId: '9' }, userId: 1 });
  assert.equal(result.status, 200);
  assert.equal(harness.calls.filter((call) => /DELETE FROM (voice_sessions|server_member_roles|server_members)/.test(call.sql)).length, 3);
  assert.deepEqual(harness.rooms, [['user:9', 'channel:7'], ['user:9', 'channel:8']]);
  assert.ok(harness.events.some((event) => event.event === 'server:kick' && event.payload.banned === true));
});
