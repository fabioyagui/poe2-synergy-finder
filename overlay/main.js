'use strict';
const { app, BrowserWindow, WebContentsView, globalShortcut, ipcMain, screen, dialog, shell, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { loadConfig, saveConfig, detectClientTxt, FINDER_ROOT_DEFAULT } = require('./src/config');
const LogWatcher = require('./src/logwatcher');

// dev: --userdata=<pasta> roda com outra config (screenshot sem mexer no progresso salvo do jogador)
{ const u = process.argv.find((a) => a.startsWith('--userdata=')); if (u) app.setPath('userData', path.resolve(u.slice(11))); }

let win = null;
let config = loadConfig();
let clickThrough = false;
const watcher = new LogWatcher((ev) => {
  if (ev.type === 'status') lastStatus = ev;
  if (ev.type === 'replay') lastReplay = ev;
  compassOnLog(ev);
  if (win && !win.isDestroyed()) win.webContents.send('log:event', ev);
  if (panelWin && !panelWin.isDestroyed() && panelReady) panelWin.webContents.send('log:event', ev);
});

const argv = process.argv.slice(1);
const flag = (name) => { const f = argv.find(a => a.startsWith('--' + name)); if (!f) return null; const i = f.indexOf('='); return i >= 0 ? f.slice(i + 1) : true; };
const SCREENSHOT = flag('screenshot');
const FAKE_LOG = flag('log');
const SHOT_DELAY = parseInt(flag('shotdelay') || '2500', 10);
const EXEC = flag('exec');
const PANEL_EXEC = flag('panelexec');   // dev: JS a rodar no painel antes do screenshot
const PANEL_WAIT = parseInt(flag('panelwait') || '700', 10);   // dev: ms entre o --panelexec e a captura (o Consertar leva segundos)
// dev: na captura, as janelas de dentro do jogo (overlay, bússola, guia) ficam fechadas, a menos que se peça --overlayshot
// (pedido do autor, 2026-12-05: o painel é a tela principal; a overlay não deve aparecer nem nos testes)
const HIDE_INGAME = !!SCREENSHOT && !flag('overlayshot');
// Ctrl+Alt+Z (toggleAll): esconde tudo o que fica sobre o jogo (overlay, guia, bússola, HUD, gear) sem mexer no que
// cada peça tem ligado; apertar de novo devolve cada uma como estava. Vale só nesta sessão: reabrir o programa mostra tudo.
let ingameHidden = false;
const inGameOff = () => HIDE_INGAME || ingameHidden;
const COMPASS_MARKS = parseInt(flag('compassidx') || '0', 10);   // dev: marco inicial da bússola no screenshot
const COMPASS_CURSOR = (() => { const m = /^(\d+),(\d+)$/.exec(flag('compasscursor') || ''); return m ? { x: +m[1], y: +m[2] } : null; })();   // dev: cursor fixo no screenshot
const COMPASS_SIZE = SCREENSHOT ? { x: 0, y: 0, width: 1920, height: 1080 } : null;   // dev: JS to run in the page before the screenshot
let lastStatus = null;
let lastReplay = null;

// Transparent + frameless windows misbehave with GPU compositing on some Windows setups.
app.disableHardwareAcceleration();

function createWindow() {
  const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;
  const b = config.bounds || { x: sw - 460, y: 60, width: 440, height: 640 };
  // keep window on screen
  b.x = Math.max(0, Math.min(b.x, sw - 100));
  b.y = Math.max(0, Math.min(b.y, sh - 100));

  win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    minWidth: 300, minHeight: 200,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    hasShadow: false,
    fullscreenable: false,
    title: 'PoE2 Rush Overlay',
    // escondida por padrão (o painel do 2º monitor é a tela principal); segue rodando: é ela que lê a rota e alimenta o painel
    show: SCREENSHOT ? !HIDE_INGAME : config.overlayShown !== false,
    webPreferences: {
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  const saveBounds = () => { if (!win) return; config.bounds = win.getBounds(); saveConfig(config); };
  win.on('moved', saveBounds);
  win.on('resized', saveBounds);
  win.on('closed', () => { win = null; guideClose(); if (compassWin) compassWin.close(); if (hudWin) hudWin.close(); if (gearWin) gearWin.close(); if (rotWin) rotWin.close(); if (filtroWin) filtroWin.close(); if (panelWin) panelWin.close(); });
  win.on('restore', () => {
    win.setSkipTaskbar(true);
    win.setAlwaysOnTop(true, 'screen-saver');
    if (guideWin) { guideWin.show(); guideWin.setAlwaysOnTop(true, 'screen-saver'); }
  });

  win.webContents.on('did-finish-load', () => {
    if (lastStatus) win.webContents.send('log:event', lastStatus);
    if (lastReplay) win.webContents.send('log:event', lastReplay);
    if (SCREENSHOT) {
      setTimeout(async () => {
        try {
          if (EXEC) { await win.webContents.executeJavaScript(EXEC); await new Promise((r) => setTimeout(r, 700)); }
          const out = typeof SCREENSHOT === 'string' ? SCREENSHOT : path.join(app.getPath('temp'), 'poe2-rush-overlay.png');
          if (HIDE_INGAME) console.log('overlay fechada na captura (sem --overlayshot): só o painel');
          else fs.writeFileSync(out, (await win.webContents.capturePage()).toPNG());
          if (guideView && !HIDE_INGAME) {   // dev: a janela do guia tambem, pagina e barra em separado
            await new Promise((r) => setTimeout(r, 3500));
            fs.writeFileSync(out.replace(/\.png$/i, '') + '-guide.png', (await guideView.webContents.capturePage()).toPNG());
            fs.writeFileSync(out.replace(/\.png$/i, '') + '-guidebar.png', (await guideWin.webContents.capturePage()).toPNG());
          }
          if (compassWin && !HIDE_INGAME) {   // dev: a bússola também
            for (let i = 0; i < COMPASS_MARKS; i++) compassStep(1);
            await new Promise((r) => setTimeout(r, 600));
            fs.writeFileSync(out.replace(/\.png$/i, '') + '-compass.png', (await compassWin.webContents.capturePage()).toPNG());
          }
          if (hudWin) {   // dev: o HUD também (na captura ele desenha fora da tela: offscreen)
            await new Promise((r) => setTimeout(r, 500));
            fs.writeFileSync(out.replace(/\.png$/i, '') + '-hud.png', (await hudWin.webContents.capturePage()).toPNG());
          }
          if (gearWin) {   // dev: o módulo de gear também (offscreen na captura)
            await new Promise((r) => setTimeout(r, 300));
            fs.writeFileSync(out.replace(/\.png$/i, '') + '-gear.png', (await gearWin.webContents.capturePage()).toPNG());
          }
          if (rotWin) {   // dev: o cartão da rotação também (offscreen na captura)
            await new Promise((r) => setTimeout(r, 300));
            fs.writeFileSync(out.replace(/\.png$/i, '') + '-rot.png', (await rotWin.webContents.capturePage()).toPNG());
          }
          if (filtroWin) {   // dev: a faixa das cores do filtro também (offscreen na captura)
            await new Promise((r) => setTimeout(r, 300));
            fs.writeFileSync(out.replace(/\.png$/i, '') + '-filtro.png', (await filtroWin.webContents.capturePage()).toPNG());
          }
          if (panelWin) {   // dev: o painel do 2º monitor também
            if (PANEL_EXEC) { await panelWin.webContents.executeJavaScript(PANEL_EXEC); await new Promise((r) => setTimeout(r, PANEL_WAIT)); }
            fs.writeFileSync(out.replace(/\.png$/i, '') + '-panel.png', (await panelWin.webContents.capturePage()).toPNG());
          }
          console.log('screenshot saved: ' + out);
        } catch (e) { console.error(e); }
        app.quit();
      }, SHOT_DELAY);
    }
  });
}

function registerHotkeys() {
  globalShortcut.unregisterAll();
  const hk = config.hotkeys || {};
  const bind = (accel, action) => {
    if (!accel) return;
    try {
      globalShortcut.register(accel, () => {
        if (action === 'toggleVisible') { toggleVisible(); return; }
        if (action === 'toggleAll') { toggleAll(); return; }
        if (action === 'toggleClickThrough') { setClickThrough(!clickThrough); return; }
        if (action === 'compassNext') { compassStep(1); return; }
        if (action === 'compassPrev') { compassStep(-1); return; }
        if (action === 'togglePanel') { togglePanel(); return; }
        if (action === 'toggleGear') { config.gear = { ...(config.gear || {}), on: !(config.gear && config.gear.on !== false) }; saveConfig(config); sendGear(); if (win && !win.isDestroyed()) win.webContents.send('config:changed', config); return; }
        if (action === 'toggleRot') { config.rot = { ...(config.rot || {}), on: !(config.rot && config.rot.on !== false) }; saveConfig(config); sendRot(); if (win && !win.isDestroyed()) win.webContents.send('config:changed', config); return; }
        if (action === 'toggleFiltro') { config.filtro = { ...(config.filtro || {}), on: !(config.filtro && config.filtro.on !== false) }; saveConfig(config); sendFiltro(); if (win && !win.isDestroyed()) win.webContents.send('config:changed', config); return; }
        if (action === 'toggleFiltroHover') { toggleFiltroHover(); return; }
        if (action === 'toggleFiltroDetalhe') { const f = config.filtro || {}; config.filtro = { ...f, on: true, detalhe: !(f.on !== false && f.detalhe) }; saveConfig(config); sendFiltro(); if (win && !win.isDestroyed()) win.webContents.send('config:changed', config); return; }
        if (action === 'toggleHud') { config.hud = { ...(config.hud || {}), on: !(config.hud && config.hud.on !== false) }; saveConfig(config); sendHud(); if (win && !win.isDestroyed()) win.webContents.send('config:changed', config); return; }
        if (action === 'copyRegex') { if (currentRx && currentRx.rx) { clipboard.writeText(currentRx.rx); rxCopiedAt = Date.now(); sendHud(); setTimeout(sendHud, 2600); } return; }
        if (action === 'toggleCompass') { config.compass = { ...(config.compass || {}), on: !(config.compass && config.compass.on !== false) }; saveConfig(config); sendCompass(); return; }
        if (win) win.webContents.send('hotkey', action);
      });
    } catch (e) { console.error('hotkey failed', accel, e.message); }
  };
  for (const [action, accel] of Object.entries(hk)) bind(accel, action);
}

function toggleVisible() {
  if (!win) return;
  if (ingameHidden) { config.overlayShown = true; saveConfig(config); toggleAll(); return; }
  if (win.isVisible()) { win.hide(); if (guideWin) guideWin.hide(); if (compassWin) compassWin.hide(); }
  else { win.show(); win.setAlwaysOnTop(true, 'screen-saver'); if (guideWin) { guideWin.show(); guideWin.setAlwaysOnTop(true, 'screen-saver'); } if (compassWin) { compassWin.showInactive(); compassWin.setAlwaysOnTop(true, 'screen-saver'); } }
  config.overlayShown = win.isVisible(); saveConfig(config);
}

function toggleAll() {
  ingameHidden = !ingameHidden;
  const shown = !ingameHidden && config.overlayShown !== false && !HIDE_INGAME;
  if (win && !win.isDestroyed()) {
    if (shown) { win.show(); win.setAlwaysOnTop(true, 'screen-saver'); } else win.hide();
    if (guideWin && !guideWin.isDestroyed()) { if (shown) { guideWin.show(); guideWin.setAlwaysOnTop(true, 'screen-saver'); } else guideWin.hide(); }
  }
  syncCompassWindow(); syncHudWindow(); syncGearWindow(); syncRotWindow(); syncFiltroWindow();
}

function setClickThrough(on) {
  clickThrough = !!on;
  if (!win) return;
  // forward:true keeps receiving mouse-move so the renderer can still show hover state
  win.setIgnoreMouseEvents(clickThrough, { forward: true });
  if (guideWin) guideWin.setIgnoreMouseEvents(clickThrough, { forward: true });
  win.webContents.send('click-through', clickThrough);
}

// ---- Bússola: janela de tela cheia, transparente, que nunca recebe clique nem foco ----
// Mostra a seta e o trilho de marcos da zona atual (renderer/data/nav.js). A zona vem do Client.txt; o marco atual
// avança com o atalho "achei" (compassNext) e volta com compassPrev. O marco de cada zona fica lembrado nesta
// sessão (ir à cidade e voltar não zera); personagem novo (The Riverbank) zera tudo.
let compassWin = null;
let compassReady = false;
const compass = { area: null, idx: {} };
// nº de marcos por zona: data/nav.js é um arquivo de página (window.NAV); aqui só se lê o tamanho de cada lista
const NAV_LEN = (() => { try { const w = {}; new Function('window', fs.readFileSync(path.join(__dirname, 'renderer', 'data', 'nav.js'), 'utf8'))(w); return Object.fromEntries(Object.entries(w.NAV || {}).map(([k, v]) => [k, v.length])); } catch (e) { console.error('nav.js', e.message); return {}; } })();
function compassState() {
  const c = config.compass || {};
  return { on: c.on !== false, side: c.side || 'left', area: compass.area, idx: compass.idx[compass.area] || 0, hotkeys: config.hotkeys || {}, guide: config.buildGuide || null };
}
// a janela da bússola só existe na tela do jogo quando a bússola está ligada (Ctrl+Alt+B, ⚙); desligada, nem transparente fica
function syncCompassWindow() {
  if (!compassWin || compassWin.isDestroyed()) return;
  if (compassState().on && !inGameOff()) { if (!compassWin.isVisible()) { compassWin.showInactive(); compassWin.setAlwaysOnTop(true, 'screen-saver'); } }
  else if (compassWin.isVisible()) compassWin.hide();
}
function sendCompass() { if (compassWin && !compassWin.isDestroyed() && compassReady) compassWin.webContents.send('compass:state', compassState()); syncCompassWindow(); sendPanel(); }
function compassOnLog(ev) {
  const zone = (z) => { if (z.areaId === LogWatcher.START_AREA) compass.idx = {}; compass.area = z.areaId; };
  if (ev.type === 'replay') { compass.idx = {}; (ev.events || []).forEach((e) => { if (e.type === 'zone') zone(e); }); sendCompass(); }
  else if (ev.type === 'zone') { zone(ev); sendCompass(); }
}
function compassStep(d) {
  if (!compass.area) return;
  compass.idx[compass.area] = Math.max(0, Math.min((compass.idx[compass.area] || 0) + d, NAV_LEN[compass.area] || 0));   // no teto = zona concluída
  sendCompass();
}
function createCompass() {
  const ref = (win && !win.isDestroyed()) ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay();
  const b = COMPASS_SIZE || ref.bounds;
  compassWin = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false, transparent: true, backgroundColor: '#00000000', alwaysOnTop: true, skipTaskbar: true,
    resizable: false, movable: false, focusable: false, hasShadow: false, fullscreenable: false, show: false,
    title: 'PoE2 Rush Overlay: bússola',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  compassWin.setIgnoreMouseEvents(true);
  compassWin.setAlwaysOnTop(true, 'screen-saver');
  compassWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  compassWin.loadFile(path.join(__dirname, 'renderer', 'compass.html'));
  compassWin.once('ready-to-show', () => { if (compassWin && compassState().on && !inGameOff()) compassWin.showInactive(); });
  compassWin.on('closed', () => { compassWin = null; compassReady = false; });
}
ipcMain.on('compass:ready', () => { compassReady = true; sendCompass(); });

// ---- HUD mínimo: uma linha na borda da tela do jogo (2026-12-07, ideia tirada do Guia do Exilado) ----
// Ato · área · próximo passo · bônus permanente da área · regex da loja · totais dos bônus. A janela é igual à da
// bússola (tela cheia, transparente, nunca recebe clique nem foco); a página (renderer/hud.js) desenha só a linha.
// O estado é o retrato que a principal manda ao painel (`panel:sync`), enxuto, mais a bússola e a config do HUD;
// vai a cada sendPanel, então o HUD acompanha mesmo com o painel fechado.
let hudWin = null;
let hudReady = false;
function hudState() {
  const h = config.hud || {};
  return { on: h.on !== false, pos: h.pos || 'bottom', size: h.size || 1, opacity: h.opacity == null ? 0.85 : h.opacity, lift: h.lift == null ? null : h.lift, shift: h.shift == null ? null : h.shift, tips: h.tips !== false, rotate: h.rotate == null ? 15 : h.rotate, regex: h.regex !== false, hotkeys: config.hotkeys || {} };
}
function hudSnap(s) {
  if (!s) return null;
  return { idx: s.idx, stepId: s.stepId, lastArea: s.lastArea, lastZone: s.lastZone, playerLevel: s.playerLevel, points: s.points || 0, cfg: s.cfg,
    build: { stages: (s.build || {}).stages || null }, rx: { list: (s.rx || {}).list || [] } };
}
function syncHudWindow() {
  if (!hudWin || hudWin.isDestroyed()) return;
  if (hudState().on && !inGameOff()) { if (!hudWin.isVisible()) { hudWin.showInactive(); hudWin.setAlwaysOnTop(true, 'screen-saver'); } }
  else if (hudWin.isVisible()) hudWin.hide();
}
// a regex da barra do painel (o modo escolhido lá): uma só fonte para o painel, o HUD e o Ctrl+Alt+R (2026-12-07)
let currentRx = null;
let rxCopiedAt = 0;
ipcMain.on('regex:current', (_e, r) => { if (JSON.stringify(r) !== JSON.stringify(currentRx)) { currentRx = r; sendHud(); } });
function sendHud() {
  if (hudWin && !hudWin.isDestroyed() && hudReady) hudWin.webContents.send('hud:state', { hud: hudState(), snap: hudSnap(panelSnap), compass: compassState(), rx: currentRx, copiada: Date.now() - rxCopiedAt < 2500 });
  syncHudWindow();
}
function createHud() {
  const ref = (win && !win.isDestroyed()) ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay();
  const b = COMPASS_SIZE || ref.bounds;
  hudWin = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false, transparent: true, backgroundColor: '#00000000', alwaysOnTop: true, skipTaskbar: true,
    resizable: false, movable: false, focusable: false, hasShadow: false, fullscreenable: false, show: false,
    title: 'PoE2 Rush Overlay: HUD',
    // na captura de dev (HIDE_INGAME) a janela não aparece na tela: desenha fora dela (offscreen) só para o PNG
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: HIDE_INGAME }
  });
  hudWin.setIgnoreMouseEvents(true);
  hudWin.setAlwaysOnTop(true, 'screen-saver');
  hudWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  hudWin.loadFile(path.join(__dirname, 'renderer', 'hud.html'));
  hudWin.once('ready-to-show', () => { if (hudWin && hudState().on && !inGameOff()) hudWin.showInactive(); });
  hudWin.on('closed', () => { hudWin = null; hudReady = false; });
}
ipcMain.on('hud:ready', () => { hudReady = true; sendHud(); });

