'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (patch) => ipcRenderer.invoke('config:set', patch),
  pickClientTxt: () => ipcRenderer.invoke('pick-client-txt'),
  detectClientTxt: () => ipcRenderer.invoke('detect-client-txt'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  setClickThrough: (on) => ipcRenderer.invoke('set-click-through', on),
  resize: (w, h) => ipcRenderer.invoke('resize', w, h),
  quit: () => ipcRenderer.invoke('quit'),
  minimize: () => ipcRenderer.invoke('minimize'),
  onLog: (cb) => ipcRenderer.on('log:event', (_e, ev) => cb(ev)),
  onHotkey: (cb) => ipcRenderer.on('hotkey', (_e, action) => cb(action)),
  onCompass: (cb) => ipcRenderer.on('compass:state', (_e, st) => cb(st)),
  compassReady: () => ipcRenderer.send('compass:ready'),
  onCompassCursor: (cb) => ipcRenderer.on('compass:cursor', (_e, p) => cb(p)),
  onClickThrough: (cb) => ipcRenderer.on('click-through', (_e, on) => cb(on)),
  simulate: (ev) => ipcRenderer.invoke('simulate', ev),
  finderGet: (p) => ipcRenderer.invoke('finder:get', p),
  stagesList: () => ipcRenderer.invoke('stages:list'),
  lockHover: (on) => ipcRenderer.send('lock-hover', !!on),
  copyText: (t) => ipcRenderer.invoke('clipboard:write', t),
  guideOpen: (info) => ipcRenderer.invoke('guide:open', info),
  guideToggle: (info) => ipcRenderer.invoke('guide:toggle', info),
  guideClose: () => ipcRenderer.invoke('guide:close'),
  onGuideState: (cb) => ipcRenderer.on('guide:state', (_e, open) => cb(open))
});
