'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { registerVoiceHandlers } = require('../src/server/realtime/voice');

test('a socket that disconnects during a direct call ends the call instead of crashing the server', () => {
  const socket = new EventEmitter();
  socket.user = { id: 1 };
  socket.join = () => {};
  const emitted = [];
  const activeCallParticipants = new Map([[10, { callerId: 1, accepted: new Set([1, 2]) }]]);
  const context = {
    activeCallParticipants,
    getConversationParticipants: () => [{ id: 1 }, { id: 2 }],
    getUserRoom: (id) => `user:${id}`,
    io: { to: (room) => ({ emit: (event, payload) => emitted.push([room, event, payload]) }) },
    db: { prepare: () => ({ all: () => [], get: () => null, run: () => ({}) }) },
    deleteVoiceSessionsForUser: () => {},
    broadcastVoiceState: () => {}
  };
  registerVoiceHandlers(socket, context);
  socket.emit('disconnect');
  assert.equal(activeCallParticipants.has(10), false);
  assert.deepEqual(emitted[0], ['user:2', 'call:end', { conversationId: 10, from: 1 }]);
});


function createVoiceSocketHarness(permissionsByUser, activeSessions = [1, 2], userId = 1, pendingVoiceInvites = new Map()) {
  const handlers = new Map();
  const socketEvents = [];
  const serverEvents = [];
  const socket = {
    user: { id: userId },
    on: (event, handler) => handlers.set(event, handler),
    join: () => {},
    emit: (event, payload) => socketEvents.push({ event, payload })
  };
  const PERMISSIONS = { VIEW_CHANNEL: 1, CONNECT_VOICE: 2, SPEAK_VOICE: 4, STREAM: 8 };
  const context = {
    PERMISSIONS,
    activeCallParticipants: new Map(),
    pendingVoiceInvites,
    ensureChannelAccess: (_serverId, _channelId, userId) => ({
      channel: { id: 12, type: 'voice', name: 'lounge' },
      server: { name: 'Space' },
      permissions: permissionsByUser.get(userId) || 0
    }),
    hasPermission: (permissions, required) => (permissions & required) === required,
    getConversationParticipants: () => [],
    getUserRoom: (id) => `user:${id}`,
    getChannelRoom: (id) => `channel:${id}`,
    selectServerMember: { get: () => ({ user_id: 2 }) },
    sanitizeUser: (user) => user,
    listVoiceParticipants: () => [],
    broadcastVoiceState: () => {},
    deleteVoiceSessionsForUser: () => {},
    db: {
      prepare: (sql) => ({
        get: (...args) => sql.includes('SELECT server_id FROM channels')
          ? { server_id: 3 }
          : sql.includes('FROM voice_sessions') && activeSessions.includes(args[1]) ? { id: 1 } : null,
        all: () => [],
        run: () => ({})
      })
    },
    io: { to: (room) => ({ emit: (event, payload) => serverEvents.push({ room, event, payload }) }) }
  };
  registerVoiceHandlers(socket, context);
  return { handlers, socketEvents, serverEvents };
}

test('voice invitations require the sender to view and connect to the channel', () => {
  const harness = createVoiceSocketHarness(new Map([[1, 2], [2, 3]]));
  harness.handlers.get('voice:invite')({ serverId: 3, channelId: 12, to: 2 });
  assert.equal(harness.serverEvents.some((event) => event.event === 'voice:invite'), false);
  assert.equal(harness.socketEvents.some((event) => event.event === 'error'), true);
});

test('voice signaling is not forwarded to a recipient who lost channel access', () => {
  const harness = createVoiceSocketHarness(new Map([[1, 3], [2, 2]]));
  harness.handlers.get('voice:signal')({ channelId: 12, to: 2, payload: { candidate: 'candidate' } });
  assert.equal(harness.serverEvents.some((event) => event.event === 'voice:signal'), false);
  assert.equal(harness.socketEvents.some((event) => event.event === 'error'), true);
});


test('voice invite responses require a matching unexpired invitation and current channel access', () => {
  const permissions = new Map([[1, 3], [2, 3]]);
  const pendingInvites = new Map();
  const inviter = createVoiceSocketHarness(permissions, [1, 2], 1, pendingInvites);
  inviter.handlers.get('voice:invite')({ serverId: 3, channelId: 12, to: 2 });
  assert.equal(pendingInvites.size, 1);

  const invitee = createVoiceSocketHarness(permissions, [1, 2], 2, pendingInvites);
  invitee.handlers.get('voice:invite-response')({ to: 1, channelId: 12, accepted: true });
  assert.deepEqual(invitee.serverEvents.find((event) => event.event === 'voice:invite-response'), {
    room: 'user:1',
    event: 'voice:invite-response',
    payload: { channelId: 12, from: 2, accepted: true }
  });
  assert.equal(pendingInvites.size, 0);
});

test('a user cannot spoof a voice invite response without being invited', () => {
  const invitee = createVoiceSocketHarness(new Map([[1, 3], [2, 3]]), [1, 2], 2);
  invitee.handlers.get('voice:invite-response')({ to: 1, channelId: 12, accepted: true });
  assert.equal(invitee.serverEvents.some((event) => event.event === 'voice:invite-response'), false);
  assert.equal(invitee.socketEvents.some((event) => event.event === 'error'), true);
});

