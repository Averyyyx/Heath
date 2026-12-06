'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createServerDomainServices } = require('../src/server/services/server-domain');

function createService(state) {
  const fallback = () => {};
  const dependencies = new Proxy({
    db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }) },
    PERMISSIONS: { ADMIN: 1 << 0, MANAGE_SERVER: 1 << 1, MANAGE_CHANNELS: 1 << 3, VIEW_CHANNEL: 1 << 4, CONNECT_VOICE: 1 << 7, SPEAK_VOICE: 1 << 8, STREAM: 1 << 9 },
    computeBasePermissions: (_serverId, userId) => state.permissionsByUser?.get(userId) ?? state.permissions ?? 0,
    hasPermission: (permissions, required) => (permissions & (1 << 0)) !== 0 || (permissions & required) === required,
    listChannelsForServer: { all: (serverId) => [...(state.channels?.values() || [])].filter((channel) => channel.server_id === serverId) },
    listServerMembers: { all: (serverId) => state.serverMembers || [] },
    io: {
      to: (room) => ({ emit: (event, payload) => (state.emitted ||= []).push({ room, event, payload }) }),
      in: (room) => ({ socketsLeave: (channelRoom) => (state.leftRooms ||= []).push([room, channelRoom]) })
    },
    selectMemberRoles: { all: (serverId, userId) => state.memberRoles?.get(serverId + ':' + userId) || [] },
    selectDefaultRole: { get: () => state.defaultRole || null },
    selectOverridesForChannel: { all: (channelId) => state.overrides?.get(channelId) || [] },
    selectVoiceSessionByChannelAndUser: { get: (channelId, userId) => state.voiceSessions?.get(channelId + ':' + userId) || null },
    selectVoiceSessionsByChannel: { all: (channelId) => [...(state.voiceSessions?.values() || [])].filter((session) => session.channel_id === channelId) },
    deleteVoiceSession: { run: (channelId, userId) => state.voiceSessions?.delete(channelId + ':' + userId) },
    selectRolesForServer: { all: () => state.serverRoles || [] },
    selectServerById: { get: (id) => state.servers.get(id) || null },
    selectServerMember: { get: (serverId, userId) => state.members.get(serverId + ':' + userId) || null },
    selectConversationById: { get: (id) => state.conversations.get(id) || null },
    selectParticipant: { get: (conversationId, userId) => state.participants.get(conversationId + ':' + userId) || null },
    selectFriendshipBetween: { get: () => state.friendship || null },
    selectServerSettings: { get: () => state.serverSettings || null },
    insertServerSettings: { run: () => {
      state.serverSettings = {
        default_notifications: 'all', verification_level: 'low',
        system_channel_id: null, banner_url: '', premium_theme: ''
      };
    } },
    updateServerSettings: { run: (notifications, verification, channelId, banner, theme) => {
      state.serverSettings = {
        default_notifications: notifications, verification_level: verification,
        system_channel_id: channelId, banner_url: banner, premium_theme: theme
      };
    } },
    selectChannelById: { get: (id) => state.channels?.get(id) || null }
  }, {
    get(target, property) { return property in target ? target[property] : fallback; }
  });
  return createServerDomainServices(dependencies);
}

test('server settings initialize with safe defaults on first read', () => {
  const state = {
    servers: new Map(), members: new Map(), conversations: new Map(), participants: new Map()
  };
  const service = createService(state);
  assert.deepEqual(service.getServerSettings(7), {
    default_notifications: 'all', verification_level: 'low',
    system_channel_id: null, banner_url: '', premium_theme: ''
  });
});

test('server-domain membership checks distinguish missing servers and non-members', () => {
  const server = { id: 7, owner_id: 3 };
  const membership = { server_id: 7, user_id: 3 };
  const state = {
    servers: new Map([[7, server]]),
    members: new Map([['7:3', membership]]),
    conversations: new Map(),
    participants: new Map()
  };
  const service = createService(state);
  assert.deepEqual(service.ensureServerMembership(7, 3), { server, membership });
  assert.throws(() => service.ensureServerMembership(99, 3),
    (error) => error.statusCode === 404 && error.message === 'Server not found');
  assert.throws(() => service.ensureServerMembership(7, 4),
    (error) => error.statusCode === 403 && error.message === 'Forbidden');
});

