'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { register } = require('./server-management');
const path = require('node:path');

function setup({ deny = false, parent = { id: 12, server_id: 3, type: 'category' }, roleTarget = { id: 12, server_id: 3, position: 1 }, memberTarget = { user_id: 9 }, actorRoles = [{ position: 10 }], targetRoles = [{ position: 1 }], ownerId = 1, channelType = 'text', channelRows = [{ id: 7 }, { id: 8 }] } = {}) {
  const routes = new Map();
  const permissionCalls = [];
  const insertCalls = [];
  const auditCalls = [];
  const registeredRoutes = [];
  const app = new Proxy({}, {
    get: (_target, method) => (path, ...handlers) => {
      const key = `${String(method).toUpperCase()} ${path}`;
      registeredRoutes.push(key);
      routes.set(key, handlers);
    }
  });
  const ensurePermission = (serverId, userId, permission) => {
    permissionCalls.push([serverId, userId, permission]);
    if (deny) {
      const error = new Error('Insufficient permissions.');
      error.statusCode = 403;
      throw error;
    }
    return (1 << 3) | (1 << 4) | (1 << 5) | (1 << 7) | (1 << 8);
  };

  register({
    PERMISSIONS: {
      ADMIN: 1 << 0, MANAGE_SERVER: 1 << 1, MANAGE_ROLES: 1 << 2, MANAGE_CHANNELS: 1 << 3,
      VIEW_CHANNEL: 1 << 4, SEND_MESSAGES: 1 << 5, MANAGE_MESSAGES: 1 << 6,
      CONNECT_VOICE: 1 << 7, SPEAK_VOICE: 1 << 8, STREAM: 1 << 9, PRIORITY_SPEAKER: 1 << 10
    },
    app,
    db: {
      transaction(callback) { return callback; },
      prepare(sql) {
        return {
          get: () => sql.includes('SELECT id, server_id, type') ? parent : undefined,
          all: () => sql.includes('SELECT id FROM channels WHERE server_id') ? channelRows : [],
          run: (...args) => {
            const call = { sql, args };
            if (sql.includes('server_audit_log')) auditCalls.push(call);
            else insertCalls.push(call);
            return { lastInsertRowid: 21, changes: 1 };
          }
        };
      }
    },
    ensureAuthenticated: (_req, _res, next) => next(),
    ensurePermission,
    hasPermission: (permissions, required) => (permissions & required) === required,
    selectRoleById: { get: () => roleTarget },
    selectServerMember: { get: () => memberTarget },
    upsertOverride: { run: (...args) => { insertCalls.push({ override: args }); } },
    deleteOverride: { run: (...args) => { insertCalls.push({ deletedOverride: args }); } },
    ensureServerMembership: () => {},
    friendActionLimiter: (_req, _res, next) => next(),
    path,
    uploadsDir: '/tmp/hearth-test-uploads',
    removeFileSafe: async () => {},
    getChannelRoom: (channelId) => `channel:${channelId}`,
    io: { to: () => ({ emit: () => {} }) },
    ensureServerOwnership: () => { throw new Error('Channel management must use role permissions.'); },
    listChannelsForServer: { all: () => channelRows },
    deleteChannelData: (channelId, serverId) => { insertCalls.push({ deletedChannel: [channelId, serverId] }); return []; },
    updateChannelSettings: { run: (...args) => { insertCalls.push({ sql: 'UPDATE channels SET name', args }); } },
    insertChannelWithSettings: { run: (...args) => { insertCalls.push({ sql: 'INSERT INTO channels with settings', args }); return { lastInsertRowid: 21 }; } },
    reorderChannels: (serverId, channelIds) => channelIds.forEach((id, position) => insertCalls.push({ sql: 'UPDATE channels SET position', args: [position, id, serverId] })),
    insertChannel: { run: (...args) => { insertCalls.push({ args }); return { lastInsertRowid: 21 }; } },
    updateServerProfile: { run: (...args) => { insertCalls.push({ profile: args }); } },
    selectServerById: { get: (id) => ({ id, owner_id: ownerId }) },
    selectMemberRoles: { all: (_serverId, userId) => userId === 8 ? actorRoles : targetRoles },
    selectDefaultRole: { get: () => ({ position: 0 }) },
    selectChannelById: { get: (id) => id === 7 ? { id, server_id: 3, type: channelType, name: 'general', topic: '', slow_mode_seconds: 0, is_nsfw: 0, bitrate: 64000, user_limit: 0, soundscape: '', category_id: null } : id === parent.id ? parent : null },
    serializeChannel: (channel) => channel,
    serializeServerEntity: (server) => ({ ...server, channels: [] }),
    broadcastServerUpdate: () => {}
  });

  return { routes, permissionCalls, insertCalls, auditCalls, registeredRoutes };
}

