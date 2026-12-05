'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createUpdaterService } = require('../src/main/updater');

function makeWindow() {
  const sent = [];
  return {
    sent,
    isDestroyed: () => false,
    webContents: { send: (...args) => sent.push(args) }
  };
}

test('skips network updates in development and reports the status to both windows', async () => {
  const mainWindow = makeWindow();
  const splashWindow = makeWindow();
  const statuses = [];
  const service = createUpdaterService({
    app: { isPackaged: false },
    brand: { name: 'Hearth', userAgent: 'Hearth-Desktop', repo: { owner: 'Averyyyx', name: 'Hearth' } },
    fetch: async () => { throw new Error('must not call network'); },
    compareReleaseVersions() {},
    preferences: { getUpdatePreferences: () => ({ autoDownload: true }), setUpdatePreferences() {} },
    downloader: { readExpectedSha256() {}, downloadAndVerifyUpdate() {}, abortDownload() {} },
    installer: { installUpdate() {} },
    getMainWindow: () => mainWindow,
    getSplashWindow: () => splashWindow,
    setPendingUpdateNotice: (value) => statuses.push(value),
    state: { skipUpdateRequested: false }
  });
  const result = await service.checkForUpdates();
  assert.equal(result.status, 'unavailable');
  assert.deepEqual(mainWindow.sent[0], ['update-status', {
    status: 'development',
    message: 'Режим разработки — проверка обновлений пропущена.'
  }]);
  assert.deepEqual(splashWindow.sent, mainWindow.sent);
});

test('reports current version when no public prerelease is available', async () => {
  const mainWindow = makeWindow();
  const pending = [];
  const service = createUpdaterService({
    app: { isPackaged: true, getVersion: () => '0.0.9-alpha' },
    brand: { name: 'Hearth', userAgent: 'Hearth-Desktop', repo: { owner: 'Averyyyx', name: 'Hearth' } },
    fetch: async () => ({ ok: true, json: async () => [] }),
    compareReleaseVersions: () => 0,
    preferences: { getUpdatePreferences: () => ({ autoDownload: true }), setUpdatePreferences() {} },
    downloader: { readExpectedSha256() {}, downloadAndVerifyUpdate() {}, abortDownload() {} },
    installer: { installUpdate() {} },
    getMainWindow: () => mainWindow,
    getSplashWindow: () => null,
    setPendingUpdateNotice: (value) => pending.push(value),
    state: { skipUpdateRequested: false }
  });
  const result = await service.checkForUpdates();
  assert.equal(result.status, 'up-to-date');
  assert.equal(mainWindow.sent.at(-1)[1].status, 'up-to-date');
  assert.equal(pending.at(-1), null);
});

test('respects the disabled automatic-download preference for an available prerelease', async () => {
  const downloads = [];
  const mainWindow = makeWindow();
  const state = { skipUpdateRequested: false };
  const service = createUpdaterService({
    app: { isPackaged: true, getVersion: () => '0.0.8-alpha' },
    brand: { name: 'Hearth', userAgent: 'Hearth-Desktop', repo: { owner: 'Averyyyx', name: 'Hearth' } },
    fetch: async () => ({
      ok: true,
      json: async () => [{
        draft: false,
        prerelease: true,
        tag_name: 'v0.0.9-alpha',
        body: 'Release notes',
        assets: [{ name: 'Hearth-0.0.9-Setup.exe', size: 1024, browser_download_url: 'https://example.invalid/setup.exe' }]
      }]
    }),
    compareReleaseVersions: (left, right) => left === right ? 0 : 1,
    preferences: { getUpdatePreferences: () => ({ autoDownload: false }), setUpdatePreferences() {} },
    downloader: {
      readExpectedSha256: async () => { downloads.push('hash'); return 'hash'; },
      downloadAndVerifyUpdate: async () => { downloads.push('download'); return '/tmp/setup.exe'; },
      abortDownload() {}
    },
    installer: { installUpdate: async () => { downloads.push('install'); } },
    getMainWindow: () => mainWindow,
    getSplashWindow: () => null,
    setPendingUpdateNotice() {},
    state
  });
  const result = await service.checkForUpdates({ interactive: false, startup: true });
  assert.equal(result.status, 'available');
  assert.equal(result.version, '0.0.9-alpha');
  assert.deepEqual(downloads, []);
  assert.equal(state.skipUpdateRequested, false);
});