// ---- Módulo de gear sobre o jogo (renderer/gear.js, 2026-12-10): a tabela de gear da build (gear-lib.js) num cartão
// na borda da tela, no molde do HUD: nunca recebe clique, offscreen na captura de dev. O estado leva, além do retrato
// do painel, os itens equipados da ficha (vermelho = a peça está atrás da base que já cai) e a classe detectada.
let gearWin = null;
let gearReady = false;
function gearState() {
  const g = config.gear || {};
  return { on: g.on !== false, pos: g.pos || 'right', top: g.top == null ? 260 : g.top, size: g.size || 1, opacity: g.opacity == null ? 0.88 : g.opacity, hotkeys: config.hotkeys || {} };
}
function gearSnap(s) {
  if (!s) return null;
  const f = (s.ficha || {}).data || null;
  return { ...hudSnap(s), cls: s.cls || null, build: { stages: (s.build || {}).stages || null }, ficha: f ? { equipamento: f.equipamento || [], personagem: f.personagem || null } : null };
}
function syncGearWindow() {
  if (!gearWin || gearWin.isDestroyed()) return;
  if (gearState().on && !inGameOff()) { if (!gearWin.isVisible()) { gearWin.showInactive(); gearWin.setAlwaysOnTop(true, 'screen-saver'); } }
  else if (gearWin.isVisible()) gearWin.hide();
}
function sendGear() {
  if (gearWin && !gearWin.isDestroyed() && gearReady) gearWin.webContents.send('gear:state', { gear: gearState(), snap: gearSnap(panelSnap) });
  syncGearWindow();
}
function createGear() {
  const ref = (win && !win.isDestroyed()) ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay();
  const b = COMPASS_SIZE || ref.bounds;
  gearWin = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false, transparent: true, backgroundColor: '#00000000', alwaysOnTop: true, skipTaskbar: true,
    resizable: false, movable: false, focusable: false, hasShadow: false, fullscreenable: false, show: false,
    title: 'PoE2 Rush Overlay: Gear',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: HIDE_INGAME }
  });
  gearWin.setIgnoreMouseEvents(true);
  gearWin.setAlwaysOnTop(true, 'screen-saver');
  gearWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  gearWin.loadFile(path.join(__dirname, 'renderer', 'gear.html'));
  gearWin.once('ready-to-show', () => { if (gearWin && gearState().on && !inGameOff()) gearWin.showInactive(); });
  gearWin.on('closed', () => { gearWin = null; gearReady = false; });
}
ipcMain.on('gear:ready', () => { gearReady = true; sendGear(); });
// ---- Cartão da rotação sobre o jogo (renderer/rot.js, 2026-12-12): a ordem dos botões do guia de build escolhido
// (`rot` em guides.js). Mesmo molde do gear: nunca recebe clique, offscreen na captura de dev. Ctrl+Alt+Y liga/desliga.
let rotWin = null;
let rotReady = false;
function rotState() {
  const r = config.rot || {};
  return { on: r.on !== false, pos: r.pos || 'left', top: r.top == null ? 300 : r.top, size: r.size || 1, opacity: r.opacity == null ? 0.88 : r.opacity, hotkeys: config.hotkeys || {} };
}
function syncRotWindow() {
  if (!rotWin || rotWin.isDestroyed()) return;
  if (rotState().on && !inGameOff()) { if (!rotWin.isVisible()) { rotWin.showInactive(); rotWin.setAlwaysOnTop(true, 'screen-saver'); } }
  else if (rotWin.isVisible()) rotWin.hide();
}
function sendRot() {
  if (rotWin && !rotWin.isDestroyed() && rotReady) rotWin.webContents.send('rot:state', { rot: rotState(), guide: config.buildGuide || null });
  syncRotWindow();
}
function createRot() {
  const ref = (win && !win.isDestroyed()) ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay();
  const b = COMPASS_SIZE || ref.bounds;
  rotWin = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false, transparent: true, backgroundColor: '#00000000', alwaysOnTop: true, skipTaskbar: true,
    resizable: false, movable: false, focusable: false, hasShadow: false, fullscreenable: false, show: false,
    title: 'PoE2 Rush Overlay: Rotação',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: HIDE_INGAME }
  });
  rotWin.setIgnoreMouseEvents(true);
  rotWin.setAlwaysOnTop(true, 'screen-saver');
  rotWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  rotWin.loadFile(path.join(__dirname, 'renderer', 'rot.html'));
  rotWin.once('ready-to-show', () => { if (rotWin && rotState().on && !inGameOff()) rotWin.showInactive(); });
  rotWin.on('closed', () => { rotWin = null; rotReady = false; });
}
ipcMain.on('rot:ready', () => { rotReady = true; sendRot(); });
// ---- Faixa das cores do filtro sobre o jogo (renderer/filtro.js, 2026-12-20, pedido do autor): cola de uma linha no
// espaço livre do rodapé (entre os flasks e a barra de skills) com a escala do filtro Fubearly-escala: azul = vale
// pouco, vermelho = vale mais. Mesmo molde do gear: nunca recebe clique, offscreen na captura. Ctrl+Alt+F liga/desliga.
let filtroWin = null;
let filtroReady = false;
let filtroAjuste = !!flag('filtroaj');   // janela de ajuste do painel aberta: a faixa aparece com moldura e medidas, mesmo desligada
function filtroState() {
  const f = config.filtro || {};
  return { on: f.on !== false || filtroAjuste, ajuste: filtroAjuste, hover: f.hover !== false, detalhe: !!f.detalhe || !!flag('filtrodet'), bottom: f.bottom == null ? 21 : f.bottom, center: f.center == null ? 0.5172 : f.center, width: f.width || 820, size: f.size || 1, opacity: f.opacity == null ? 0.92 : f.opacity, hotkeys: config.hotkeys || {} };
}
function syncFiltroWindow() {
  if (!filtroWin || filtroWin.isDestroyed()) return;
  if (filtroState().on && !inGameOff()) { if (!filtroWin.isVisible()) { filtroWin.showInactive(); filtroWin.setAlwaysOnTop(true, 'screen-saver'); } }
  else if (filtroWin.isVisible()) filtroWin.hide();
}
function sendFiltro() {
  if (filtroWin && !filtroWin.isDestroyed() && filtroReady) filtroWin.webContents.send('filtro:state', { filtro: filtroState() });
  syncFiltroWindow();
}
function createFiltro() {
  const ref = (win && !win.isDestroyed()) ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay();
  const b = COMPASS_SIZE || ref.bounds;
  filtroWin = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false, transparent: true, backgroundColor: '#00000000', alwaysOnTop: true, skipTaskbar: true,
    resizable: false, movable: false, focusable: false, hasShadow: false, fullscreenable: false, show: false,
    title: 'PoE2 Rush Overlay: Filtro',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: HIDE_INGAME }
  });
  filtroWin.setIgnoreMouseEvents(true);
  filtroWin.setAlwaysOnTop(true, 'screen-saver');
  filtroWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  filtroWin.loadFile(path.join(__dirname, 'renderer', 'filtro.html'));
  filtroWin.once('ready-to-show', () => { if (filtroWin && filtroState().on && !inGameOff()) filtroWin.showInactive(); });
  filtroWin.on('closed', () => { filtroWin = null; filtroReady = false; });
}
ipcMain.on('filtro:ready', () => { filtroReady = true; sendFiltro(); });
// modo ativo da faixa (filtro.hover): a janela não recebe o mouse, então o main avisa onde o cursor está e a página
// abre a tabela quando ele passa por cima. Bloqueado (hover: false) não manda nada.
let filtroCursor = '';
setInterval(() => {
  if (!filtroWin || filtroWin.isDestroyed() || !filtroReady || !(filtroWin.isVisible() || HIDE_INGAME)) return;
  const st = filtroState(); if (!st.on || !st.hover) return;
  const b = filtroWin.getBounds();
  const p = COMPASS_CURSOR || screen.getCursorScreenPoint();
  const key = (p.x - b.x) + ',' + (p.y - b.y);
  if (key === filtroCursor) return;
  filtroCursor = key;
  filtroWin.webContents.send('filtro:cursor', { x: p.x - b.x, y: p.y - b.y });
}, 100);
function toggleFiltroHover() { const f = config.filtro || {}; config.filtro = { ...f, hover: f.hover === false }; filtroCursor = ''; saveConfig(config); sendFiltro(); if (win && !win.isDestroyed()) win.webContents.send('config:changed', config); }
// A janela da bússola não recebe o mouse, então o main avisa onde o cursor está: a página apaga o trilho ou a
// seta enquanto o cursor estiver em cima (ex.: inventário aberto por baixo do trilho).
let compassCursor = '';
setInterval(() => {
  if (!compassWin || compassWin.isDestroyed() || !compassReady || !compassWin.isVisible()) return;
  const b = compassWin.getBounds();
  const p = COMPASS_CURSOR || screen.getCursorScreenPoint();
  const key = (p.x - b.x) + ',' + (p.y - b.y);
  if (key === compassCursor) return;
  compassCursor = key;
  compassWin.webContents.send('compass:cursor', { x: p.x - b.x, y: p.y - b.y });
}, 120);