function invoke(handler, body) {
  const result = { status: 200, payload: null };
  handler({ params: { serverId: '3', channelId: '7' }, body, user: { id: 8 } }, {
    status(code) { result.status = code; return this; },
    json(payload) { result.payload = payload; return this; }
  });
  return result;
}


test('the reorder route is registered before the dynamic channel update route', () => {
  const { registeredRoutes } = setup();
  const reorder = registeredRoutes.indexOf('PUT /api/servers/:serverId/channels/reorder');
  const update = registeredRoutes.indexOf('PUT /api/servers/:serverId/channels/:channelId');
  assert.ok(reorder >= 0);
  assert.ok(update > reorder);
});

test('channel ordering updates every channel in one transaction', () => {
  const { routes, permissionCalls, insertCalls } = setup();
  const handler = routes.get('PUT /api/servers/:serverId/channels/reorder').at(-1);
  const result = invoke(handler, { channelIds: [8, 7] });

  assert.equal(result.status, 200);
  assert.deepEqual(result.payload.channelIds, [8, 7]);
  assert.deepEqual(permissionCalls, [[3, 8, 1 << 3]]);
  const updates = insertCalls.filter((call) => call.sql && call.sql.includes('UPDATE channels SET position'));
  assert.deepEqual(updates.map((call) => call.args), [[0, 8, 3], [1, 7, 3]]);
});

test('channel ordering rejects missing, duplicate, foreign, and malformed ids', () => {
  const { routes, insertCalls } = setup();
  const handler = routes.get('PUT /api/servers/:serverId/channels/reorder').at(-1);
  for (const channelIds of [[7], [7, 7], [7, 99], ['7', 8]]) {
    const result = invoke(handler, { channelIds });
    assert.equal(result.status, 400);
  }
  assert.equal(insertCalls.some((call) => call.sql && call.sql.includes('UPDATE channels SET position')), false);
});

test('channel ordering requires channel management permission', () => {
  const { routes, insertCalls } = setup({ deny: true });
  const result = invoke(routes.get('PUT /api/servers/:serverId/channels/reorder').at(-1), { channelIds: [7, 8] });
  assert.equal(result.status, 403);
  assert.equal(insertCalls.some((call) => call.sql && call.sql.includes('UPDATE channels SET position')), false);
});

test('channel permission overrides validate targets and persist allow/deny flags', () => {
  const { routes, insertCalls, permissionCalls } = setup();
  const result = invoke(routes.get('POST /api/servers/:serverId/channels/:channelId/permissions').at(-1), {
    targetType: 'role', targetId: 12, allow: 1 << 4, deny: 1 << 5
  });

  assert.equal(result.status, 200);
  assert.deepEqual(insertCalls.find((call) => call.override).override, [7, 'role', 12, 1 << 4, 1 << 5]);
  assert.deepEqual(permissionCalls, [[3, 8, 1 << 3]]);
});

test('channel permission overrides support a member target', () => {
  const { routes, insertCalls } = setup({ memberTarget: { user_id: 9 } });
  const result = invoke(routes.get('POST /api/servers/:serverId/channels/:channelId/permissions').at(-1), {
    targetType: 'member', targetId: 9, allow: 1 << 4, deny: 0
  });
  assert.equal(result.status, 200);
  assert.deepEqual(insertCalls.find((call) => call.override).override, [7, 'member', 9, 1 << 4, 0]);
});

test('channel permission overrides respect role hierarchy and protect the space owner', () => {
  const highRole = setup({ roleTarget: { id: 12, server_id: 3, position: 20 } });
  const highRoleResult = invoke(highRole.routes.get('POST /api/servers/:serverId/channels/:channelId/permissions').at(-1), {
    targetType: 'role', targetId: 12, allow: 1 << 4, deny: 0
  });
  const highMember = setup({ targetRoles: [{ position: 10 }] });
  const highMemberResult = invoke(highMember.routes.get('POST /api/servers/:serverId/channels/:channelId/permissions').at(-1), {
    targetType: 'member', targetId: 9, allow: 1 << 4, deny: 0
  });
  const owner = setup({ memberTarget: { user_id: 1 }, ownerId: 1 });
  const ownerResult = invoke(owner.routes.get('POST /api/servers/:serverId/channels/:channelId/permissions').at(-1), {
    targetType: 'member', targetId: 1, allow: 1 << 4, deny: 0
  });
  assert.equal(highRoleResult.status, 403);
  assert.equal(highMemberResult.status, 403);
  assert.equal(ownerResult.status, 403);
  assert.equal(highRole.insertCalls.some((call) => call.override), false);
  assert.equal(highMember.insertCalls.some((call) => call.override), false);
  assert.equal(owner.insertCalls.some((call) => call.override), false);
});

