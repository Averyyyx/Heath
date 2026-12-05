'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createStartupErrorWindow } = require('../src/main/windows/error-window');

test('startup error window escapes the error message and quits after the existing delay', () => {
  let options;
  let loadedUrl = '';
  let scheduled;
  class FakeWindow {
    constructor(value) { options = value; }
    loadURL(value) { loadedUrl = value; }
  }
  let quit = false;
  const window = createStartupErrorWindow({
    BrowserWindow: FakeWindow,
    app: { isPackaged: true, quit: () => { quit = true; } },
    serverUrl: 'http://127.0.0.1:4000/<script>alert(2)</script>',
    error: new Error('<script>alert(1)</script> & failed'),
    setTimeout: (callback, delay) => { scheduled = { callback, delay }; }
  });
  assert.ok(window instanceof FakeWindow);
  assert.equal(options.width, 600);
  assert.equal(options.height, 400);
  assert.equal(options.webPreferences.nodeIntegration, false);
  assert.equal(options.webPreferences.contextIsolation, true);
  assert.equal(scheduled.delay, 10000);
  const html = decodeURIComponent(loadedUrl);
  assert.match(html, /&lt;script&gt;alert\\(1\\)&lt;\\/script&gt; &amp; failed/);
  assert.match(html, /http:\\/\\/127\\.0\\.0\\.1:4000\\/&lt;script&gt;alert\\(2\\)&lt;\\/script&gt;/);
  scheduled.callback();
  assert.equal(quit, true);
});
