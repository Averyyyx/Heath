'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const path = require('node:path');
const { createServerProcessService } = require('./server-process');

function createService({ terminateOn = 'SIGTERM', gracePeriodMs = 20, forceWaitMs = 20 } = {}) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.pid = 1234;
  child.exitCode = null;
  child.signalCode = null;
  const signals = [];
  let expectedSignal = terminateOn;
  child.kill = (signal) => {
    signals.push(signal);
    if (signal === expectedSignal) {
      setImmediate(() => {
        child.signalCode = signal;
        child.emit('exit', null, signal);
      });
    }
    return true;
  };

  let forkCount = 0;
  const service = createServerProcessService({
    app: { isPackaged: false, isQuitting: false, getPath: () => '/tmp/hearth-test' },
    path,
    fs: { existsSync: () => true, mkdirSync() {} },
    fork: () => { forkCount += 1; return child; },
    http: {},
    process,
    paths: { serverPath: '/tmp/hearth/server.js', serverWorkingDirectory: '/tmp/hearth' },
    serverPort: 4000,
    serverUrl: 'http://127.0.0.1:4000',
    getOrCreateSecrets: () => ({ SESSION_SECRET: 's'.repeat(48), JWT_SECRET: 'j'.repeat(48) }),
    isDevAccountEnabled: () => false,
    stopGracePeriodMs: gracePeriodMs,
    forceStopWaitMs: forceWaitMs
  });
  service.startServer();
  child.emit('spawn');
  return { service, child, signals, getForkCount: () => forkCount, setTerminateOn: (signal) => { expectedSignal = signal; } };
}

test('stop waits for a graceful child exit and is idempotent', async () => {
  const { service, signals, child, getForkCount } = createService();
  const firstStop = service.stop();
  assert.equal(service.stop(), firstStop);

  const result = await firstStop;
  assert.deepEqual(result, { stopped: true, forced: false });
  assert.deepEqual(signals, ['SIGTERM']);
  assert.equal(service.getProcess(), null);

  service.startServer();
  assert.equal(getForkCount(), 1);
  assert.equal(child.signalCode, 'SIGTERM');
});

test('stop escalates to SIGKILL when the embedded server ignores SIGTERM', async () => {
  const { service, signals } = createService({ terminateOn: 'SIGKILL', gracePeriodMs: 5, forceWaitMs: 20 });
  const result = await service.stop();

  assert.deepEqual(result, { stopped: true, forced: true });
  assert.deepEqual(signals, ['SIGTERM', 'SIGKILL']);
  assert.equal(service.getProcess(), null);
});

test('stop reports failure when the child survives both shutdown deadlines', async () => {
  const { service, signals, child, setTerminateOn } = createService({ terminateOn: null, gracePeriodMs: 5, forceWaitMs: 5 });
  const result = await service.stop();

  assert.deepEqual(result, { stopped: false, forced: true });
  assert.deepEqual(signals, ['SIGTERM', 'SIGKILL']);
  assert.equal(service.getProcess(), child);

  setTerminateOn('SIGTERM');
  const retry = await service.stop();
  assert.deepEqual(retry, { stopped: true, forced: false });
  assert.equal(service.getProcess(), null);
});
