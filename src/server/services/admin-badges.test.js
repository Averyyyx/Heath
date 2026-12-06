'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAdminBadgesService } = require('./admin-badges');

function setup() {
  const calls = [];
  const users = new Map([
    [7, { id: 7, is_developer: 1, badges: '[]' }],
    [8, { id: 8, is_developer: 0, badges: '[]' }]
  ]);
  const service = createAdminBadgesService({
    db: { transaction: (callback) => () => callback() },
    selectUserById: { get: (id) => users.get(id) || null },
    updateUserBadges: { run: (badges, id) => {
      calls.push(['badges', id, badges]);
      users.get(id).badges = badges;
    } },
    insertAdminAuditLog: { run: (...args) => calls.push(['audit', ...args]) },
    sanitizeUser: (user) => ({ ...user, badges: JSON.parse(user.badges) }),
    broadcastUserUpdate: (user) => calls.push(['broadcast', user.id, user.badges])
  });
  return { service, calls, users };
}

test('developer can grant and revoke supported public badges with audit entries', () => {
  const { service, calls, users } = setup();
  assert.deepEqual(service.setUserBadge({ actorId: 7, targetId: 8, badge: 'confirmed', enabled: true }), {
    user_id: 8, badges: ['confirmed']
  });
  assert.deepEqual(service.setUserBadge({ actorId: 7, targetId: 8, badge: 'partner', enabled: true }), {
    user_id: 8, badges: ['confirmed', 'partner']
  });
  assert.deepEqual(service.setUserBadge({ actorId: 7, targetId: 8, badge: 'confirmed', enabled: false }), {
    user_id: 8, badges: ['partner']
  });
  assert.deepEqual(calls.filter((call) => call[0] === 'audit'), [
    ['audit', 7, 'user.badge.grant', 8, 'confirmed'],
    ['audit', 7, 'user.badge.grant', 8, 'partner'],
    ['audit', 7, 'user.badge.revoke', 8, 'confirmed']
  ]);
  assert.equal(users.get(8).badges, '["partner"]');
  assert.deepEqual(calls.filter((call) => call[0] === 'broadcast').at(-1), ['broadcast', 8, ['partner']]);
});

test('unsupported badges and missing accounts are rejected', () => {
  const { service } = setup();
  assert.throws(() => service.setUserBadge({ actorId: 7, targetId: 8, badge: 'dev', enabled: true }), { statusCode: 400 });
  assert.throws(() => service.setUserBadge({ actorId: 7, targetId: 404, badge: 'confirmed', enabled: true }), { statusCode: 404 });
});

test('repeating an existing badge state is idempotent and does not add duplicate audit rows', () => {
  const { service, calls } = setup();
  service.setUserBadge({ actorId: 7, targetId: 8, badge: 'confirmed', enabled: true });
  const result = service.setUserBadge({ actorId: 7, targetId: 8, badge: 'confirmed', enabled: true });
  assert.deepEqual(result.badges, ['confirmed']);
  assert.equal(calls.filter((call) => call[0] === 'audit').length, 1);
});
