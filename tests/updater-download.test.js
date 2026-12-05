'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { createUpdateDownloader } = require('../src/main/updater/download');

function createHarness({ fetch, skipRequested = () => false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-update-download-'));
  const statuses = [];
  const downloader = createUpdateDownloader({
    app: { getPath: () => root },
    brand: { userAgent: 'Hearth-Test', repo: { owner: 'Averyyyx', name: 'Heath' } },
    fs,
    path,
    crypto,
    fetch: fetch || (async () => { throw new Error('Unexpected network request'); }),
    Readable,
    Transform,
    pipeline,
    isSkipUpdateRequested: skipRequested,
    sendUpdateStatus: (...args) => statuses.push(args)
  });
  return { root, statuses, downloader, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

function responseFor(buffer, contentLength = String(buffer.length)) {
  return {
    ok: true,
    status: 200,
    headers: { get: (name) => name === 'content-length' ? contentLength : null },
    body: Readable.toWeb(Readable.from([buffer]))
  };
}

function assetFor(buffer, url = 'https://github.com/Averyyyx/Heath/releases/download/v0.1.0/Hearth-Setup.exe') {
  return { name: 'Hearth-Setup.exe', size: buffer.length, browser_download_url: url };
}

test('uses GitHub release digest metadata without a second request', async () => {
  const digest = 'b'.repeat(64);
  let requested = false;
  const harness = createHarness({ fetch: async () => { requested = true; } });
  try {
    const result = await harness.downloader.readExpectedSha256(
      { assets: [] },
      { name: 'Hearth-Setup.exe', digest: `sha256:${digest}` }
    );
    assert.equal(result, digest);
    assert.equal(requested, false);
  } finally {
    harness.cleanup();
  }
});

test('reads a checksum sidecar only from this project release', async () => {
  const digest = 'c'.repeat(64);
  let requestedUrl = null;
  const harness = createHarness({
    fetch: async (url) => {
      requestedUrl = url;
      return { ok: true, text: async () => `${digest}  Hearth-Setup.exe\n` };
    }
  });
  try {
    const result = await harness.downloader.readExpectedSha256({
      assets: [{
        name: 'Hearth-Setup.exe.sha256',
        browser_download_url: 'https://github.com/Averyyyx/Heath/releases/download/v0.1.0/Hearth-Setup.exe.sha256'
      }]
    }, { name: 'Hearth-Setup.exe' });
    assert.equal(result, digest);
    assert.equal(requestedUrl, 'https://github.com/Averyyyx/Heath/releases/download/v0.1.0/Hearth-Setup.exe.sha256');
  } finally {
    harness.cleanup();
  }
});

test('downloads an installer only after its exact size and SHA-256 are verified', async () => {
  const bytes = Buffer.alloc(4096, 7);
  const expectedHash = crypto.createHash('sha256').update(bytes).digest('hex');
  const harness = createHarness({ fetch: async () => responseFor(bytes) });
  try {
    const installerPath = await harness.downloader.downloadAndVerifyUpdate(assetFor(bytes), expectedHash, '0.1.0');
    assert.equal(fs.readFileSync(installerPath).equals(bytes), true);
    assert.equal(harness.statuses.at(-1)[0], 'downloaded');
    assert.equal(harness.statuses.at(-1)[3], 100);
  } finally {
    harness.cleanup();
  }
});

test('rejects an oversized response and removes the partial installer', async () => {
  const bytes = Buffer.alloc(4097, 9);
  const expectedHash = crypto.createHash('sha256').update(bytes).digest('hex');
  const harness = createHarness({ fetch: async () => responseFor(bytes, null) });
  try {
    await assert.rejects(
      harness.downloader.downloadAndVerifyUpdate(assetFor(Buffer.alloc(4096)), expectedHash, '0.1.0'),
      /больше данных/
    );
    assert.equal(fs.existsSync(path.join(harness.root, 'updates', 'Hearth-0.1.0-Setup.exe')), false);
  } finally {
    harness.cleanup();
  }
});

test('rejects a checksum mismatch and removes the downloaded installer', async () => {
  const bytes = Buffer.alloc(4096, 3);
  const harness = createHarness({ fetch: async () => responseFor(bytes) });
  try {
    await assert.rejects(
      harness.downloader.downloadAndVerifyUpdate(assetFor(bytes), '0'.repeat(64), '0.1.0'),
      /Контрольная сумма/
    );
    assert.equal(fs.existsSync(path.join(harness.root, 'updates', 'Hearth-0.1.0-Setup.exe')), false);
  } finally {
    harness.cleanup();
  }
});

test('honors skip even when a verified installer is already cached', async () => {
  const bytes = Buffer.alloc(4096, 5);
  const expectedHash = crypto.createHash('sha256').update(bytes).digest('hex');
  let requested = false;
  const harness = createHarness({
    fetch: async () => { requested = true; },
    skipRequested: () => true
  });
  try {
    const updatesDirectory = path.join(harness.root, 'updates');
    fs.mkdirSync(updatesDirectory, { recursive: true });
    fs.writeFileSync(path.join(updatesDirectory, 'Hearth-0.1.0-Setup.exe'), bytes);
    const result = await harness.downloader.downloadAndVerifyUpdate(assetFor(bytes), expectedHash, '0.1.0');
    assert.equal(result, null);
    assert.equal(requested, false);
    assert.equal(harness.statuses.at(-1)[0], 'skipped');
  } finally {
    harness.cleanup();
  }
});

test('refuses non-HTTPS installer URLs before making a request', async () => {
  let requested = false;
  const harness = createHarness({ fetch: async () => { requested = true; } });
  try {
    await assert.rejects(
      harness.downloader.downloadAndVerifyUpdate(assetFor(Buffer.alloc(4096), 'http://example.test/setup.exe'), 'a'.repeat(64), '0.1.0'),
      /HTTPS/
    );
    assert.equal(requested, false);
  } finally {
    harness.cleanup();
  }
});

test('refuses HTTPS assets hosted outside this repository', async () => {
  let requested = false;
  const harness = createHarness({ fetch: async () => { requested = true; } });
  try {
    await assert.rejects(
      harness.downloader.downloadAndVerifyUpdate(assetFor(Buffer.alloc(4096), 'https://attacker.example/setup.exe'), 'a'.repeat(64), '0.1.0'),
      /GitHub Releases/
    );
    assert.equal(requested, false);
  } finally {
    harness.cleanup();
  }
});

test('a user cancellation during the HTTP request is handled as a skipped update', async () => {
  let requestStarted = false;
  let skipRequested = false;
  const harness = createHarness({
    fetch: (_url, options) => new Promise((_resolve, reject) => {
      requestStarted = true;
      options.signal.addEventListener('abort', () => {
        reject(new DOMException('Aborted', 'AbortError'));
      }, { once: true });
    }),
    skipRequested: () => skipRequested
  });
  try {
    const pending = harness.downloader.downloadAndVerifyUpdate(assetFor(Buffer.alloc(4096)), 'a'.repeat(64), '0.1.0');
    for (let attempt = 0; attempt < 100 && !requestStarted; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal(requestStarted, true);
    skipRequested = true;
    harness.downloader.abortDownload();
    assert.equal(await pending, null);
    assert.equal(harness.statuses.at(-1)[0], 'skipped');
  } finally {
    harness.cleanup();
  }
});