// ---- Painel do 2º monitor: janela normal (com barra de tarefas), de tela cheia no monitor em que o overlay NÃO está ----
// A janela principal (renderer/app.js) continua dona do estado (passo, zona, nível, builds): a cada render ela manda um
// retrato por `panel:sync`, o main junta o estado da bússola e repassa ao painel; o painel devolve comandos
// (`panel:cmd`: próximo passo, pular para um passo, recarregar) para a principal. O ✕ do painel encerra o programa
// (`app:quit`); Ctrl+Alt+P e a opção em ⚙ escondem e reabrem o painel sem encerrar.
let panelWin = null;
let panelReady = false;
let panelSnap = null;
function panelDisplay() {
  const all = screen.getAllDisplays();
  const mine = (win && !win.isDestroyed()) ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay();
  return all.find((d) => d.id !== mine.id) || mine;
}
function sendPanel() {
  sendHud();
  sendGear();
  sendRot();
  sendFiltro();
  if (!panelWin || panelWin.isDestroyed() || !panelReady || !panelSnap) return;
  panelWin.webContents.send('panel:state', { ...panelSnap, compass: compassState() });
}
function createPanel() {
  if (panelWin) { panelWin.show(); return; }
  const d = panelDisplay();
  const saved = config.panel && config.panel.bounds;
  const inside = saved && screen.getAllDisplays().some((x) => saved.x >= x.bounds.x - 40 && saved.x < x.bounds.x + x.bounds.width && saved.y >= x.bounds.y - 40 && saved.y < x.bounds.y + x.bounds.height);
  const b = SCREENSHOT ? { x: 0, y: 0, width: 1920, height: 1080 } : inside ? saved : d.workArea;
  panelWin = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height, minWidth: 900, minHeight: 560,
    frame: false, backgroundColor: '#0e1014', show: false, title: 'PoE2 Rush: painel',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  panelWin.setMenuBarVisibility(false);
  panelWin.loadFile(path.join(__dirname, 'renderer', 'panel.html'));
  const save = () => { if (!panelWin || panelWin.isMaximized()) return; config.panel = { ...(config.panel || {}), bounds: panelWin.getBounds() }; saveConfig(config); };
  panelWin.on('moved', save);
  panelWin.on('resized', save);
  panelWin.on('closed', () => { panelWin = null; panelReady = false; });
  panelWin.once('ready-to-show', () => { if (panelWin) panelWin.showInactive(); });
}
function togglePanel(force) {
  const on = force !== undefined ? !!force : !panelWin;
  config.panel = { ...(config.panel || {}), on };
  saveConfig(config);
  if (on) createPanel(); else if (panelWin) panelWin.close();
  if (win && !win.isDestroyed()) win.webContents.send('config:changed', config);
  return on;
}
ipcMain.on('panel:ready', () => { panelReady = true; sendPanel(); if (lastStatus && panelWin) panelWin.webContents.send('log:event', lastStatus); });
ipcMain.on('panel:sync', (_e, snap) => { panelSnap = snap; sendPanel(); });
ipcMain.on('panel:cmd', (_e, cmd) => {
  // a fila da zona (painel v2) mexe no marco da bússola, que vive aqui; o resto vai para a principal
  if (cmd && cmd.a === 'compassSet') { if (compass.area) { compass.idx[compass.area] = Math.max(0, Math.min(cmd.i | 0, NAV_LEN[compass.area] || 0)); sendCompass(); } return; }
  if (cmd && cmd.a === 'compassStep') { compassStep(cmd.d === -1 ? -1 : 1); return; }
  // botões "no jogo" do painel: ligam e desligam as janelas sobre o jogo (o mesmo que os atalhos Ctrl+Alt+U/G/Y/B)
  // ajuste da faixa do filtro pelo painel (números e setas, no molde do "Calibrar a janela" do overlay de trade):
  // filtroSet muda na hora e só grava no arquivo quando o botão é solto (save); filtroReset volta ao padrão
  if (cmd && cmd.a === 'filtroAjuste') { filtroAjuste = !!cmd.on; sendFiltro(); return; }
  if (cmd && cmd.a === 'filtroSet' && cmd.v && typeof cmd.v === 'object') {
    const lim = { center: [0, 1], bottom: [0, 1000], width: [300, 1900], size: [0.5, 2], opacity: [0.2, 1] };
    const f = { ...(config.filtro || {}) };
    for (const [k, [lo, hi]] of Object.entries(lim)) { const n = Number(cmd.v[k]); if (cmd.v[k] != null && Number.isFinite(n)) f[k] = Math.max(lo, Math.min(hi, n)); }
    config.filtro = f; if (cmd.save !== false) saveConfig(config); sendFiltro();
    if (cmd.save !== false && win && !win.isDestroyed()) win.webContents.send('config:changed', config);
    return;
  }
  if (cmd && cmd.a === 'filtroReset') { const f = { ...(config.filtro || {}) }; for (const k of ['center', 'bottom', 'width', 'size', 'opacity']) delete f[k]; config.filtro = f; saveConfig(config); sendFiltro(); if (win && !win.isDestroyed()) win.webContents.send('config:changed', config); return; }
  if (cmd && cmd.a === 'filtroHover') { toggleFiltroHover(); return; }
  if (cmd && cmd.a === 'filtroDetalhe') { const f = config.filtro || {}; config.filtro = { ...f, on: true, detalhe: !(f.on !== false && f.detalhe) }; saveConfig(config); sendFiltro(); if (win && !win.isDestroyed()) win.webContents.send('config:changed', config); return; }
  if (cmd && cmd.a === 'toggleWin' && ['hud', 'gear', 'rot', 'compass', 'filtro'].includes(cmd.w)) {
    config[cmd.w] = { ...(config[cmd.w] || {}), on: !(config[cmd.w] && config[cmd.w].on !== false) };
    saveConfig(config); sendHud(); sendGear(); sendRot(); sendFiltro(); sendCompass();
    if (win && !win.isDestroyed()) win.webContents.send('config:changed', config);
    return;
  }
  if (win && !win.isDestroyed()) win.webContents.send('panel:cmd', cmd);
});
ipcMain.handle('panel:toggle', (_e, force) => togglePanel(force));
ipcMain.handle('panel:maximize', () => { if (!panelWin) return false; if (panelWin.isMaximized()) panelWin.unmaximize(); else panelWin.maximize(); return panelWin.isMaximized(); });
ipcMain.handle('panel:minimize', () => { if (panelWin) panelWin.minimize(); });
ipcMain.handle('app:quit', () => app.quit());

