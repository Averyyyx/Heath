'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Database = require('better-sqlite3');
const { createDatabase } = require('./schema');
const { createQueries } = require('./queries');

test('database query registry exposes prepared statements and permission flags', () => {
  const db = createDatabase({ Database, path, dataDir: process.cwd(), env: { DB_PATH: ':memory:' } });
  try {
    const queries = createQueries(db);
    assert.equal(typeof queries.selectUserByEmail.get, 'function');
    assert.equal(typeof queries.insertMessage.run, 'function');
    assert.equal(typeof queries.selectServerById.get, 'function');
    assert.equal(queries.PERMISSIONS.ADMIN, 1);
    assert.equal(queries.PERMISSIONS.VIEW_CHANNEL, 1 << 4);
    assert.equal(queries.PERMISSIONS.STREAM, 1 << 9);
  } finally {
    db.close();
  }
});


test('message queries expose active ban state and ignore expired bans', () => {
  const db = createDatabase({ Database, path, dataDir: process.cwd(), env: { DB_PATH: ':memory:' } });
  try {
    const queries = createQueries(db);
    const ownerId = Number(queries.insertUser.run('owner@example.test', 'owner', 'hash', '', 1, 0, null).lastInsertRowid);
    const authorId = Number(queries.insertUser.run('author@example.test', 'author', 'hash', '', 1, 0, null).lastInsertRowid);
    const conversationId = Number(queries.insertConversation.run('dm', null).lastInsertRowid);
    queries.insertParticipant.run(conversationId, ownerId, 'owner');
    queries.insertParticipant.run(conversationId, authorId, 'member');
    const messageId = Number(queries.insertMessage.run(conversationId, authorId, 'kept history', null, null).lastInsertRowid);
    const serverId = Number(queries.insertServer.run(ownerId, 'Test server', '', '').lastInsertRowid);
    const channelId = Number(queries.insertChannel.run(serverId, 'text', 'general', '', 0).lastInsertRowid);
    const serverMessageId = Number(queries.insertServerMessage.run(serverId, channelId, authorId, 'kept server history', null, null).lastInsertRowid);

    assert.equal(queries.listMessages.all(conversationId, null, null, 40, 0)[0].author_is_banned, 0);
    assert.equal(queries.listChannelMessages.all(channelId, null, null, 40, 0)[0].author_is_banned, 0);
    db.prepare('INSERT INTO user_bans (user_id, reason, banned_by, expires_at) VALUES (?, ?, ?, NULL)').run(authorId, 'test ban', ownerId);
    assert.equal(queries.listMessages.all(conversationId, null, null, 40, 0)[0].author_is_banned, 1);
    assert.equal(queries.selectMessageWithAuthor.get(messageId).author_is_banned, 1);
    assert.equal(queries.selectLastMessageForConversation.get(conversationId).author_is_banned, 1);
    assert.equal(queries.listChannelMessages.all(channelId, null, null, 40, 0)[0].author_is_banned, 1);
    assert.equal(queries.selectServerMessageWithAuthor.get(serverMessageId).author_is_banned, 1);
    db.prepare("UPDATE user_bans SET expires_at = DATETIME('now', '-1 minute') WHERE user_id = ?").run(authorId);
    assert.equal(queries.listMessages.all(conversationId, null, null, 40, 0)[0].author_is_banned, 0);
    assert.equal(queries.listChannelMessages.all(channelId, null, null, 40, 0)[0].author_is_banned, 0);
  } finally {
    db.close();
  }
});
