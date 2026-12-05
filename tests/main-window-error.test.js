'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createMainWindow } = require('../src/main/windows/main-window');

test('main window load failure escapes both the error message and server URL', async () => {
  let fallbackUrl = '';
  class FakeWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.webContents = new EventEmitter();
      this.webContents.setWindowOpenHandler = () => {};
    }
    loadURL(url) {
      if (url.startsWith('data:')) {
        fallbackUrl = url;
        return Promise.resolve();
      }
      return Promise.reject(new Error('<script>alert(1)</script> & failed'));
    }
  }

  createMainWindow({
    BrowserWindow: FakeWindow,
    nativeImage: {},
    process: { platform: 'linux', env: {} },
    getDesktopIconPath: () => '',
    preloadPath: '/preload.js',
    serverUrl: 'http://127.0.0.1:4000/<script>alert(2)</script>',
    app: { isQuitting: false },
    shell: { openExternal: () => {} },
    dispatchDeepLink: () => {},
    getPendingUpdateNotice: () => null,
    onClosed: () => {}
  });

  await new Promise((resolve) => setImmediate(resolve));
  const html = decodeURIComponent(fallbackUrl);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; failed'));
  assert.ok(html.includes('http://127.0.0.1:4000/&lt;script&gt;alert(2)&lt;/script&gt;'));
});
