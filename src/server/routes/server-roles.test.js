'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { register } = require('./server-roles');

const PERMISSIONS = { ADMIN: 1, MANAGE_SERVER: 1 << 1, MANAGE_ROLES: 1 << 2 };

function setup({ actorPermissions = PERMISSIONS.MANAGE_ROLES, roles = [], ownerId = 99, hasPlus = true } = {}) {
  const routes = new Map();
  const inserted = [];
  const updated = [];
  const deleted = [];
  const assigned = [];
  const cleanup = [];
  const app = new Proxy({}, {
    get: (_target, method) => (path, ...handlers) => routes.set(`${String(method).toUpperCase()} ${path}`, handlers)
  });
  const registerRoles = new Map(roles.map((role) => [role.id, role]));
  register({
    PERMISSIONS, app,
    ensureAuthenticated: (_req, _res, next) => next(),
    ensurePermission: () => actorPermissions,
    hasPermission: (permissions, required) => (permissions & PERMISSIONS.ADMIN) === PERMISSIONS.ADMIN || (permissions & required) === required,
    selectActiveSubscription: { get: () => hasPlus ? ({ id: 1 }) : null },
    selectServerById: { get: (id) => id === 3 ? { id, owner_id: ownerId } : null },
    selectMemberRoles: { all: (_serverId, userId) => userId === 8 ? [{ id: 5, position: 10, permissions: PERMISSIONS.MANAGE_ROLES }] : [] },
    selectDefaultRole: { get: () => ({ id: 1, position: 0, is_default: true }) },
    selectRolesForServer: { all: () => [...registerRoles.values()] },
    selectRoleById: { get: (id) => registerRoles.get(id) || null },
    selectServerMember: { get: (_serverId, userId) => ({ server_id: 3, user_id: userId }) },
    insertRole: { run: (...args) => { inserted.push(args); return { lastInsertRowid: 20 }; } },
    updateRole: { run: (...args) => updated.push(args) },
    deleteRole: { run: (...args) => deleted.push(args) },
    assignRoleToMember: { run: (...args) => assigned.push(['assign', ...args]) },
    removeRoleFromMember: { run: (...args) => assigned.push(['remove', ...args]) },
    listServerMembersSerialized: () => [],
    broadcastServerUpdate: () => {},
    db: {
      transaction: (callback) => callback,
      prepare: (sql) => ({ run: (...args) => cleanup.push({ sql, args }) })
    }
  });
  return { routes, inserted, updated, deleted, assigned, cleanup };
}

function invoke(handler, { params = { serverId: '3' }, body = {}, user = { id: 8 } } = {}) {
  const result = { status: 200, payload: null };
  handler({ params, body, user }, {
    status(code) { result.status = code; return this; },
    json(payload) { result.payload = payload; return this; }
  });
  return result;
}

test('role creation uses the caller permission ceiling and stores validated values', () => {
  const { routes, inserted } = setup();
  const result = invoke(routes.get('POST /api/servers/:serverId/roles').at(-1), {
    body: { name: 'Moderators', color: '#123456', permissions: 4 }
  });
  assert.equal(result.status, 201);
  assert.deepEqual(inserted[0], [3, 'Moderators', '#123456', '', 'none', 'default', 9, 4, 0]);
});

test('role creation rejects non-text names instead of coercing them', () => {
  const { routes, inserted } = setup();
  const result = invoke(routes.get('POST /api/servers/:serverId/roles').at(-1), {
    body: { name: { value: 'Moderators' }, color: '#123456', permissions: 4 }
  });
  assert.equal(result.status, 400);
  assert.equal(inserted.length, 0);
});

test('role creation rejects string permission masks instead of coercing them', () => {
  const { routes, inserted } = setup();
  const result = invoke(routes.get('POST /api/servers/:serverId/roles').at(-1), {
    body: { name: 'Moderators', color: '#123456', permissions: '4' }
  });
  assert.equal(result.status, 400);
  assert.equal(inserted.length, 0);
});

test('a role manager cannot grant administrator permission', () => {
  const { routes, inserted } = setup();
  const result = invoke(routes.get('POST /api/servers/:serverId/roles').at(-1), {
    body: { name: 'Admins', color: '#123456', permissions: PERMISSIONS.ADMIN }
  });
  assert.equal(result.status, 403);
  assert.equal(inserted.length, 0);
});