function startWatcher() {
  const p = FAKE_LOG || config.clientTxt || detectClientTxt();
  if (p && !config.clientTxt && !FAKE_LOG) { config.clientTxt = p; saveConfig(config); }
  watcher.start(p);
}


// ---- Janela do guia (Definitiv Guide, Cyclon / Mobalytics) ----
// Uma BrowserWindow sem moldura, sempre por cima: a barra superior e nossa (renderer/guide.html) e a pagina
// da zona vive numa WebContentsView. Nada e copiado do site: ele aparece como num navegador, so com a barra,
// o menu lateral e o rodape escondidos por CSS e rolado ate a secao "Layout".
const GUIDE_HEADER = 30;
// Hosts aceitos na janela do guia: Definitiv Guide (PoE2/layout) e Mobalytics (campaign layout act N, com imagens)
const GUIDE_HOST = /^https:\/\/(www\.)?(definitivguide\.com|mobalytics\.gg)\//;
const GUIDE_CSS = `
nav.navbar, aside.theme-doc-sidebar-container, nav.theme-doc-breadcrumbs, footer.footer, nav.pagination-nav,
.theme-doc-toc-desktop, .theme-doc-toc-mobile, .theme-edit-this-page, .theme-last-updated, .theme-doc-footer { display: none !important; }
html { scroll-padding-top: 0 !important; }
main .container, main .container > .row { padding: 0 !important; margin: 0 !important; max-width: none !important; }
main .col { max-width: 100% !important; flex: 0 0 100% !important; padding: 0 10px 20px !important; }
article table, article table tbody, article table tr, article table td, article table th { display: block !important; width: 100% !important; border: 0 !important; padding: 0 !important; background: transparent !important; }
article img { max-width: 100% !important; height: auto !important; display: block; margin: 4px 0; }
article { font-size: 14px; }
::-webkit-scrollbar { width: 8px; } ::-webkit-scrollbar-thumb { background: rgba(215,182,92,0.35); border-radius: 4px; }
`;
// Roda na pagina do guia depois de cada carga: tema escuro e rolagem ate o primeiro h2 "Layout(s)".
// O site e um SPA (Docusaurus): o artigo so existe depois da hidratacao, por isso o laco de tentativas.
const GUIDE_JS = `(function(){
  try { localStorage.setItem('theme', 'dark'); } catch (e) {}
  var n = 0;
  (function f(){
    document.documentElement.setAttribute('data-theme', 'dark');
    var h = document.querySelector('article h2[id^="layout"]');
    if (h) { h.scrollIntoView({ block: 'start' }); return; }
    if (++n < 40) setTimeout(f, 150);
  })();
})()`;
let guideWin = null;
let guideView = null;
let guideInfo = null;

