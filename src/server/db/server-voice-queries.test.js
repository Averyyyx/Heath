'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createServerVoiceQueries } = require('./server-voice-queries');

test('voice query layer exposes session lookup, capacity, and partial state updates', () => {
  const prepared = [];
  const db = { prepare: (sql) => { prepared.push(sql); return { sql, get() {}, run() {} }; } };
  const queries = createServerVoiceQueries(db);
  assert.equal(queries.selectVoiceSessionByUser.sql.includes('WHERE user_id = ?'), true);
  assert.equal(queries.selectVoiceSessionByChannelAndUser.sql.includes('WHERE channel_id = ? AND user_id = ?'), true);
  assert.equal(queries.countVoiceParticipants.sql.includes('COUNT(*)'), true);
  assert.equal(queries.updateVoiceSessionState.sql.includes('SET muted = ?, deafened = ?'), true);
  assert.equal(queries.selectVoiceSessionsByChannel.sql.includes('ORDER BY vs.joined_at'), true);
  assert.equal(queries.upsertVoiceSession.sql.includes('ON CONFLICT(channel_id, user_id)'), true);
  assert.equal(prepared.length, 8);
});
