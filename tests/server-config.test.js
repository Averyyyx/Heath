'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createServerConfig } = require('../src/server/config');

function hostedEnv(overrides = {}) {
  return {
    NODE_ENV: 'production',
    SESSION_SECRET: 'session-secret-that-is-not-a-default-value',
    JWT_SECRET: 'jwt-secret-that-is-not-a-default-value',
    DATA_DIR: '/srv/hearth/data',
    DB_PATH: '/srv/hearth/data/hearth.db',
    REDIS_URL: 'rediss://redis.example.invalid:6379',
    CLIENT_ORIGIN: 'https://hearth.example.invalid',
    REQUIRE_HTTPS: 'true',
    USE_MEMORY_SESSION: 'false',
    ...overrides
  };
}

test('hosted production requires an explicit persistent data directory', () => {
  const env = hostedEnv({ DATA_DIR: '' });
  assert.throws(
    () => createServerConfig(env, '/app/src/server'),
    /absolute DATA_DIR on persistent storage/
  );
});

test('hosted production rejects process-local or SQLite-backed sessions', () => {
  const env = hostedEnv({ USE_MEMORY_SESSION: 'true' });
  assert.throws(
    () => createServerConfig(env, '/app/src/server'),
    /cannot use USE_MEMORY_SESSION/
  );
});

test('hosted production requires HTTPS and a shared Redis session store', () => {
  assert.throws(
    () => createServerConfig(hostedEnv({ REDIS_URL: '' }), '/app/src/server'),
    /requires REDIS_URL/
  );
  assert.throws(
    () => createServerConfig(hostedEnv({ CLIENT_ORIGIN: 'http://hearth.example.invalid' }), '/app/src/server'),
    /HTTPS CLIENT_ORIGIN/
  );
  assert.throws(
    () => createServerConfig(hostedEnv({ REQUIRE_HTTPS: 'false' }), '/app/src/server'),
    /REQUIRE_HTTPS=true/
  );
});

test('hosted production rejects an invalid reverse-proxy trust count', () => {
  assert.throws(
    () => createServerConfig(hostedEnv({ TRUST_PROXY: 'not-a-number' }), '/app/src/server'),
    /TRUST_PROXY to match the number/
  );
});

test('hosted production rejects weak or reused application secrets', () => {
  assert.throws(
    () => createServerConfig(hostedEnv({ SESSION_SECRET: 'too-short' }), '/app/src/server'),
    /SESSION_SECRET with at least 32 characters/
  );
  assert.throws(
    () => createServerConfig(hostedEnv({ JWT_SECRET: 'session-secret-that-is-not-a-default-value' }), '/app/src/server'),
    /different SESSION_SECRET and JWT_SECRET/
  );
});

test('hosted production rejects invalid Redis schemes and non-origin client URLs', () => {
  assert.throws(
    () => createServerConfig(hostedEnv({ REDIS_URL: 'http://redis.example.invalid' }), '/app/src/server'),
    /REDIS_URL must use redis/
  );
  assert.throws(
    () => createServerConfig(hostedEnv({ CLIENT_ORIGIN: 'https://hearth.example.invalid/app' }), '/app/src/server'),
    /without a path or credentials/
  );
  assert.throws(
    () => createServerConfig(hostedEnv({ CLIENT_ORIGIN: 'https://hearth.example.invalid/' }), '/app/src/server'),
    /without a path or credentials/
  );
});

test('valid hosted production config uses the shared session backend and persistent paths', () => {
  const config = createServerConfig(hostedEnv(), '/app/src/server');
  assert.equal(config.isProduction, true);
  assert.equal(config.isDesktop, false);
  assert.equal(config.useSQLiteSession, false);
  assert.equal(config.dataDir, '/srv/hearth/data');
  assert.equal(config.dbPath, '/srv/hearth/data/hearth.db');
});

test('desktop mode keeps its isolated local profile and SQLite session store', () => {
  const env = {
    NODE_ENV: 'production',
    ELECTRON_DESKTOP: '1',
    SESSION_SECRET: 'desktop-session-secret',
    JWT_SECRET: 'desktop-jwt-secret'
  };
  const config = createServerConfig(env, '/app/src/server');
  assert.equal(config.isDesktop, true);
  assert.equal(config.useSQLiteSession, true);
});
