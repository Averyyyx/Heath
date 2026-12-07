'use strict';

function createDialogService({ BrowserWindow, ipcMain, getMainWindow, dialogHtml, dialogPreload }) {
  const pending = new Map();
  let nextId = 0;

  ipcMain.on('hearth:dialog-response', (event, payload) => {
    if (!payload || !Number.isSafeInteger(payload.id) || !Number.isSafeInteger(payload.response)) return;
    const record = pending.get(payload.id);
    if (!record || event.sender !== record.window.webContents) return;
    pending.delete(payload.id);
    record.resolve(payload.response);
    if (!record.window.isDestroyed()) record.window.close();
  });

  function showDialog({
    title, message, detail = '', buttons = ['Понятно'], defaultId = 0, cancelId = buttons.length - 1, type = 'info'
  }) {
    const id = ++nextId;
    const parentCandidate = getMainWindow();
    const parent = parentCandidate && !parentCandidate.isDestroyed() && parentCandidate.isVisible()
      ? parentCandidate : undefined;
    const window = new BrowserWindow({
      width: 468,
      height: detail ? 278 : 236,
      show: false,
      frame: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      modal: Boolean(parent),
      parent,
      alwaysOnTop: true,
      skipTaskbar: true,
      backgroundColor: '#211e1b',
      webPreferences: {
        preload: dialogPreload,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });

    return new Promise((resolve) => {
      pending.set(id, { window, resolve, cancelId });
      window.on('closed', () => {
        const record = pending.get(id);
        if (!record) return;
        pending.delete(id);
        record.resolve(cancelId);
      });
      const query = {
        id: String(id),
        title: String(title || 'Hearth'),
        message: String(message || ''),
        detail: String(detail || ''),
        buttons: JSON.stringify(buttons.map((button) => String(button))),
        defaultId: String(defaultId),
        cancelId: String(cancelId),
        type: String(type)
      };
      window.loadFile(dialogHtml, { query }).then(() => {
        if (window.isDestroyed()) return;
        window.show();
        window.focus();
      }).catch((error) => {
        console.error('Could not open Hearth dialog window:', error);
        const record = pending.get(id);
        if (record) {
          pending.delete(id);
          record.resolve(cancelId);
        }
        if (!window.isDestroyed()) window.close();
      });
    });
  }

  function showError(title, message) {
    return showDialog({ title, message, buttons: ['Понятно'], defaultId: 0, cancelId: 0, type: 'error' });
  }

  return { showDialog, showError };
}

module.exports = { createDialogService };
