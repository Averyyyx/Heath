'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerConversationGroupRoutes } = require('./conversation-groups');

function setup(options = {}) {
  const routes = new Map();
  const calls = [];
  const participants = new Set(options.members || []);
  const conversation = { id: 42, type: 'group', title: 'Build team' };
  const auth = () => {};
  const limiter = () => {};
  const app = {
    patch(path, ...handlers) { routes.set(`PATCH ${path}`, handlers); },
    post(path, ...handlers) { routes.set(`POST ${path}`, handlers); },
    delete(path, ...handlers) { routes.set(`DELETE ${path}`, handlers); }
  };
  registerConversationGroupRoutes({
    app, ensureAuthenticated: auth, friendActionLimiter: limiter,
    db: { transaction: (callback) => callback },
    selectConversationById: { get: () => conversation },
    selectParticipant: { get: (_conversationId, userId) => userId === 7
      ? { user_id: 7, role: 'owner' }
      : participants.has(userId) ? { user_id: userId, role: 'member' } : null },
    selectUserById: { get: (id) => id >= 10 && id <= 20 ? { id } : null },
    ensureFriends: (_ownerId, friendId) => options.isFriend ? options.isFriend(friendId) : true,
    selectConversationMemberCount: { get: () => ({ count: options.memberCount ?? (participants.size + 1) }) },
    insertParticipant: { run: (...args) => calls.push(['add', ...args]) },
    updateConversationTitle: { run: (title, id) => { conversation.title = title; calls.push(['rename', title, id]); } },
    deleteConversationParticipant: { run: (...args) => calls.push(['remove', ...args]) },
    selectNextConversationOwner: { get: () => options.nextOwnerId ? { user_id: options.nextOwnerId } : null },
    updateConversationParticipantRole: { run: (...args) => calls.push(['role', ...args]) },
    updateConversationTimestamp: { run: (id) => calls.push(['timestamp', id]) },
    serializeConversation: (value) => ({ ...value }),
    broadcastConversationUpdate: (id) => calls.push(['broadcast', id])
  });
  return { routes, calls, auth, limiter };
}

function invoke(chain, params, body = {}, user = { id: 7 }) {
  const result = { status: 200, payload: null };
  chain.at(-1)({ params, body, user }, {
    status(code) { result.status = code; return this; },
    json(payload) { result.payload = payload; return this; }
  });
  return result;
}

test('group management mutations require authentication and rate limiting', () => {
  const { routes, auth, limiter } = setup();
  for (const key of [
    'PATCH /api/conversations/:conversationId',
    'POST /api/conversations/:conversationId/participants',
    'DELETE /api/conversations/:conversationId/participants/:userId'
  ]) {
    const chain = routes.get(key);
    assert.equal(chain[0], auth);
    assert.equal(chain[1], limiter);
  }
});

test('group owner can rename a conversation and clear its custom title', () => {
  const { routes, calls } = setup();
  const key = 'PATCH /api/conversations/:conversationId';
  const renamed = invoke(routes.get(key), { conversationId: '42' }, { title: '  Release team  ' });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.payload.conversation.title, 'Release team');
  const cleared = invoke(routes.get(key), { conversationId: '42' }, { title: '   ' });
  assert.equal(cleared.status, 200);
  assert.equal(calls.filter((call) => call[0] === 'rename').at(-1)[1], null);
});

test('non-owners cannot rename group conversations', () => {
  const { routes, calls } = setup();
  const result = invoke(routes.get('PATCH /api/conversations/:conversationId'), { conversationId: '42' }, { title: 'New title' }, { id: 10 });
  assert.equal(result.status, 403);
  assert.equal(calls.some((call) => call[0] === 'rename'), false);
});

test('group owner can add multiple friends atomically', () => {
  const { routes, calls } = setup();
  const result = invoke(routes.get('POST /api/conversations/:conversationId/participants'), { conversationId: '42' }, { userIds: [10, 11] });
  assert.equal(result.status, 201);
  assert.deepEqual(calls.filter((call) => call[0] === 'add'), [['add', 42, 10, 'member'], ['add', 42, 11, 'member']]);
  assert.equal(calls.some((call) => call[0] === 'broadcast'), true);
});

test('group invitations reject invalid IDs, duplicates, non-friends, and groups over capacity', () => {
  const invalid = setup();
  const key = 'POST /api/conversations/:conversationId/participants';
  for (const userIds of [['10'], [10, 10], [7, 10]]) {
    assert.equal(invoke(invalid.routes.get(key), { conversationId: '42' }, { userIds }).status, 400);
  }
  const nonFriend = setup({ isFriend: (id) => id === 10 });
  assert.equal(invoke(nonFriend.routes.get(key), { conversationId: '42' }, { userIds: [10, 11] }).status, 403);
  const full = setup({ memberCount: 9 });
  assert.equal(invoke(full.routes.get(key), { conversationId: '42' }, { userIds: [10, 11] }).status, 400);
});

test('group owner can remove a member but regular members cannot remove others', () => {
  const owner = setup({ members: [10] });
  const key = 'DELETE /api/conversations/:conversationId/participants/:userId';
  const removed = invoke(owner.routes.get(key), { conversationId: '42', userId: '10' });
  assert.equal(removed.status, 200);
  assert.deepEqual(owner.calls.find((call) => call[0] === 'remove'), ['remove', 42, 10]);
  const member = setup({ members: [10, 11] });
  const denied = invoke(member.routes.get(key), { conversationId: '42', userId: '11' }, {}, { id: 10 });
  assert.equal(denied.status, 403);
});

test('a group member can leave without removing other participants', () => {
  const { routes, calls } = setup({ members: [10, 11] });
  const result = invoke(routes.get('DELETE /api/conversations/:conversationId/participants/:userId'), { conversationId: '42', userId: '10' }, {}, { id: 10 });
  assert.equal(result.status, 200);
  assert.deepEqual(calls.find((call) => call[0] === 'remove'), ['remove', 42, 10]);
});

test('a group owner transfers ownership before leaving', () => {
  const { routes, calls } = setup({ members: [10], nextOwnerId: 10 });
  const result = invoke(routes.get('DELETE /api/conversations/:conversationId/participants/:userId'), { conversationId: '42', userId: '7' });
  assert.equal(result.status, 200);
  assert.deepEqual(calls.find((call) => call[0] === 'role'), ['role', 'owner', 42, 10]);
  assert.deepEqual(calls.find((call) => call[0] === 'remove'), ['remove', 42, 7]);
  assert.equal(result.payload.left, true);
});

test('a sole group owner cannot leave and orphan the conversation', () => {
  const { routes, calls } = setup();
  const result = invoke(routes.get('DELETE /api/conversations/:conversationId/participants/:userId'), { conversationId: '42', userId: '7' });
  assert.equal(result.status, 400);
  assert.equal(calls.some((call) => call[0] === 'remove'), false);
});
