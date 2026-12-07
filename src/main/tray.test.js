'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createTrayService } = require('./tray');

function setup() {
  const trayEvents = new Map();
  const ipcEvents = new Map();
  const windows = [];
  const state = { checks: 0, quits: 0, mainShown: 0, mainFocused: 0, overlay: 0 };
  const tray = {
    on: (event, handler) => trayEvents.set(event, handler),
    setToolTip() {},
    setImage() {},
    getBounds: () => ({ x: 900, y: 740, width: 24, height: 24 })
  };
  class FakeTray { constructor() { return tray; } }
  class FakeBrowserWindow {
    constructor(options) {
      this.options = options; this.events = new Map(); this.bounds = null; this.visible = false; this.destroyed = false;
      this.webContents = { id: windows.length + 1 };
      windows.push(this);
    }
    on(event, handler) { this.events.set(event, handler); }
    loadFile(file) { this.loadedFile = file; return Promise.resolve(); }
    setBounds(bounds) { this.bounds = bounds; }
    show() { this.visible = true; }
    hide() { this.visible = false; }
    focus() {}
    close() { this.destroyed = true; this.events.get('closed')?.(); }
    isDestroyed() { return this.destroyed; }
  }
  const mainWindow = {
    isDestroyed: () => false, isMinimized: () => false, isVisible: () => false,
    show: () => { state.mainShown += 1; }, focus: () => { state.mainFocused += 1; },
    setOverlayIcon: () => { state.overlay += 1; }
  };
  const service = createTrayService({
    app: { quit: () => { state.quits += 1; } }, Tray: FakeTray, BrowserWindow: FakeBrowserWindow,
    ipcMain: { on: (event, handler) => ipcEvents.set(event, handler) },
    screen: { getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1024, height: 768 } }) },
    getMainWindow: () => mainWindow,
    checkForUpdates: () => { state.checks += 1; },
    createTrayImage: (count) => 'tray:' + count,
    process: { platform: 'linux' },
    getNotificationCount: () => 0, setNotificationCountState() {},
    trayMenuHtml: '/app/src/main/tray-menu.html', trayMenuPreload: '/app/src/main/tray-menu-preload.js'
  });
  return { service, trayEvents, ipcEvents, windows, state, tray };
}

test('tray uses a Hearth window instead of Electron native context menus', async () => {
  const harness = setup();
  harness.service.createTray();
  assert.equal(typeof harness.tray.setContextMenu, 'undefined');
  harness.trayEvents.get('right-click')();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(harness.windows.length, 1);
  assert.equal(harness.windows[0].loadedFile, '/app/src/main/tray-menu.html');
  assert.equal(harness.windows[0].options.webPreferences.nodeIntegration, false);
  assert.equal(harness.windows[0].options.webPreferences.contextIsolation, true);
  assert.equal(harness.windows[0].visible, true);
  assert.ok(harness.windows[0].bounds.x >= 0);
  assert.ok(harness.windows[0].bounds.y >= 0);
});

test('tray actions are accepted only from the custom tray window', async () => {
  const harness = setup();
  harness.service.createTray();
  harness.trayEvents.get('right-click')();
  await Promise.resolve();
  await Promise.resolve();
  const handler = harness.ipcEvents.get('hearth:tray-action');
  handler({ sender: { id: 999 } }, 'quit');
  assert.equal(harness.state.quits, 0);
  handler({ sender: harness.windows[0].webContents }, 'updates');
  assert.equal(harness.state.checks, 1);
  assert.equal(harness.state.mainShown, 1);
  handler({ sender: harness.windows[0].webContents }, 'quit');
  assert.equal(harness.state.quits, 1);
});