test('role updates cannot target a role at or above the caller position', () => {
  const { routes, updated } = setup({ roles: [{ id: 7, server_id: 3, name: 'High', color: '#123456', position: 10, permissions: 0, is_default: 0 }] });
  const result = invoke(routes.get('PUT /api/servers/:serverId/roles/:roleId').at(-1), {
    params: { serverId: '3', roleId: '7' },
    body: { name: 'Changed', color: '#123456', permissions: 0, position: 9 }
  });
  assert.equal(result.status, 403);
  assert.equal(updated.length, 0);
});

test('role updates reject string positions instead of coercing them', () => {
  const { routes, updated } = setup({
    roles: [{ id: 8, server_id: 3, name: 'Helper', color: '#123456', position: 5, permissions: 0, is_default: 0 }]
  });
  const result = invoke(routes.get('PUT /api/servers/:serverId/roles/:roleId').at(-1), {
    params: { serverId: '3', roleId: '8' },
    body: { position: '4' }
  });
  assert.equal(result.status, 400);
  assert.equal(updated.length, 0);
});

test('default roles cannot be deleted', () => {
  const { routes, deleted } = setup({ roles: [{ id: 1, server_id: 3, name: 'Community', color: '#123456', position: 0, permissions: 0, is_default: 1 }] });
  const result = invoke(routes.get('DELETE /api/servers/:serverId/roles/:roleId').at(-1), {
    params: { serverId: '3', roleId: '1' }
  });
  assert.equal(result.status, 400);
  assert.equal(deleted.length, 0);
});

test('role managers cannot assign a role at or above their own position', () => {
  const { routes, assigned } = setup({ roles: [{ id: 9, server_id: 3, name: 'Lead', color: '#123456', position: 10, permissions: 0, is_default: 0 }] });
  const result = invoke(routes.get('POST /api/servers/:serverId/members/:memberId/roles').at(-1), {
    params: { serverId: '3', memberId: '12' },
    body: { roleId: 9, action: 'assign' }
  });
  assert.equal(result.status, 403);
  assert.equal(assigned.length, 0);
});


test('role managers can assign a lower role to a member below their hierarchy', () => {
  const { routes, assigned } = setup({ roles: [{ id: 11, server_id: 3, name: 'Helper', color: '#123456', position: 5, permissions: 0, is_default: 0 }] });
  const result = invoke(routes.get('POST /api/servers/:serverId/members/:memberId/roles').at(-1), {
    params: { serverId: '3', memberId: '12' },
    body: { roleId: 11, action: 'assign' }
  });
  assert.equal(result.status, 200);
  assert.deepEqual(assigned, [['assign', 3, 11, 12]]);
});

test('role managers cannot change roles for a member at or above their hierarchy', () => {
  const { routes, assigned } = setup({ roles: [{ id: 11, server_id: 3, name: 'Helper', color: '#123456', position: 5, permissions: 0, is_default: 0 }] });
  const result = invoke(routes.get('POST /api/servers/:serverId/members/:memberId/roles').at(-1), {
    params: { serverId: '3', memberId: '99' },
    body: { roleId: 11, action: 'assign' }
  });
  assert.equal(result.status, 403);
  assert.equal(assigned.length, 0);
});

test('role managers cannot grant permissions they do not have', () => {
  const { routes, inserted } = setup();
  const result = invoke(routes.get('POST /api/servers/:serverId/roles').at(-1), {
    body: { name: 'Server Admin', color: '#123456', permissions: PERMISSIONS.MANAGE_SERVER }
  });
  assert.equal(result.status, 403);
  assert.equal(inserted.length, 0);
});

test('role managers cannot add unheld permissions to an existing role', () => {
  const { routes, updated } = setup({
    roles: [{ id: 12, server_id: 3, name: 'Helper', color: '#123456', position: 5, permissions: 0, is_default: 0 }]
  });
  const result = invoke(routes.get('PUT /api/servers/:serverId/roles/:roleId').at(-1), {
    params: { serverId: '3', roleId: '12' },
    body: { permissions: PERMISSIONS.MANAGE_SERVER }
  });
  assert.equal(result.status, 403);
  assert.equal(updated.length, 0);
});

