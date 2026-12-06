'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerCallHandlers } = require('../src/server/realtime/calls');

function createCallNetwork(participantIds) {
  const participants = participantIds.map((id) => ({ id, username: `user${id}` }));
  const activeCallParticipants = new Map();
  const serverEvents = [];
  const sockets = new Map();
  const context = {
    activeCallParticipants,
    ensureConversationAccess: (_conversationId, userId) => {
      if (!participantIds.includes(userId)) throw new Error('Нет доступа к диалогу.');
    },
    getConversationParticipants: () => participants,
    sanitizeUser: (user) => user,
    getUserRoom: (id) => `user:${id}`,
    io: {
      to: (room) => ({
        emit: (event, payload) => serverEvents.push({ room, event, payload })
      })
    }
  };

  function socket(userId) {
    const handlers = new Map();
    const socketEvents = [];
    const instance = {
      user: { id: userId, username: `user${userId}` },
      on: (event, handler) => handlers.set(event, handler),
      emit: (event, payload) => socketEvents.push({ event, payload })
    };
    registerCallHandlers(instance, context);
    const result = { handlers, socketEvents, userId };
    sockets.set(userId, result);
    return result;
  }

  return { socket, sockets, serverEvents, activeCallParticipants };
}

function startCall(network, conversationId = 77) {
  const caller = network.socket(1);
  caller.handlers.get('call:ring')({ conversationId });
  return caller;
}

test('a second call cannot overwrite an active conversation call', () => {
  const network = createCallNetwork([1, 2, 3]);
  startCall(network);
  const original = network.activeCallParticipants.get(77);
  const secondCaller = network.socket(2);
  secondCaller.handlers.get('call:ring')({ conversationId: 77 });
  assert.equal(network.activeCallParticipants.get(77), original);
  assert.equal(original.callerId, 1);
  assert.equal(secondCaller.socketEvents.some((event) => event.event === 'error'), true);
});

test('an invited but unaccepted participant cannot end a group call', () => {
  const network = createCallNetwork([1, 2, 3]);
  startCall(network);
  const invitee = network.socket(3);
  invitee.handlers.get('call:end')({ conversationId: 77 });
  assert.equal(network.activeCallParticipants.has(77), true);
  assert.equal(network.activeCallParticipants.get(77).accepted.has(3), false);
  assert.equal(invitee.socketEvents.some((event) => event.event === 'error'), true);
});

test('the delayed no-target WebRTC offer is delivered only to the accepted peer in a direct call', () => {
  const network = createCallNetwork([1, 2]);
  const caller = startCall(network);
  const invitee = network.socket(2);
  invitee.handlers.get('call:accept')({ conversationId: 77 });
  caller.handlers.get('call:signal')({ conversationId: 77, payload: { type: 'offer' } });
  assert.deepEqual(network.serverEvents.filter((event) => event.event === 'call:signal'), [{
    room: 'user:2',
    event: 'call:signal',
    payload: { conversationId: 77, from: 1, payload: { type: 'offer' } }
  }]);
});

test('a non-caller cannot use the delayed no-target signaling path', () => {
  const network = createCallNetwork([1, 2]);
  startCall(network);
  const invitee = network.socket(2);
  invitee.handlers.get('call:accept')({ conversationId: 77 });
  invitee.handlers.get('call:signal')({ conversationId: 77, payload: { type: 'answer' } });
  assert.equal(network.serverEvents.some((event) => event.event === 'call:signal'), false);
  assert.equal(invitee.socketEvents.some((event) => event.event === 'error'), true);
});

test('malformed signal targets are rejected instead of becoming room broadcasts', () => {
  const network = createCallNetwork([1, 2]);
  const caller = startCall(network);
  network.socket(2).handlers.get('call:accept')({ conversationId: 77 });
  caller.handlers.get('call:signal')({ conversationId: 77, to: 'not-an-id', payload: { type: 'offer' } });
  assert.equal(network.serverEvents.some((event) => event.event === 'call:signal'), false);
  assert.equal(caller.socketEvents.some((event) => event.event === 'error'), true);
});

test('group WebRTC signals cannot target an invitee who has not accepted', () => {
  const network = createCallNetwork([1, 2, 3]);
  const caller = startCall(network);
  network.socket(2).handlers.get('call:accept')({ conversationId: 77 });
  caller.handlers.get('call:signal')({ conversationId: 77, to: 3, payload: { candidate: 'candidate' } });
  assert.equal(network.serverEvents.some((event) => event.event === 'call:signal'), false);
  assert.equal(caller.socketEvents.some((event) => event.event === 'error'), true);
});

test('a pending invitee may decline, but an accepted participant may not decline', () => {
  const network = createCallNetwork([1, 2, 3]);
  startCall(network);
  const accepted = network.socket(2);
  accepted.handlers.get('call:accept')({ conversationId: 77 });
  accepted.handlers.get('call:decline')({ conversationId: 77 });
  assert.equal(accepted.socketEvents.some((event) => event.event === 'error'), true);

  const pending = network.socket(3);
  pending.handlers.get('call:decline')({ conversationId: 77 });
  assert.equal(network.activeCallParticipants.get(77).declined.has(3), true);
  assert.equal(network.serverEvents.some((event) => event.room === 'user:1' && event.event === 'call:decline' && event.payload.from === 3), true);
});

test('an accepted group participant can leave without ending the remaining call', () => {
  const network = createCallNetwork([1, 2, 3]);
  startCall(network);
  const participant = network.socket(2);
  participant.handlers.get('call:accept')({ conversationId: 77 });
  participant.handlers.get('call:end')({ conversationId: 77 });
  const call = network.activeCallParticipants.get(77);
  assert.equal(call.accepted.has(2), false);
  assert.equal(call.accepted.has(1), true);
  assert.equal(network.serverEvents.some((event) => event.room === 'user:1' && event.event === 'call:participant-left' && event.payload.userId === 2), true);
});

test('an accepted direct-call recipient can end the call', () => {
  const network = createCallNetwork([1, 2]);
  startCall(network);
  const invitee = network.socket(2);
  invitee.handlers.get('call:accept')({ conversationId: 77 });
  invitee.handlers.get('call:end')({ conversationId: 77 });
  assert.equal(network.activeCallParticipants.has(77), false);
  assert.equal(network.serverEvents.some((event) => event.room === 'user:1' && event.event === 'call:end' && event.payload.from === 2), true);
});

test('a conversation member outside the original invitation cannot decline the call', () => {
  const network = createCallNetwork([1, 2, 3]);
  startCall(network);
  const outside = network.socket(4);
  outside.handlers.get('call:decline')({ conversationId: 77 });
  assert.equal(network.serverEvents.some((event) => event.event === 'call:decline' && event.payload.from === 4), false);
  assert.equal(outside.socketEvents.some((event) => event.event === 'error'), true);
});
