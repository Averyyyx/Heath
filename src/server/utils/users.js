'use strict';

const ASSIGNABLE_BADGES = Object.freeze(['confirmed', 'partner']);

function normalizeUserBadges(raw, isDeveloper = false) {
  let parsed = [];
  if (Array.isArray(raw)) parsed = raw;
  else if (typeof raw === 'string' && raw) {
    try {
      const value = JSON.parse(raw);
      if (Array.isArray(value)) parsed = value;
    } catch { /* malformed legacy badge data is ignored */ }
  }
  const badges = [...new Set(parsed.filter((badge) => ASSIGNABLE_BADGES.includes(badge)))];
  if (isDeveloper) badges.unshift('dev');
  return badges;
}

function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, twofa_secret, is_developer, badges, ...rest } = user;
  return { ...rest, badges: normalizeUserBadges(badges, is_developer) };
}

module.exports = { ASSIGNABLE_BADGES, normalizeUserBadges, sanitizeUser };
