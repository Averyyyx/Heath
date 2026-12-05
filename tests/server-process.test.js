'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const path = require('node:path');
const { createServerProcessService } = require('../src/main/server-process');

function createHarness() {
  const children = [];
  const scheduled = [];
  const app = {
    isQuitting: false,
    isPackaged: false,
    getPath: () => '/tmp/hearth-server-process-test'
  };
  const child = () => {
    const value = new EventEmitter();
    value.stdout = new EventEmitter();
    value.stderr = new EventEmitter();
    value.kill = (signal) => { value.killSignal = signal; };
    value.pid = children.length + 100;
    value.exitCode = null;
    value.killed = false;
    return value;
  };
  const service = createServerProcessService({
    app,
    path,
    fs: { existsSync: () => true, mkdirSync() {} },
    fork: () => {
      const value = child();
      children.push(value);
      return value;
    },
    http: { get() { throw new Error('readiness is not used in this test'); } },
    process: { execPath: '/electron', env: {} },
    paths: { serverPath: '/app/server.js', serverWorkingDirectory: '/app' },
    serverPort: 4000,
    serverUrl: 'http://127.0.0.1:4000',
    getOrCreateSecrets: () => ({ SESSION_SECRET: 'session', JWT_SECRET: 'jwt' }),
    isDevAccountEnabled: () => false,
    schedule: (callback, delay) => {
      const timer = { callback, delay, cancelled: false, unref() {} };
      scheduled.push(timer);
      return timer;
    },
    cancelSchedule: (timer) => { timer.cancelled = true; }
  });
  return { app, children, scheduled, service };
}

test('starts at most one embedded server process at a time', () => {
  const { children, service } = createHarness();
  service.startServer();
  service.startServer();
  assert.equal(children.length, 1);
  service.stop();
});

test('clears a child whose process failed to spawn', () => {
  const { children, service } = createHarness();
  service.startServer();
  const spawnError = new Error('spawn failed');
  children[0].emit('error', spawnError);
  assert.equal(service.getProcess(), null);
  service.stop();
});

test('restarts an unexpected exit after readiness with a bounded delay', () => {
  const { children, scheduled, service } = createHarness();
  service.startServer();
  service.markReady();
  children[0].emit('exit', 1, null);
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].delay, 1000);
  scheduled[0].callback();
  assert.equal(children.length, 2);
  service.stop();
});

test('cancels a pending restart and prevents new starts after shutdown', () => {
  const { children, scheduled, service } = createHarness();
  service.startServer();
  service.markReady();
  children[0].emit('exit', 1, null);
  const pending = scheduled[0];
  service.stop();
  assert.equal(pending.cancelled, true);
  pending.callback();
  service.startServer();
  assert.equal(children.length, 1);
});
