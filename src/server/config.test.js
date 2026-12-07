'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createServerConfig } = require('./config');

test('server config preserves desktop session defaults and data paths', () => {
  const env = { ELECTRON_DESKTOP: '1' };
  const config = createServerConfig(env, path.join(__dirname, 'fixture'));
  assert.equal(env.SESSION_SECRET, 'hearth-desktop-session-secret-change-in-production');
  assert.equal(env.JWT_SECRET, 'hearth-desktop-jwt-secret-change-in-production');
  assert.equal(env.CLIENT_ORIGIN, 'http://localhost:4000');
  assert.equal(env.NODE_ENV, 'production');
  assert.equal(config.isDesktop, true);
  assert.equal(config.useMemorySession, true);
  assert.equal(config.useSQLiteSession, true);
  assert.equal(config.isProduction, true);
  assert.equal(config.PORT, 4000);
  assert.equal(config.dataDir, path.resolve(__dirname, 'fixture', '..', '..', 'data'));
  assert.equal(config.publicDir, path.resolve(__dirname, 'fixture', '..', '..', 'public'));
});

test('server config respects explicit environment values', () => {
  const env = {
    PORT: '4555',
    DATA_DIR: '/tmp/hearth-data',
    USE_MEMORY_SESSION: 'true',
    NODE_ENV: 'development',
    PASSWORD_MIN_SCORE: '4',
    REQUIRE_HTTPS: 'true',
    ALLOWED_EXTENSIONS: '.png, .webp'
  };
  const config = createServerConfig(env, __dirname);
  assert.equal(config.PORT, '4555');
  assert.equal(config.dataDir, '/tmp/hearth-data');
  assert.equal(config.useMemorySession, true);
  assert.equal(config.useSQLiteSession, true);
  assert.equal(config.isProduction, false);
  assert.equal(config.PASSWORD_MIN_SCORE, 4);
  assert.equal(config.REQUIRE_HTTPS, true);
  assert.deepEqual([...config.ALLOWED_EXTENSIONS], ['.png', '.webp']);
});

test('server config refuses built-in secrets in production outside the desktop app', () => {
  assert.throws(() => createServerConfig({ NODE_ENV: 'production' }, __dirname), /SESSION_SECRET is required/);
  assert.throws(
    () => createServerConfig({ NODE_ENV: 'production', SESSION_SECRET: 'a'.repeat(40) }, __dirname),
    /JWT_SECRET is required/
  );
});

test('server config accepts explicit production secrets', () => {
  const env = { NODE_ENV: 'production', SESSION_SECRET: 'a'.repeat(40), JWT_SECRET: 'b'.repeat(40), REDIS_URL: 'redis://redis.internal:6379', CLIENT_ORIGIN: 'https://hearth.example.com', DATA_DIR: '/var/lib/hearth', DB_PATH: '/var/lib/hearth/hearth.db', REQUIRE_HTTPS: 'true' };
  createServerConfig(env, __dirname);
  assert.equal(env.SESSION_SECRET, 'a'.repeat(40));
});

test('server config allows built-in secrets outside production', () => {
  const env = { NODE_ENV: 'development' };
  createServerConfig(env, __dirname);
  assert.ok(env.SESSION_SECRET && env.JWT_SECRET);
});


test('server config normalizes the protected developer account email', () => {
  const config = createServerConfig({ NODE_ENV: 'development', HEARTH_DEVELOPER_EMAIL: '  Dev@Example.com  ' }, __dirname);
  assert.equal(config.HEARTH_DEVELOPER_EMAIL, 'dev@example.com');
  assert.equal(Object.prototype.hasOwnProperty.call(config, 'PREMIUM_BALANCE_TOKEN'), false);
});


test('hosted production refuses process-local sessions and invalid shared infrastructure settings', () => {
  const base = {
    NODE_ENV: 'production',
    SESSION_SECRET: 's'.repeat(48),
    JWT_SECRET: 'j'.repeat(48),
    REDIS_URL: 'redis://redis.internal:6379',
    CLIENT_ORIGIN: 'https://hearth.example.com',
    DATA_DIR: '/var/lib/hearth',
    DB_PATH: '/var/lib/hearth/hearth.db',
    REQUIRE_HTTPS: 'true'
  };

  assert.throws(
    () => createServerConfig({ ...base, USE_MEMORY_SESSION: 'true' }, __dirname),
    /cannot use USE_MEMORY_SESSION/
  );
  assert.throws(
    () => createServerConfig({ ...base, REDIS_URL: 'http://redis.internal:6379' }, __dirname),
    /REDIS_URL must use redis/
  );
  assert.throws(
    () => createServerConfig({ ...base, CLIENT_ORIGIN: 'http://hearth.example.com' }, __dirname),
    /HTTPS CLIENT_ORIGIN/
  );
  assert.throws(
    () => createServerConfig({ ...base, DATA_DIR: './data' }, __dirname),
    /absolute DATA_DIR/
  );
  assert.throws(
    () => createServerConfig({ ...base, JWT_SECRET: base.SESSION_SECRET }, __dirname),
    /different SESSION_SECRET and JWT_SECRET/
  );
});
