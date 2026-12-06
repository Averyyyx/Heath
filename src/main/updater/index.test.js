'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createUpdaterService } = require('./index');

function createService(recovery) {
  let fetchCalls = 0;
  const service = createUpdaterService({
    app: { isPackaged: true, getVersion: () => '0.1.0' },
    fetch: async () => { fetchCalls += 1; throw new Error('network should not be used'); },
    brand: { name: 'Hearth', userAgent: 'Hearth-Test', repo: { owner: 'Averyyyx', name: 'Heath' } },
    compareReleaseVersions: () => -1,
    preferences: { getUpdatePreferences: () => ({ autoDownload: false }) },
    updateState: { reconcile: () => recovery },
    downloader: { abortDownload() {}, readExpectedSha256() {}, downloadAndVerifyUpdate() {} },
    installer: { installUpdate() {} },
    getMainWindow: () => null,
    getSplashWindow: () => null,
    setPendingUpdateNotice() {},
    state: { skipUpdateRequested: false }
  });
  return { service, getFetchCalls: () => fetchCalls };
}

test('startup does not silently retry an interrupted installer handoff', async () => {
  const state = createService({ status: 'interrupted', version: '0.2.0', failureCode: 'install-interrupted' });
  const result = await state.service.checkForUpdates({ startup: true, interactive: false });

  assert.equal(result.status, 'error');
  assert.equal(state.getFetchCalls(), 0);
});

test('startup proceeds to normal release lookup after confirming the target version installed', async () => {
  const state = createService({ status: 'installed', version: '0.2.0' });
  const result = await state.service.checkForUpdates({ startup: true, interactive: false });

  assert.equal(result.status, 'error');
  assert.equal(state.getFetchCalls(), 1);
});

test('startup blocks automatic installation when the update journal is corrupt', async () => {
  const state = createService({ status: 'corrupt' });
  const result = await state.service.checkForUpdates({ startup: true, interactive: false });

  assert.equal(result.status, 'error');
  assert.equal(state.getFetchCalls(), 0);
});
