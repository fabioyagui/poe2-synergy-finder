const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('stashOverlay', {
  position: rect => ipcRenderer.send('stash-bounds', rect),
});
