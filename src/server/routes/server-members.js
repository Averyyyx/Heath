'use strict';

const { recordServerAuditEvent } = require('./server-audit');

function register(context) {
  const {
    PERMISSIONS, app, broadcastServerUpdate, db, ensureAuthenticated, ensurePermission,
    getChannelRoom, getUserRoom, hasPermission, io, listChannelsForServer,
    selectDefaultRole, selectMemberRoles, selectServerById, selectServerMember
  } = context;

  app.post('/api/servers/:serverId/members/:memberId/kick', ensureAuthenticated, (req, res) => {
    const serverId = Number(req.params.serverId);
    const memberId = Number(req.params.memberId);
    if (!Number.isSafeInteger(serverId) || serverId <= 0 || !Number.isSafeInteger(memberId) || memberId <= 0) {
      return res.status(400).json({ message: 'Некорректный идентификатор участника.' });
    }
    const server = selectServerById.get(serverId);
    if (!server) return res.status(404).json({ message: 'Пространство не найдено.' });
    if (memberId === Number(req.user.id) || memberId === Number(server.owner_id)) {
      return res.status(400).json({ message: 'Нельзя исключить себя или владельца пространства.' });
    }
    if (!selectServerMember.get(serverId, memberId)) {
      return res.status(404).json({ message: 'Участник уже не состоит в пространстве.' });
    }

    try {
      const permissions = ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_SERVER);
      const administrator = Number(server.owner_id) === Number(req.user.id)
        || hasPermission(permissions, PERMISSIONS.ADMIN);
      if (!administrator) {
        const actorRoles = selectMemberRoles.all(serverId, req.user.id);
        const defaultRole = actorRoles.length ? null : selectDefaultRole.get(serverId);
        const targetRoles = selectMemberRoles.all(serverId, memberId);
        const targetDefault = targetRoles.length ? null : selectDefaultRole.get(serverId);
        const actorCeiling = Math.max(-Infinity, ...actorRoles.map((role) => Number(role.position)), Number(defaultRole?.position ?? -Infinity));
        const targetCeiling = Math.max(-Infinity, ...targetRoles.map((role) => Number(role.position)), Number(targetDefault?.position ?? -Infinity));
        if (targetCeiling >= actorCeiling) {
          return res.status(403).json({ message: 'Можно исключать только участников с более низкой ролью.' });
        }
      }

      db.transaction(() => {
        db.prepare('DELETE FROM voice_sessions WHERE server_id = ? AND user_id = ?').run(serverId, memberId);
        db.prepare('DELETE FROM server_member_roles WHERE server_id = ? AND user_id = ?').run(serverId, memberId);
        db.prepare('DELETE FROM server_members WHERE server_id = ? AND user_id = ?').run(serverId, memberId);
      })();
      recordServerAuditEvent(db, { serverId, actorId: req.user.id, action: 'server.member.kicked', targetType: 'user', targetId: memberId });

      const userRoom = getUserRoom(memberId);
      listChannelsForServer.all(serverId).forEach((channel) => {
        io.in?.(userRoom)?.socketsLeave?.(getChannelRoom(channel.id));
      });
      io.to(userRoom).emit('server:kick', { serverId });
      broadcastServerUpdate(serverId);
      return res.json({ kicked: true, serverId, memberId });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message || 'Не удалось исключить участника.' });
    }
  });
}

module.exports = { register };
