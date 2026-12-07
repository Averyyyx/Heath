'use strict';

function ensureUserColumns(db) {
  const ensureColumn = (name, definition) => {
    const columns = db.prepare('PRAGMA table_info(users)').all();
    if (!columns.some((column) => column.name === name)) {
      db.prepare(`ALTER TABLE users ADD COLUMN ${definition}`).run();
    }
  };

  ensureColumn('display_name', "display_name TEXT DEFAULT ''");
  ensureColumn('discriminator', "discriminator TEXT DEFAULT '0001'");
  ensureColumn('profile_complete', 'profile_complete INTEGER DEFAULT 0');
  ensureColumn('bio', "bio TEXT DEFAULT ''");
  ensureColumn('avatar_color', "avatar_color TEXT DEFAULT '#D97757'");
  const hadAvatarPresetColumn = db.prepare('PRAGMA table_info(users)').all()
    .some((column) => column.name === 'avatar_preset');
  ensureColumn('avatar_preset', 'avatar_preset INTEGER');
  if (!hadAvatarPresetColumn) {
    db.prepare('UPDATE users SET avatar_preset = ((id * 7 + 3) % 12)').run();
  }
  db.prepare(`
    CREATE TRIGGER IF NOT EXISTS users_assign_avatar_preset
    AFTER INSERT ON users
    WHEN NEW.avatar_preset IS NULL
    BEGIN
      UPDATE users SET avatar_preset = ((NEW.id * 7 + 3) % 12) WHERE id = NEW.id;
    END
  `).run();
  ensureColumn('username_changed_at', 'username_changed_at DATETIME');
  ensureColumn('display_name_changed_at', 'display_name_changed_at DATETIME');
  ensureColumn('status', "status TEXT DEFAULT 'online'");
  ensureColumn('custom_status', "custom_status TEXT DEFAULT ''");
  db.prepare("UPDATE users SET avatar_color = '#D97757' WHERE avatar_color IS NULL OR avatar_color = ''").run();
  ensureColumn('email_verified', 'email_verified INTEGER DEFAULT 0');
  ensureColumn('twofa_secret', 'twofa_secret TEXT');
  ensureColumn('twofa_enabled', 'twofa_enabled INTEGER DEFAULT 0');
  ensureColumn('is_developer', 'is_developer INTEGER DEFAULT 0');
  ensureColumn('developer_premium_enabled', 'developer_premium_enabled INTEGER DEFAULT 1');
  ensureColumn('auth_version', 'auth_version INTEGER NOT NULL DEFAULT 0');
  ensureColumn('badges', "badges TEXT NOT NULL DEFAULT '[]'");
}

function ensureChannelColumns(db) {
  const ensureColumn = (name, definition) => {
    const columns = db.prepare('PRAGMA table_info(channels)').all();
    if (!columns.some((column) => column.name === name)) {
      db.prepare(`ALTER TABLE channels ADD COLUMN ${definition}`).run();
    }
  };

  ensureColumn('slow_mode_seconds', 'slow_mode_seconds INTEGER DEFAULT 0');
  ensureColumn('is_nsfw', 'is_nsfw INTEGER DEFAULT 0');
  ensureColumn('bitrate', 'bitrate INTEGER DEFAULT 64000');
  ensureColumn('user_limit', 'user_limit INTEGER DEFAULT 8');
  db.prepare('UPDATE channels SET user_limit = 8 WHERE user_limit IS NULL OR user_limit = 0').run();
  ensureColumn('soundscape', "soundscape TEXT DEFAULT ''");
  ensureColumn('category_id', 'category_id INTEGER REFERENCES channels(id)');
  db.prepare('CREATE INDEX IF NOT EXISTS idx_channels_category ON channels(server_id, category_id, position, id)').run();
}

function ensureServerColumns(db) {
  const columns = db.prepare('PRAGMA table_info(servers)').all();
  if (!columns.some((column) => column.name === 'badge')) {
    db.prepare("ALTER TABLE servers ADD COLUMN badge TEXT DEFAULT ''").run();
  }
}

module.exports = { ensureUserColumns, ensureChannelColumns, ensureServerColumns };