test('conversation access checks membership and exposes stable room names', () => {
  const conversation = { id: 12, type: 'dm' };
  const state = {
    servers: new Map(),
    members: new Map(),
    conversations: new Map([[12, conversation]]),
    participants: new Map([['12:3', { conversation_id: 12, user_id: 3 }]])
  };
  const service = createService(state);
  assert.equal(service.ensureConversationAccess(12, 3), conversation);
  assert.throws(() => service.ensureConversationAccess(13, 3), (error) => error.statusCode === 404);
  assert.throws(() => service.ensureConversationAccess(12, 4), (error) => error.statusCode === 403);
  assert.equal(service.getConversationRoom(12), 'conversation:12');
  assert.equal(service.getUserRoom(3), 'user:3');
  assert.equal(service.getServerRoom(7), 'server:7');
  assert.equal(service.getChannelRoom(8), 'channel:8');
});

test('server serialization hides channels and exposes role hierarchy capabilities', () => {
  const server = { id: 7, owner_id: 99 };
  const channels = new Map([
    [10, { id: 10, server_id: 7, type: 'category', name: 'team', position: 0 }],
    [11, { id: 11, server_id: 7, type: 'text', name: 'public-room', category_id: 10, position: 1 }],
    [12, { id: 12, server_id: 7, type: 'text', name: 'private-room', category_id: 10, position: 2 }],
    [13, { id: 13, server_id: 7, type: 'text', name: 'hidden-root', category_id: null, position: 3 }]
  ]);
  const state = {
    servers: new Map([[7, server]]),
    members: new Map([['7:3', { server_id: 7, user_id: 3 }]]),
    conversations: new Map(), participants: new Map(), channels,
    permissions: 1 << 4,
    serverRoles: [
      { id: 1, name: 'Everyone', color: '#888888', position: 0, permissions: 0, is_default: true },
      { id: 2, name: 'Member', color: '#888888', position: 1, permissions: 0, is_default: false },
      { id: 3, name: 'Helper', color: '#888888', position: -1, permissions: 0, is_default: false },
      { id: 4, name: 'Admin', color: '#888888', position: 2, permissions: 0, is_default: false }
    ],
    memberRoles: new Map([['7:3', [{ id: 2, position: 1 }]]]),
    overrides: new Map([
      [12, [{ target_type: 'role', target_id: 2, allow: 0, deny: 1 << 4 }]],
      [13, [{ target_type: 'role', target_id: 2, allow: 0, deny: 1 << 4 }]]
    ])
  };
  const service = createService(state);
  const serialized = service.serializeServerEntity(server, 3);
  assert.deepEqual(serialized.channels.map((channel) => channel.id), [10, 11]);
  assert.equal(serialized.channels.find((channel) => channel.id === 11).canView, true);
  assert.deepEqual(serialized.channels.find((channel) => channel.id === 11).overrides, []);
  assert.equal(serialized.roles.find((role) => role.id === 3).can_manage, true);
  assert.equal(serialized.roles.find((role) => role.id === 2).can_manage, false);
  assert.equal(serialized.roles.find((role) => role.id === 4).can_manage, false);
});

test('channel managers retain hidden channels for administration', () => {
  const server = { id: 7, owner_id: 3 };
  const channels = new Map([
    [10, { id: 10, server_id: 7, type: 'category', name: 'team', position: 0 }],
    [11, { id: 11, server_id: 7, type: 'text', name: 'private-room', category_id: 10, position: 1 }]
  ]);
  const state = {
    servers: new Map([[7, server]]),
    members: new Map([['7:3', { server_id: 7, user_id: 3 }]]),
    conversations: new Map(), participants: new Map(), channels,
    permissions: 1 << 3,
    overrides: new Map([[11, [{ target_type: 'member', target_id: 3, allow: 0, deny: 1 << 4 }]]])
  };
  const serialized = createService(state).serializeServerEntity(server, 3);
  assert.deepEqual(serialized.channels.map((channel) => channel.id), [10, 11]);
  assert.equal(serialized.channels.find((channel) => channel.id === 11).canView, false);
  assert.equal(serialized.channels.find((channel) => channel.id === 11).overrides.length, 1);
});

