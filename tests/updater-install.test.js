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

test('falls back to the visible installer when silent spawn throws synchronously', async () => {
  const calls = [];
  const harness = createHarness((...args) => {
    calls.push(args);
    if (calls.length === 1) throw new Error('silent spawn failed');
    const child = new EventEmitter();
    queueMicrotask(() => child.emit('spawn'));
    return child;
  });

  const result = await harness.installer.installUpdate('/tmp/Hearth-Setup.exe', '0.1.0', { silent: true });
  assert.equal(result.status, 'installing');
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0][1], ['/S', '--updated']);
  assert.deepEqual(calls[1][1], []);
  assert.equal(calls[1][2].windowsHide, false);
  assert.equal(harness.app.quitCount, 1);
});

test('falls back when the silent child emits an error', async () => {
  let calls = 0;
  const harness = createHarness(() => {
    calls += 1;
    const child = new EventEmitter();
    queueMicrotask(() => child.emit(calls === 1 ? 'error' : 'spawn', new Error('launch failed')));
    return child;
  });

  const result = await harness.installer.installUpdate('/tmp/Hearth-Setup.exe', '0.1.0', { silent: true });
  assert.equal(result.status, 'installing');
  assert.equal(calls, 2);
  assert.equal(harness.app.quitCount, 1);
});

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
