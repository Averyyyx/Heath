'use strict';

function createAdminModerationService(dependencies) {
  const {
    db, selectUserById, selectActiveUserBan, upsertUserBan, deleteUserBan,
    insertAdminAuditLog, deleteVoiceSessionsForUser, incrementUserAuthVersion, io, getUserRoom
  } = dependencies;

  function createError(message, statusCode) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
  }

  function banUser({ actorId, targetId, reason, expiresAt = null }) {
    if (targetId === actorId) throw createError('Нельзя заблокировать собственную учётную запись.', 400);
    const target = selectUserById.get(targetId);
    if (!target) throw createError('Пользователь не найден.', 404);
    if (target.is_developer) throw createError('Нельзя заблокировать защищённую учётную запись разработчика.', 403);
    let normalizedExpiry = null;
    if (expiresAt !== null && expiresAt !== undefined && expiresAt !== '') {
      const parsedExpiry = new Date(expiresAt);
      if (Number.isNaN(parsedExpiry.getTime()) || parsedExpiry.getTime() <= Date.now()) {
        throw createError('Срок блокировки должен быть корректной датой в будущем.', 400);
      }
      normalizedExpiry = parsedExpiry.toISOString().slice(0, 19).replace('T', ' ');
    }

    db.transaction(() => {
      upsertUserBan.run(targetId, reason, actorId, normalizedExpiry);
      incrementUserAuthVersion.run(targetId);
      insertAdminAuditLog.run(actorId, 'user.ban', targetId, reason);
      deleteVoiceSessionsForUser.run(targetId);
    })();
    const banNotice = {
      reason,
      expiresAt: normalizedExpiry,
      appeal: 'Если вы считаете блокировку ошибочной, обратитесь к команде Hearth через официальный канал поддержки.'
    };
    io?.to(getUserRoom(targetId)).emit('account:banned', banNotice);
    io?.in(getUserRoom(targetId)).disconnectSockets(true);
    return { banned: true, user_id: targetId, reason, expires_at: normalizedExpiry };
  }

  function unbanUser({ actorId, targetId }) {
    const target = selectUserById.get(targetId);
    if (!target) throw createError('Пользователь не найден.', 404);
    if (!selectActiveUserBan.get(targetId)) {
      throw createError('У пользователя нет активной блокировки.', 409);
    }
    db.transaction(() => {
      deleteUserBan.run(targetId);
      insertAdminAuditLog.run(actorId, 'user.unban', targetId, '');
    })();
    return { banned: false, user_id: targetId };
  }

  return { banUser, unbanUser };
}

module.exports = { createAdminModerationService };