test('channel message notifications are sent only to members with view access', () => {
  const server = { id: 7, owner_id: 3 };
  const state = {
    servers: new Map([[7, server]]),
    members: new Map([['7:3', { server_id: 7, user_id: 3 }], ['7:4', { server_id: 7, user_id: 4 }]]),
    conversations: new Map(), participants: new Map(),
    channels: new Map([[11, { id: 11, server_id: 7, type: 'text', name: 'private', position: 0 }]]),
    serverMembers: [{ user_id: 3 }, { user_id: 4 }],
    permissionsByUser: new Map([[3, 1 << 4], [4, 1 << 4]]),
    overrides: new Map([[11, [{ target_type: 'member', target_id: 4, allow: 0, deny: 1 << 4 }]]])
  };
  const service = createService(state);
  service.emitChannelMessage({ id: 99, server_id: 7, channel_id: 11, author_id: 3, content: 'visible only to permitted members' });
  const recipients = state.emitted.filter((event) => event.event === 'channel:message:notify').map((event) => event.room);
  assert.deepEqual(recipients, ['user:3']);
});

test('permission refresh removes sockets from channels they can no longer view', () => {
  const server = { id: 7, owner_id: 3 };
  const state = {
    servers: new Map([[7, server]]),
    members: new Map([['7:3', { server_id: 7, user_id: 3 }], ['7:4', { server_id: 7, user_id: 4 }]]),
    conversations: new Map(), participants: new Map(),
    channels: new Map([[11, { id: 11, server_id: 7, type: 'text', name: 'private', position: 0 }]]),
    serverMembers: [{ user_id: 3 }, { user_id: 4 }],
    permissionsByUser: new Map([[3, 1 << 4], [4, 1 << 4]]),
    overrides: new Map([[11, [{ target_type: 'member', target_id: 4, allow: 0, deny: 1 << 4 }]]])
  };
  const service = createService(state);
  service.broadcastServerUpdate(7);
  assert.deepEqual(state.leftRooms, [['user:4', 'channel:11']]);
});

test('friend helper only returns true for an accepted friendship', () => {
  const state = { servers: new Map(), members: new Map(), conversations: new Map(), participants: new Map(), friendship: { status: 'accepted' } };
  const service = createService(state);
  assert.equal(service.ensureFriends(3, 4), true);
  state.friendship = { status: 'pending' };
  assert.equal(service.ensureFriends(3, 4), false);
});


test('workspace settings preserve omitted fields and validate system channel ownership', () => {
  const state = {
    servers: new Map(), members: new Map(), conversations: new Map(), participants: new Map(),
    serverSettings: {
      default_notifications: 'all', verification_level: 'low',
      system_channel_id: null, banner_url: '', premium_theme: 'warm'
    },
    channels: new Map([[10, { id: 10, server_id: 7, type: 'text' }]])
  };
  const service = createService(state);
  const updated = service.updateServerSettingsRecord(7, {
    default_notifications: 'mentions', verification_level: 'high',
    system_channel_id: 10, banner_url: 'https://example.com/banner.png'
  });

  assert.deepEqual(updated, {
    default_notifications: 'mentions', verification_level: 'high',
    system_channel_id: 10, banner_url: 'https://example.com/banner.png', premium_theme: 'warm'
  });
});

