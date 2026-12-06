'use strict';

function createServerAdminQueries(db) {
  return {
    selectDeveloperPremiumPreference: db.prepare('SELECT developer_premium_enabled FROM users WHERE id = ?'),
    updateDeveloperPremiumPreference: db.prepare('UPDATE users SET developer_premium_enabled = ? WHERE id = ?'),
    selectDeveloperPremiumSubscription: db.prepare(`
      SELECT id FROM premium_subscriptions
      WHERE user_id = ? AND status = 'active' AND metadata LIKE '%"dev":true%'
      LIMIT 1
    `),
    insertDeveloperPremiumSubscription: db.prepare(`
      INSERT INTO premium_subscriptions (user_id, plan_id, status, started_at, renews_at, metadata)
      VALUES (?, ?, 'active', CURRENT_TIMESTAMP, NULL, ?)
    `),
    cancelDeveloperPremiumSubscriptions: db.prepare(`
      UPDATE premium_subscriptions SET status = 'cancelled', renews_at = CURRENT_TIMESTAMP
      WHERE user_id = ? AND status = 'active' AND metadata LIKE '%"dev":true%'
    `),
    incrementUserAuthVersion: db.prepare('UPDATE users SET auth_version = COALESCE(auth_version, 0) + 1 WHERE id = ?'),
    updateUserBadges: db.prepare('UPDATE users SET badges = ? WHERE id = ?'),
    selectActiveUserBan: db.prepare(`
      SELECT user_id, reason, banned_by, created_at, expires_at
      FROM user_bans
      WHERE user_id = ? AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
      LIMIT 1
    `),
    upsertUserBan: db.prepare(`
      INSERT INTO user_bans (user_id, reason, banned_by, expires_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET reason = excluded.reason,
        banned_by = excluded.banned_by, created_at = CURRENT_TIMESTAMP, expires_at = excluded.expires_at
    `),
    deleteUserBan: db.prepare('DELETE FROM user_bans WHERE user_id = ?'),
    insertAdminAuditLog: db.prepare(`
      INSERT INTO admin_audit_log (actor_id, action, target_user_id, reason)
      VALUES (?, ?, ?, ?)
    `),
    listAdminAuditLog: db.prepare(`
      SELECT l.id, l.action, l.target_user_id, l.reason, l.created_at,
             actor.username AS actor_username, target.username AS target_username
      FROM admin_audit_log l
      JOIN users actor ON actor.id = l.actor_id
      LEFT JOIN users target ON target.id = l.target_user_id
      ORDER BY l.id DESC LIMIT ? OFFSET ?
    `),
    selectAdminOverview: db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM users) AS total_users,
        (SELECT COUNT(*) FROM servers) AS total_servers,
        (SELECT COUNT(*) FROM conversations) AS total_conversations,
        (SELECT COUNT(*) FROM voice_sessions) AS active_voice_sessions,
        (SELECT COUNT(*) FROM premium_subscriptions WHERE status = 'active' AND (renews_at IS NULL OR renews_at > CURRENT_TIMESTAMP)) AS active_subscriptions
    `),
    listAdminUsers: db.prepare(`
      SELECT u.id, u.username, u.display_name, u.email, u.is_developer, u.badges, u.created_at,
        CASE WHEN b.user_id IS NOT NULL AND (b.expires_at IS NULL OR b.expires_at > CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS is_banned,
        CASE WHEN b.expires_at IS NULL OR b.expires_at > CURRENT_TIMESTAMP THEN b.reason ELSE '' END AS ban_reason,
        CASE WHEN b.expires_at IS NULL OR b.expires_at > CURRENT_TIMESTAMP THEN b.expires_at ELSE NULL END AS ban_expires_at
      FROM users u
      LEFT JOIN user_bans b ON b.user_id = u.id
      WHERE (? = '' OR LOWER(u.username) LIKE LOWER(?) OR LOWER(u.display_name) LIKE LOWER(?) OR LOWER(u.email) LIKE LOWER(?))
      ORDER BY u.id DESC
      LIMIT ? OFFSET ?
    `),
    countAdminUsers: db.prepare(`
      SELECT COUNT(*) AS count
      FROM users
      WHERE (? = '' OR LOWER(username) LIKE LOWER(?) OR LOWER(display_name) LIKE LOWER(?) OR LOWER(email) LIKE LOWER(?))
    `),
    listAdminServers: db.prepare(`
      SELECT s.id, s.name, s.description, s.created_at, s.owner_id,
        owner.username AS owner_username, owner.display_name AS owner_display_name,
        (SELECT COUNT(*) FROM server_members sm WHERE sm.server_id = s.id) AS member_count
      FROM servers s
      LEFT JOIN users owner ON owner.id = s.owner_id
      WHERE (? = '' OR LOWER(s.name) LIKE LOWER(?) OR LOWER(owner.username) LIKE LOWER(?) OR LOWER(owner.display_name) LIKE LOWER(?))
      ORDER BY s.id DESC
      LIMIT ? OFFSET ?
    `),
    countAdminServers: db.prepare(`
      SELECT COUNT(*) AS count
      FROM servers s
      LEFT JOIN users owner ON owner.id = s.owner_id
      WHERE (? = '' OR LOWER(s.name) LIKE LOWER(?) OR LOWER(owner.username) LIKE LOWER(?) OR LOWER(owner.display_name) LIKE LOWER(?))
    `)
  };
}

module.exports = { createServerAdminQueries };
