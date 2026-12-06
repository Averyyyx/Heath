'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAdminModerationService } = require('./admin-moderation');

function setup() {
  const calls = [];
  const users = new Map([
    [7, { id: 7, is_developer: 1 }],
    [8, { id: 8, is_developer: 0 }]
  ]);
  const bans = new Set([8]);
  const service = createAdminModerationService({
    db: { transaction: (callback) => () => callback() },
    selectUserById: { get: (id) => users.get(id) || null },
    selectActiveUserBan: { get: (id) => bans.has(id) ? { user_id: id } : null },
    upsertUserBan: { run: (...args) => { calls.push(['ban', ...args]); bans.add(args[0]); } },
    deleteUserBan: { run: (id) => { calls.push(['unban', id]); bans.delete(id); } },
    insertAdminAuditLog: { run: (...args) => calls.push(['audit', ...args]) },
    incrementUserAuthVersion: { run: (id) => calls.push(['session-revoke', id]) },
    deleteVoiceSessionsForUser: { run: (id) => calls.push(['voice-cleanup', id]) },
    io: {
      to: (room) => ({ emit: (event, payload) => calls.push(['notify', room, event, payload]) }),
      in: (room) => ({ disconnectSockets: (close) => calls.push(['disconnect', room, close]) })
    },
    getUserRoom: (id) => `user:${id}`
  });
  return { service, calls };
}

test('ban records a reason, writes audit history, clears voice sessions and disconnects the account', () => {
  const { service, calls } = setup();
  assert.deepEqual(service.banUser({ actorId: 7, targetId: 8, reason: 'Abuse' }), {
    banned: true, user_id: 8, reason: 'Abuse', expires_at: null
  });
  assert.deepEqual(calls, [
    ['ban', 8, 'Abuse', 7, null],
    ['session-revoke', 8],
    ['audit', 7, 'user.ban', 8, 'Abuse'],
    ['voice-cleanup', 8],
    ['notify', 'user:8', 'account:banned', { reason: 'Abuse', expiresAt: null, appeal: 'Если вы считаете блокировку ошибочной, обратитесь к команде Hearth через официальный канал поддержки.' }],
    ['disconnect', 'user:8', true]
  ]);
});

test('protected developer and self-ban attempts are rejected', () => {
  const { service } = setup();
  assert.throws(() => service.banUser({ actorId: 7, targetId: 7, reason: 'test' }), { statusCode: 400 });
  assert.throws(() => service.banUser({ actorId: 8, targetId: 7, reason: 'test' }), { statusCode: 403 });
  assert.throws(() => service.banUser({ actorId: 7, targetId: 99, reason: 'test' }), { statusCode: 404 });
});

test('unban requires an active ban and records the action', () => {
  const { service, calls } = setup();
  assert.deepEqual(service.unbanUser({ actorId: 7, targetId: 8 }), { banned: false, user_id: 8 });
  assert.deepEqual(calls, [['unban', 8], ['audit', 7, 'user.unban', 8, '']]);
  assert.throws(() => service.unbanUser({ actorId: 7, targetId: 8 }), { statusCode: 409 });
});

test('temporary bans normalize a future expiry and reject invalid or past dates', () => {
  const { service, calls } = setup();
  const requestedExpiry = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const result = service.banUser({ actorId: 7, targetId: 8, reason: 'Temporary restriction', expiresAt: requestedExpiry });
  assert.equal(result.expires_at, new Date(requestedExpiry).toISOString().slice(0, 19).replace('T', ' '));
  assert.deepEqual(calls[0], ['ban', 8, 'Temporary restriction', 7, result.expires_at]);
  assert.throws(() => service.banUser({
    actorId: 7, targetId: 8, reason: 'Expired', expiresAt: new Date(Date.now() - 1000).toISOString()
  }), { statusCode: 400 });
  assert.throws(() => service.banUser({
    actorId: 7, targetId: 8, reason: 'Malformed', expiresAt: 'not-a-date'
  }), { statusCode: 400 });
});
