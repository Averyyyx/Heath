'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Database = require('better-sqlite3');
const { createDatabase } = require('./schema');
const { ensureUserColumns, ensureChannelColumns } = require('./schema-migrations');

test('database schema creates core tables and required user columns', () => {
  const db = createDatabase({ Database, path, dataDir: process.cwd(), env: { DB_PATH: ':memory:' } });
  try {
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name));
    for (const table of ['http_sessions', 'users', 'conversations', 'messages', 'servers', 'channels', 'voice_sessions', 'server_audit_log']) {
      assert.equal(tables.has(table), true, table + ' should exist');
    }
    const roleColumns = new Set(db.prepare('PRAGMA table_info(server_roles)').all().map((column) => column.name));
    for (const column of ['gradient_color', 'animation', 'font_family']) assert.equal(roleColumns.has(column), true, column);
    const indexes = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map((row) => row.name));
    assert.equal(indexes.has('idx_messages_conversation_id_id'), true);
    assert.equal(indexes.has('idx_server_messages_channel_id_id'), true);
    const columns = new Set(db.prepare('PRAGMA table_info(users)').all().map((column) => column.name));
    for (const column of ['display_name', 'discriminator', 'profile_complete', 'avatar_preset', 'status', 'custom_status', 'auth_version', 'badges']) {
      assert.equal(columns.has(column), true, column + ' should exist');
    }
  } finally {
    db.close();
  }
});


test('workspace invite and ban tables are created independently of global account bans', () => {
  const db = createDatabase({ Database, path, dataDir: process.cwd(), env: { DB_PATH: ':memory:' } });
  try {
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name));
    assert.equal(tables.has('server_invites'), true);
    assert.equal(tables.has('server_bans'), true);
    assert.equal(tables.has('user_bans'), true);
    const inviteColumns = new Set(db.prepare('PRAGMA table_info(server_invites)').all().map((column) => column.name));
    for (const column of ['token_hash', 'expires_at', 'max_uses', 'uses', 'revoked_at']) {
      assert.equal(inviteColumns.has(column), true, column);
    }
    const banColumns = new Set(db.prepare('PRAGMA table_info(server_bans)').all().map((column) => column.name));
    for (const column of ['server_id', 'user_id', 'banned_by', 'reason']) {
      assert.equal(banColumns.has(column), true, column);
    }
  } finally {
    db.close();
  }
});


test('role style migration adds columns to an existing role table and is idempotent', () => {
  const db = new Database(':memory:');
  try {
    db.exec('CREATE TABLE servers (id INTEGER PRIMARY KEY); CREATE TABLE channels (id INTEGER PRIMARY KEY);');
    db.exec("CREATE TABLE server_roles (id INTEGER PRIMARY KEY, server_id INTEGER NOT NULL, name TEXT NOT NULL, color TEXT, position INTEGER, permissions INTEGER, is_default INTEGER)");
    const { ensurePermissionTables } = require('./schema-permissions');
    ensurePermissionTables(db);
    ensurePermissionTables(db);
    const columns = new Set(db.prepare('PRAGMA table_info(server_roles)').all().map((column) => column.name));
    for (const column of ['gradient_color', 'animation', 'font_family']) assert.equal(columns.has(column), true, column);
    const defaults = db.prepare('SELECT gradient_color, animation, font_family FROM server_roles').all();
    assert.deepEqual(defaults, []);
  } finally {
    db.close();
  }
});

test('additive user and channel migrations are safe to apply repeatedly', () => {
  const db = createDatabase({ Database, path, dataDir: process.cwd(), env: { DB_PATH: ':memory:' } });
  try {
    assert.doesNotThrow(() => {
      ensureUserColumns(db);
      ensureChannelColumns(db);
    });
  } finally {
    db.close();
  }
});
