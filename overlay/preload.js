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
  // HUD mínimo (renderer/hud.js): recebe o estado do main
  onHud: (cb) => ipcRenderer.on('hud:state', (_e, st) => cb(st)),
  hudReady: () => ipcRenderer.send('hud:ready'),
  // módulo de gear sobre o jogo (renderer/gear.js): recebe o estado do main
  onGear: (cb) => ipcRenderer.on('gear:state', (_e, st) => cb(st)),
  gearReady: () => ipcRenderer.send('gear:ready'),
  // cartão da rotação sobre o jogo (renderer/rot.js): recebe o estado do main
  onRot: (cb) => ipcRenderer.on('rot:state', (_e, st) => cb(st)),
  rotReady: () => ipcRenderer.send('rot:ready'),
  // faixa das cores do filtro sobre o jogo (renderer/filtro.js): recebe o estado do main
  onFiltro: (cb) => ipcRenderer.on('filtro:state', (_e, st) => cb(st)),
  onFiltroCursor: (cb) => ipcRenderer.on('filtro:cursor', (_e, pt) => cb(pt)),
  filtroReady: () => ipcRenderer.send('filtro:ready'),
  // a regex que a barra do painel mostra (o modo escolhido nela): o HUD mostra a mesma e Ctrl+Alt+R copia
  regexCurrent: (r) => ipcRenderer.send('regex:current', r),
  onClickThrough: (cb) => ipcRenderer.on('click-through', (_e, on) => cb(on)),
  simulate: (ev) => ipcRenderer.invoke('simulate', ev),
  finderGet: (p) => ipcRenderer.invoke('finder:get', p),
  finderPost: (p, body) => ipcRenderer.invoke('finder:post', p, body),
  readClipboard: () => ipcRenderer.invoke('clipboard:read'),
  guideFetch: (url) => ipcRenderer.invoke('guide:fetch', url),
  reloadAll: () => ipcRenderer.invoke('app:reload'),
  // pasta Builds do PoB 2: `Snapshot*.xml` novo ou salvo de novo (main.js vigia a pasta) e onde ela fica
  onSnapshotChanged: (cb) => ipcRenderer.on('snapshot:changed', (_e, info) => cb(info)),
  pobBuildsDir: () => ipcRenderer.invoke('pob:builds-dir'),
  stagesList: () => ipcRenderer.invoke('stages:list'),
  lockHover: (on) => ipcRenderer.send('lock-hover', !!on),
  copyText: (t) => ipcRenderer.invoke('clipboard:write', t),
  guideOpen: (info) => ipcRenderer.invoke('guide:open', info),
  guideToggle: (info) => ipcRenderer.invoke('guide:toggle', info),
  guideClose: () => ipcRenderer.invoke('guide:close'),
  onGuideState: (cb) => ipcRenderer.on('guide:state', (_e, open) => cb(open)),
  // painel do 2º monitor: a janela principal manda um retrato do estado (panelSync); o painel recebe (onPanelState)
  // e devolve comandos (panelCmd -> onPanelCmd na principal). config:changed avisa a principal de mudanças feitas no painel.
  panelSync: (snap) => ipcRenderer.send('panel:sync', snap),
  panelReady: () => ipcRenderer.send('panel:ready'),
  onPanelState: (cb) => ipcRenderer.on('panel:state', (_e, st) => cb(st)),
  panelCmd: (cmd) => ipcRenderer.send('panel:cmd', cmd),
  onPanelCmd: (cb) => ipcRenderer.on('panel:cmd', (_e, cmd) => cb(cmd)),
  onConfigChanged: (cb) => ipcRenderer.on('config:changed', (_e, c) => cb(c)),
  panelToggle: (force) => ipcRenderer.invoke('panel:toggle', force),
  panelMaximize: () => ipcRenderer.invoke('panel:maximize'),
  panelMinimize: () => ipcRenderer.invoke('panel:minimize'),
  appQuit: () => ipcRenderer.invoke('app:quit')
});
