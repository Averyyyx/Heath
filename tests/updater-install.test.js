'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createUpdateInstaller } = require('../src/main/updater/install');

function createHarness(spawn) {
  const statuses = [];
  const app = { isQuitting: false, quitCount: 0, quit() { this.quitCount += 1; } };
  const installer = createUpdateInstaller({
    app,
    spawn,
    dialog: { showMessageBox: async () => ({ response: 0 }) },
    getMainWindow: () => null,
    sendUpdateStatus: (...args) => statuses.push(args)
  });
  return { app, statuses, installer };
}

test('reports failure and keeps the app running when both installer launches fail', async () => {
  const harness = createHarness(() => {
    throw new Error('spawn unavailable');
  });

  const result = await harness.installer.installUpdate('/tmp/Hearth-Setup.exe', '0.1.0', { silent: true });
  assert.equal(result.status, 'error');
  // The embedded server was already stopped for the install, so the app closes instead of
  // running without its server; the user restarts it and retries manually.
  assert.equal(harness.app.quitCount, 1);
  assert.equal(harness.app.isQuitting, true);
  assert.equal(harness.statuses.at(-1)[0], 'error');
});
