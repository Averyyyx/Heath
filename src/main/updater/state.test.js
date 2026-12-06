'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createUpdateState } = require('./state');

function createState() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-update-state-'));
  const service = createUpdateState({
    app: { getPath: () => directory },
    fs,
    path,
    compareVersions: (left, right) => {
      const a = left.split('.').map(Number);
      const b = right.split('.').map(Number);
      for (let index = 0; index < 3; index += 1) {
        if (a[index] !== b[index]) return a[index] - b[index];
      }
      return 0;
    },
    now: () => '2026-12-06T12:00:00.000Z'
  });
  return { directory, service };
}

test('update journal stores only a validated installer basename and detects interrupted install', (t) => {
  const { directory, service } = createState();
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));

  const installerPath = path.join(directory, 'Hearth-0.2.0-Setup.exe');
  service.markLaunching({ version: '0.2.0', installerPath });

  const raw = fs.readFileSync(path.join(directory, 'update-state.json'), 'utf8');
  assert.equal(raw.includes(directory), false);
  assert.equal(service.read().value.installerName, 'Hearth-0.2.0-Setup.exe');

  const recovery = service.reconcile('0.1.0');
  assert.deepEqual(recovery, {
    status: 'interrupted',
    version: '0.2.0',
    failureCode: 'install-interrupted'
  });
  assert.equal(service.read().value.phase, 'failed');
  assert.equal(service.read().value.failureCode, 'install-interrupted');
});

test('update journal clears itself after the target version is installed', (t) => {
  const { directory, service } = createState();
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));

  service.markLaunching({
    version: '0.2.0',
    installerPath: path.join(directory, 'Hearth-0.2.0-Setup.exe')
  });
  assert.deepEqual(service.reconcile('0.2.0'), { status: 'installed', version: '0.2.0' });
  assert.equal(service.read().status, 'empty');
});

test('update journal rejects unsafe versions and installer paths', (t) => {
  const { directory, service } = createState();
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));

  assert.throws(() => service.markLaunching({
    version: '../0.2.0',
    installerPath: path.join(directory, 'Hearth-0.2.0-Setup.exe')
  }), /Некорректная версия/);
  assert.throws(() => service.markLaunching({
    version: '0.2.0',
    installerPath: path.join(directory, 'other.exe')
  }), /Некорректное имя установщика/);
});

test('update journal reports malformed persisted JSON without trusting it', (t) => {
  const { directory, service } = createState();
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));

  fs.writeFileSync(path.join(directory, 'update-state.json'), '{broken', 'utf8');
  assert.deepEqual(service.read(), { status: 'corrupt' });
});
