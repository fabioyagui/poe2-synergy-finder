'use strict';
// Janela do guia: so a barra superior e nossa; a pagina do Definitiv Guide vive numa WebContentsView sem preload.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('guide', {
  close: () => ipcRenderer.invoke('guide:close'),
  external: () => ipcRenderer.invoke('guide:external'),
  relayout: () => ipcRenderer.invoke('guide:relayout'),
  onInfo: (cb) => ipcRenderer.on('guide:info', (_e, info) => cb(info))
});
