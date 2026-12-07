'use strict';

const { ASSIGNABLE_BADGES, normalizeUserBadges } = require('../utils/users');

function register(context) {
  const {
    app, db, ensureAuthenticated, ensureDeveloper, selectAdminOverview,
    listAdminUsers, countAdminUsers, listAdminServers, countAdminServers, listAdminAuditLog, banUser, unbanUser,
    getDeveloperPremiumState, setDeveloperPremiumEnabled, rotateDeveloperPassword, changeDeveloperEmail, selectUserById, selectActiveUserBan, setUserBadge,
    insertAdminAuditLog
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
      badges: normalizeUserBadges(account.badges, account.is_developer),
      is_banned: Boolean(account.is_banned),
      ban_reason: account.is_banned ? account.ban_reason : '',
      ban_expires_at: account.is_banned ? account.ban_expires_at : null
    }));
    const total = Number(countAdminUsers.get(...params)?.count) || 0;
    return res.json({ users, total, limit, offset });
  });

  app.get('/api/admin/servers', ensureAuthenticated, ensureDeveloper, (req, res) => {
    const search = typeof req.query?.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const limit = req.query?.limit === undefined ? 25 : Number(req.query.limit);
    const offset = req.query?.offset === undefined ? 0 : Number(req.query.offset);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50 ||
        !Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) {
      return res.status(400).json({ message: 'Некорректные параметры списка серверов.' });
    }
    const pattern = search ? `%${search}%` : '%%';
    const params = [search, pattern, pattern, pattern];
    const servers = listAdminServers.all(...params, limit, offset).map((server) => ({
      id: server.id,
      name: server.name,
      description: server.description || '',
      created_at: server.created_at,
      owner_id: server.owner_id,
      owner_username: server.owner_username || 'unknown',
      owner_display_name: server.owner_display_name || '',
      member_count: Number(server.member_count) || 0
    }));
    const total = Number(countAdminServers.get(...params)?.count) || 0;
    return res.json({ servers, total, limit, offset });
  });

  app.get('/api/admin/users/:userId/badges', ensureAuthenticated, ensureDeveloper, (req, res) => {
    const targetId = Number(req.params.userId);
    if (!Number.isSafeInteger(targetId) || targetId < 1) {
      return res.status(400).json({ message: 'Некорректный ID пользователя.' });
    }
    const target = selectUserById.get(targetId);
    if (!target) return res.status(404).json({ message: 'Пользователь не найден.' });
    return res.json({ badges: normalizeUserBadges(target.badges, target.is_developer) });
  });

  app.put('/api/admin/users/:userId/badges', ensureAuthenticated, ensureDeveloper, (req, res) => {
    const targetId = Number(req.params.userId);
    const badge = typeof req.body?.badge === 'string' ? req.body.badge : '';
    const enabled = req.body?.enabled;
    if (!Number.isSafeInteger(targetId) || targetId < 1 ||
        !ASSIGNABLE_BADGES.includes(badge) || typeof enabled !== 'boolean') {
      return res.status(400).json({ message: 'Укажите корректный ID, тип значка и состояние.' });
    }
    try {
      return res.json(setUserBadge({ actorId: req.user.id, targetId, badge, enabled }));
    } catch (error) {
      return res.status(error.statusCode || 500).json({
        message: error.statusCode ? error.message : 'Не удалось изменить значок пользователя.'
      });
    }
  });

  app.get('/api/admin/users/:userId/ban', ensureAuthenticated, ensureDeveloper, (req, res) => {
    const targetId = Number(req.params.userId);
    if (!Number.isSafeInteger(targetId) || targetId < 1) {
      return res.status(400).json({ message: 'Некорректный ID пользователя.' });
    }
    const target = selectUserById.get(targetId);
    if (!target) return res.status(404).json({ message: 'Пользователь не найден.' });
    const ban = selectActiveUserBan.get(targetId);
    return res.json({
      banned: Boolean(ban),
      reason: typeof ban?.reason === 'string' ? ban.reason : '',
      expires_at: ban?.expires_at || null
    });
  });

  app.put('/api/admin/users/:userId/ban', ensureAuthenticated, ensureDeveloper, (req, res) => {
    const targetId = Number(req.params.userId);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (!Number.isSafeInteger(targetId) || targetId < 1 || !reason || reason.length > 500) {
      return res.status(400).json({ message: 'Укажите корректный ID и причину блокировки (до 500 символов).' });
    }
    try {
      return res.json(banUser({ actorId: req.user.id, targetId, reason, expiresAt: req.body?.expiresAt ?? null }));
    } catch (error) {
      return res.status(error.statusCode || 500).json({
        message: error.statusCode ? error.message : 'Не удалось заблокировать пользователя.'
      });
    }
  });

  app.delete('/api/admin/users/:userId/ban', ensureAuthenticated, ensureDeveloper, (req, res) => {
    const targetId = Number(req.params.userId);
    if (!Number.isSafeInteger(targetId) || targetId < 1) {
      return res.status(400).json({ message: 'Некорректный ID пользователя.' });
    }
    try {
      return res.json(unbanUser({ actorId: req.user.id, targetId }));
    } catch (error) {
      return res.status(error.statusCode || 500).json({
        message: error.statusCode ? error.message : 'Не удалось снять блокировку.'
      });
    }
  });

  const SERVER_BADGES = new Set(['verified', 'partner']);

  app.get('/api/admin/server-badges', ensureAuthenticated, ensureDeveloper, (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const id = /^\d+$/.test(query) ? Number(query) : -1;
    const rows = db.prepare(`
      SELECT s.id, s.name, s.icon, COALESCE(s.badge, '') AS badge, u.username AS owner_username,
             (SELECT COUNT(*) FROM server_members m WHERE m.server_id = s.id) AS member_count
      FROM servers s JOIN users u ON u.id = s.owner_id
      WHERE s.id = ? OR s.name LIKE ? ESCAPE '\\'
      ORDER BY s.id DESC LIMIT 25
    `).all(id, `%${query.replace(/[%_\\]/g, '\\$&')}%`);
    return res.json({ servers: rows });
  });

  function changeServerBadge(req, res, badge) {
    const serverId = Number(req.params.serverId);
    if (!Number.isSafeInteger(serverId) || serverId < 1) return res.status(400).json({ message: 'Некорректный ID пространства.' });
    if (badge && !SERVER_BADGES.has(badge)) return res.status(400).json({ message: 'Неизвестный тип значка.' });
    const server = db.prepare('SELECT id, name, COALESCE(badge, \'\') AS badge FROM servers WHERE id = ?').get(serverId);
    if (!server) return res.status(404).json({ message: 'Пространство не найдено.' });
    db.transaction(() => {
      db.prepare('UPDATE servers SET badge = ? WHERE id = ?').run(badge, serverId);
      insertAdminAuditLog.run(req.user.id, badge ? 'server.badge.grant' : 'server.badge.revoke', null,
        `Пространство «${server.name}» (ID ${serverId}): ${badge || server.badge || '—'}`);
    })();
    return res.json({ id: serverId, badge });
  }

  app.put('/api/admin/servers/:serverId/badge', ensureAuthenticated, ensureDeveloper, (req, res) => {
    const badge = typeof req.body?.badge === 'string' ? req.body.badge : '';
    return changeServerBadge(req, res, badge);
  });

  app.delete('/api/admin/servers/:serverId/badge', ensureAuthenticated, ensureDeveloper, (req, res) => changeServerBadge(req, res, ''));

  app.get('/api/admin/developer-account', ensureAuthenticated, ensureDeveloper, (req, res) => {
    const account = selectUserById.get(req.user.id);
    return res.json({
      email: account.email,
      username: account.username,
      display_name: account.display_name
    });
  });

  app.post('/api/admin/developer-account/password', ensureAuthenticated, ensureDeveloper, (req, res) => {
    try {
      return res.json(rotateDeveloperPassword(req.user.id, req.body?.currentPassword));
    } catch (error) {
      return res.status(error.statusCode || 500).json({
        message: error.statusCode ? error.message : 'Не удалось создать новый пароль разработчика.'
      });
    }
  });

  app.put('/api/admin/developer-account/email', ensureAuthenticated, ensureDeveloper, (req, res) => {
    try {
      return res.json(changeDeveloperEmail(req.user.id, req.body?.currentPassword, req.body?.email));
    } catch (error) {
      return res.status(error.statusCode || 500).json({
        message: error.statusCode ? error.message : 'Не удалось изменить email разработчика.'
      });
    }
  });

  app.get('/api/admin/developer-premium', ensureAuthenticated, ensureDeveloper, (req, res) => {
    return res.json(getDeveloperPremiumState(req.user.id));
  });

  app.put('/api/admin/developer-premium', ensureAuthenticated, ensureDeveloper, (req, res) => {
    try {
      return res.json(setDeveloperPremiumEnabled(req.user.id, req.body?.active));
    } catch (error) {
      return res.status(error.statusCode || 500).json({
        message: error.statusCode ? error.message : 'Не удалось изменить бесплатную подписку разработчика.'
      });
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
