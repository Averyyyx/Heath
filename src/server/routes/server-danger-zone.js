'use strict';

const { recordServerAuditEvent } = require('./server-audit');

function register(context) {
  const {
    app, db, ensureAuthenticated, ensureServerOwnership, selectServerById,
    broadcastServerUpdate, io, getUserRoom, getChannelRoom, removeFileSafe, uploadsDir, path
  } = context;

  app.post('/api/servers/:serverId/transfer-ownership', ensureAuthenticated, (req, res) => {
    const serverId = Number(req.params.serverId);
    const newOwnerId = Number(req.body?.newOwnerId);
    if (!Number.isSafeInteger(serverId) || serverId <= 0 || !Number.isSafeInteger(newOwnerId) || newOwnerId <= 0) {
      return res.status(400).json({ message: 'Некорректные данные передачи владения.' });
    }
    try {
      const currentServer = ensureServerOwnership(serverId, req.user.id);
      if (Number(currentServer.owner_id) !== Number(req.user.id)) return res.status(403).json({ message: 'Только текущий владелец может передать владение.' });
      if (newOwnerId === Number(req.user.id)) return res.status(400).json({ message: 'Вы уже владелец этого пространства.' });
      const newOwner = db.prepare('SELECT user_id FROM server_members WHERE server_id = ? AND user_id = ?').get(serverId, newOwnerId);
      if (!newOwner) return res.status(404).json({ message: 'Новый владелец должен быть участником пространства.' });
      const server = selectServerById.get(serverId);
      db.transaction(() => {
        db.prepare('UPDATE servers SET owner_id = ? WHERE id = ?').run(newOwnerId, serverId);
        db.prepare("UPDATE server_members SET role = 'member' WHERE server_id = ? AND user_id = ?").run(serverId, req.user.id);
        db.prepare("UPDATE server_members SET role = 'owner' WHERE server_id = ? AND user_id = ?").run(serverId, newOwnerId);
        recordServerAuditEvent(db, {
          serverId, actorId: req.user.id, action: 'server.owner.transferred',
          targetType: 'user', targetId: newOwnerId,
          details: { previousOwnerId: req.user.id, newOwnerId }
        });
      })();
      broadcastServerUpdate(serverId);
      io.to(getUserRoom(req.user.id)).emit('server:ownership-transferred', { serverId, newOwnerId });
      io.to(getUserRoom(newOwnerId)).emit('server:ownership-transferred', { serverId, newOwnerId });
      return res.json({ transferred: true, server: { id: server.id, owner_id: newOwnerId } });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message || 'Не удалось передать владение.' });
    }
  });

  app.post('/api/servers/:serverId/delete', ensureAuthenticated, async (req, res) => {
    const serverId = Number(req.params.serverId);
    if (!Number.isSafeInteger(serverId) || serverId <= 0) return res.status(400).json({ message: 'Invalid space id.' });
    let server;
    try {
      server = ensureServerOwnership(serverId, req.user.id);
      if (Number(server.owner_id) !== Number(req.user.id)) return res.status(403).json({ message: 'Только владелец может удалить пространство.' });
      if (req.body?.confirmName !== server.name) return res.status(400).json({ message: 'Введите точное название пространства для подтверждения удаления.' });
      const memberIds = db.prepare('SELECT user_id FROM server_members WHERE server_id = ?').all(serverId).map((row) => row.user_id);
      const channelIds = db.prepare('SELECT id FROM channels WHERE server_id = ?').all(serverId).map((row) => row.id);
      const attachmentPaths = db.prepare('SELECT path FROM server_attachments WHERE server_id = ?').all(serverId)
        .map((row) => row.path).filter(Boolean).map((storedPath) => path.join(uploadsDir, path.basename(storedPath)));

      db.transaction(() => {
        recordServerAuditEvent(db, {
          serverId, actorId: req.user.id, action: 'server.deleted',
          targetType: 'server', targetId: serverId, details: { name: server.name }
        });
        db.prepare("DELETE FROM message_reactions WHERE scope = 'channel' AND message_id IN (SELECT id FROM server_messages WHERE server_id = ?)").run(serverId);
        db.prepare('DELETE FROM message_pins WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM channel_read_states WHERE channel_id IN (SELECT id FROM channels WHERE server_id = ?)').run(serverId);
        db.prepare('DELETE FROM channel_permission_overrides WHERE channel_id IN (SELECT id FROM channels WHERE server_id = ?)').run(serverId);
        db.prepare('DELETE FROM voice_sessions WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM server_attachments WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM server_messages WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM server_invites WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM server_bans WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM server_member_roles WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM server_roles WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM channels WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM server_members WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM server_settings WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM servers WHERE id = ?').run(serverId);
      })();

      for (const channelId of channelIds) {
        for (const userId of memberIds) {
          io.in(getUserRoom(userId)).socketsLeave(getChannelRoom(channelId));
        }
      }
      for (const userId of memberIds) io.to(getUserRoom(userId)).emit('server:leave', { serverId, deleted: true });
      const cleanupResults = await Promise.all(attachmentPaths.map(async (filePath) => {
        try { await removeFileSafe(filePath); return true; } catch { return false; }
      }));
      if (cleanupResults.some((removed) => !removed)) console.warn('Some uploaded files could not be removed after server deletion.');
      return res.json({ deleted: true, serverId });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message || 'Не удалось удалить пространство.' });
    }
  });
}

module.exports = { register };
