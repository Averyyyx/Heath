'use strict';

const { ASSIGNABLE_BADGES, normalizeUserBadges } = require('../utils/users');

function createAdminBadgesService({ db, selectUserById, updateUserBadges, insertAdminAuditLog, sanitizeUser, broadcastUserUpdate }) {
  function setUserBadge({ actorId, targetId, badge, enabled }) {
    if (!ASSIGNABLE_BADGES.includes(badge)) {
      const error = new Error('Неизвестный тип значка.');
      error.statusCode = 400;
      throw error;
    }
    const target = selectUserById.get(targetId);
    if (!target) {
      const error = new Error('Пользователь не найден.');
      error.statusCode = 404;
      throw error;
    }
    const badges = normalizeUserBadges(target.badges, false);
    const next = enabled
      ? [...new Set([...badges, badge])]
      : badges.filter((item) => item !== badge);
    const changed = next.includes(badge) !== badges.includes(badge);
    if (!changed) return { user_id: targetId, badges: normalizeUserBadges(target.badges, target.is_developer) };

    db.transaction(() => {
      updateUserBadges.run(JSON.stringify(next), targetId);
      insertAdminAuditLog.run(actorId, enabled ? 'user.badge.grant' : 'user.badge.revoke', targetId, badge);
    })();
    broadcastUserUpdate?.(sanitizeUser ? sanitizeUser(selectUserById.get(targetId)) : selectUserById.get(targetId));
    return { user_id: targetId, badges: normalizeUserBadges(JSON.stringify(next), target.is_developer) };
  }

  return { setUserBadge };
}

module.exports = { createAdminBadgesService };