test('role managers can edit metadata without gaining an existing unheld permission', () => {
  const { routes, updated } = setup({
    roles: [{ id: 13, server_id: 3, name: 'Legacy', color: '#123456', position: 5, permissions: PERMISSIONS.MANAGE_SERVER, is_default: 0 }]
  });
  const result = invoke(routes.get('PUT /api/servers/:serverId/roles/:roleId').at(-1), {
    params: { serverId: '3', roleId: '13' },
    body: { name: 'Legacy Helpers' }
  });
  assert.equal(result.status, 200);
  assert.equal(updated.length, 1);
});

test('role managers can remove permissions they do not hold from an existing role', () => {
  const { routes, updated } = setup({
    roles: [{ id: 14, server_id: 3, name: 'Legacy', color: '#123456', position: 5, permissions: PERMISSIONS.MANAGE_SERVER, is_default: 0 }]
  });
  const result = invoke(routes.get('PUT /api/servers/:serverId/roles/:roleId').at(-1), {
    params: { serverId: '3', roleId: '14' },
    body: { permissions: 0 }
  });
  assert.equal(result.status, 200);
  assert.equal(updated[0][6], 0);
});

test('default role cannot be manually assigned or removed from a member', () => {
  const { routes, assigned } = setup({
    roles: [{ id: 1, server_id: 3, name: 'Community', color: '#123456', position: 0, permissions: 0, is_default: 1 }]
  });
  const result = invoke(routes.get('POST /api/servers/:serverId/members/:memberId/roles').at(-1), {
    params: { serverId: '3', memberId: '12' },
    body: { roleId: 1, action: 'remove' }
  });
  assert.equal(result.status, 400);
  assert.equal(assigned.length, 0);
});


test('role managers cannot assign a role that grants permissions they do not hold', () => {
  const { routes, assigned } = setup({
    actorPermissions: PERMISSIONS.MANAGE_ROLES,
    roles: [{ id: 21, server_id: 3, name: 'Server Managers', color: '#123456', position: 5, permissions: PERMISSIONS.MANAGE_SERVER, is_default: 0 }]
  });
  const result = invoke(routes.get('POST /api/servers/:serverId/members/:memberId/roles').at(-1), {
    params: { serverId: '3', memberId: '12' },
    body: { roleId: 21, action: 'assign' }
  });
  assert.equal(result.status, 403);
  assert.equal(assigned.length, 0);
});

test('administrators can assign a role with permissions beyond their ordinary role mask', () => {
  const { routes, assigned } = setup({
    actorPermissions: PERMISSIONS.ADMIN,
    roles: [{ id: 22, server_id: 3, name: 'Server Managers', color: '#123456', position: 5, permissions: PERMISSIONS.MANAGE_SERVER, is_default: 0 }]
  });
  const result = invoke(routes.get('POST /api/servers/:serverId/members/:memberId/roles').at(-1), {
    params: { serverId: '3', memberId: '12' },
    body: { roleId: 22, action: 'assign' }
  });
  assert.equal(result.status, 200);
  assert.deepEqual(assigned, [['assign', 3, 22, 12]]);
});

test('role managers may remove a lower role even when they do not hold its permissions', () => {
  const { routes, assigned } = setup({
    actorPermissions: PERMISSIONS.MANAGE_ROLES,
    roles: [{ id: 23, server_id: 3, name: 'Legacy Managers', color: '#123456', position: 5, permissions: PERMISSIONS.MANAGE_SERVER, is_default: 0 }]
  });
  const result = invoke(routes.get('POST /api/servers/:serverId/members/:memberId/roles').at(-1), {
    params: { serverId: '3', memberId: '12' },
    body: { roleId: 23, action: 'remove' }
  });
  assert.equal(result.status, 200);
  assert.deepEqual(assigned, [['remove', 3, 23, 12]]);
});

test('role managers cannot move a lower role to their own hierarchy level', () => {
  const { routes, updated } = setup({
    roles: [{ id: 24, server_id: 3, name: 'Helper', color: '#123456', position: 5, permissions: 0, is_default: 0 }]
  });
  const result = invoke(routes.get('PUT /api/servers/:serverId/roles/:roleId').at(-1), {
    params: { serverId: '3', roleId: '24' },
    body: { position: 10 }
  });
  assert.equal(result.status, 403);
  assert.equal(updated.length, 0);
});

