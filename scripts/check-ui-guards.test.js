'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { findUiViolations, findMainWindowViolations } = require('./check-ui-guards');

test('renderer guard rejects native selects, alert, confirm, and title attributes', () => {
  const violations = findUiViolations([
    { path: 'src/renderer/src/Bad.tsx', content: '<select><option>Bad</option></select> alert("x");' },
    { path: 'src/renderer/src/Other.tsx', content: '<button title="native">Open</button> window.confirm("x")' }
  ]);
  assert.equal(violations.length, 3);
});

test('the themed Select implementation is the only allowed native select wrapper', () => {
  const violations = findUiViolations([
    { path: 'src/renderer/src/components/ui/index.tsx', content: '<select className="hr-select-native" />' }
  ]);
  assert.deepEqual(violations, []);
});

test('main process guard rejects native Electron message boxes and menus', () => {
  const violations = findMainWindowViolations([
    { path: 'src/main/bad-dialog.js', content: 'dialog.showMessageBox(window, {}); dialog.showErrorBox("Error", "x");' },
    { path: 'src/main/bad-menu.js', content: 'Menu.buildFromTemplate([]);' }
  ]);
  assert.equal(violations.length, 2);
});

test('custom BrowserWindow-based dialog and tray implementations remain allowed', () => {
  const violations = findMainWindowViolations([
    { path: 'src/main/windows/dialog-window.js', content: 'new BrowserWindow({ frame: false });' },
    { path: 'src/main/tray.js', content: 'new BrowserWindow({ frame: false });' }
  ]);
  assert.deepEqual(violations, []);
});
