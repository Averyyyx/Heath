'use strict';

function readSessionIdentity(serializedUser) {
  const isStructured = typeof serializedUser === 'object' && serializedUser !== null;
  const id = Number(isStructured ? serializedUser.id : serializedUser);
  // Older sessions stored only the numeric user ID and are treated as generation 0.
  const authVersion = isStructured ? Number(serializedUser.authVersion) : 0;
  return {
    id,
    authVersion,
    valid: Number.isSafeInteger(id) && id > 0 &&
      Number.isSafeInteger(authVersion) && authVersion >= 0
  };
}

function isSessionVersionCurrent(serializedUser, account) {
  if (!account) return false;
  const identity = readSessionIdentity(serializedUser);
  return identity.valid &&
    identity.id === Number(account.id) &&
    identity.authVersion === Number(account.auth_version || 0);
}

module.exports = { readSessionIdentity, isSessionVersionCurrent };
