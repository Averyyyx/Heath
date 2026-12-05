'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerConversationRoutes } = require('./conversations');

function setup(options = {}) {
  const routes = new Map();
  const participants = [];
  const calls = [];
  const conversation = { id: 42, type: 'group', title: 'Build team' };
  const app = {
    get(path, ...handlers) { routes.set(`GET ${path}`, handlers); },
    post(path, ...handlers) { routes.set(`POST ${path}`, handlers); }
  };
  const auth = (_req, _res, next) => next();
  const limiter = (_req, _res, next) => next();
  registerConversationRoutes({
    app, ensureAuthenticated: auth, friendActionLimiter: limiter,
    db: { transaction: (callback) => callback },
    listConversationsForUser: { all: () => [] },
    serializeConversation: (value, userId) => ({ ...value, currentUserId: userId }),
    normalizeHandle: (value) => String(value || '').trim().toLowerCase(),
    selectUserByUsername: { get: () => null },
    selectUserById: { get: (id) => id === 10 || id === 11 ? { id } : null },
    ensureFriends: (ownerId, friendId) => {
      calls.push(['friend', ownerId, friendId]);
      return options.isFriend ? options.isFriend(ownerId, friendId) : friendId === 10 || friendId === 11;
    },
    selectConversationBetween: { get: () => null },
    insertConversation: { run: (type, title) => { calls.push(['conversation', type, title]); return { lastInsertRowid: 42 }; } },
    insertParticipant: { run: (...args) => participants.push(args) },
    selectConversationById: { get: () => conversation },
    broadcastConversationUpdate: (id) => calls.push(['broadcast', id])
  });
  return { routes, participants, calls, auth, limiter };
}

function invoke(chain, body, user = { id: 7 }) {
  const result = { status: 200, payload: null };
  chain[chain.length - 1]({ body, user }, {
    status(code) { result.status = code; return this; },
    json(payload) { result.payload = payload; return this; }
  });
  return result;
}

test('group conversation creation requires authentication and the rate limiter', () => {
  const { routes, auth, limiter } = setup();
  const chain = routes.get('POST /api/conversations/group');
  assert.equal(chain[0], auth);
  assert.equal(chain[1], limiter);
});

test('group conversation creation validates selection before writing', () => {
  const { routes, calls, participants } = setup();
  const result = invoke(routes.get('POST /api/conversations/group'), { userIds: [10] });
  assert.equal(result.status, 400);
  assert.equal(calls.length, 0);
  assert.equal(participants.length, 0);
});

test('group conversation creation inserts all participants atomically', () => {
  const { routes, calls, participants } = setup();
  const result = invoke(routes.get('POST /api/conversations/group'), { userIds: [10, 11], title: ' Build team ' });
  assert.equal(result.status, 201);
  assert.equal(result.payload.conversation.id, 42);
  assert.deepEqual(participants, [[42, 7, 'owner'], [42, 10, 'member'], [42, 11, 'member']]);
  assert.deepEqual(calls.filter((entry) => entry[0] === 'conversation'), [['conversation', 'group', 'Build team']]);
  assert.deepEqual(calls.filter((entry) => entry[0] === 'broadcast'), [['broadcast', 42]]);
});

test('group conversation creation rejects unknown users without partial records', () => {
  const { routes, calls, participants } = setup();
  const result = invoke(routes.get('POST /api/conversations/group'), { userIds: [10, 12] });
  assert.equal(result.status, 404);
  assert.equal(calls.some((entry) => entry[0] === 'conversation'), false);
  assert.equal(participants.length, 0);
});

test('group conversation creation rejects string IDs, duplicates, and the current user', () => {
  const { routes, calls } = setup();
  const create = routes.get('POST /api/conversations/group');
  for (const userIds of [['10', 11], [10, 10], [7, 10]]) {
    const result = invoke(create, { userIds });
    assert.equal(result.status, 400);
  }
  assert.equal(calls.some((entry) => entry[0] === 'conversation'), false);
});

test('group conversation creation rejects participants who are not friends', () => {
  const { routes, calls, participants } = setup({ isFriend: (_ownerId, friendId) => friendId === 10 });
  const result = invoke(routes.get('POST /api/conversations/group'), { userIds: [10, 11] });
  assert.equal(result.status, 403);
  assert.equal(calls.some((entry) => entry[0] === 'conversation'), false);
  assert.equal(participants.length, 0);
});

test('group conversation creation limits the selected friend count', () => {
  const { routes, calls } = setup();
  const result = invoke(routes.get('POST /api/conversations/group'), { userIds: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19] });
  assert.equal(result.status, 400);
  assert.equal(calls.some((entry) => entry[0] === 'conversation'), false);
});