test('role managers cannot add administrator permission while editing a lower role', () => {
  const { routes, updated } = setup({
    roles: [{ id: 25, server_id: 3, name: 'Helper', color: '#123456', position: 5, permissions: 0, is_default: 0 }]
  });
  const result = invoke(routes.get('PUT /api/servers/:serverId/roles/:roleId').at(-1), {
    params: { serverId: '3', roleId: '25' },
    body: { permissions: PERMISSIONS.ADMIN }
  });
  assert.equal(result.status, 403);
  assert.equal(updated.length, 0);
});

test('administrators may move and edit roles across the ordinary hierarchy ceiling', () => {
  const { routes, updated } = setup({
    actorPermissions: PERMISSIONS.ADMIN,
    roles: [{ id: 26, server_id: 3, name: 'Helper', color: '#123456', position: 5, permissions: 0, is_default: 0 }]
  });
  const result = invoke(routes.get('PUT /api/servers/:serverId/roles/:roleId').at(-1), {
    params: { serverId: '3', roleId: '26' },
    body: { position: 900, permissions: PERMISSIONS.MANAGE_SERVER }
  });
  assert.equal(result.status, 200);
  assert.equal(updated.length, 1);
  assert.equal(updated[0][5], 900);
  assert.equal(updated[0][6], PERMISSIONS.MANAGE_SERVER);
});


test('string-form owner ids retain administrator authority in role management', () => {
  const { routes, updated } = setup({
    ownerId: '8',
    roles: [{ id: 27, server_id: 3, name: 'Lead', color: '#123456', position: 10, permissions: 0, is_default: 0 }]
  });
  const result = invoke(routes.get('PUT /api/servers/:serverId/roles/:roleId').at(-1), {
    params: { serverId: '3', roleId: '27' },
    body: { position: 900 },
    user: { id: 8 }
  });
  assert.equal(result.status, 200);
  assert.equal(updated.length, 1);
});

test('role lookup accepts numeric database ids represented as strings', () => {
  const { routes, updated } = setup({
    actorPermissions: PERMISSIONS.ADMIN,
    roles: [{ id: 28, server_id: '3', name: 'Helper', color: '#123456', position: 5, permissions: 0, is_default: 0 }]
  });
  const result = invoke(routes.get('PUT /api/servers/:serverId/roles/:roleId').at(-1), {
    params: { serverId: '3', roleId: '28' },
    body: { name: 'Updated Helper' }
  });
  assert.equal(result.status, 200);
  assert.equal(updated.length, 1);
});


test('Hearth Plus role styles are validated and persisted', () => {
  const { routes, inserted } = setup();
  const result = invoke(routes.get('POST /api/servers/:serverId/roles').at(-1), {
    body: { name: 'Designers', color: '#123456', gradient_color: '#abcdef', animation: 'shimmer', font_family: 'serif', permissions: 4 }
  });
  assert.equal(result.status, 201);
  assert.deepEqual(inserted[0], [3, 'Designers', '#123456', '#abcdef', 'shimmer', 'serif', 9, 4, 0]);
  assert.equal(result.payload.role.gradient_color, '#abcdef');
  assert.equal(result.payload.role.animation, 'shimmer');
  assert.equal(result.payload.role.font_family, 'serif');
});

test('role style validation rejects invalid gradient colors and animation values', () => {
  const { routes, inserted } = setup();
  const route = routes.get('POST /api/servers/:serverId/roles').at(-1);
  const badColor = invoke(route, { body: { name: 'Designers', color: '#123456', gradient_color: 'red', animation: 'none', font_family: 'default', permissions: 0 } });
  const badAnimation = invoke(route, { body: { name: 'Designers', color: '#123456', gradient_color: '', animation: 'blink', font_family: 'default', permissions: 0 } });
  assert.equal(badColor.status, 400);
  assert.equal(badAnimation.status, 400);
  assert.equal(inserted.length, 0);
});

 
test('non-Plus users cannot enable Hearth Plus role styling', () => {
  const { routes, inserted } = setup({ hasPlus: false });
  const result = invoke(routes.get('POST /api/servers/:serverId/roles').at(-1), {
    body: { name: 'Designers', color: '#123456', gradient_color: '#abcdef', animation: 'none', font_family: 'default', permissions: 0 }
  });
  assert.equal(result.status, 403);
  assert.equal(inserted.length, 0);
});
