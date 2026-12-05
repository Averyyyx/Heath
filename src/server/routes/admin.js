'use strict';

function register(context) {
  const {
    app, db, ensureAuthenticated, ensureDeveloper, selectAdminOverview,
    listAdminUsers, countAdminUsers, selectUserById, selectActiveUserBan,
    upsertUserBan, deleteUserBan, insertAdminAuditLog, listAdminAuditLog,
    io, getUserRoom, deleteVoiceSessionsForUser
  } = context;

  app.get('/api/admin/overview', ensureAuthenticated, ensureDeveloper, (_req, res) => {
    const overview = selectAdminOverview.get() || {};
    return res.json({
      overview: {
        total_users: Number(overview.total_users) || 0,
        total_servers: Number(overview.total_servers) || 0,
        total_conversations: Number(overview.total_conversations) || 0,
        active_voice_sessions: Number(overview.active_voice_sessions) || 0,
        active_subscriptions: Number(overview.active_subscriptions) || 0
      }
    });
  });

  app.get('/api/admin/users', ensureAuthenticated, ensureDeveloper, (req, res) => {
    const search = typeof req.query?.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const limit = req.query?.limit === undefined ? 25 : Number(req.query.limit);
    const offset = req.query?.offset === undefined ? 0 : Number(req.query.offset);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50 ||
        !Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) {
      return res.status(400).json({ message: 'Некорректные параметры списка пользователей.' });
    }
    const pattern = search ? `%${search}%` : '%%';
    const params = [search, pattern, pattern, pattern];
    const users = listAdminUsers.all(...params, limit, offset).map((account) => ({
      id: account.id,
      username: account.username,
      display_name: account.display_name,
      email: account.email,
      created_at: account.created_at,
      badges: account.is_developer ? ['dev'] : [],
      is_banned: Boolean(account.is_banned),
      ban_reason: account.is_banned ? account.ban_reason : ''
    }));
    const total = Number(countAdminUsers.get(...params)?.count) || 0;
    return res.json({ users, total, limit, offset });
  });

  app.put('/api/admin/users/:userId/ban', ensureAuthenticated, ensureDeveloper, (req, res) => {
    const targetId = Number(req.params.userId);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (!Number.isSafeInteger(targetId) || targetId < 1 || !reason || reason.length > 500) {
      return res.status(400).json({ message: 'Укажите корректный ID и причину блокировки (до 500 символов).' });
    }
    if (targetId === req.user.id) {
      return res.status(400).json({ message: 'Нельзя заблокировать собственную учётную запись.' });
    }
    const target = selectUserById.get(targetId);
    if (!target) return res.status(404).json({ message: 'Пользователь не найден.' });
    if (target.is_developer) return res.status(403).json({ message: 'Нельзя заблокировать защищённую учётную запись разработчика.' });
    try {
      db.transaction(() => {
        upsertUserBan.run(targetId, reason, req.user.id);
        insertAdminAuditLog.run(req.user.id, 'user.ban', targetId, reason);
        deleteVoiceSessionsForUser.run(targetId);
      })();
      io?.in(getUserRoom(targetId)).disconnectSockets(true);
      return res.json({ banned: true, user_id: targetId, reason });
    } catch (error) {
      return res.status(500).json({ message: 'Не удалось заблокировать пользователя.' });
    }
  });

  app.delete('/api/admin/users/:userId/ban', ensureAuthenticated, ensureDeveloper, (req, res) => {
    const targetId = Number(req.params.userId);
    if (!Number.isSafeInteger(targetId) || targetId < 1) {
      return res.status(400).json({ message: 'Некорректный ID пользователя.' });
    }
    const target = selectUserById.get(targetId);
    if (!target) return res.status(404).json({ message: 'Пользователь не найден.' });
    if (!selectActiveUserBan.get(targetId)) return res.status(409).json({ message: 'У пользователя нет активной блокировки.' });
    try {
      db.transaction(() => {
        deleteUserBan.run(targetId);
        insertAdminAuditLog.run(req.user.id, 'user.unban', targetId, '');
      })();
      return res.json({ banned: false, user_id: targetId });
    } catch (error) {
      return res.status(500).json({ message: 'Не удалось снять блокировку.' });
    }
  });

  app.get('/api/admin/audit', ensureAuthenticated, ensureDeveloper, (req, res) => {
    const limit = req.query?.limit === undefined ? 25 : Number(req.query.limit);
    const offset = req.query?.offset === undefined ? 0 : Number(req.query.offset);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50 ||
        !Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) {
      return res.status(400).json({ message: 'Некорректные параметры журнала.' });
    }
    return res.json({ entries: listAdminAuditLog.all(limit, offset) });
  });
}

module.exports = { register };
