'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hearthDialog', Object.freeze({
  respond: (id, response) => {
    if (Number.isSafeInteger(id) && Number.isSafeInteger(response)) {
      ipcRenderer.send('hearth:dialog-response', { id, response });
    }
  }
}));
