'use strict';

function recordServerAuditEvent(db, { serverId, actorId, action, targetType = '', targetId = null, details = {} }) {
  db.prepare(`
    INSERT INTO server_audit_log (server_id, actor_id, action, target_type, target_id, details)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(serverId, actorId, action, targetType, targetId, JSON.stringify(details || {}));
}

function register(context) {
  const { app, db, ensureAuthenticated, ensurePermission, PERMISSIONS } = context;
  app.get('/api/servers/:serverId/audit-log', ensureAuthenticated, (req, res) => {
    const serverId = Number(req.params.serverId);
    if (!Number.isSafeInteger(serverId) || serverId <= 0) return res.status(400).json({ message: 'Invalid space id.' });
    try {
      ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_SERVER);
      const requested = Number(req.query.limit || 50);
      const limit = Number.isSafeInteger(requested) ? Math.max(1, Math.min(100, requested)) : 50;
      const entries = db.prepare(`
        SELECT a.id, a.action, a.target_type, a.target_id, a.details, a.created_at,
          a.actor_id, u.username AS actor_username, u.display_name AS actor_display_name
        FROM server_audit_log a
        LEFT JOIN users u ON u.id = a.actor_id
        WHERE a.server_id = ?
        ORDER BY a.id DESC
        LIMIT ?
      `).all(serverId, limit).map((entry) => {
        let details = {};
        try { details = JSON.parse(entry.details || '{}'); } catch { details = {}; }
        return { ...entry, details };
      });
      return res.json({ entries });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message || 'Не удалось загрузить журнал аудита.' });
    }
  });
}

module.exports = { register, recordServerAuditEvent };
