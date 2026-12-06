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

  function banUser({ actorId, targetId, reason }) {
    if (targetId === actorId) throw createError('Нельзя заблокировать собственную учётную запись.', 400);
    const target = selectUserById.get(targetId);
    if (!target) throw createError('Пользователь не найден.', 404);
    if (target.is_developer) throw createError('Нельзя заблокировать защищённую учётную запись разработчика.', 403);

    db.transaction(() => {
      upsertUserBan.run(targetId, reason, actorId);
      incrementUserAuthVersion.run(targetId);
      insertAdminAuditLog.run(actorId, 'user.ban', targetId, reason);
      deleteVoiceSessionsForUser.run(targetId);
    })();
    io?.in(getUserRoom(targetId)).disconnectSockets(true);
    return { banned: true, user_id: targetId, reason };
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
