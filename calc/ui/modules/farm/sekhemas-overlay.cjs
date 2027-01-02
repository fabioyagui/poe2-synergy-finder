// Janela passiva. Só consulta o Hideout desta sessão, na própria máquina.
const { app, BrowserWindow, screen } = require('electron');
const http = require('node:http');
const path = require('node:path');
const arg = name => process.argv.find(s => s.startsWith('--' + name + '='))?.slice(name.length + 3);
const turn = arg('turn');
const port = Number(/^http:\/\/127\.0\.0\.1:(\d{1,5})$/.exec(arg('home'))?.[1]);
if (!turn || !(port > 0 && port <= 65535)) return app.exit(1);

app.setPath('userData', path.join(app.getPath('temp'), 'hideout-sekhemas'));
let win, timer, failures = 0, previous = '';
function read() {
  // Node HTTP não segue redirecionamentos. Nem a rota nem o host vêm da página.
  return new Promise((resolve, reject) => {
    const req = http.get({
      hostname: '127.0.0.1', port, path: '/local/farm/sekhemas/live', agent: false,
      signal: AbortSignal.timeout(850),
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
  });
}

function hide() {
  if (win.isVisible()) win.hide();
  previous = '';
}

function show(data) {
  const { rect, kind } = data;
  // Fora das decisões (inclusive no combate), nenhuma janela sobre o jogo.
  if (!data.open || !['rooms', 'shop', 'altar'].includes(kind) || !Array.isArray(rect)
      || rect.length !== 4 || !rect.every(Number.isSafeInteger)) return hide();
  const [x, y, width, height] = rect;
  if (width < 320 || height < 200 || width > 32768 || height > 32768) return hide();
  // O monitor é o da janela do jogo, mesmo em coordenadas negativas e com escalas distintas.
  const box = screen.screenToDipRect(null, { x, y, width, height });
  const at = win.getBounds();
  if (Object.keys(box).some(k => Math.abs(at[k] - box[k]) > 1)) win.setBounds(box);
  const { rooms, stock, buy, water, cost, remaining, lang, partial, nodes, preview } = data;
  const { hud, honourPct, stale, altar } = data.run || {};
  const run = kind === 'altar' ? { altar } : { hud, honourPct, stale };
  const view = { kind, rooms, stock, buy, water, cost, remaining, lang, partial, nodes, preview, run };
  const key = JSON.stringify(view);
  if (key !== previous) win.webContents.send('sekhemas', view);
  previous = key;
  if (!win.isVisible()) win.showInactive();
}

async function poll() {
  try {
    const data = await read();
    if (win.isDestroyed()) return;
    if (!data?.active || data.turn !== turn) return app.quit();
    show(data);
    failures = 0;
  } catch {
    if (win.isDestroyed()) return;
    hide();
    if (++failures >= 6) return app.quit();
  }
  timer = setTimeout(poll, 300);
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
  poll();
}).catch(() => app.exit(1));
app.on('before-quit', () => clearTimeout(timer));
app.on('window-all-closed', () => app.quit());