test('channel permission overrides reject cross-space targets and unauthorized grants', () => {
  const crossSpace = setup({ roleTarget: { id: 12, server_id: 99 } });
  const missingTarget = invoke(crossSpace.routes.get('POST /api/servers/:serverId/channels/:channelId/permissions').at(-1), {
    targetType: 'role', targetId: 12, allow: 1 << 4, deny: 0
  });
  const { routes, insertCalls } = setup();
  const excessiveGrant = invoke(routes.get('POST /api/servers/:serverId/channels/:channelId/permissions').at(-1), {
    targetType: 'role', targetId: 12, allow: 1 << 10, deny: 0
  });

  assert.equal(missingTarget.status, 404);
  assert.equal(excessiveGrant.status, 403);
  assert.equal(insertCalls.some((call) => call.override), false);
});

test('channel permission overrides reject overlapping or malformed flags', () => {
  const { routes, insertCalls } = setup();
  const handler = routes.get('POST /api/servers/:serverId/channels/:channelId/permissions').at(-1);
  const overlap = invoke(handler, { targetType: 'role', targetId: 12, allow: 1 << 4, deny: 1 << 4 });
  const malformed = invoke(handler, { targetType: 'role', targetId: 12, allow: '16', deny: 0 });
  const serverWide = invoke(handler, { targetType: 'role', targetId: 12, allow: 1 << 3, deny: 0 });
  const empty = invoke(handler, { targetType: 'role', targetId: 12, allow: 0, deny: 0 });
  assert.equal(overlap.status, 400);
  assert.equal(malformed.status, 400);
  assert.equal(serverWide.status, 400);
  assert.equal(empty.status, 400);
  assert.equal(insertCalls.some((call) => call.override), false);
});

test('channel permission overrides can be removed with permission checks', () => {
  const { routes, insertCalls } = setup();
  const result = invoke(routes.get('DELETE /api/servers/:serverId/channels/:channelId/permissions').at(-1), {
    targetType: 'role', targetId: 12
  });
  assert.equal(result.status, 200);
  assert.deepEqual(insertCalls.find((call) => call.deletedOverride).deletedOverride, [7, 'role', 12]);
});

test('server profile edits authorize through MANAGE_SERVER', () => {
  const { routes, permissionCalls, insertCalls } = setup();
  const result = invoke(routes.get('PUT /api/servers/:serverId/profile').at(-1), {
    name: 'Updated space', description: 'Updated description'
  });

  assert.equal(result.status, 200);
  assert.deepEqual(permissionCalls, [[3, 8, 1 << 1]]);
  assert.equal(insertCalls.some((call) => call.profile), true);
});

test('channel creation authorizes members through MANAGE_CHANNELS', () => {
  const { routes, permissionCalls, insertCalls } = setup();
  const result = invoke(routes.get('POST /api/servers/:serverId/channels').at(-1), {
    name: 'dev-room', type: 'text', topic: 'Development'
  });

  assert.equal(result.status, 201);
  assert.deepEqual(permissionCalls, [[3, 8, 1 << 3]]);
  assert.equal(insertCalls.length, 1);
  assert.deepEqual(insertCalls[0].args.slice(0, 3), [3, 'text', 'dev-room']);
});

test('category creation stores a category channel without a parent', () => {
  const { routes, insertCalls } = setup();
  const result = invoke(routes.get('POST /api/servers/:serverId/channels').at(-1), {
    name: 'engineering', type: 'category'
  });

  assert.equal(result.status, 201);
  assert.deepEqual(insertCalls[0].args, [3, 'category', 'engineering', '', 2, null, 0, 0, 64000, 8, '']);
});

test('text channel creation persists slow mode and NSFW settings', () => {
  const { routes, insertCalls } = setup();
  const result = invoke(routes.get('POST /api/servers/:serverId/channels').at(-1), {
    name: 'announcements', type: 'text', slow_mode_seconds: 30, is_nsfw: true
  });

  assert.equal(result.status, 201);
  assert.deepEqual(insertCalls[0].args, [3, 'text', 'announcements', '', 2, null, 30, 1, 64000, 8, '']);
});

