// A janela clicável nunca abrange a tela inteira. Só o botão recebe cliques até abrir o painel.
const path = require('node:path');
const channel = 'sekhemas-service';

function position(box, expanded, data) {
  const width = Math.min(expanded ? 362 : 154, box.width - 16);
  const summary = !data.service.active && data.service.players?.length;
  // Leave both rows of status effects and the minimap above the launcher.
  const top = Math.ceil(box.height * .26);
  const height = Math.min(expanded ? 546 : summary ? 52 : 40, box.height - top - 8);
  const right = box.width - width - 8, bottom = Math.max(top, Math.floor(box.height * .79) - height);
  const obstacles = [...(data.cards || []), ...(data.chests || []).map(c => c.rect)].filter(Array.isArray);
  const slots = [[right, bottom], [right, top], [8, bottom], [8, top]];
  const [x, y] = slots.find(([x, y]) => !obstacles.some(([a, b, w, h]) =>
    x <= (a+w)*box.width && x+width >= a*box.width &&
    y <= (b+h)*box.height && y+height >= b*box.height)) || slots[0];
  return { x: box.x+x, y: box.y+y, width, height };
}

exports.servicePanel = function servicePanel(BrowserWindow, ipcMain, request, hideGuide) {
  let panel, box, data, service, ready = false, expanded = false, busy = false, previous = '', revision = 0;
  const focused = () => !!panel?.isFocused();

  function hide() {
    box = data = null;
    expanded = false;
    previous = '';
    if (panel?.isVisible()) panel.hide();
  }

  function create() {
    panel = new BrowserWindow({
      show: false, frame: false, resizable: false, alwaysOnTop: true, skipTaskbar: true,
      width: 154, height: 40, backgroundColor: '#101c18', hasShadow: false,
      webPreferences: {
        preload: path.join(__dirname, 'sekhemas-overlay-service-view.cjs'),
        contextIsolation: true, sandbox: true, nodeIntegration: false,
      },
    });
    panel.setAlwaysOnTop(true, 'screen-saver');
    panel.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    panel.webContents.on('will-navigate', e => e.preventDefault());
    panel.webContents.on('render-process-gone', () => panel.destroy());
    panel.on('closed', () => { panel = null; ready = false; hide(); });
    panel.on('blur', hide);
    panel.loadFile(path.join(__dirname, 'sekhemas-overlay-service.html')).then(() => {
      ready = true;
      draw();
    }).catch(() => panel?.destroy());
  }

  function draw() {
    if (!box || !panel || !service) return;
    const rect = position(box, expanded, data);
    if (ready) {
      const at = panel.getBounds();
      if (Object.keys(rect).some(k => at[k] !== rect[k])) panel.setBounds(rect);
      const payload = { expanded, service };
      const key = JSON.stringify(payload);
      if (key !== previous) panel.webContents.send(channel, payload);
      previous = key;
      if (!panel.isVisible()) panel.showInactive();
    }
    return [(rect.x-box.x)/box.width, (rect.y-box.y)/box.height, rect.width/box.width, rect.height/box.height];
  }

  function sync(frame, game) {
    if (!frame.service) return hide();
    if (!busy) service = frame.service;
    // Abrir o painel tira o foco do jogo. Só reutilize o retângulo enquanto o painel detiver o foco.
    if (!focused()) {
      const eligible = ['rooms', 'shop', 'chests'].includes(frame.kind) ||
        (frame.kind === 'hud' && service.active);
      if (!game || !eligible || game.width < 300 || game.height < 150) return hide();
      box = game;
      data = frame;
      if (!panel) create();
    } else if (expanded && !service.active && !busy) return hide();
    return draw();
  }

  ipcMain.handle(channel, async (event, body) => {
    if (!box || !panel?.isVisible() || event.sender !== panel.webContents || !focused() || busy) return false;
    const action = body?.action;
    if (action === 'hide') { hide(); return true; }
    if (action === 'expand' && service.active) {
      expanded = true;
      hideGuide();
      draw();
      return true;
    }
    if (action === 'start') {
      if (expanded || service.active) return false;
    } else if (!expanded || !service.active || !['end', 'step', 'price', 'add', 'remove', 'paid'].includes(action)) {
      return false;
    }
    const { name, paid, amount, currency, price, step } = body;
    busy = true;
    try {
      const res = await request({ op: 'service', action, name, paid, amount, currency, price, step });
      if (!res?.ok || !res.service) return false;
      service = res.service;
      if (action === 'end' || !focused()) hide();
      else {
        expanded = true;
        hideGuide();
        draw();
      }
      return true;
    } catch { return false; }
    finally { busy = false; revision++; }
  });

  return { sync, hide, focused, revision: () => revision };
};