function serviceFor(releases, version = '0.0.8-alpha') {
  const mainWindow = makeWindow();
  const compare = (left, right) => {
    const key = (value) => String(value).replace(/^v/, '').split(/[.-]/).slice(0, 3).map(Number);
    const [a, b] = [key(left), key(right)];
    for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
    return 0;
  };
  const service = createUpdaterService({
    app: { isPackaged: true, getVersion: () => version },
    brand: { name: 'Hearth', userAgent: 'Hearth-Desktop', repo: { owner: 'Averyyyx', name: 'Hearth' } },
    fetch: async () => ({ ok: true, json: async () => releases }),
    compareReleaseVersions: compare,
    preferences: { getUpdatePreferences: () => ({ autoDownload: false }), setUpdatePreferences() {} },
    downloader: { readExpectedSha256() {}, downloadAndVerifyUpdate() {}, abortDownload() {} },
    installer: { installUpdate() {} },
    getMainWindow: () => mainWindow,
    getSplashWindow: () => null,
    setPendingUpdateNotice() {},
    state: { skipUpdateRequested: false }
  });
  return service;
}

const asset = (version) => [{ name: `Hearth-${version}-Setup.exe`, size: 10, browser_download_url: 'https://example.invalid/s.exe' }];

test('offers a normal (non-prerelease) release as an update', async () => {
  const service = serviceFor([{ draft: false, prerelease: false, tag_name: 'v0.9.0', assets: asset('0.9.0') }]);
  const result = await service.checkForUpdates({ interactive: false, startup: true });
  assert.equal(result.status, 'available');
  assert.equal(result.version, '0.9.0');
});

test('ignores drafts and test builds for regular users', async () => {
  const service = serviceFor([
    { draft: true, prerelease: false, tag_name: 'v0.9.0', assets: asset('0.9.0') },
    { draft: false, prerelease: true, tag_name: 'v0.10.0-beta.1', assets: asset('0.10.0-beta.1') }
  ]);
  const result = await service.checkForUpdates({ interactive: false, startup: true });
  assert.equal(result.status, 'up-to-date');
});


test('does not launch the installer if skip is requested as download completes', async () => {
  const state = { skipUpdateRequested: false };
  let installCalls = 0;
  const service = createUpdaterService({
    app: { isPackaged: true, getVersion: () => '0.0.9-alpha' },
    brand: { name: 'Hearth', userAgent: 'Hearth-Desktop', repo: { owner: 'Averyyyx', name: 'Heath' } },
    fetch: async () => ({
      ok: true,
      json: async () => [{
        draft: false,
        tag_name: 'v0.1.0',
        body: '',
        assets: [{
          name: 'Hearth-0.1.0-Setup.exe',
          size: 4096,
          browser_download_url: 'https://github.com/Averyyyx/Heath/releases/download/v0.1.0/Hearth-0.1.0-Setup.exe'
        }]
      }]
    }),
    compareReleaseVersions: () => 1,
    preferences: { getUpdatePreferences: () => ({ autoDownload: true }), setUpdatePreferences() {} },
    downloader: {
      readExpectedSha256: async () => 'a'.repeat(64),
      downloadAndVerifyUpdate: async () => {
        state.skipUpdateRequested = true;
        return '/tmp/Hearth-0.1.0-Setup.exe';
      },
      abortDownload() {}
    },
    installer: { installUpdate: async () => { installCalls += 1; } },
    getMainWindow: () => null,
    getSplashWindow: () => null,
    setPendingUpdateNotice() {},
    state
  });

  const result = await service.checkForUpdates({ startup: true });
  assert.equal(result.status, 'skipped');
  assert.equal(installCalls, 0);
});
