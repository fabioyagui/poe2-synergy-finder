// Guia passivo e controle separado de service, conectados apenas ao Hideout local.
const { app, BrowserWindow, screen, ipcMain } = require('electron');
const { servicePanel } = require('./sekhemas-overlay-service.cjs');
const http = require('node:http');
const path = require('node:path');
const arg = name => process.argv.find(s => s.startsWith('--' + name + '='))?.slice(name.length + 3);
const turn = arg('turn');
const port = Number(/^http:\/\/127\.0\.0\.1:(\d{1,5})$/.exec(arg('home'))?.[1]);
if (!turn || !(port > 0 && port <= 65535)) return app.exit(1);

app.setPath('userData', path.join(app.getPath('temp'), 'hideout-sekhemas'));
let win, service, timer, failures = 0, previous = '';
function request(change) {
  // Node HTTP não segue redirecionamentos. Nem a rota nem o host vêm da página.
  return new Promise((resolve, reject) => {
    const body = change && JSON.stringify(change);
    const req = http.request({
      hostname: '127.0.0.1', port, path: '/local/farm/sekhemas' + (body ? '' : '/live'), agent: false,
      method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(body ? 3000 : 850),
      headers: body ? { 'X-Hideout': 'farm', 'Content-Type': 'application/json',
        Origin: 'http://127.0.0.1:' + port, 'Content-Length': Buffer.byteLength(body) } : {},
    }, response => {
      response.on('error', reject);
      if (response.statusCode !== 200) {
        response.destroy();
        reject(new Error('HTTP ' + response.statusCode));
        return;
      }
      let body = '';
      response.setEncoding('utf8');
      response.on('data', part => {
        body += part;
        if (body.length > 131072) response.destroy(new Error('Resposta grande demais.'));
      });
      response.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (err) { reject(err); }
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}

function hide() {
  if (win.isVisible()) win.hide();
  previous = '';
}

function show(data) {
  const { rect, kind } = data;
  const [x, y, width, height] = Array.isArray(rect) ? rect : [];
  const valid = data.open && [x, y, width, height].every(Number.isSafeInteger) &&
    width >= 320 && height >= 200 && width <= 32768 && height <= 32768;
  // O monitor é o da janela do jogo, mesmo em coordenadas negativas e com escalas distintas.
  const box = valid ? screen.screenToDipRect(null, { x, y, width, height }) : null;
  const serviceRect = service.sync(data, box);
  const { hud, honourPct, stale, altar, boons, afflictions } = data.run || {};
  const itinerary = kind === 'hud' && (data.previousPlan?.length || (!stale && hud?.maximum));
  if (!box || service.focused() || (!itinerary && !['rooms', 'shop', 'altar', 'chests', 'pledge'].includes(kind))) return hide();
  const at = win.getBounds();
  if (Object.keys(box).some(k => Math.abs(at[k] - box[k]) > 1)) win.setBounds(box);
  const { rooms, stock, buy, water, cost, remaining, lang, partial, nodes, preview } = data;
  const run = kind === 'altar' ? { altar } : { hud, honourPct, stale,
    boons: boons?.length, afflictions: afflictions?.length };
  const view = { kind, rooms, stock, buy, water, cost, remaining, lang, partial, nodes, preview, run, serviceRect };
  view.paused = data.paused === true;
  view.goal = data.state?.goal ?? data.goal;
  if (itinerary) view.previousPlan = data.previousPlan;
  if (kind === 'chests') {
    view.chests = data.chests;
    view.chestUncertain = data.chestUncertain;
  }
  if (kind === 'shop') view.waterNote = data.waterNote;
  if (kind === 'pledge') {
    const { offers, pick, complete, hint, panel, cards } = data;
    Object.assign(view, { offers, pick, complete, hint, panel, cards });
  }
  if (kind === 'rooms') {
    const { complete, confirmed, expected, cards, step, pinned, route } = data;
    // Com caixas de OCR a posição do mouse não muda o desenho.
    Object.assign(view, { complete, confirmed, expected, cards, step, pinned, route, column: data.column,
      avoidGauntlet: data.state?.avoidGauntlet,
      future: data.future, origin: data.origin, edges: data.edges, center: data.center, history: data.history,
      previousPlan: data.previousPlan, action: data.action, hint: data.hint, target: data.target,
      warning: data.warning, vision: data.vision,
      cursor: cards?.length ? undefined : data.cursor });
  }
  const key = JSON.stringify(view);
  if (key !== previous) win.webContents.send('sekhemas', view);
  previous = key;
  if (!win.isVisible()) {
    win.setIgnoreMouseEvents(true);
    win.showInactive();
  }
}

async function poll() {
  let delay = 320;
  try {
    const revision = service.revision();
    const data = await request();
    if (win.isDestroyed()) return;
    if (!data?.active || data.turn !== turn) return app.quit();
    // Um GET iniciado antes da confirmação do POST pode trazer o estado anterior.
    if (revision === service.revision()) show(data);
    // Only poll faster during a decision, on the local Hideout socket.
    if (data.open && data.kind !== 'hud') delay = 135;
    failures = 0;
  } catch {
    if (win.isDestroyed()) return;
    hide();
    service.hide();
    if (++failures >= 6) return app.quit();
  }
  timer = setTimeout(poll, delay);
}

app.whenReady().then(async () => {
  win = new BrowserWindow({
    show: false, frame: false, transparent: true, backgroundColor: '#00000000',
    alwaysOnTop: true, skipTaskbar: true, focusable: false, resizable: false, hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'sekhemas-overlay-view.cjs'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false,
    },
  });
  win.setIgnoreMouseEvents(true);
  win.setAlwaysOnTop(true, 'screen-saver');
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.on('render-process-gone', () => app.quit());
  await win.loadFile(path.join(__dirname, 'sekhemas-overlay.html'));
  service = servicePanel(BrowserWindow, ipcMain, request, hide);
  poll();
}).catch(() => app.exit(1));
app.on('before-quit', () => clearTimeout(timer));
app.on('window-all-closed', () => app.quit());
