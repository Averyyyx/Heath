'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createMessageSerializers } = require('./message-serializers');

function createSerializers() {
  const users = [
    { id: 1, username: 'one', display_name: 'One', password_hash: 'secret', conversation_role: 'owner' },
    { id: 2, username: 'two', display_name: 'Two', twofa_secret: 'secret', conversation_role: 'member' }
  ];
  const serializers = createMessageSerializers({
    db: { prepare: (sql) => ({ get: (id) => ({ id, content: 'reply', author_id: 2, username: 'two', display_name: 'Two', user_badges: '[\"confirmed\"]', is_developer: 0, author_is_banned: 0 }) }) },
    selectMessagePin: { get: () => null },
    listMessageReactions: { all: () => [{ emoji: '👍', count: '2', user_ids: '1,2' }] },
    selectMessageDeliverySummary: { get: () => ({ delivered_count: '1', recipient_count: '2' }) },
    selectChannelMessageReadReceipt: { get: () => ({ read_count: '2', member_count: '3' }) },
    selectParticipants: { all: () => users },
    selectLastMessageForConversation: { get: () => null },
    sanitizeUser: (user) => {
      if (!user) return null;
      const { password_hash, twofa_secret, ...safe } = user;
      return safe;
    },
    serializeAttachment: (raw) => raw ? JSON.parse(raw) : null
  });
  return serializers;
}

test('message serializers normalize reactions, delivery and reply metadata', () => {
  const serializers = createSerializers();
  const result = serializers.serializeMessage({
    id: 10, conversation_id: 4, author_id: 1, username: 'one', display_name: 'One',
    content: 'hello', attachment: null, created_at: '2026-01-01', reply_to_message_id: 9
  });
  assert.deepEqual(result.reactions, [{ emoji: '👍', count: 2, user_ids: [1, 2] }]);
  assert.deepEqual(result.delivery, { delivered_count: 1, recipient_count: 2 });
  assert.equal(result.reply_to.id, 9);
  assert.equal(result.reply_to.content, 'reply');
});

test('conversation serialization strips private user fields', () => {
  const serializers = createSerializers();
  const result = serializers.serializeConversation({ id: 4, type: 'dm', updated_at: 'now' }, 1);
  assert.equal(result.counterpart.id, 2);
  assert.equal('password_hash' in result.participants[0], false);
  assert.equal('twofa_secret' in result.participants[1], false);
});


test('group conversation serialization includes participant roles and a default title', () => {
  const serializers = createSerializers();
  const result = serializers.serializeConversation({ id: 4, type: 'group', updated_at: 'now' }, 1);
  assert.equal(result.title, 'Групповой чат');
  assert.equal(result.participants[0].conversation_role, 'owner');
  assert.equal(result.participants[1].conversation_role, 'member');
});

test('message and reply authors retain server-managed public badges', () => {
  const serializers = createSerializers();
  const result = serializers.serializeMessage({
    id: 11, conversation_id: 4, author_id: 1, username: 'one', display_name: 'One',
    content: 'hello', attachment: null, created_at: '2026-01-01',
    user_badges: '["partner"]', is_developer: 0, reply_to_message_id: 9
  });
  assert.deepEqual(result.author.badges, ['partner']);
  assert.deepEqual(result.reply_to.author.badges, ['confirmed']);
});


test('banned account authors are marked without removing historical messages', () => {
  const serializers = createMessageSerializers({
    db: { prepare: () => ({ get: (id) => ({ id, content: 'reply', author_id: 2, username: 'two', display_name: 'Two', user_badges: '["confirmed"]', is_developer: 0, author_is_banned: 1 }) }) },
    selectMessagePin: { get: () => null }, listMessageReactions: { all: () => [] },
    selectMessageDeliverySummary: { get: () => ({ delivered_count: 0, recipient_count: 1 }) },
    selectChannelMessageReadReceipt: { get: () => ({ read_count: 0, member_count: 1 }) },
    selectParticipants: { all: () => [] }, selectLastMessageForConversation: { get: () => null },
    sanitizeUser: (user) => user, serializeAttachment: (raw) => raw ? JSON.parse(raw) : null
  });
  const dm = serializers.serializeMessage({ id: 21, conversation_id: 4, author_id: 2, username: 'two', display_name: 'Two', content: 'kept', attachment: null, created_at: '2026-01-01', user_badges: '["confirmed"]', is_developer: 0, author_is_banned: 1, reply_to_message_id: 20 });
  const channel = serializers.serializeServerMessage({ id: 22, server_id: 3, channel_id: 5, author_id: 2, username: 'two', display_name: 'Two', content: 'also kept', attachment: null, created_at: '2026-01-01', user_badges: '["partner"]', is_developer: 0, author_is_banned: 1, reply_to_message_id: 20 });
  assert.equal(dm.content, 'kept'); assert.equal(dm.author.is_banned, true); assert.deepEqual(dm.author.badges, ['confirmed']); assert.equal(dm.reply_to.author.is_banned, true); assert.deepEqual(dm.reply_to.author.badges, ['confirmed']);
  assert.equal(channel.content, 'also kept'); assert.equal(channel.author.is_banned, true); assert.deepEqual(channel.author.badges, ['partner']); assert.equal(channel.reply_to.author.is_banned, true); assert.deepEqual(channel.reply_to.author.badges, ['confirmed']);
});