test('voice channel creation persists bitrate, user limit, and soundscape', () => {
  const { routes, insertCalls } = setup();
  const result = invoke(routes.get('POST /api/servers/:serverId/channels').at(-1), {
    name: 'voice-room', type: 'voice', bitrate: 96000, user_limit: 0, soundscape: 'Forest Bloom'
  });

  assert.equal(result.status, 201);
  assert.deepEqual(insertCalls[0].args, [3, 'voice', 'voice-room', '', 2, null, 0, 0, 96000, 0, 'Forest Bloom']);
});

test('channel creation rejects invalid channel settings', () => {
  const { routes, insertCalls } = setup();
  const handler = routes.get('POST /api/servers/:serverId/channels').at(-1);
  const invalidSlowMode = invoke(handler, { name: 'text-room', type: 'text', slow_mode_seconds: 21601 });
  const invalidNsfw = invoke(handler, { name: 'text-room', type: 'text', is_nsfw: 'yes' });
  const invalidBitrate = invoke(handler, { name: 'voice-room', type: 'voice', bitrate: 1000 });
  const invalidLimit = invoke(handler, { name: 'voice-room', type: 'voice', user_limit: 100 });
  const invalidSoundscape = invoke(handler, { name: 'voice-room', type: 'voice', soundscape: 'Unknown' });

  assert.deepEqual([invalidSlowMode.status, invalidNsfw.status, invalidBitrate.status, invalidLimit.status, invalidSoundscape.status], [400, 400, 400, 400, 400]);
  assert.equal(insertCalls.length, 0);
});

test('channel creation rejects unknown types and malformed topics', () => {
  const { routes, insertCalls } = setup();
  const handler = routes.get('POST /api/servers/:serverId/channels').at(-1);
  const unknownType = invoke(handler, { name: 'dev-room', type: 'forum' });
  const invalidName = invoke(handler, { name: 123, type: 'text' });
  const invalidTopic = invoke(handler, { name: 'dev-room', type: 'text', topic: {} });
  const longTopic = invoke(handler, { name: 'dev-room', type: 'text', topic: 'x'.repeat(241) });

  assert.equal(unknownType.status, 400);
  assert.equal(invalidName.status, 400);
  assert.equal(invalidTopic.status, 400);
  assert.equal(longTopic.status, 400);
  assert.equal(insertCalls.length, 0);
});

test('channel creation accepts only a category from the same server', () => {
  const { routes } = setup({ parent: { id: 12, server_id: 99, type: 'category' } });
  const result = invoke(routes.get('POST /api/servers/:serverId/channels').at(-1), {
    name: 'dev-room', type: 'text', category_id: 12
  });

  assert.equal(result.status, 400);
});

test('channel creation rejects non-category parents', () => {
  const { routes } = setup({ parent: { id: 12, server_id: 3, type: 'voice' } });
  const result = invoke(routes.get('POST /api/servers/:serverId/channels').at(-1), {
    name: 'dev-room', type: 'text', category_id: 12
  });

  assert.equal(result.status, 400);
});

