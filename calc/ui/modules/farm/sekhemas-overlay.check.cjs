// From the repository root: overlay/node_modules/electron/dist/electron.exe calc/ui/modules/farm/sekhemas-overlay.check.cjs
// Offline component test. Only the local overlay and synthetic IPC frames are loaded.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const path = require('node:path');

app.setPath('userData', path.join(app.getPath('temp'), 'hideout-sekhemas-overlay-test'));
app.commandLine.appendSwitch('force-device-scale-factor', '1');

function frames(width, height, lang) {
  const step = .107, pitch = step * height / width;
  const a = [.5 + .5*pitch, .375], b = [a[0], .459];
  const c = [a[0]+pitch, .417], d = [c[0]+pitch, .29];
  const upper = {index:0, room:'Chalice Trial', reward:'Silver Key', pos:a};
  const lower = {index:1, room:'Escape Trial', reward:'Gold Key', pos:b};
  const empty = {
    kind:'rooms', lang, goal:'relics', step, center:.5, expected:2, nodes:[a,b],
    origin:[a[0]-pitch,.417], cards:[], rooms:[], future:[c], edges:[[a,c],[b,c]],
    run:{hud:{floor:2, current:2050, maximum:3000, water:750}}
  };
  const ready = {...empty, rooms:[upper, lower], complete:true, confirmed:0};
  const mask = [[a[0]-.08, a[1]-.055, .16, .08]];
  return [
    empty,
    {...empty, cursor:a},
    {...empty, cursor:a, cards:mask, rooms:[upper]},
    ready,
    {...ready, cards:mask},
    {...ready, cards:mask, future:[c,d], edges:[...ready.edges,[c,d]]},
    {...ready, rooms:[lower, upper], confirmed:1},
  ];
}

// Measure rendered SVG positions, including CSS transforms, after layout and font loading.
async function measure() {
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  await frame();
  await document.fonts.ready;
  await frame();
  const panel = document.querySelector('aside').getBoundingClientRect();
  const centre = el => {
    const r = el.getBoundingClientRect();
    return [r.left+r.width/2, r.top+r.height/2];
  };
  return {
    size:[innerWidth,innerHeight],
    visible:panel.width > 0 && panel.height > 0 && panel.left >= 0 && panel.top >= .25*innerHeight &&
      panel.bottom <= innerHeight+1 && panel.right <= innerWidth+1,
    clipped:!!document.querySelector('[mask="url(#room-mask)"] .badges'),
    masks:[...document.querySelectorAll('#room-mask rect[fill="black"]')].map(rect =>
      ['x','y','width','height'].map(k => +rect.getAttribute(k))),
    marks:[...document.querySelectorAll('.badges .pin')].map(pin => ({
      room:centre(pin.querySelector('.rim')), badge:centre(pin.querySelector('.disc')),
      chosen:pin.classList.contains('best')
    })),
    mini:[...document.querySelectorAll('.mini-board > g')].map(g => centre(g.querySelector('circle')))
  };
}

const near = (point, expected) => point.every((n,i) => Math.abs(n-expected[i]) < .51);
async function check(win, w, h, lang) {
  win.setContentSize(w,h);
  const scenes = frames(w,h,lang);
  let anchors, previousMini, miniAnchors;
  for (const [i, scene] of scenes.entries()) {
    const label = w+'x'+h+' '+lang+' #'+i;
    win.webContents.send('sekhemas',scene);
    const result = await win.webContents.executeJavaScript('('+measure.toString()+')()');
    assert.deepEqual(result.size,[w,h],label);
    assert.ok(result.visible,label+' panel outside safe area');
    assert.ok(result.clipped,label+' missing tooltip mask');
    assert.equal(result.marks.filter(m => m.chosen).length,scene.complete ? 1 : 0,label);
    anchors ??= result.marks;
    miniAnchors ??= result.mini;
    for (const before of miniAnchors)
      assert.ok(result.mini.some(p => near(p,before)),label+' moved minimap node while reading '+before);
    for (const [j,[x,y]] of scene.nodes.entries()) {
      const expected = [w*x,h*y];
      const pin = result.marks.find(m => near(m.room,expected));
      assert.ok(pin,label+' missing or displaced room '+j+' at '+expected);
      assert.equal(pin.chosen,j===scene.confirmed,label+' wrong choice');
      const first = anchors.find(m => near(m.room,expected));
      assert.ok(near(pin.badge,first.badge),label+' moving badge '+j);
    }
    if (scene.cards.length) {
      const [x,y] = scene.nodes[0];
      assert.ok(result.masks.some(([l,t,a,b]) => l < x*w && x*w < l+a && t < y*h && y*h < t+b),
        label+' tooltip does not clip upper room');
    }
    if (i === 5) {
      assert.equal(result.mini.length,previousMini.length+1,label+' future room not drawn');
      assert.ok(previousMini.length >= 4 && previousMini.some(([x,y]) => x>0 && y>0),label+' missing minimap');
      for (const before of previousMini)
        assert.ok(result.mini.some(p => near(p,before)),label+' moved minimap node '+before);
    }
    previousMini = result.mini;
  }
  return scenes.length;
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({show:false, frame:false, useContentSize:true, webPreferences:{
    offscreen:true, sandbox:true, contextIsolation:true, backgroundThrottling:false,
    preload:path.join(__dirname,'sekhemas-overlay-view.cjs')
  }});
  win.webContents.session.webRequest.onBeforeRequest((details,done) => done({cancel:!details.url.startsWith('file:')}));
  const errors = [];
  win.webContents.on('console-message',e => { if (e.level === 'error') errors.push(e.message); });
  await win.loadFile(path.join(__dirname,'sekhemas-overlay.html'));
  let count = 0;
  for (const [w,h] of [[1280,720],[1600,900],[1920,1080],[2560,1369],[3440,1440]]) {
    for (const lang of ['pt','en']) count += await check(win,w,h,lang);
  }
  assert.deepEqual(errors,[]);
  console.log('Sekhemas overlay OK, '+count+' synthetic frames');
  app.exit(0);
}).catch(err => { console.error(err); app.exit(1); });