test('workspace settings reject invalid values and non-text system channels', () => {
  const state = {
    servers: new Map(), members: new Map(), conversations: new Map(), participants: new Map(),
    serverSettings: {
      default_notifications: 'all', verification_level: 'low',
      system_channel_id: null, banner_url: '', premium_theme: ''
    },
    channels: new Map([
      [11, { id: 11, server_id: 7, type: 'voice' }],
      [12, { id: 12, server_id: 99, type: 'text' }]
    ])
  };
  const service = createService(state);
  const invalid = [
    null,
    [],
    { default_notifications: 'everyone' },
    { verification_level: 'extreme' },
    { system_channel_id: '11' },
    { system_channel_id: 11 },
    { system_channel_id: 12 },
    { banner_url: 'javascript:alert(1)' },
    { banner_url: {} },
    { premium_theme: 'x'.repeat(121) }
  ];
  for (const payload of invalid) {
    assert.throws(() => service.updateServerSettingsRecord(7, payload), (error) => error.statusCode === 400);
  }
});


test('channel role overrides resolve deterministically regardless of database row order', () => {
  const server = { id: 7, owner_id: 3 };
  const membership = { server_id: 7, user_id: 3 };
  const channel = { id: 11, server_id: 7, type: 'text', name: 'engineering', position: 0 };
  const roleOverrides = [
    { target_type: 'role', target_id: 2, allow: 1 << 4, deny: 0 },
    { target_type: 'role', target_id: 4, allow: 0, deny: 1 << 4 }
  ];
  const state = {
    servers: new Map([[7, server]]),
    members: new Map([['7:3', membership]]),
    conversations: new Map(), participants: new Map(),
    channels: new Map([[11, channel]]),
    permissionsByUser: new Map([[3, 0]]),
    memberRoles: new Map([['7:3', [{ id: 2, position: 2 }, { id: 4, position: 1 }]]]),
    overrides: new Map([[11, roleOverrides]])
  };
  const service = createService(state);
  assert.equal(service.ensureChannelAccess(7, 11, 3).permissions & (1 << 4), 1 << 4);
  state.overrides.set(11, [...roleOverrides].reverse());
  assert.equal(service.ensureChannelAccess(7, 11, 3).permissions & (1 << 4), 1 << 4);
});

test('explicit member channel overrides take precedence over aggregated role overrides', () => {
  const server = { id: 7, owner_id: 3 };
  const state = {
    servers: new Map([[7, server]]),
    members: new Map([['7:3', { server_id: 7, user_id: 3 }]]),
    conversations: new Map(), participants: new Map(),
    channels: new Map([[11, { id: 11, server_id: 7, type: 'text', name: 'engineering', position: 0 }]]),
    permissionsByUser: new Map([[3, 0]]),
    memberRoles: new Map([['7:3', [{ id: 2, position: 2 }]]]),
    overrides: new Map([[11, [
      { target_type: 'role', target_id: 2, allow: 1 << 4, deny: 0 },
      { target_type: 'member', target_id: 3, allow: 0, deny: 1 << 4 }
    ]]])
  };
  const service = createService(state);
  assert.equal(service.ensureChannelAccess(7, 11, 3).permissions & (1 << 4), 0);
});


test('default-role channel overrides apply to members without assigned roles', () => {
  const server = { id: 7, owner_id: 99 };
  const state = {
    servers: new Map([[7, server]]),
    members: new Map([['7:3', { server_id: 7, user_id: 3 }]]),
    conversations: new Map(), participants: new Map(),
    channels: new Map([[11, { id: 11, server_id: 7, type: 'text', name: 'general', position: 0 }]]),
    permissionsByUser: new Map([[3, 0]]),
    memberRoles: new Map([['7:3', []]]),
    defaultRole: { id: 1, server_id: 7, position: 0, permissions: 0, is_default: 1 },
    overrides: new Map([[11, [
      { target_type: 'role', target_id: 1, allow: 1 << 4, deny: 0 }
    ]]])
  };
  const service = createService(state);
  const access = service.ensureChannelAccess(7, 11, 3);
  assert.equal(access.permissions & (1 << 4), 1 << 4);
});

