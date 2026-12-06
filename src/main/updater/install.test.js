'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createUpdateInstaller } = require('./install');

function createInstaller({ stopResult = { stopped: true }, updateState = null, failFirstLaunch = false, failAllLaunches = false } = {}) {
  const events = [];
  let quitCount = 0;
  let spawnCount = 0;
  const app = { isQuitting: false, quit() { quitCount += 1; } };
  const installer = createUpdateInstaller({
    app,
    spawn(_path, args) {
      spawnCount += 1;
      events.push('spawn');
      const child = new EventEmitter();
      if (failAllLaunches || (failFirstLaunch && spawnCount === 1)) queueMicrotask(() => child.emit('error', new Error('spawn failed')));
      else queueMicrotask(() => child.emit('spawn'));
      return child;
    },
    dialog: {
      showMessageBox: async () => ({ response: 0 }),
      showErrorBox(_title, message) { events.push('error-box'); events.push(message); }
    },
    getMainWindow: () => null,
    sendUpdateStatus: (status) => events.push(status),
    stopServer: async () => {
      events.push('stop-server');
      return stopResult;
    },
    updateState: updateState ? {
      markLaunching(args) { events.push('journal'); return updateState.markLaunching(args); },
      markFailed(code) { events.push('journal-failed'); return updateState.markFailed?.(code); }
    } : null
  });
  return { installer, events, getQuitCount: () => quitCount, getSpawnCount: () => spawnCount, app };
}

test('installer waits for the embedded server before spawning the installer', async () => {
  const state = createInstaller();
  const result = await state.installer.installUpdate('/tmp/Hearth-0.2.0-Setup.exe', '0.2.0', { silent: true });

  assert.equal(result.status, 'installing');
  assert.deepEqual(state.events.filter((event) => event === 'stop-server' || event === 'spawn'), ['stop-server', 'spawn']);
  assert.equal(state.getSpawnCount(), 1);
  assert.equal(state.getQuitCount(), 1);
});

test('installer refuses to launch when the embedded server did not stop', async () => {
  const state = createInstaller({ stopResult: { stopped: false, forced: true } });
  const result = await state.installer.installUpdate('/tmp/Hearth-0.2.0-Setup.exe', '0.2.0', { silent: true });

  assert.equal(result.status, 'error');
  assert.equal(state.getSpawnCount(), 0);
  assert.equal(state.getQuitCount(), 0);
  assert.ok(state.events.includes('error'));
});

test('choosing Later does not stop the server or launch the installer', async () => {
  let stopCalls = 0;
  let spawnCalls = 0;
  const installer = createUpdateInstaller({
    app: { quit() {} },
    spawn() { spawnCalls += 1; return new EventEmitter(); },
    dialog: { showMessageBox: async () => ({ response: 1 }) },
    getMainWindow: () => null,
    sendUpdateStatus() {},
    stopServer: async () => { stopCalls += 1; return { stopped: true }; }
  });

  const result = await installer.installUpdate('/tmp/Hearth-0.2.0-Setup.exe', '0.2.0');
  assert.equal(result.status, 'downloaded');
  assert.equal(stopCalls, 0);
  assert.equal(spawnCalls, 0);
});

test('update journal is persisted before the installer process is spawned', async () => {
  const state = createInstaller({
    updateState: {
      markLaunching() {},
      markFailed() {}
    }
  });
  const result = await state.installer.installUpdate('/tmp/Hearth-0.2.0-Setup.exe', '0.2.0', { silent: true });

  assert.equal(result.status, 'installing');
  assert.deepEqual(state.events.filter((event) => ['stop-server', 'journal', 'spawn'].includes(event)), ['stop-server', 'journal', 'spawn']);
});

test('installer does not launch when the update journal cannot be written', async () => {
  const state = createInstaller({
    updateState: { markLaunching() { throw new Error('disk full'); } }
  });
  const result = await state.installer.installUpdate('/tmp/Hearth-0.2.0-Setup.exe', '0.2.0', { silent: true });

  assert.equal(result.status, 'error');
  assert.equal(state.getSpawnCount(), 0);
  assert.equal(state.getQuitCount(), 1);
  assert.equal(state.app.isQuitting, true);
  assert.ok(state.events.includes('error-box'));
});

test('both installer launch attempts failing closes Hearth after server shutdown', async () => {
  const state = createInstaller({ failAllLaunches: true });
  const result = await state.installer.installUpdate('/tmp/Hearth-0.2.0-Setup.exe', '0.2.0', { silent: true });

  assert.equal(result.status, 'error');
  assert.equal(state.getSpawnCount(), 2);
  assert.equal(state.getQuitCount(), 1);
  assert.equal(state.app.isQuitting, true);
  assert.ok(state.events.includes('error-box'));
});

test('failed quiet launch is journaled before the visible installer fallback', async () => {
  const state = createInstaller({
    failFirstLaunch: true,
    updateState: {
      markLaunching() {},
      markFailed() {}
    }
  });
  const result = await state.installer.installUpdate('/tmp/Hearth-0.2.0-Setup.exe', '0.2.0', { silent: true });

  assert.equal(result.status, 'installing');
  assert.equal(state.getSpawnCount(), 2);
  assert.deepEqual(
    state.events.filter((event) => ['stop-server', 'journal', 'spawn', 'journal-failed', 'install-fallback'].includes(event)),
    ['stop-server', 'journal', 'spawn', 'journal-failed', 'install-fallback', 'journal', 'spawn']
  );
  assert.equal(state.getQuitCount(), 1);
});
