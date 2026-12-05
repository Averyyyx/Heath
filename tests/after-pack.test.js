'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const afterPack = require('../scripts/after-pack');

const nativeBinary = path.join('node_modules', 'better-sqlite3', 'prebuilds', 'win32-x64.node');

function makeContext() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-after-pack-'));
  const appOutDir = path.join(root, 'release');
  return {
    root,
    appOutDir,
    projectDir: path.join(root, 'project'),
    unpackedBinary: path.join(appOutDir, 'resources', 'app.asar.unpacked', nativeBinary),
    cleanup: () => fs.rmSync(root, { recursive: true, force: true })
  };
}

test('copies a non-empty better-sqlite3 prebuild into app.asar.unpacked', () => {
  const context = makeContext();
  try {
    const source = path.join(context.projectDir, nativeBinary);
    fs.mkdirSync(path.dirname(source), { recursive: true });
    fs.writeFileSync(source, Buffer.from([1, 2, 3, 4]));

    afterPack(context);

    assert.deepEqual(fs.readFileSync(context.unpackedBinary), Buffer.from([1, 2, 3, 4]));
  } finally {
    context.cleanup();
  }
});

test('accepts a valid native binary already unpacked by electron-builder', () => {
  const context = makeContext();
  try {
    fs.mkdirSync(path.dirname(context.unpackedBinary), { recursive: true });
    fs.writeFileSync(context.unpackedBinary, Buffer.from([5, 6, 7]));

    assert.doesNotThrow(() => afterPack(context));
  } finally {
    context.cleanup();
  }
});

test('rejects empty or missing native binaries instead of packaging a broken app', () => {
  const context = makeContext();
  try {
    const source = path.join(context.projectDir, nativeBinary);
    fs.mkdirSync(path.dirname(source), { recursive: true });
    fs.writeFileSync(source, Buffer.alloc(0));

    assert.throws(() => afterPack(context), /native binary is missing/);
  } finally {
    context.cleanup();
  }
});
