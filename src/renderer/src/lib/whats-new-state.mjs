const INSTALLED_VERSION_KEY = 'hearth.installed-version';
const PENDING_RELEASE_KEY = 'hearth.pending-release-version';
const LEGACY_LAST_SEEN_KEY = 'hearth.last-seen-version';

function userSeenKey(userId) {
  const id = Number(userId);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return `hearth.last-seen-version.${id}`;
}

export function registerWhatsNewVersion(storage, version) {
  if (typeof version !== 'string' || !version.trim()) return false;
  const installedVersion = storage.getItem(INSTALLED_VERSION_KEY);
  const baselineVersion = installedVersion || storage.getItem(LEGACY_LAST_SEEN_KEY);

  if (!baselineVersion) {
    storage.setItem(INSTALLED_VERSION_KEY, version);
    return false;
  }

  if (baselineVersion !== version) {
    storage.setItem(INSTALLED_VERSION_KEY, version);
    storage.setItem(PENDING_RELEASE_KEY, version);
    return true;
  }

  if (!installedVersion) storage.setItem(INSTALLED_VERSION_KEY, version);
  return storage.getItem(PENDING_RELEASE_KEY) === version;
}

export function shouldShowWhatsNewForUser(storage, userId, version) {
  const key = userSeenKey(userId);
  if (!key || typeof version !== 'string' || !version.trim()) return false;
  return storage.getItem(key) !== version && storage.getItem(PENDING_RELEASE_KEY) === version;
}

export function markWhatsNewSeenForUser(storage, userId, version) {
  const key = userSeenKey(userId);
  if (!key || typeof version !== 'string' || !version.trim()) return false;
  storage.setItem(key, version);
  return true;
}