function sendGuideState(open) { if (win && !win.isDestroyed()) win.webContents.send('guide:state', !!open); }
function layoutGuide() {
  if (!guideWin || !guideView) return;
  const [w, h] = guideWin.getContentSize();
  guideView.setBounds({ x: 0, y: GUIDE_HEADER, width: w, height: Math.max(0, h - GUIDE_HEADER) });
}
function guideClean() {
  if (!guideView) return;
  const wc = guideView.webContents;
  wc.insertCSS(GUIDE_CSS).catch(() => {});
  wc.executeJavaScript(GUIDE_JS, true).catch(() => {});
}
function guideOpen(info) {
  if (!info || !GUIDE_HOST.test(info.url || '')) return false;
  guideInfo = info;
  if (!guideWin) {
    const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;
    const ob = (win && !win.isDestroyed()) ? win.getBounds() : { x: sw - 460, y: 60, width: 440 };
    const saved = config.guide && config.guide.bounds;
    const b = saved ? { ...saved } : { x: ob.x - 428, y: ob.y, width: 420, height: 560 };
    b.width = Math.max(260, Math.min(b.width, sw)); b.height = Math.max(200, Math.min(b.height, sh));
    b.x = Math.max(0, Math.min(b.x, sw - 120)); b.y = Math.max(0, Math.min(b.y, sh - 120));
    guideWin = new BrowserWindow({
      x: b.x, y: b.y, width: b.width, height: b.height, minWidth: 260, minHeight: 200,
      frame: false, alwaysOnTop: true, skipTaskbar: true, resizable: true, show: false,
      backgroundColor: '#15161a', title: 'Layouts · Definitiv Guide',
      webPreferences: { preload: path.join(__dirname, 'guide-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
    });
    guideWin.setAlwaysOnTop(true, 'screen-saver');
    guideWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    guideWin.setMenuBarVisibility(false);
    guideWin.loadFile(path.join(__dirname, 'renderer', 'guide.html'));
    guideWin.webContents.on('did-finish-load', () => { if (guideInfo && guideWin) guideWin.webContents.send('guide:info', guideInfo); });

    guideView = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
    guideWin.contentView.addChildView(guideView);
    const gwc = guideView.webContents;
    gwc.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    gwc.on('will-navigate', (e, url) => { if (!GUIDE_HOST.test(url)) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); } });
    gwc.on('did-finish-load', guideClean);
    gwc.on('did-navigate-in-page', guideClean);

    const saveGuideBounds = () => { if (!guideWin) return; config.guide = { ...(config.guide || {}), bounds: guideWin.getBounds() }; saveConfig(config); };
    guideWin.on('resize', layoutGuide);
    guideWin.on('moved', saveGuideBounds);
    guideWin.on('resized', saveGuideBounds);
    guideWin.on('closed', () => { guideWin = null; guideView = null; sendGuideState(false); });
    guideWin.once('ready-to-show', () => { if (!guideWin) return; guideWin.show(); layoutGuide(); if (clickThrough) guideWin.setIgnoreMouseEvents(true, { forward: true }); });
  } else {
    guideWin.webContents.send('guide:info', info);
    if (!guideWin.isVisible()) guideWin.show();
  }
  if (guideView.webContents.getURL() !== info.url) guideView.webContents.loadURL(info.url);
  else guideClean();
  sendGuideState(true);
  return true;
}
function guideClose() { if (guideWin) guideWin.close(); }

