// A read-only, click-through view. No file, clipboard or game access in the page.
const { app, BrowserWindow, ipcMain, screen, session } = require('electron');
const path = require('node:path');
const port = Number(process.argv.map(s => /^--home=http:\/\/127\.0\.0\.1:(\d{1,5})$/.exec(s)).find(Boolean)?.[1]);
if (!(port > 0 && port <= 65535)) return app.exit(1);
const home = 'http://127.0.0.1:' + port + '/';
app.setPath('userData', path.join(app.getPath('temp'), 'hideout-stash-catalog'));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const local = session.fromPartition('stash-reads');
  local.setPermissionRequestHandler((_wc, _permission, done) => done(false));
  local.webRequest.onBeforeRequest((details, done) => done({ cancel: !details.url.startsWith(home) }));
  const win = new BrowserWindow({
    width: 356, height: 248, frame: false, show: false, transparent: true, hasShadow: false,
    skipTaskbar: true, focusable: false, resizable: false, fullscreenable: false,
    webPreferences: { preload: path.join(__dirname,'stash-catalog-preload.cjs'), nodeIntegration: false,
      sandbox: true, contextIsolation: true, backgroundThrottling: false, session: local },
  });
  win.setIgnoreMouseEvents(true);
  win.setAlwaysOnTop(true, 'screen-saver');
  win.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('render-process-gone', () => app.exit(1));
  let last = '', updated = Date.now();
  setInterval(() => {
    if (Date.now() - updated > 2500 && win.isVisible()) win.hide();
    if (Date.now() - updated > 15000) app.exit(1);
  }, 1000);
  ipcMain.on('stash-bounds', (event, rect) => {
    if (event.sender !== win.webContents) return;
    if (rect === 'stopped') return app.quit();
    updated = Date.now();
    if (!Array.isArray(rect) || rect.length !== 4 ||
        !rect.every(n => Number.isSafeInteger(n) && Math.abs(n) <= 65536) || rect[2] < 400 || rect[3] < 320) {
      if (win.isVisible()) win.hide();
      return;
    }
    const [x,y,width,height] = rect;
    const box = screen.screenToDipRect(null, {x,y,width,height});
    const left = box.x + box.width - 370, top = box.y + Math.floor((box.height - 248) / 2);
    if (last !== left + '/' + top) {
      win.setPosition(left, top);
      last = left + '/' + top;
    }
    if (!win.isVisible()) win.showInactive();
  });
  await win.loadURL(home + 'modules/farm/stash-catalog.html#overlay');
}).catch(() => app.exit(1));
app.on('window-all-closed', () => app.quit());
