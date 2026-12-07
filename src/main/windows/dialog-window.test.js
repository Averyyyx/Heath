'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDialogService } = require('./dialog-window');

function setup() {
  const listeners = new Map();
  const windows = [];
  class FakeBrowserWindow {
    constructor(options) {
      this.options = options; this.handlers = new Map(); this.destroyed = false; this.visible = false;
      this.webContents = { id: windows.length + 1 }; windows.push(this);
    }
    on(event, handler) { this.handlers.set(event, handler); }
    loadFile(file, options) { this.file = file; this.query = options.query; return Promise.resolve(); }
    show() { this.visible = true; }
    focus() {}
    close() { this.destroyed = true; this.handlers.get('closed')?.(); }
    isDestroyed() { return this.destroyed; }
  }
  const parent = { isDestroyed: () => false, isVisible: () => true };
  const service = createDialogService({
    BrowserWindow: FakeBrowserWindow,
    ipcMain: { on: (event, handler) => listeners.set(event, handler) },
    getMainWindow: () => parent,
    dialogHtml: '/app/src/main/dialog.html',
    dialogPreload: '/app/src/main/dialog-preload.js'
  });
  return { service, listeners, windows };
}

test('custom dialog passes safe text through URL query and resolves button response', async () => {
  const { service, listeners, windows } = setup();
  const resultPromise = service.showDialog({
    title: 'Update Hearth',
    message: 'A new version is ready',
    detail: 'Close the app to install.',
    buttons: ['Install', 'Later'],
    defaultId: 0,
    cancelId: 1
  });
  await Promise.resolve();
  const window = windows[0];
  assert.equal(window.file, '/app/src/main/dialog.html');
  assert.equal(window.query.title, 'Update Hearth');
  assert.deepEqual(JSON.parse(window.query.buttons), ['Install', 'Later']);
  assert.equal(window.options.webPreferences.nodeIntegration, false);
  assert.equal(window.options.webPreferences.contextIsolation, true);
  assert.equal(window.visible, true);
  listeners.get('hearth:dialog-response')({ sender: { id: 999 } }, { id: Number(window.query.id), response: 0 });
  listeners.get('hearth:dialog-response')({ sender: window.webContents }, { id: Number(window.query.id), response: 1 });
  assert.equal(await resultPromise, 1);
});

test('closing a custom dialog resolves to its cancel response', async () => {
  const { service, windows } = setup();
  const resultPromise = service.showDialog({ title: 'Confirm', message: 'Continue?', buttons: ['Yes', 'No'], cancelId: 1 });
  await Promise.resolve();
  windows[0].close();
  assert.equal(await resultPromise, 1);
});

test('error helper uses a single Hearth acknowledgement action', async () => {
  const { service, listeners, windows } = setup();
  const resultPromise = service.showError('Hearth error', 'Something failed');
  await Promise.resolve();
  assert.equal(windows[0].query.type, 'error');
  assert.deepEqual(JSON.parse(windows[0].query.buttons), ['Понятно']);
  listeners.get('hearth:dialog-response')({ sender: windows[0].webContents }, { id: Number(windows[0].query.id), response: 0 });
  assert.equal(await resultPromise, 0);
});
