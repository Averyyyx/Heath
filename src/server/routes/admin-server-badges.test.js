'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { register } = require('./admin');
const { createEnsureDeveloper } = require('../middleware/developer');

function setup() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, is_developer INTEGER DEFAULT 0);
    CREATE TABLE servers (id INTEGER PRIMARY KEY, owner_id INTEGER, name TEXT, icon TEXT DEFAULT '', badge TEXT DEFAULT '');
    CREATE TABLE server_members (id INTEGER PRIMARY KEY, server_id INTEGER, user_id INTEGER);
    CREATE TABLE admin_audit_log (id INTEGER PRIMARY KEY, actor_id INTEGER, action TEXT, target_user_id INTEGER, reason TEXT);
    INSERT INTO users VALUES (1, 'dev', 1), (2, 'owner', 0);
    INSERT INTO servers (id, owner_id, name) VALUES (10, 2, 'Hearth Lab'), (11, 2, 'Other');
    INSERT INTO server_members (server_id, user_id) VALUES (10, 2);
  `);
  const selectUserById = db.prepare('SELECT * FROM users WHERE id = ?');
  const routes = new Map();
  const app = new Proxy({}, { get: (_t, method) => (path, ...handlers) => routes.set(`${String(method).toUpperCase()} ${path}`, handlers) });
  register({
    app, db, ensureAuthenticated: (_req, _res, next) => next(), ensureDeveloper: createEnsureDeveloper(selectUserById), selectUserById,
    insertAdminAuditLog: db.prepare('INSERT INTO admin_audit_log (actor_id, action, target_user_id, reason) VALUES (?, ?, ?, ?)')
  });
  return { db, routes };
}

function call(routes, key, { userId, params = {}, body = {}, query = {} }) {
  const result = { status: 200, payload: null };
  const req = { user: { id: userId }, params, body, query };
  const res = { status(code) { result.status = code; return this; }, json(payload) { result.payload = payload; return this; } };
  const [auth, developer, handler] = routes.get(key);
  let passed = false;
  auth(req, res, () => {});
  developer(req, res, () => { passed = true; });
  if (passed) handler(req, res);
  return result;
}

test('server owner cannot grant a server badge', () => {
  const { routes, db } = setup();
  const result = call(routes, 'PUT /api/admin/servers/:serverId/badge', { userId: 2, params: { serverId: '10' }, body: { badge: 'verified' } });
  assert.equal(result.status, 403);
  assert.equal(db.prepare('SELECT badge FROM servers WHERE id = 10').get().badge, '');
});

test('developer grants and revokes a badge with audit records', () => {
  const { routes, db } = setup();
  assert.equal(call(routes, 'PUT /api/admin/servers/:serverId/badge', { userId: 1, params: { serverId: '10' }, body: { badge: 'verified' } }).payload.badge, 'verified');
  assert.equal(db.prepare('SELECT badge FROM servers WHERE id = 10').get().badge, 'verified');
  call(routes, 'DELETE /api/admin/servers/:serverId/badge', { userId: 1, params: { serverId: '10' } });
  assert.equal(db.prepare('SELECT badge FROM servers WHERE id = 10').get().badge, '');
  const actions = db.prepare('SELECT action FROM admin_audit_log ORDER BY id').all().map((row) => row.action);
  assert.deepEqual(actions, ['server.badge.grant', 'server.badge.revoke']);
});

test('rejects unknown badge types and missing servers', () => {
  const { routes } = setup();
  assert.equal(call(routes, 'PUT /api/admin/servers/:serverId/badge', { userId: 1, params: { serverId: '10' }, body: { badge: 'gold' } }).status, 400);
  assert.equal(call(routes, 'PUT /api/admin/servers/:serverId/badge', { userId: 1, params: { serverId: '99' }, body: { badge: 'verified' } }).status, 404);
});

test('developer can search servers by name or id', () => {
  const { routes } = setup();
  assert.equal(call(routes, 'GET /api/admin/server-badges', { userId: 1, query: { q: 'hearth' } }).payload.servers[0].id, 10);
  assert.equal(call(routes, 'GET /api/admin/server-badges', { userId: 1, query: { q: '11' } }).payload.servers[0].name, 'Other');
  assert.equal(call(routes, 'GET /api/admin/server-badges', { userId: 2, query: { q: '11' } }).status, 403);
});
