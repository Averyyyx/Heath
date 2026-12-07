'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hearthTray', Object.freeze({
  action: (action) => {
    if (['open', 'updates', 'about', 'quit'].includes(action)) {
      ipcRenderer.send('hearth:tray-action', action);
    }
  }
}));