// ---- IPC ----
ipcMain.handle('config:get', () => config);
ipcMain.handle('config:set', (e, patch) => {
  const prevClient = config.clientTxt;
  const prevHk = JSON.stringify(config.hotkeys);
  // os objetos aninhados são mesclados com o que já havia (um patch { panel: { details } } não pode apagar bounds/tab/fontScale)
  const prev = { hotkeys: config.hotkeys || {}, finder: config.finder || {}, guide: config.guide || {}, compass: config.compass || {}, panel: config.panel || {}, hud: config.hud || {}, gear: config.gear || {}, bonusDone: config.bonusDone || {} };
  config = { ...config, ...patch };
  for (const k of Object.keys(prev)) if (patch[k]) config[k] = { ...prev[k], ...patch[k] };
  saveConfig(config);
  // mudança feita noutra janela (painel): a principal recarrega a config e re-renderiza
  if (win && !win.isDestroyed() && e.sender !== win.webContents) win.webContents.send('config:changed', config);
  if (patch.clientTxt !== undefined && patch.clientTxt !== prevClient) startWatcher();
  if (JSON.stringify(config.hotkeys) !== prevHk) registerHotkeys();
  sendCompass();
  return config;
});
ipcMain.handle('detect-client-txt', () => detectClientTxt());
ipcMain.handle('pick-client-txt', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Selecione o Client.txt do Path of Exile 2 (pasta logs)',
    filters: [{ name: 'Client.txt', extensions: ['txt'] }],
    properties: ['openFile']
  });
  if (r.canceled || !r.filePaths[0]) return null;
  config.clientTxt = r.filePaths[0];
  saveConfig(config);
  startWatcher();
  return config.clientTxt;
});
ipcMain.handle('open-external', (_e, url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); });
// PoE2 Synergy Finder (servidor local): GET feito aqui no main, fora da CSP da pagina. So 127.0.0.1/localhost.
// Resolve sempre com um objeto: { ok:false, erro } quando o Finder esta fechado ou a resposta nao e JSON.
ipcMain.handle('finder:get', (_e, p) => new Promise((resolve) => {
  const base = (config.finder && config.finder.url) || 'http://127.0.0.1:8777';
  let url;
  try { url = new URL(p, base); } catch (e) { resolve({ ok: false, erro: 'URL do Finder inválida' }); return; }
  if (url.protocol !== 'http:' || !/^(127\.0\.0\.1|localhost)$/.test(url.hostname)) { resolve({ ok: false, erro: 'o Finder tem de ser local (127.0.0.1)' }); return; }
  // o diagnóstico mede duas builds no PoB headless e a importação roda o ImportTab do PoB: bem mais que os 8 s das outras consultas
  const req = http.get(url, { headers: { 'X-Local-App': 'poe2-overlay' }, timeout: /\/api\/pob\/stages\/generate/.test(String(p)) ? 600000 : /\/api\/pob\/(diagnose|import-character|ficha)/.test(String(p)) ? 90000 : 8000 }, (res) => {
    let body = '';
    res.setEncoding('utf8');
    res.on('data', (c) => { body += c; });
    res.on('end', () => {
      try { resolve(JSON.parse(body)); }
      catch (e) { resolve({ ok: false, erro: 'resposta inválida do Finder (HTTP ' + res.statusCode + ')' }); }
    });
  });
  req.on('timeout', () => req.destroy(new Error('timeout')));
  req.on('error', (e) => resolve({ ok: false, erro: e.code === 'ECONNREFUSED' ? 'Finder fechado: abra START_POE2_SYNERGY_FINDER.bat' : (e.message === 'timeout' ? 'Finder não respondeu em 8 s' : e.message) }));
}));
// ---- Pasta Builds do PoB 2: um `Snapshot*.xml` novo ou salvo de novo avisa a janela principal (`snapshot:changed`), que
// mede o Consertar outra vez. O snapshot nasce no PoB (Import from website → salvar com "Snapshot" no nome) ou pelo
// botão "importar" (Finder: /api/pob/import-character grava o XML nesta pasta). O main só vigia; quem lê é o Finder.
function pobBuildsDir() {
  const home = process.env.USERPROFILE || require('os').homedir();
  for (const d of [path.join(home, 'OneDrive', 'Documents', 'Path of Building (PoE2)', 'Builds'), path.join(home, 'Documents', 'Path of Building (PoE2)', 'Builds')]) {
    try { if (fs.statSync(d).isDirectory()) return d; } catch (e) { /* não existe */ }
  }
  return null;
}
let snapshotWatcher = null;
let snapshotTimer = null;
function startSnapshotWatcher() {
  const dir = pobBuildsDir();
  if (!dir || snapshotWatcher) return;
  try {
    snapshotWatcher = fs.watch(dir, { persistent: false }, (_ev, file) => {
      if (!file || !/snapshot/i.test(String(file)) || !/\.xml$/i.test(String(file))) return;
      clearTimeout(snapshotTimer);  // o PoB grava em mais de um evento: espera a escrita assentar
      snapshotTimer = setTimeout(() => { if (win && !win.isDestroyed()) win.webContents.send('snapshot:changed', { file: String(file), dir }); }, 1500);
    });
    snapshotWatcher.on('error', () => { snapshotWatcher = null; });
  } catch (e) { snapshotWatcher = null; }
}
ipcMain.handle('pob:builds-dir', () => pobBuildsDir());