test('expired voice invitations are rejected and removed', () => {
  const pendingInvites = new Map([['12:1:2', {
    serverId: 3, channelId: 12, inviterId: 1, inviteeId: 2, expiresAt: Date.now() - 1
  }]]);
  const invitee = createVoiceSocketHarness(new Map([[1, 3], [2, 3]]), [1, 2], 2, pendingInvites);
  invitee.handlers.get('voice:invite-response')({ to: 1, channelId: 12, accepted: false });
  assert.equal(invitee.serverEvents.some((event) => event.event === 'voice:invite-response'), false);
  assert.equal(pendingInvites.size, 0);
  assert.equal(invitee.socketEvents.some((event) => event.event === 'error'), true);
});

test('voice invite responses are rejected if the inviter has left the channel', () => {
  const permissions = new Map([[1, 3], [2, 3]]);
  const pendingInvites = new Map();
  const inviter = createVoiceSocketHarness(permissions, [1, 2], 1, pendingInvites);
  inviter.handlers.get('voice:invite')({ serverId: 3, channelId: 12, to: 2 });
  const invitee = createVoiceSocketHarness(permissions, [2], 2, pendingInvites);
  invitee.handlers.get('voice:invite-response')({ to: 1, channelId: 12, accepted: true });
  assert.equal(invitee.serverEvents.some((event) => event.event === 'voice:invite-response'), false);
  assert.equal(invitee.socketEvents.some((event) => event.event === 'error'), true);
});

test('disconnecting either party clears their pending voice invitations', () => {
  const permissions = new Map([[1, 3], [2, 3]]);
  const inviterPending = new Map();
  const inviter = createVoiceSocketHarness(permissions, [1, 2], 1, inviterPending);
  inviter.handlers.get('voice:invite')({ serverId: 3, channelId: 12, to: 2 });
  assert.equal(inviterPending.size, 1);
  inviter.handlers.get('disconnect')();
  assert.equal(inviterPending.size, 0);

  const inviteePending = new Map();
  const secondInviter = createVoiceSocketHarness(permissions, [1, 2], 1, inviteePending);
  secondInviter.handlers.get('voice:invite')({ serverId: 3, channelId: 12, to: 2 });
  const invitee = createVoiceSocketHarness(permissions, [1, 2], 2, inviteePending);
  invitee.handlers.get('disconnect')();
  assert.equal(inviteePending.size, 0);
});


test('voice invite responses require a boolean decision', () => {
  const pendingInvites = new Map([['12:1:2', {
    serverId: 3, channelId: 12, inviterId: 1, inviteeId: 2, expiresAt: Date.now() + 45000
  }]]);
  const invitee = createVoiceSocketHarness(new Map([[1, 3], [2, 3]]), [1, 2], 2, pendingInvites);
  invitee.handlers.get('voice:invite-response')({ to: 1, channelId: 12, accepted: 'yes' });
  assert.equal(invitee.serverEvents.some((event) => event.event === 'voice:invite-response'), false);
  assert.equal(pendingInvites.size, 1);
  assert.equal(invitee.socketEvents.some((event) => event.event === 'error'), true);
});

test('a recipient who lost channel access cannot respond to a voice invitation', () => {
  const pendingInvites = new Map();
  const inviter = createVoiceSocketHarness(new Map([[1, 3], [2, 3]]), [1, 2], 1, pendingInvites);
  inviter.handlers.get('voice:invite')({ serverId: 3, channelId: 12, to: 2 });
  const invitee = createVoiceSocketHarness(new Map([[1, 3], [2, 0]]), [1, 2], 2, pendingInvites);
  invitee.handlers.get('voice:invite-response')({ to: 1, channelId: 12, accepted: true });
  assert.equal(invitee.serverEvents.some((event) => event.event === 'voice:invite-response'), false);
  assert.equal(pendingInvites.size, 0);
  assert.equal(invitee.socketEvents.some((event) => event.event === 'error'), true);
});


test('peer restart requests are forwarded only when both users still have voice access', () => {
  const harness = createVoiceSocketHarness(new Map([[1, 3], [2, 3]]), [1, 2], 1);
  harness.handlers.get('voice:peer-restart')({ channelId: 12, to: 2 });
  assert.deepEqual(harness.serverEvents.find((event) => event.event === 'voice:peer-restart'), {
    room: 'user:2',
    event: 'voice:peer-restart',
    payload: { channelId: 12, from: 1 }
  });

  const denied = createVoiceSocketHarness(new Map([[1, 3], [2, 0]]), [1, 2], 1);
  denied.handlers.get('voice:peer-restart')({ channelId: 12, to: 2 });
  assert.equal(denied.serverEvents.some((event) => event.event === 'voice:peer-restart'), false);
  assert.equal(denied.socketEvents.some((event) => event.event === 'error'), true);
});

test('peer restart requests are rate limited per channel and recipient', () => {
  const harness = createVoiceSocketHarness(new Map([[1, 3], [2, 3]]), [1, 2], 1);
  const handler = harness.handlers.get('voice:peer-restart');
  handler({ channelId: 12, to: 2 });
  handler({ channelId: 12, to: 2 });
  assert.equal(harness.serverEvents.filter((event) => event.event === 'voice:peer-restart').length, 1);
});
