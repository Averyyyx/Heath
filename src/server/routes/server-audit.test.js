'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { register, recordServerAuditEvent } = require('./server-audit');

function setup(entries = [], denyPermission = false) {
  const routes = new Map();
  const calls = [];
  const app = new Proxy({}, { get: (_target, method) => (path, ...handlers) => routes.set(String(method).toUpperCase() + ' ' + path, handlers) });
  const db = { prepare(sql) { return { all: (...args) => { calls.push({ sql, args }); return entries; }, run: (...args) => calls.push({ sql, args }) }; } };
  register({ app, db, ensureAuthenticated: (_req, _res, next) => next(), ensurePermission: () => { if (denyPermission) throw Object.assign(new Error('Forbidden'), { statusCode: 403 }); }, PERMISSIONS: { MANAGE_SERVER: 2 } });
  return { routes, calls, db };
}

function invoke(handler, request = {}) {
  const result = { status: 200, payload: null };
  handler({ params: { serverId: '7' }, query: {}, user: { id: 1 }, ...request }, {
    status(code) { result.status = code; return this; },
    json(payload) { result.payload = payload; return this; }
  });
  return result;
}

test('server audit log is permission-protected and returns parsed entries', () => {
  const { routes } = setup([{ id: 4, action: 'server.profile.updated', details: '{"fields":["name"]}', actor_id: 1 }]);
  const result = invoke(routes.get('GET /api/servers/:serverId/audit-log').at(-1));
  assert.equal(result.status, 200);
  assert.deepEqual(result.payload.entries[0].details, { fields: ['name'] });
});

test('server audit log clamps requested page size', () => {
  const { routes, calls } = setup([]);
  invoke(routes.get('GET /api/servers/:serverId/audit-log').at(-1), { query: { limit: '10000' } });
  assert.equal(calls[0].args[1], 100);
});

test('server audit writer stores structured details as JSON', () => {
  const calls = [];
  const db = { prepare: (sql) => ({ run: (...args) => calls.push({ sql, args }) }) };
  recordServerAuditEvent(db, { serverId: 7, actorId: 1, action: 'server.test', details: { safe: true } });
  assert.equal(calls[0].args[5], '{"safe":true}');
});

test('server audit log denies users without server management permission', () => {
  const { routes } = setup([], true);
  const result = invoke(routes.get('GET /api/servers/:serverId/audit-log').at(-1));
  assert.equal(result.status, 403);
});