// Builds por etapas do Finder lidas direto da pasta (sem o Finder aberto): <raiz>/builds-teste/<nome>/etapas.md,
// gerado por `lab stages`. De cada "## L<N>" sai a regex de vendedor (entre crases), as gems e o gear da etapa.
function parseEtapas(md) {
  const out = { nome: '', classe: '', etapas: [] };
  let cur = null;
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trimEnd();
    let m;
    if ((m = /^# (.+)$/.exec(line)) && !out.nome) { out.nome = m[1].trim(); continue; }
    if ((m = /^Classe: (.+?)\. Etapas:/.exec(line))) { out.classe = m[1].trim(); continue; }
    if ((m = /^## L(\d+)(?: respec - (.+))?$/.exec(line))) { cur = { level: parseInt(m[1], 10), respec: m[2] || null, regex: '', gems: [], gear: [] }; out.etapas.push(cur); continue; }
    if (!cur) continue;
    if ((m = /^Regex para a busca nos vendedores.*?: `([^`]*)`/.exec(line))) { cur.regex = m[1]; continue; }
    if ((m = /^- grupo \d+: (.+)$/.exec(line))) { cur.gems.push(m[1]); continue; }
    if ((m = /^- ([A-Za-z 0-9]+): (.+?)(?: · degrau (\d))?(?: · (.+))?$/.exec(line)) && !/^grupo/.test(m[1])) { cur.gear.push({ slot: m[1], nome: m[2].replace(/ \([^)]*\)$/, ''), degrau: m[3] ? parseInt(m[3], 10) : null }); continue; }
  }
  return out;
}
ipcMain.handle('stages:list', () => {
  const root = (config.finder && config.finder.root) || FINDER_ROOT_DEFAULT;
  const dir = path.join(root, 'builds-teste');
  const out = { root, builds: [] };
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); }
  catch (e) { out.erro = 'pasta não encontrada: ' + dir; return out; }
  for (const n of names.sort()) {
    const f = path.join(dir, n, 'etapas.md');
    try {
      const b = parseEtapas(fs.readFileSync(f, 'utf8'));
      if (b.etapas.length) out.builds.push({ path: f, pasta: n, nome: b.nome || n, classe: b.classe, etapas: b.etapas, mtime: fs.statSync(f).mtimeMs });
    } catch (e) { /* sem etapas.md */ }
  }
  return out;
});
ipcMain.handle('guide:open', (_e, info) => guideOpen(info));
ipcMain.handle('guide:toggle', (_e, info) => { if (guideWin && guideInfo && info && guideInfo.url === info.url) { guideClose(); return false; } return guideOpen(info); });
ipcMain.handle('guide:close', () => { guideClose(); return false; });
ipcMain.handle('guide:external', () => { if (guideInfo && GUIDE_HOST.test(guideInfo.url)) shell.openExternal(guideInfo.url); });
ipcMain.handle('guide:relayout', () => guideClean());
ipcMain.handle('clipboard:write', (_e, text) => { clipboard.writeText(String(text || '')); return true; });
ipcMain.handle('clipboard:read', () => clipboard.readText());   // o item copiado no jogo (Ctrl+C), para o preview no PoB
// Guia do Mobalytics: o site recusa qualquer cliente sem navegador (403 do Cloudflare); uma janela escondida carrega a
// página e lê o documento do guia no estado embutido (mesma leitura de tools/guia/baixar.js). Devolve o JSON bruto.
ipcMain.handle('guide:fetch', async (_e, url) => {
  const u = String(url || '').trim().replace(/^(?!https?:)/, 'https://');
  if (!/^https:\/\/mobalytics\.gg\/poe-2\/builds\/[a-z0-9-]+/i.test(u)) return { ok: false, erro: 'link inválido: esperado https://mobalytics.gg/poe-2/builds/<slug>' };
  const w = new BrowserWindow({ show: false, width: 1280, height: 900, webPreferences: { partition: 'guia', sandbox: true, contextIsolation: true, nodeIntegration: false } });
  const JS = `(() => { try { const q = window.__PRELOADED_STATE__.poe2State.apollo.graphqlV2.queries;
    for (const k of Object.keys(q)) { const d = q[k].state && q[k].state.data; const a = Array.isArray(d) ? d : [d];
      for (const x of a) { const doc = x && x.game && x.game.documents && x.game.documents.userGeneratedDocumentBySlug; if (doc && doc.data) return JSON.stringify(doc.data); } }
    return null; } catch (e) { return null; } })()`;
  try {
    await w.loadURL(u.split('#')[0]);
    for (let i = 0; i < 20; i++) {
      const s = await w.webContents.executeJavaScript(JS).catch(() => null);
      if (s) { let doc; try { doc = JSON.parse(s); } catch (e) { return { ok: false, erro: 'guia ilegível' }; } return { ok: true, url: u, doc }; }
      await new Promise((r) => setTimeout(r, 1500));
    }
    return { ok: false, erro: 'não achei o guia na página (' + (await w.webContents.executeJavaScript('document.title').catch(() => '?')) + ')' };
  } catch (e) { return { ok: false, erro: 'não carregou a página: ' + e.message }; }
  finally { try { w.destroy(); } catch (e) {} }
});
ipcMain.handle('app:reload', () => { for (const x of [win, panelWin]) { if (x && !x.isDestroyed()) x.webContents.reload(); } return true; });   // guides.js novo
// POST JSON no Finder (preview de item: o PoB mede o build duas vezes, por isso 90 s)
ipcMain.handle('finder:post', (_e, p, body) => new Promise((resolve) => {
  const base = (config.finder && config.finder.url) || 'http://127.0.0.1:8777';
  let url;
  try { url = new URL(p, base); } catch (e) { resolve({ ok: false, erro: 'URL do Finder inválida' }); return; }
  if (url.protocol !== 'http:' || !/^(127\.0\.0\.1|localhost)$/.test(url.hostname)) { resolve({ ok: false, erro: 'o Finder tem de ser local (127.0.0.1)' }); return; }
  const data = Buffer.from(JSON.stringify(body || {}), 'utf8');
  const req = http.request(url, { method: 'POST', headers: { 'X-Local-App': 'poe2-overlay', 'Content-Type': 'application/json', 'Content-Length': data.length }, timeout: /\/api\/guide\/import/.test(String(p)) ? 600000 : 90000 }, (res) => {
    let out = '';
    res.setEncoding('utf8');
    res.on('data', (c) => { out += c; });
    res.on('end', () => { try { resolve(JSON.parse(out)); } catch (e) { resolve({ ok: false, erro: 'resposta inválida do Finder (HTTP ' + res.statusCode + ')' }); } });
  });
  req.on('timeout', () => req.destroy(new Error('timeout')));
  req.on('error', (e) => resolve({ ok: false, erro: e.code === 'ECONNREFUSED' ? 'Finder fechado: abra START_POE2_SYNERGY_FINDER.bat' : (e.message === 'timeout' ? 'Finder não respondeu em 90 s' : e.message) }));
  req.end(data);
}));
ipcMain.handle('set-click-through', (_e, on) => { setClickThrough(on); return clickThrough; });
// Travado, o clique atravessa a janela inteira, inclusive o cadeado: sem isto só o atalho destravava. Com o mouse
// em cima do cadeado a janela volta a receber cliques; ao sair, o clique atravessa de novo.
ipcMain.on('lock-hover', (_e, on) => { if (clickThrough && win && !win.isDestroyed()) win.setIgnoreMouseEvents(!on, { forward: true }); });
ipcMain.handle('resize', (_e, w, h) => { if (win) { const b = win.getBounds(); win.setBounds({ ...b, width: Math.round(w), height: Math.round(h) }); } });
ipcMain.handle('quit', () => app.quit());
// Minimizar: a janela nao tem moldura e fica fora da barra de tarefas (skipTaskbar). Ao minimizar ela entra na
// barra para poder ser restaurada com um clique; ao restaurar sai de novo. O guia acompanha.
ipcMain.handle('minimize', () => {
  if (!win) return;
  win.setSkipTaskbar(false);
  win.minimize();
  if (guideWin) guideWin.hide();
});
// Dev helper: feed a synthetic log event to the renderer.
ipcMain.handle('simulate', (_e, ev) => { if (win) win.webContents.send('log:event', ev); });

const gotLock = app.requestSingleInstanceLock();
if (!gotLock && !SCREENSHOT) {
  app.quit();
} else {
  // clicar no lançador com o overlay já rodando traz o painel à frente (nunca a janela do jogo, que fica escondida)
  app.on('second-instance', () => { if (panelWin && !panelWin.isDestroyed()) { panelWin.show(); panelWin.focus(); } else createPanel(); });
  app.whenReady().then(() => {
    createWindow();
    createCompass();
    createHud();
    createGear();
    createRot();
    createFiltro();
    // o painel é a tela principal (2026-12-05): abre sempre, mesmo que uma config antiga guarde panel.on = false
    createPanel();
    registerHotkeys();
    startWatcher();
    startSnapshotWatcher();
  });
}

app.on('will-quit', () => { globalShortcut.unregisterAll(); watcher.stop(); if (snapshotWatcher) snapshotWatcher.close(); });
app.on('window-all-closed', () => app.quit());
