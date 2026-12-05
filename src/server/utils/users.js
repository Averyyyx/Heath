'use strict';

function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, twofa_secret, is_developer, ...rest } = user;
  return { ...rest, badges: is_developer ? ['dev'] : [] };
}

module.exports = { sanitizeUser };
