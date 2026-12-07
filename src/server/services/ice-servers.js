'use strict';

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

// Список ICE-серверов для звонков. Владелец сервера задаёт TURN переменными окружения:
//   HEARTH_ICE_SERVERS      - JSON-массив RTCIceServer (главнее всего остального)
//   HEARTH_TURN_URL         - один или несколько адресов через запятую (turn:host:3478, turns:host:5349)
//   HEARTH_TURN_USERNAME / HEARTH_TURN_CREDENTIAL
// Без настройки остаётся только публичный STUN: этого хватает для одной сети и части домашних роутеров.
function buildIceServers(env = process.env) {
  const configured = [];
  if (env.HEARTH_ICE_SERVERS) {
    try {
      const parsed = JSON.parse(env.HEARTH_ICE_SERVERS);
      (Array.isArray(parsed) ? parsed : [parsed]).forEach((entry) => {
        const server = normalizeServer(entry);
        if (server) configured.push(server);
      });
    } catch { /* неверный JSON игнорируем: останется STUN */ }
  }
  if (env.HEARTH_TURN_URL) {
    const server = normalizeServer({
      urls: String(env.HEARTH_TURN_URL).split(',').map((item) => item.trim()),
      username: env.HEARTH_TURN_USERNAME,
      credential: env.HEARTH_TURN_CREDENTIAL
    });
    if (server) configured.push(server);
  }
  return [...DEFAULT_STUN, ...configured];
}

module.exports = { buildIceServers };
