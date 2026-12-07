'use strict';

const { createHmac } = require('node:crypto');

const DEFAULT_STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];

function isIceUrl(value) {
  return typeof value === 'string' && /^(stun|stuns|turn|turns):[^\s]+$/i.test(value);
}

function normalizeServer(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const urls = (Array.isArray(entry.urls) ? entry.urls : [entry.urls]).filter(isIceUrl);
  if (!urls.length) return null;
  const server = { urls };
  const needsAuth = urls.some((url) => /^turns?:/i.test(url));
  if (needsAuth) {
    if (typeof entry.username !== 'string' || typeof entry.credential !== 'string' || !entry.username || !entry.credential) return null;
    server.username = entry.username;
    server.credential = entry.credential;
  }
  return server;
}

function buildIceServers(env = process.env, userId = null, nowMs = Date.now()) {
  const configured = [];
  if (env.HEARTH_ICE_SERVERS) {
    try {
      const parsed = JSON.parse(env.HEARTH_ICE_SERVERS);
      (Array.isArray(parsed) ? parsed : [parsed]).forEach((entry) => {
        const server = normalizeServer(entry);
        if (server) configured.push(server);
      });
    } catch { /* malformed custom JSON is ignored; the public STUN fallback remains */ }
  }

  if (env.HEARTH_TURN_URL) {
    const urls = String(env.HEARTH_TURN_URL).split(',').map((item) => item.trim()).filter(isIceUrl);
    const sharedSecret = String(env.HEARTH_TURN_SHARED_SECRET || '');
    if (urls.some((url) => /^turns?:/i.test(url)) && sharedSecret && Number.isSafeInteger(Number(userId)) && Number(userId) > 0) {
      const requestedTtl = Number(env.HEARTH_TURN_TTL_SECONDS || 3600);
      const ttlSeconds = Number.isFinite(requestedTtl) ? Math.max(300, Math.min(3600, Math.floor(requestedTtl))) : 3600;
      const expiresAt = Math.floor(nowMs / 1000) + ttlSeconds;
      const username = expiresAt + ':' + Number(userId);
      const credential = createHmac('sha1', sharedSecret).update(username).digest('base64');
      const server = normalizeServer({ urls, username, credential });
      if (server) configured.push(server);
    } else if (env.HEARTH_TURN_USERNAME && env.HEARTH_TURN_CREDENTIAL) {
      // Compatibility for an explicitly configured legacy TURN provider.
      const server = normalizeServer({
        urls, username: env.HEARTH_TURN_USERNAME, credential: env.HEARTH_TURN_CREDENTIAL
      });
      if (server) configured.push(server);
    }
  }

  return [...DEFAULT_STUN, ...configured];
}

module.exports = { buildIceServers };
