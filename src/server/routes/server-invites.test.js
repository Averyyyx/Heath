'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { register } = require('./server-invites');

function setup({ banned = false, member = null, invite = null, deny = false, ownerId = 1 } = {}) {
  const routes = new Map();
  const calls = [];
  const inviteRow = invite || {
    id: 4, server_id: 3, owner_id: 1, token_hash: '', expires_at: '2099-01-01 00:00:00',
    max_uses: 0, uses: 0, revoked_at: null
  };
  const db = {
    prepare(sql) {
      return {
        get: (...args) => {
          if (sql.includes('FROM server_invites i')) return inviteRow;
          if (sql.includes('FROM server_bans')) return banned ? { server_id: 3, user_id: 8 } : undefined;
          if (sql.includes('SELECT id FROM server_invites')) return { id: 4 };
          if (sql.includes('SELECT 1 FROM server_bans')) return banned ? { 1: 1 } : undefined;
          return undefined;
        },
        run: (...args) => { calls.push({ sql, args }); return { changes: 1 }; },
        all: () => []
      };
    },
    transaction(callback) { return callback; }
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
    io: { in: () => ({ socketsLeave: () => {} }), to: () => ({ emit: () => {} }) },
    listChannelsForServer: { all: () => [] }
  });
  return { routes, calls };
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
