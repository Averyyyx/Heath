'use strict';

const brand = require('../shared/brand');

const path = require('node:path');

function createServerConfig(env = process.env, baseDir = __dirname) {
  const defaultsAllowed = env.ELECTRON_DESKTOP === '1' || (env.NODE_ENV && env.NODE_ENV !== 'production');
  for (const [name, fallback] of [
    ['SESSION_SECRET', 'hearth-desktop-session-secret-change-in-production'],
    ['JWT_SECRET', 'hearth-desktop-jwt-secret-change-in-production']
  ]) {
    if (env[name]) continue;
    if (!defaultsAllowed) {
      throw new Error(`${name} is required in production. Set it in the environment before starting the server.`);
    }
    console.warn(`WARNING: Using the built-in ${name}. This is only acceptable for local development.`);
    env[name] = fallback;
  }
  if (!env.CLIENT_ORIGIN) env.CLIENT_ORIGIN = 'http://localhost:4000';
  if (!env.NODE_ENV) env.NODE_ENV = 'production';

  const isDesktop = env.ELECTRON_DESKTOP === '1';
  const isProduction = env.NODE_ENV === 'production';
  const dataDir = env.DATA_DIR || path.resolve(baseDir, '..', '..', 'data');
  const dbPath = env.DB_PATH || path.join(dataDir, 'hearth.db');
  const publicDir = path.resolve(baseDir, '..', '..', 'public');
  const useMemorySession = env.USE_MEMORY_SESSION === 'true' || isDesktop;
  const useSQLiteSession = isDesktop || useMemorySession;
  const trustProxy = env.TRUST_PROXY === undefined ? 1 : Number(env.TRUST_PROXY);

  // A hosted production server must never silently fall back to process-local
  // sessions or an ephemeral project-relative database directory.
  if (isProduction && !isDesktop) {
    for (const name of ['SESSION_SECRET', 'JWT_SECRET']) {
      if (typeof env[name] !== 'string' || env[name].length < 32) {
        throw new Error(`Hosted production requires a unique ${name} with at least 32 characters.`);
      }
    }
    if (env.SESSION_SECRET === env.JWT_SECRET) {
      throw new Error('Hosted production requires different SESSION_SECRET and JWT_SECRET values.');
    }
    if (!env.REDIS_URL) {
      throw new Error('Hosted production requires REDIS_URL for shared session storage.');
    }
    let redisUrl;
    try {
      redisUrl = new URL(env.REDIS_URL);
    } catch {
      throw new Error('Hosted production requires a valid REDIS_URL.');
    }
    if (!['redis:', 'rediss:'].includes(redisUrl.protocol) || !redisUrl.hostname) {
      throw new Error('Hosted production REDIS_URL must use redis:// or rediss://.');
    }
    let clientUrl;
    try {
      clientUrl = new URL(env.CLIENT_ORIGIN);
    } catch {
      throw new Error('Hosted production requires a valid HTTPS CLIENT_ORIGIN.');
    }
    if (clientUrl.protocol !== 'https:' || clientUrl.origin !== env.CLIENT_ORIGIN || clientUrl.pathname !== '/' || clientUrl.search || clientUrl.hash || clientUrl.username || clientUrl.password) {
      throw new Error('Hosted production requires an HTTPS CLIENT_ORIGIN origin without a path or credentials.');
    }
    if (!Number.isInteger(trustProxy) || trustProxy < 1) {
      throw new Error('Hosted production requires TRUST_PROXY to match the number of trusted reverse-proxy hops.');
    }
    if (!env.DATA_DIR || !path.isAbsolute(env.DATA_DIR)) {
      throw new Error('Hosted production requires an absolute DATA_DIR on persistent storage.');
    }
    if (!env.DB_PATH || !path.isAbsolute(env.DB_PATH)) {
      throw new Error('Hosted production requires an absolute DB_PATH on persistent storage.');
    }
    if (!env.REDIS_URL) {
      throw new Error('Hosted production requires REDIS_URL for shared session storage.');
    }
    if (useSQLiteSession) {
      throw new Error('Hosted production cannot use USE_MEMORY_SESSION; configure the shared Redis session store.');
    }
    if (!/^https:\/\//i.test(env.CLIENT_ORIGIN)) {
      throw new Error('Hosted production requires an HTTPS CLIENT_ORIGIN.');
    }
    if (env.REQUIRE_HTTPS !== 'true') {
      throw new Error('Hosted production requires REQUIRE_HTTPS=true behind its trusted HTTPS proxy.');
    }
  }

  return {
    isDesktop,
    trustProxy,
    PORT: env.PORT || 4000,
    dataDir,
    dbPath,
    publicDir,
    uploadsDir: path.join(dataDir, 'uploads'),
    tempUploadsDir: path.join(dataDir, 'tmp'),
    avatarsDir: path.join(dataDir, 'avatars'),
    ALLOWED_MIME_TYPES: new Set(
      (env.ALLOWED_MIME_TYPES ||
        'image/png,image/jpeg,image/webp,image/gif,video/mp4,application/pdf')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    ),
    ALLOWED_EXTENSIONS: new Set(
      (env.ALLOWED_EXTENSIONS || '.png,.jpg,.jpeg,.webp,.gif,.mp4,.pdf')
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean)
    ),
    PASSWORD_MIN_SCORE: Number(env.PASSWORD_MIN_SCORE || 3),
    REQUIRE_HTTPS: env.REQUIRE_HTTPS === 'true',
    isProduction,
    PREMIUM_BRAND: env.PREMIUM_BRAND || brand.premium,
    HEARTH_DEVELOPER_EMAIL: String(env.HEARTH_DEVELOPER_EMAIL || '').trim().toLowerCase(),
    useMemorySession,
    useSQLiteSession
  };
}

module.exports = { createServerConfig };
