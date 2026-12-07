'use strict';

// Role and channel permission tables, kept apart so schema.js stays within the size limit.
function ensurePermissionTables(db) {
  db.prepare(`
    CREATE TABLE IF NOT EXISTS server_roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      server_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      color TEXT DEFAULT '#ffffff',
      position INTEGER DEFAULT 0,
      permissions INTEGER NOT NULL DEFAULT 0,
      is_default INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(server_id) REFERENCES servers(id)
    )
  `).run();

  const roleColumns = new Set(db.prepare('PRAGMA table_info(server_roles)').all().map((column) => column.name));
  for (const [name, definition] of [
    ['gradient_color', "gradient_color TEXT NOT NULL DEFAULT ''"],
    ['animation', "animation TEXT NOT NULL DEFAULT 'none'"],
    ['font_family', "font_family TEXT NOT NULL DEFAULT 'default'"]
  ]) {
    if (!roleColumns.has(name)) db.prepare('ALTER TABLE server_roles ADD COLUMN ' + definition).run();
  }

  db.prepare(`
    CREATE TABLE IF NOT EXISTS server_member_roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      server_id INTEGER NOT NULL,
      role_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      UNIQUE(server_id, role_id, user_id),
      FOREIGN KEY(server_id) REFERENCES servers(id),
      FOREIGN KEY(role_id) REFERENCES server_roles(id),
      FOREIGN KEY(user_id) REFERENCES users(id)
    )
  `).run();
  
  db.prepare(`
    CREATE TABLE IF NOT EXISTS server_audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      server_id INTEGER NOT NULL,
      actor_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL DEFAULT '',
      target_id INTEGER,
      details TEXT NOT NULL DEFAULT '{}',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
  db.prepare('CREATE INDEX IF NOT EXISTS idx_server_audit_log_server_id_id ON server_audit_log(server_id, id DESC)').run();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS channel_permission_overrides (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id INTEGER NOT NULL,
      target_type TEXT NOT NULL CHECK(target_type IN ('role', 'member')),
      target_id INTEGER NOT NULL,
      allow INTEGER NOT NULL DEFAULT 0,
      deny INTEGER NOT NULL DEFAULT 0,
      UNIQUE(channel_id, target_type, target_id),
      FOREIGN KEY(channel_id) REFERENCES channels(id)
    )
  `).run();
}

module.exports = { ensurePermissionTables };
