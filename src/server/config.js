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
  const dataDir = env.DATA_DIR || path.resolve(baseDir, '..', '..', 'data');
  const publicDir = path.resolve(baseDir, '..', '..', 'public');
  const useMemorySession = env.USE_MEMORY_SESSION === 'true' || isDesktop;
  const useSQLiteSession = isDesktop || useMemorySession;

  return {
    isDesktop,
    PORT: env.PORT || 4000,
    dataDir,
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
    isProduction: env.NODE_ENV === 'production',
    PREMIUM_BRAND: env.PREMIUM_BRAND || brand.premium,
    HEARTH_DEVELOPER_EMAIL: String(env.HEARTH_DEVELOPER_EMAIL || '').trim().toLowerCase(),
    useMemorySession,
    useSQLiteSession
  };
}

module.exports = { createServerConfig };
