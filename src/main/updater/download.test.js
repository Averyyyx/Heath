'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { createUpdateDownloader } = require('./download');

function createDownloader(overrides = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-download-test-'));
  const calls = [];
  const downloader = createUpdateDownloader({
    app: { getPath: () => directory },
    brand: { name: 'Hearth', userAgent: 'Hearth-Test', repo: { owner: 'Averyyyx', name: 'Heath' } },
    fs,
    path,
    crypto,
    fetch: async (url) => {
      calls.push(url);
      return { ok: false, status: 404, body: null, text: async () => '' };
    },
    Readable,
    Transform,
    pipeline,
    isSkipUpdateRequested: () => false,
    sendUpdateStatus() {},
    ...overrides
  });
  return { directory, downloader, calls };
}

test('checksum lookup rejects URLs outside this repository release path', async (t) => {
  const state = createDownloader();
  t.after(() => fs.rmSync(state.directory, { recursive: true, force: true }));

  await assert.rejects(
    state.downloader.readExpectedSha256(
      { assets: [{ name: 'Hearth-0.2.0-Setup.exe.sha256', browser_download_url: 'https://attacker.example/Averyyyx/Heath/releases/download/v0.2.0/checksum' }] },
      { name: 'Hearth-0.2.0-Setup.exe' }
    ),
    /HTTPS GitHub Releases/
  );
  assert.equal(state.calls.length, 0);
});

test('checksum lookup rejects encoded path traversal and credential URLs', async (t) => {
  const state = createDownloader();
  t.after(() => fs.rmSync(state.directory, { recursive: true, force: true }));

  for (const url of [
    'https://github.com/Averyyyx/Heath/releases/download/v0.2.0/%2e%2e',
    'https://github.com/Averyyyx/Heath/releases/download/v0.2.0/Hearth%5c%5c..%5c%5cSetup.exe',
    'https://user@github.com/Averyyyx/Heath/releases/download/v0.2.0/checksum'
  ]) {
    await assert.rejects(
      state.downloader.readExpectedSha256(
        { assets: [{ name: 'asset.sha256', browser_download_url: url }] },
        { name: 'asset' }
      ),
      /конкретный файл/
    );
  }
  assert.equal(state.calls.length, 0);
});

test('download rejects malformed digest and version before making a request', async (t) => {
  const state = createDownloader();
  t.after(() => fs.rmSync(state.directory, { recursive: true, force: true }));

  const asset = {
    size: 2048,
    name: 'Hearth-0.2.0-Setup.exe',
    browser_download_url: 'https://github.com/Averyyyx/Heath/releases/download/v0.2.0/Hearth-0.2.0-Setup.exe'
  };
  await assert.rejects(
    state.downloader.downloadAndVerifyUpdate(asset, 'not-a-hash', '0.2.0'),
    /SHA-256/
  );
  await assert.rejects(
    state.downloader.downloadAndVerifyUpdate(asset, 'a'.repeat(64), '../0.2.0'),
    /Некорректная версия/
  );
  assert.equal(state.calls.length, 0);
});
