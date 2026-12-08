'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createServerProcessService } = require('../src/main/server-process');

function makeChild() {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.pid = 1234;
  child.killed = false;
  child.kill = (signal) => { child.killed = true; child.killSignal = signal; };
  return child;
}

function createFixture({ schedule = setTimeout, cancelSchedule = clearTimeout } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-server-process-'));
  const userData = path.join(root, 'profile');
  const serverPath = path.join(root, 'src', 'server', 'index.js');
  fs.mkdirSync(path.dirname(serverPath), { recursive: true });
  fs.writeFileSync(serverPath, '');
  const children = [];
  const service = createServerProcessService({
    app: { isQuitting: false, getPath: () => userData, isPackaged: false },
    path,
    fs,
    fork: (_serverPath, _args, options) => {
      const child = makeChild();
      child.spawnOptions = options;
      children.push(child);
      return child;
    },
    http: {},
    process: { execPath: '/runtime/electron.exe', env: { PATH: 'runtime-path' } },
    paths: { serverPath, serverWorkingDirectory: root },
    serverPort: 4000,
    serverUrl: 'http://127.0.0.1:4000',
    getOrCreateSecrets: () => ({
      SESSION_SECRET: 'session-secret',
      JWT_SECRET: 'jwt-secret',
      DEVELOPER_EMAIL: 'dev@hearth.private',
      DEVELOPER_PASSWORD: 'a'.repeat(43)
    }),
    isDevAccountEnabled: () => true,
    schedule,
    cancelSchedule
  });
  return { root, service, children };
}

test('starts the embedded server with the Electron runtime and the Hearth data paths', () => {
  const fixture = createFixture();
  try {
    fixture.service.startServer();
    const child = fixture.children[0];
    assert.equal(fixture.children.length, 1);
    assert.equal(fixture.service.getProcess(), child);
    assert.equal(child.spawnOptions.env.HEARTH_DEV_ACCOUNT, 'true');
    assert.equal(child.spawnOptions.env.HEARTH_DEVELOPER_EMAIL, 'dev@hearth.private');
    assert.equal(child.spawnOptions.env.HEARTH_DEV_PASSWORD, 'a'.repeat(43));
    fixture.service.startServer();
    assert.equal(fixture.children.length, 1, 'duplicate starts must not fork a second server');
    fixture.service.stop();
    assert.equal(child.killed, true);
    assert.equal(child.killSignal, 'SIGTERM');
  } finally {
    fs.rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('a ready server crash schedules one restart, but stopping cancels it', () => {
  let scheduled;
  let cancelled = null;
  const fixture = createFixture({
    schedule: (callback, delay) => { scheduled = { callback, delay }; return scheduled; },
    cancelSchedule: (handle) => { cancelled = handle; }
  });
  try {
    fixture.service.startServer();
    fixture.service.markReady();
    fixture.children[0].emit('exit', 1, null);
    assert.equal(scheduled.delay, 1000);
    fixture.service.stop();
    assert.equal(cancelled, scheduled);
    scheduled.callback();
    assert.equal(fixture.children.length, 1, 'a stopped service must not restart');
  } finally {
    fs.rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('restart timers do not spawn another child after application shutdown', () => {
  let scheduled;
  const fixture = createFixture({
    schedule: (callback) => { scheduled = callback; return { unref() {} }; },
    cancelSchedule: () => {}
  });
  try {
    fixture.service.startServer();
    fixture.service.markReady();
    fixture.children[0].emit('exit', 1, null);
    fixture.service.stop();
    scheduled();
    assert.equal(fixture.children.length, 1);
  } finally {
    fs.rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('a packaged app never forwards developer or sandbox switches to the embedded server', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-server-process-'));
  const serverPath = path.join(root, 'src', 'server', 'index.js');
  fs.mkdirSync(path.dirname(serverPath), { recursive: true });
  fs.writeFileSync(serverPath, '');
  let forkArgs;
  const service = createServerProcessService({
    app: { isQuitting: false, getPath: () => path.join(root, 'profile'), isPackaged: true },
    path,
    fs,
    fork: (...args) => { forkArgs = args; return makeChild(); },
    http: {},
    process: {
      execPath: '/runtime/Hearth.exe',
      env: { PATH: 'p', HEARTH_DEV_ACCOUNT: 'true', HEARTH_DEV_EMAIL: 'x@y.z', HEARTH_DEV_PASSWORD: 'secret', HEARTH_PREMIUM_SANDBOX: 'true' }
    },
    paths: { serverPath, serverWorkingDirectory: root },
    serverPort: 4000,
    serverUrl: 'http://127.0.0.1:4000',
    getOrCreateSecrets: () => ({ SESSION_SECRET: 's', JWT_SECRET: 'j' }),
    isDevAccountEnabled: () => false
  });
  try {
    service.startServer();
    const env = forkArgs[2].env;
    assert.equal(env.HEARTH_DEV_ACCOUNT, 'false');
    assert.equal(env.HEARTH_DEV_EMAIL, undefined);
    assert.equal(env.HEARTH_DEV_PASSWORD, undefined);
    assert.equal(env.HEARTH_DEVELOPER_EMAIL, undefined);
    assert.equal(env.HEARTH_PREMIUM_SANDBOX, undefined);
    service.stop();
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});


test('clears a child process that fails before spawning', () => {
  const fixture = createFixture();
  try {
    fixture.service.startServer();
    const child = fixture.children[0];
    child.emit('error', new Error('spawn failed'));
    assert.equal(fixture.service.getProcess(), null);
  } finally {
    fixture.service.stop();
    fs.rmSync(fixture.root, { recursive: true, force: true });
  }
});
