import test from 'node:test';
import assert from 'node:assert/strict';
import {
  markWhatsNewSeenForUser,
  registerWhatsNewVersion,
  shouldShowWhatsNewForUser
} from '../src/renderer/src/lib/whats-new-state.mjs';

function createStorage(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); }
  };
}

test('does not show a changelog on a fresh installation', () => {
  const storage = createStorage();
  assert.equal(registerWhatsNewVersion(storage, '0.1.0'), false);
  assert.equal(shouldShowWhatsNewForUser(storage, 12, '0.1.0'), false);
});

test('a release notice is available independently to each account', () => {
  const storage = createStorage({ 'hearth.installed-version': '0.0.9-alpha' });
  assert.equal(registerWhatsNewVersion(storage, '0.1.0'), true);
  assert.equal(shouldShowWhatsNewForUser(storage, 12, '0.1.0'), true);
  assert.equal(shouldShowWhatsNewForUser(storage, 34, '0.1.0'), true);
  assert.equal(markWhatsNewSeenForUser(storage, 12, '0.1.0'), true);
  assert.equal(shouldShowWhatsNewForUser(storage, 12, '0.1.0'), false);
  assert.equal(shouldShowWhatsNewForUser(storage, 34, '0.1.0'), true);
});

test('migrates the previous global seen-version key as the installation baseline', () => {
  const storage = createStorage({ 'hearth.last-seen-version': '0.0.9-alpha' });
  assert.equal(registerWhatsNewVersion(storage, '0.1.0'), true);
  assert.equal(storage.getItem('hearth.installed-version'), '0.1.0');
  assert.equal(shouldShowWhatsNewForUser(storage, 12, '0.1.0'), true);
});

test('does not show a notice when a user has already seen the current release', () => {
  const storage = createStorage({
    'hearth.installed-version': '0.1.0',
    'hearth.pending-release-version': '0.1.0',
    'hearth.last-seen-version.12': '0.1.0'
  });
  assert.equal(registerWhatsNewVersion(storage, '0.1.0'), true);
  assert.equal(shouldShowWhatsNewForUser(storage, 12, '0.1.0'), false);
});

test('rejects invalid account identifiers', () => {
  const storage = createStorage({ 'hearth.pending-release-version': '0.1.0' });
  assert.equal(shouldShowWhatsNewForUser(storage, 0, '0.1.0'), false);
  assert.equal(markWhatsNewSeenForUser(storage, NaN, '0.1.0'), false);
});
