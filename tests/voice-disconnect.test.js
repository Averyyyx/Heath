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
