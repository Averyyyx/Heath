'use strict';

function createServerAdminQueries(db) {
  return {
    setDeveloperByEmail: db.prepare('UPDATE users SET is_developer = CASE WHEN LOWER(email) = LOWER(?) THEN 1 ELSE 0 END'),
    selectAdminOverview: db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM users) AS total_users,
        (SELECT COUNT(*) FROM servers) AS total_servers,
        (SELECT COUNT(*) FROM conversations) AS total_conversations,
        (SELECT COUNT(*) FROM voice_sessions) AS active_voice_sessions,
        (SELECT COUNT(*) FROM premium_subscriptions WHERE status = 'active' AND (renews_at IS NULL OR renews_at > CURRENT_TIMESTAMP)) AS active_subscriptions
    `),
    listAdminUsers: db.prepare(`
      SELECT id, username, display_name, email, is_developer, created_at
      FROM users
      WHERE (? = '' OR LOWER(username) LIKE LOWER(?) OR LOWER(display_name) LIKE LOWER(?) OR LOWER(email) LIKE LOWER(?))
      ORDER BY id DESC
      LIMIT ? OFFSET ?
    `),
    countAdminUsers: db.prepare(`
      SELECT COUNT(*) AS count
      FROM users
      WHERE (? = '' OR LOWER(username) LIKE LOWER(?) OR LOWER(display_name) LIKE LOWER(?) OR LOWER(email) LIKE LOWER(?))
    `)
  };
}

module.exports = { createServerAdminQueries };
