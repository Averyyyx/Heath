'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createTrayService } = require('../src/main/tray');

function createFakeTray() {
  const tray = new EventEmitter();
  tray.setImage = (image) => { tray.image = image; };
  tray.setToolTip = (text) => { tray.tooltip = text; };
  tray.getBounds = () => ({ x: 1800, y: 1040, width: 24, height: 40 });
  return tray;
}

function createService({ tray, mainWindow, getCount = () => 0, setCount = () => {} }) {
  return createTrayService({
    app: { quit() {}, isQuitting: false },
    Tray: function Tray(image) { tray.setImage(image); return tray; },
    BrowserWindow: function BrowserWindow() { throw new Error('the menu window must not be created in these tests'); },
    ipcMain: { on() {} },
    screen: { getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
    getMainWindow: () => mainWindow,
    checkForUpdates() {},
    createTrayImage: (count) => 'tray-' + count,
    process: { platform: 'win32' },
    getNotificationCount: getCount,
    setNotificationCountState: setCount,
    trayMenuHtml: 'tray-menu.html',
    trayMenuPreload: 'tray-menu-preload.js'
  });
}

test('creates a Hearth tray and toggles the main window on tray click', () => {
  const tray = createFakeTray();
  let visible = false;
  const calls = [];
  const mainWindow = {
    show() { visible = true; calls.push('show'); },
    hide() { visible = false; calls.push('hide'); },
    focus() { calls.push('focus'); },
    isMinimized() { return false; },
    isVisible() { return visible; },
    isDestroyed() { return false; }
  };
  createService({ tray, mainWindow }).createTray();
  assert.equal(tray.tooltip, 'Hearth');
  assert.equal(tray.image, 'tray-0');
  tray.emit('click');
  assert.deepEqual(calls, ['show', 'focus']);
  tray.emit('click');
  assert.deepEqual(calls, ['show', 'focus', 'hide']);
});

test('clamps notification counts and updates the tray and Windows overlay', () => {
  const tray = createFakeTray();
  const overlays = [];
  const mainWindow = { isDestroyed: () => false, setOverlayIcon: (...args) => overlays.push(args) };
  let count = 0;
  const service = createTrayService({
    app: {}, Tray: function Tray(image) { tray.setImage(image); return tray; }, BrowserWindow: function BrowserWindow() {}, ipcMain: { on() {} }, screen: {},
    getMainWindow: () => mainWindow, checkForUpdates() {},
    createTrayImage: (value) => 'tray-' + value, createTaskbarOverlay: (value) => 'overlay-' + value,
    process: { platform: 'win32' }, getNotificationCount: () => count, setNotificationCountState: (value) => { count = value; }
  });
  service.createTray();
  service.setNotificationCount(100);
  assert.equal(count, 9);
  assert.equal(tray.image, 'tray-9');
  assert.equal(tray.tooltip, 'Hearth · 9 уведомлений');
  assert.equal(overlays.length, 1);
  service.setNotificationCount(-20);
  assert.equal(count, 0);
  assert.equal(tray.image, 'tray-0');
});
