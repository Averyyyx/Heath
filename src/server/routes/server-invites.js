'use strict';

const { recordServerAuditEvent } = require('./server-audit');
const { createHash } = require('node:crypto');

function register(context) {
  const {
    PERMISSIONS, app, broadcastServerUpdate, db, ensureAuthenticated, ensurePermission,
    friendActionLimiter, getChannelRoom, getUserRoom, io, listChannelsForServer,
    randomBytes, selectDefaultRole, selectMemberRoles, selectServerById, selectServerMember,
    serializeServerEntity
  } = context;

  const hashToken = (token) => createHash('sha256').update(token).digest('hex');
  const validId = (value) => Number.isSafeInteger(value) && value > 0;

  app.post('/api/servers/:serverId/invites', ensureAuthenticated, friendActionLimiter, (req, res) => {
    const serverId = Number(req.params.serverId);
    if (!validId(serverId)) return res.status(400).json({ message: 'Некорректный идентификатор пространства.' });
    try {
      ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_SERVER);
      if (!selectServerById.get(serverId)) return res.status(404).json({ message: 'Пространство не найдено.' });
      const expiresInHours = req.body?.expiresInHours === undefined ? 168 : req.body.expiresInHours;
      const maxUses = req.body?.maxUses === undefined ? 0 : req.body.maxUses;
      if (!Number.isInteger(expiresInHours) || expiresInHours < 1 || expiresInHours > 720) {
        return res.status(400).json({ message: 'Срок действия должен быть от 1 до 720 часов.' });
      }
      if (!Number.isInteger(maxUses) || maxUses < 0 || maxUses > 1000) {
        return res.status(400).json({ message: 'Лимит использований должен быть от 0 до 1000.' });
      }
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000).toISOString();
      db.prepare('INSERT INTO server_invites (server_id, token_hash, created_by, expires_at, max_uses) VALUES (?, ?, ?, ?, ?)')
        .run(serverId, hashToken(token), req.user.id, expiresAt, maxUses);
      recordServerAuditEvent(db, { serverId, actorId: req.user.id, action: 'server.invite.created', targetType: 'invite', details: { expiresInHours, maxUses } });
      return res.status(201).json({ invite: { token, expiresAt, maxUses } });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message || 'Не удалось создать приглашение.' });
    }
  });

  app.get('/api/servers/:serverId/invites', ensureAuthenticated, (req, res) => {
    const serverId = Number(req.params.serverId);
    if (!validId(serverId)) return res.status(400).json({ message: 'Некорректный идентификатор пространства.' });
    try {
      ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_SERVER);
      const invites = db.prepare(`
        SELECT id, created_by, created_at, expires_at, max_uses, uses
        FROM server_invites WHERE server_id = ? AND revoked_at IS NULL
          AND julianday(expires_at) > julianday('now')
          AND (max_uses = 0 OR uses < max_uses)
        ORDER BY id DESC LIMIT 100
      `).all(serverId);
      return res.json({ invites });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message || 'Не удалось загрузить приглашения.' });
    }
  });

  app.delete('/api/servers/:serverId/invites/:inviteId', ensureAuthenticated, (req, res) => {
    const serverId = Number(req.params.serverId), inviteId = Number(req.params.inviteId);
    if (!validId(serverId) || !validId(inviteId)) return res.status(400).json({ message: 'Некорректный идентификатор.' });
    try {
      ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_SERVER);
      const result = db.prepare("UPDATE server_invites SET revoked_at = CURRENT_TIMESTAMP WHERE id = ? AND server_id = ? AND revoked_at IS NULL")
        .run(inviteId, serverId);
      if (!result.changes) return res.status(404).json({ message: 'Приглашение не найдено или уже отозвано.' });
      recordServerAuditEvent(db, { serverId, actorId: req.user.id, action: 'server.invite.revoked', targetType: 'invite', targetId: inviteId });
      return res.json({ revoked: true });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message || 'Не удалось отозвать приглашение.' });
    }
  });

  app.post('/api/invites/:token/join', ensureAuthenticated, friendActionLimiter, (req, res) => {
    const token = req.params.token;
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
      return res.status(400).json({ message: 'Некорректная ссылка-приглашение.' });
    }
    const invite = db.prepare(`
      SELECT i.*, s.owner_id FROM server_invites i
      JOIN servers s ON s.id = i.server_id
      WHERE i.token_hash = ? AND i.revoked_at IS NULL
        AND julianday(i.expires_at) > julianday('now')
        AND (i.max_uses = 0 OR i.uses < i.max_uses)
    `).get(hashToken(token));
    if (!invite) return res.status(404).json({ message: 'Приглашение недействительно, истекло или исчерпало лимит.' });
    try {
      const joinTransaction = db.transaction(() => {
        // Re-check all mutable access conditions inside the same transaction as the join.
        if (db.prepare('SELECT 1 FROM server_bans WHERE server_id = ? AND user_id = ?').get(invite.server_id, req.user.id)) {
          return 'banned';
        }
        if (selectServerMember.get(invite.server_id, req.user.id)) {
          return 'member';
        }

        // Conditional increment is the single-use/limited-use reservation. If the invite
        // expired, was revoked, or reached its cap, no membership row is created.
        const reservation = db.prepare(`
          UPDATE server_invites SET uses = uses + 1
          WHERE id = ? AND revoked_at IS NULL
            AND julianday(expires_at) > julianday('now')
            AND (max_uses = 0 OR uses < max_uses)
        `).run(invite.id);
        if (!reservation.changes) return 'invalid';

        db.prepare('INSERT INTO server_members (server_id, user_id, role, nickname) VALUES (?, ?, ?, ?)')
          .run(invite.server_id, req.user.id, 'member', '');
        return 'joined';
      });
      // Acquire the SQLite write lock before reading ban/member state to avoid a
      // read-to-write race between simultaneous redemptions.
      const outcome = joinTransaction.immediate();
      if (outcome === 'banned') return res.status(403).json({ message: 'Вам запрещено вступать в это пространство.' });
      if (outcome === 'member') return res.status(409).json({ message: 'Вы уже состоите в этом пространстве.' });
      if (outcome !== 'joined') return res.status(404).json({ message: 'Приглашение уже использовано или отозвано.' });
      recordServerAuditEvent(db, { serverId: invite.server_id, actorId: req.user.id, action: 'server.member.joined', targetType: 'user', targetId: req.user.id, details: { inviteId: invite.id } });
      broadcastServerUpdate(invite.server_id);
      const server = selectServerById.get(invite.server_id);
      return res.status(201).json({ joined: true, server: serializeServerEntity(server, req.user.id) });
    } catch (error) {
      if (String(error.code || '').startsWith('SQLITE_CONSTRAINT')) {
        return res.status(409).json({ message: 'Вы уже состоите в этом пространстве.' });
      }
      return res.status(500).json({ message: 'Не удалось вступить в пространство.' });
    }
  });

  app.post('/api/servers/:serverId/members/:memberId/ban', ensureAuthenticated, (req, res) => {
    const serverId = Number(req.params.serverId), memberId = Number(req.params.memberId);
    if (!validId(serverId) || !validId(memberId)) return res.status(400).json({ message: 'Некорректный идентификатор участника.' });
    const server = selectServerById.get(serverId);
    if (!server) return res.status(404).json({ message: 'Пространство не найдено.' });
    if (memberId === Number(req.user.id) || memberId === Number(server.owner_id)) return res.status(400).json({ message: 'Нельзя заблокировать себя или владельца пространства.' });
    if (!selectServerMember.get(serverId, memberId)) return res.status(404).json({ message: 'Участник не найден.' });
    try {
      const permissions = ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_SERVER);
      const admin = Number(server.owner_id) === Number(req.user.id) || (permissions & PERMISSIONS.ADMIN) === PERMISSIONS.ADMIN;
      if (!admin) {
        const actor = selectMemberRoles.all(serverId, req.user.id);
        const target = selectMemberRoles.all(serverId, memberId);
        const actorDefault = actor.length ? null : selectDefaultRole.get(serverId);
        const targetDefault = target.length ? null : selectDefaultRole.get(serverId);
        const actorTop = Math.max(-Infinity, ...actor.map((role) => Number(role.position)), Number(actorDefault?.position ?? -Infinity));
        const targetTop = Math.max(-Infinity, ...target.map((role) => Number(role.position)), Number(targetDefault?.position ?? -Infinity));
        if (targetTop >= actorTop) return res.status(403).json({ message: 'Можно блокировать только участников с более низкой ролью.' });
      }
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : '';
      db.transaction(() => {
        db.prepare('INSERT INTO server_bans (server_id, user_id, banned_by, reason) VALUES (?, ?, ?, ?) ON CONFLICT(server_id, user_id) DO UPDATE SET banned_by = excluded.banned_by, reason = excluded.reason, created_at = CURRENT_TIMESTAMP')
          .run(serverId, memberId, req.user.id, reason);
        db.prepare('DELETE FROM voice_sessions WHERE server_id = ? AND user_id = ?').run(serverId, memberId);
        db.prepare('DELETE FROM server_member_roles WHERE server_id = ? AND user_id = ?').run(serverId, memberId);
        db.prepare('DELETE FROM server_members WHERE server_id = ? AND user_id = ?').run(serverId, memberId);
      })();
      recordServerAuditEvent(db, { serverId, actorId: req.user.id, action: 'server.member.banned', targetType: 'user', targetId: memberId, details: { reason } });
      const userRoom = getUserRoom(memberId);
      listChannelsForServer.all(serverId).forEach((channel) => io.in?.(userRoom)?.socketsLeave?.(getChannelRoom(channel.id)));
      io.to(userRoom).emit('server:kick', { serverId, banned: true });
      broadcastServerUpdate(serverId);
      return res.json({ banned: true, serverId, memberId });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message || 'Не удалось заблокировать участника.' });
    }
  });

  app.get('/api/servers/:serverId/bans', ensureAuthenticated, (req, res) => {
    const serverId = Number(req.params.serverId);
    if (!validId(serverId)) return res.status(400).json({ message: 'Некорректный идентификатор пространства.' });
    try {
      ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_SERVER);
      const bans = db.prepare(`
        SELECT b.user_id, b.banned_by, b.reason, b.created_at,
               u.username, u.display_name, u.avatar_url
        FROM server_bans b JOIN users u ON u.id = b.user_id
        WHERE b.server_id = ? ORDER BY datetime(b.created_at) DESC
      `).all(serverId);
      return res.json({ bans });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message || 'Не удалось загрузить список блокировок.' });
    }
  });

  app.delete('/api/servers/:serverId/bans/:memberId', ensureAuthenticated, (req, res) => {
    const serverId = Number(req.params.serverId), memberId = Number(req.params.memberId);
    if (!validId(serverId) || !validId(memberId)) return res.status(400).json({ message: 'Некорректный идентификатор.' });
    try {
      ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_SERVER);
      const result = db.prepare('DELETE FROM server_bans WHERE server_id = ? AND user_id = ?').run(serverId, memberId);
      if (!result.changes) return res.status(404).json({ message: 'Блокировка не найдена.' });
      recordServerAuditEvent(db, { serverId, actorId: req.user.id, action: 'server.member.unbanned', targetType: 'user', targetId: memberId });
      return res.json({ unbanned: true, serverId, memberId });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message || 'Не удалось снять блокировку.' });
    }
  });
}

module.exports = { register };