test('default-role channel overrides are not added when a member has assigned roles', () => {
  const server = { id: 7, owner_id: 99 };
  const state = {
    servers: new Map([[7, server]]),
    members: new Map([['7:3', { server_id: 7, user_id: 3 }]]),
    conversations: new Map(), participants: new Map(),
    channels: new Map([[11, { id: 11, server_id: 7, type: 'text', name: 'general', position: 0 }]]),
    permissionsByUser: new Map([[3, 0]]),
    memberRoles: new Map([['7:3', [{ id: 2, position: 5, permissions: 0 }]]]),
    defaultRole: { id: 1, server_id: 7, position: 0, permissions: 0, is_default: 1 },
    overrides: new Map([[11, [
      { target_type: 'role', target_id: 1, allow: 1 << 4, deny: 0 }
    ]]])
  };
  const service = createService(state);
  const access = service.ensureChannelAccess(7, 11, 3);
  assert.equal(access.permissions & (1 << 4), 0);
});


test('permission refresh removes active voice sessions when connect access is revoked', () => {
  const server = { id: 7, owner_id: 99 };
  const voiceSession = {
    id: 41, server_id: 7, channel_id: 11, user_id: 3,
    muted: 0, deafened: 0, username: 'member', display_name: 'Member'
  };
  const state = {
    servers: new Map([[7, server]]),
    members: new Map([['7:3', { server_id: 7, user_id: 3 }]]),
    conversations: new Map(), participants: new Map(),
    channels: new Map([[11, { id: 11, server_id: 7, type: 'voice', name: 'lounge', position: 0, user_limit: 8 }]]),
    serverMembers: [{ user_id: 3 }],
    permissionsByUser: new Map([[3, (1 << 4)]]),
    memberRoles: new Map([['7:3', []]]),
    voiceSessions: new Map([['11:3', voiceSession]])
  };
  const service = createService(state);
  service.broadcastServerUpdate(7);

  assert.equal(state.voiceSessions.size, 0);
  assert.deepEqual(state.leftRooms, [['user:3', 'channel:11']]);
  assert.equal(state.emitted.some((event) => event.event === 'voice:left' && event.room === 'user:3'), true);
  assert.equal(state.emitted.some((event) => event.event === 'voice:left' && event.room === 'channel:11'), true);
  const voiceState = state.emitted.find((event) => event.event === 'voice:state');
  assert.deepEqual(voiceState.payload.participants, []);
});


test('server management permission grants access to workspace settings', () => {
  const state = {
    servers: new Map([[7, { id: 7, owner_id: 99 }]]),
    members: new Map([['7:3', { server_id: 7, user_id: 3 }]]),
    conversations: new Map(), participants: new Map(),
    permissionsByUser: new Map([[3, 1 << 1]])
  };
  const service = createService(state);
  assert.equal(service.ensureServerOwnership(7, 3).id, 7);
});

test('channel management alone does not grant workspace-wide settings access', () => {
  const state = {
    servers: new Map([[7, { id: 7, owner_id: 99 }]]),
    members: new Map([['7:3', { server_id: 7, user_id: 3 }]]),
    conversations: new Map(), participants: new Map(),
    permissionsByUser: new Map([[3, 1 << 3]])
  };
  const service = createService(state);
  assert.throws(() => service.ensureServerOwnership(7, 3),
    (error) => error.statusCode === 403 && error.message === 'Insufficient permissions.');
});

test('administrators and the space owner retain workspace settings access', () => {
  const adminState = {
    servers: new Map([[7, { id: 7, owner_id: 99 }]]),
    members: new Map([['7:3', { server_id: 7, user_id: 3 }]]),
    conversations: new Map(), participants: new Map(),
    permissionsByUser: new Map([[3, 1]])
  };
  const ownerState = {
    servers: new Map([[7, { id: 7, owner_id: 3 }]]),
    members: new Map([['7:3', { server_id: 7, user_id: 3 }]]),
    conversations: new Map(), participants: new Map()
  };
  assert.equal(createService(adminState).ensureServerOwnership(7, 3).id, 7);
  assert.equal(createService(ownerState).ensureServerOwnership(7, 3).id, 7);
});