test('categories cannot be nested', () => {
  const { routes, insertCalls } = setup();
  const result = invoke(routes.get('POST /api/servers/:serverId/channels').at(-1), {
    name: 'nested', type: 'category', category_id: 12
  });

  assert.equal(result.status, 400);
  assert.equal(insertCalls.length, 0);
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


test('channel settings can move a channel into a category', () => {
  const { routes, permissionCalls, insertCalls } = setup();
  const result = invoke(routes.get('PUT /api/servers/:serverId/channels/:channelId').at(-1), {
    category_id: 12, topic: 'Moved channel'
  });

  assert.equal(result.status, 200);
  assert.deepEqual(permissionCalls, [[3, 8, 1 << 3]]);
  const update = insertCalls.find((call) => call.sql && call.sql.includes('UPDATE channels'));
  assert.ok(update);
  assert.equal(update.args.at(-2), 12);
  assert.equal(update.args.at(-1), 7);
});

test('voice channel settings preserve an explicit zero user limit', () => {
  const { routes, insertCalls } = setup({ channelType: 'voice' });
  const result = invoke(routes.get('PUT /api/servers/:serverId/channels/:channelId').at(-1), { user_limit: 0 });
  assert.equal(result.status, 200);
  const update = insertCalls.find((call) => call.sql && call.sql.includes('UPDATE channels'));
  assert.ok(update);
  assert.equal(update.args[5], 0);
});

test('channel settings reject malformed values before updating', () => {
  const { routes, insertCalls } = setup({ channelType: 'voice' });
  const handler = routes.get('PUT /api/servers/:serverId/channels/:channelId').at(-1);
  const invalidTopic = invoke(handler, { topic: {} });
  const invalidBitrate = invoke(handler, { bitrate: 1000 });
  const invalidLimit = invoke(handler, { user_limit: 100 });
  const invalidSoundscape = invoke(handler, { soundscape: 'Unknown' });
  assert.deepEqual([invalidTopic.status, invalidBitrate.status, invalidLimit.status, invalidSoundscape.status], [400, 400, 400, 400]);
  assert.equal(insertCalls.some((call) => call.sql && call.sql.includes('UPDATE channels SET name')), false);
});

test('channel settings reject a category from another space', () => {
  const { routes, insertCalls } = setup({ parent: { id: 12, server_id: 99, type: 'category' } });
  const result = invoke(routes.get('PUT /api/servers/:serverId/channels/:channelId').at(-1), {
    category_id: 12
  });

  assert.equal(result.status, 400);
  assert.equal(insertCalls.some((call) => call.sql && call.sql.includes('UPDATE channels')), false);
});

test('channel settings reject category nesting and invalid category identifiers', () => {
  const { routes, insertCalls } = setup({ channelType: 'category' });
  const handler = routes.get('PUT /api/servers/:serverId/channels/:channelId').at(-1);
  const nested = invoke(handler, { category_id: 13 });
  const invalid = invoke(handler, { category_id: 'not-an-id' });

  assert.equal(nested.status, 400);
  assert.equal(invalid.status, 400);
  assert.equal(insertCalls.some((call) => call.sql && call.sql.includes('UPDATE channels')), false);
});


test('channel settings can remove a channel from its category', () => {
  const { routes, insertCalls } = setup();
  const result = invoke(routes.get('PUT /api/servers/:serverId/channels/:channelId').at(-1), {
    category_id: null
  });

  assert.equal(result.status, 200);
  const update = insertCalls.find((call) => call.sql && call.sql.includes('UPDATE channels'));
  assert.ok(update);
  assert.equal(update.args.at(-2), null);
});

test('server profile can explicitly clear description and icon', () => {
  const { routes, insertCalls } = setup();
  const result = invoke(routes.get('PUT /api/servers/:serverId/profile').at(-1), {
    name: 'Updated space', description: '', icon: ''
  });
  assert.equal(result.status, 200);
  assert.deepEqual(insertCalls.find((call) => call.profile).profile, ['Updated space', '', '', 3]);
});

test('server profile rejects invalid field types and oversized descriptions', () => {
  const { routes, insertCalls } = setup();
  const handler = routes.get('PUT /api/servers/:serverId/profile').at(-1);
  const wrongType = invoke(handler, { name: 123 });
  const tooLong = invoke(handler, { description: 'x'.repeat(241) });
  assert.equal(wrongType.status, 400);
  assert.equal(tooLong.status, 400);
  assert.equal(insertCalls.some((call) => call.profile), false);
});


test('channel permission overrides cannot be removed from a higher role or member', () => {
  const highRole = setup({ roleTarget: { id: 12, server_id: 3, position: 20 } });
  const highRoleResult = invoke(highRole.routes.get('DELETE /api/servers/:serverId/channels/:channelId/permissions').at(-1), {
    targetType: 'role', targetId: 12
  });
  const highMember = setup({ targetRoles: [{ position: 10 }] });
  const highMemberResult = invoke(highMember.routes.get('DELETE /api/servers/:serverId/channels/:channelId/permissions').at(-1), {
    targetType: 'member', targetId: 9
  });
  const owner = setup({ memberTarget: { user_id: 1 }, ownerId: 1 });
  const ownerResult = invoke(owner.routes.get('DELETE /api/servers/:serverId/channels/:channelId/permissions').at(-1), {
    targetType: 'member', targetId: 1
  });

  assert.equal(highRoleResult.status, 403);
  assert.equal(highMemberResult.status, 403);
  assert.equal(ownerResult.status, 403);
  assert.equal(highRole.insertCalls.some((call) => call.deletedOverride), false);
  assert.equal(highMember.insertCalls.some((call) => call.deletedOverride), false);
  assert.equal(owner.insertCalls.some((call) => call.deletedOverride), false);
});


test('server profile edits write a server-scoped audit event', () => {
  const { routes, auditCalls } = setup();
  const result = invoke(routes.get('PUT /api/servers/:serverId/profile').at(-1), {
    name: 'Audited space', description: 'Description'
  });
  assert.equal(result.status, 200);
  assert.equal(auditCalls.length, 1);
  assert.equal(auditCalls[0].args[2], 'server.profile.updated');
  assert.deepEqual(JSON.parse(auditCalls[0].args[5]), { fields: ['name', 'description'] });
});
