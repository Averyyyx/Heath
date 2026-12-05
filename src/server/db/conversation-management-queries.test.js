'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createConversationManagementQueries } = require('./conversation-management-queries');

test('group conversation queries expose validated title, participant, and ownership operations', () => {
  const calls = [];
  const db = { prepare: (sql) => ({ sql, run: (...args) => calls.push({ sql, args }), get: (...args) => ({ count: 3, user_id: 11, sql, args }) }) };
  const queries = createConversationManagementQueries(db);

  queries.updateConversationTitle.run('Release group', 42);
  queries.deleteConversationParticipant.run(42, 10);
  assert.equal(queries.selectConversationMemberCount.get(42).count, 3);
  assert.equal(queries.selectNextConversationOwner.get(42, 7).user_id, 11);
  queries.updateConversationParticipantRole.run('owner', 42, 11);

  assert.match(calls[0].sql, /UPDATE conversations SET title = \?, updated_at = CURRENT_TIMESTAMP WHERE id = \? AND type = 'group'/);
  assert.deepEqual(calls[0].args, ['Release group', 42]);
  assert.match(calls[1].sql, /DELETE FROM conversation_participants/);
  assert.match(calls[2].sql, /UPDATE conversation_participants SET role = \?/);
  assert.deepEqual(calls[2].args, ['owner', 42, 11]);
});
