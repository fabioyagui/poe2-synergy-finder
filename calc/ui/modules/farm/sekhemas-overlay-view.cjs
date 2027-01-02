// Preload isolado. O desenho só recebe dados, sem expor IPC à página.
const { ipcRenderer } = require('electron');
const $ = selector => document.querySelector(selector);
const amount = n => Number.isSafeInteger(n) && n >= 0;
const coords = p => Array.isArray(p) && p.length === 2 && p.every(n => Number.isFinite(n) && n >= 0 && n <= 1);
const numbered = row => row && amount(row.index);

// Small line icons remain legible at both 720p and 4K. No remote artwork.
const glyphs = {
  chalice: 'M6 3h12v5a6 6 0 0 1-12 0z M12 14v6 M7 21h10 M6 6H3q0 5 4 5 M18 6h3q0 5-4 5',
  escape: 'M14 2 5 14h6l-1 8 9-12h-6z',
  ritual: 'M12 2 8 9l4 6 4-6z M3 7l2 9 7 6 7-6 2-9 M12 15v7',
  pledge: 'M12 2v19 M7 21h10 M4 6h16 M5 6 1 15q4 4 8 0L5 6 M1 15h8 M19 6l-4 9q4 4 8 0l-4-9 M15 15h8',
  hourglass: 'M5 3h14 M5 21h14 M7 3v4l10 10v4 M17 3v4L7 17v4 M10 6h4 M10 18h4',
  gauntlet: 'M3 20h18 M3 17l3-9 3 9 3-13 3 13 3-9 3 9',
  door: 'M4 21V10a8 8 0 0 1 16 0v11h-5V10a3 3 0 0 0-6 0v11z',
  water: 'M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13z M8.5 15a4 4 0 0 0 3 3.5',
  merchant: 'M4 8h16l1 13H3z M8 10V7a4 4 0 0 1 8 0v3 M9 15h6',
  heart: 'M12 21 3.5 12A5.6 5.6 0 0 1 12 5a5.6 5.6 0 0 1 8.5 7z',
  key: 'M13 8a5 5 0 1 1 10 0 5 5 0 1 1-10 0 M14.5 11.5 4 22l-3-3 3-3 2 2 M8 14l2 2',
  chest: 'M3 20V9a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v11z M3 12h18 M12 11v4 M7 5v15 M17 5v15',
  danger: 'M12 3 2 21h20z M12 9v5 M12 17v.3',
  seen: 'M4 12l5 5L20 6', here: 'M5 12h14 M13 5l7 7-7 7',
  unknown: 'M7 8a5 5 0 1 1 8 4q-3 2-3 4 M12 20v.2',
  compass: 'M12 2 22 12 12 22 2 12z M16 8l-3 5-5 3 3-5z',
  eye: 'M2 12q10-14 20 0-10 14-20 0 M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
};
function vector(name, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}
function icon(key, color = 'currentColor') {
  const el = vector('svg', {viewBox:'0 0 24 24', class:'glyph', fill:'none', stroke:color,
    'stroke-width':2, 'stroke-linecap':'round', 'stroke-linejoin':'round', 'aria-hidden':true});
  el.append(vector('path', {d:glyphs[key] || glyphs.door}));
  return el;
}
const roomKey = row => row?.room ? row.room.split(' ')[0].toLowerCase() : 'unknown';
function rewardIcon(text = '') {
  if (text.includes('Key')) return icon('key', text.includes('Gold') ? '#ffcf60' :
    text.includes('Silver') ? '#d1deec' : '#d49661');
  if (text.includes('Water')) return icon('water', '#75d9fd');
  if (text.includes('Merchant')) return icon('merchant', '#f4c267');
  if (text.includes('Honour')) return icon('heart', '#ff9487');
  return icon(text.includes('Cache') ? 'chest' : 'compass');
}
const short = s => s?.replace(' Trial','').replace('Large Sacred Water Fountain','Large Water')
  .replace('Sacred Water Fountain','Water').replace('Honour ','');
function objective(r, t) {
  switch (roomKey(r)) {
    case 'ritual': return t('Siga os feixes e mate os conjuradores. Não espere ondas.', 'Follow the beams and kill the casters. Skip extra waves.');
    case 'chalice': return t('Ative o cálice e siga os rastros vermelhos até os raros.', 'Activate the chalice and follow the red trails to the rares.');
    case 'escape': return t('Corra de cristal em cristal. Evite parar para lutar.', 'Rush between crystals. Skip extra fights.');
    case 'hourglass': return t('Mate raros para reduzir o tempo. Mantenha-se em movimento.', 'Kill rares to cut the timer. Keep moving.');
    case 'gauntlet': return t('Acione as alavancas. Espere as armadilhas passarem.', 'Pull the levers. Wait for traps to pass.');
    default: return '';
  }
}
function routeStrip(steps) {
  const strip = document.createElement('div');
  strip.className = 'itinerary';
  for (const r of steps) {
    if (strip.childElementCount) strip.append(icon('here'));
    const stop = document.createElement('span');
    stop.append(icon(roomKey(r)), short(r.room) || '?');
    if (r.reward) stop.append(rewardIcon(r.reward));
    if (r.affliction) stop.append(icon('danger', '#ff946d'));
    strip.append(stop);
  }
  return strip;
}

// Draw the same topology as the parchment. Node order follows the screen,
// independent of the preference order. Never extrapolate a hidden link.
function minimap(data, places, future, goal, readable, t) {
  if (data.pinned || !places.length || !places.every(coords)) return;
  const tentative = data.action === 'avoid';
  const goColor = tentative ? '#ffd477' : '#80f3ad';
  const all = [...places, ...future], origin = coords(data.origin) ? data.origin : null;
  if (origin) all.unshift(origin);
  const rows = [...(data.rooms || []), ...(data.preview || [])];
  const path = [origin, goal, ...(data.route || []).map(r => r.pos)].filter(coords);
  const same = (a,b) => coords(a) && coords(b) && Math.abs(a[0]-b[0]) < .012 && Math.abs(a[1]-b[1]) < .02;
  // Keep the same local projection as the route fills in. Leave a lane
  // for every possible future column, with more space for this decision.
  const height = 176, width = 390;
  const pitch = data.step > .07 && data.step < .17 ? data.step : .107;
  const lane = p => Math.round((p[0]-places[0][0])*innerWidth/innerHeight/pitch);
  const columns = data.column === 5 ? [104,286] : data.column === 4 ? [50,195,340] :
    data.column === 3 ? [27,139,251,363] : [26,118,209,278,321,350,375];
  const center = p => {
    const i = lane(p)+1;
    const diff = (p[1]-(origin?.[1] ?? .46))/pitch;
    return [columns[i] ?? width-12, Math.round(height/2 + 70*Math.tanh(diff*.83))];
  };
  const map = vector('svg', {viewBox:'0 0 '+width+' '+height, class:'mini-board'});
  for (const x of columns) {
    map.append(vector('line',{x1:x,x2:x,y1:6,y2:height-6,class:'guide'}));
  }
  const edges = [...(data.edges || []), ...(origin ? places.map(p=>[origin,p]) : [])];
  for (const [a,b] of edges) {
    if (!coords(a) || !coords(b)) continue;
    const [x1,y1] = center(a), [x2,y2] = center(b);
    map.append(vector('line',{x1,y1,x2,y2,class:'branch'}));
  }
  path.slice(1).forEach((p,i)=>{
    const [x1,y1] = center(path[i]), [x2,y2] = center(p);
    map.append(vector('line',{x1,y1,x2,y2,class: same(goal,p) ? (tentative ? 'try' : 'go') : 'then'}));
  });
  for (const pos of all) {
    const [x,y] = center(pos), row = rows.find(r=>same(r.pos,pos));
    const selected = same(goal,pos), here = same(origin,pos), known = row && readable(row);
    const next = path.some(p=>same(p,pos)), hidden = data.vision?.hiddenAll || data.vision?.hiddenRoom || row?.hiddenRoom;
    const color = here ? '#c1a578' : selected ? goColor : next ? '#85cfff' : known ? '#b1c2c7' : '#e8bb72';
    // A tall fork may bring two outer nodes close in this projection.
    // Shrink only the icons at that edge. Keep their centres unchanged.
    const gap = Math.min(40, ...all.filter(p => p !== pos && lane(p) === lane(pos)).map(p => Math.abs(center(p)[1]-y)));
    const scale = Math.min(lane(pos)>2 ? .59 : 1, Math.max(.28,gap/38));
    const g = vector('g',{transform:'translate('+x+' '+y+') scale('+scale+')',color});
    if (selected) g.append(vector('circle',{r:20,stroke:color,fill:'none',opacity:.4}));
    g.append(vector('circle',{r:17,stroke:color,'stroke-width':next?2.4:1.35,fill:selected?(tentative?'#39290d':'#143822'):next?'#132b3d':'#1a1611',
      'stroke-dasharray':known||here||selected?'none':'3 3'}));
    const glyph = here ? icon('here') : hidden ? icon('lock') : row?.room ?
      icon(roomKey(row)) : !known ? icon('unknown') : rewardIcon(row.reward);
    for (const [k,v] of Object.entries({x:-12,y:-12,width:24,height:24})) glyph.setAttribute(k,v);
    g.append(glyph);
    if (row?.affliction && row.affliction !== '?') {
      g.append(vector('circle',{cx:13,cy:-12,r:7,fill:'#74291f',stroke:'#ff946d'}));
      const dot = vector('text',{x:13,y:-8,'text-anchor':'middle',fill:'#ffe1ce'});
      dot.textContent = '!'; g.append(dot);
    }
    map.append(g);
  }
  const legend = document.createElement('div');
  legend.className = 'mini-legend';
  const ahead = future.filter(p=>rows.some(r=>same(p,r.pos)&&readable(r))).length;
  if (goal) legend.append(icon('here',goColor), tentative ? t('Sugestão','Suggestion') : t('Agora','Now'));
  else if (!data.vision?.hiddenAll) legend.append(icon('unknown','#e8bb72'),t('Falta ler','Unread'));
  if (future.length) legend.append(icon('eye','#85cfff'), t('Adiante ','Ahead ')+ahead+'/'+future.length);
  if (rows.some(r=>r.affliction && r.affliction !== '?')) legend.append(icon('danger','#ff946d'),t('Aflição','Affliction'));
  $('#mini').append(map,legend);
}

function overlaps([x, y, w, h], boxes) {
  return boxes.some(([a, b, width, height]) => x < a + width && x + w > a && y < b + height && y + h > b);
}

function layout(data) {
  const w = innerWidth, h = innerHeight;
  const pitch = h * (data.step > .07 && data.step < .17 ? data.step : .107);
  const boxes = [...(data.cards || [])];
  if (data.kind === 'pledge') boxes.push(data.panel || [.5 - .4*h/w, .12, .8*h/w, .68]);
  const cards = boxes.filter(b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite))
    .map(([x, y, a, b]) => [x*w - .015*h, y*h - .015*h, a*w + .03*h, b*h + .03*h]);
  // Se o OCR não conseguiu delimitar uma descrição, reserve espaço acima e abaixo do cursor.
  // Reserve the top of the client even if the effects change mid-fight.
  // Never mask a live buff with a label or a route marker.
  cards.push([0, 0, .32*w, .25*h]);
  const avoid = [...cards];
  if (data.serviceRect) {
    const [x, y, width, height] = data.serviceRect;
    const service = [x*w-6, y*h-6, width*w+12, height*h+12];
    avoid.push(service);
    cards.push(service);
  }
  if (data.kind === 'rooms' && !boxes.length && coords(data.cursor)) {
    const [x, y] = data.cursor;
    if (Math.abs(x - .5)*w < 4*pitch && y > .13 && y < .83)
      avoid.push([x*w - 3.4*pitch, y*h - 2.6*pitch, 6.8*pitch, 5.2*pitch]);
    const node = (data.nodes || []).find(p => coords(p) && Math.hypot((p[0]-x)*w, (p[1]-y)*h) < .43*pitch);
    if (node) cards.push([node[0]*w - 3.4*pitch, node[1]*h - 2.8*pitch, 6.8*pitch, 2.5*pitch]);
  }
  // A grade inteira, inclusive portas e salas ainda cinzentas.
  if (data.kind === 'rooms') {
    avoid.push([(data.center ?? .5)*w - 4.1*pitch, .145*h, 8.2*pitch, .68*h]);
    for (const [x, y] of (data.nodes || []).filter(coords))
      avoid.push([x*w - .5*pitch, y*h - .5*pitch, pitch, pitch]);
  }
  if (data.kind === 'shop') avoid.push([0, 0, .65*w, h]);
  return { cards, avoid, pitch };
}

// Fixe a posição enquanto ela continuar livre, inclusive ao trocar de sala.
let dock = '';
function place(panel, data, { avoid, pitch, plaques }) {
  const gap = Math.max(6, innerHeight * .012);
  const top = Math.ceil(innerHeight * .26);
  const base = Math.floor(innerHeight * .805);
  const side = data.kind === 'rooms' ? innerWidth*Math.max(data.center ?? .5, 1-(data.center ?? .5)) - 4.1*pitch : innerWidth * .35;
  const right = data.kind === 'shop' || !data.nodes?.length || data.nodes[0]?.[0] < .5;
  const edges = data.kind === 'rooms' || data.kind === 'hud' ? ['left', 'right'] : right ? ['right', 'left'] : ['left', 'right'];
  const heights = data.kind === 'rooms' ? ['upper','middle','lower'] : ['middle','upper','lower'];
  const slots = edges.flatMap(edge => heights.map(v => edge + '-' + v));
  // Measure once per density. Trying another corner need not force layout.
  let measure = '';
  let w, h;
  const trySlot = key => {
    const signature = [panel.className,panel.style.width,panel.style.maxWidth,panel.style.getPropertyValue('--cache-rows')].join('|');
    if (signature !== measure) {
      measure = signature;
      w = panel.offsetWidth; h = panel.offsetHeight;
    }
    const x = key.startsWith('strip') ? (innerWidth - w)/2 : key.startsWith('right') ? innerWidth - gap - w : gap;
    const bottom = base - h;
    const ideal = data.kind === 'hud' ? innerHeight*.32 : (top+bottom)/2;
    const y = key === 'strip-bottom' ? innerHeight-gap-h : key.endsWith('lower') ? bottom :
      key.endsWith('upper') ? top : Math.min(Math.round(ideal), bottom);
    if (x < 0 || y < top || x + w > innerWidth || y + h > (key === 'strip-bottom' ? innerHeight : base) ||
        overlaps([x-2, y-2, w+4, h+4], avoid)) return false;
    panel.style.left = x + 'px';
    panel.style.top = y + 'px';
    dock = key;
    return true;
  };
  if (data.kind === 'pledge') {
    // The contract may be off-centre. Fit into either free margin and
    // preserve the physical order of the offers even when space is tight.
    const margins = edges.map(edge => {
      const space = Math.min(innerWidth, ...avoid.filter(([, y, , h]) => y+h > top && y < base)
        .map(([x, , w]) => edge === 'left' ? x : innerWidth - x - w));
      return { edge, width: Math.floor(space - 2*gap) };
    }).sort((a,b) => b.width - a.width);
    for (const cls of ['', 'dense', 'compact']) {
      if (cls) panel.classList.add(cls);
      for (const {edge, width} of margins) {
        if (width < 145) continue;
        panel.style.maxWidth = width + 'px';
        if (trySlot(edge + '-middle')) return;
      }
    }
    panel.style.maxWidth = '';
    panel.classList.add('strip');
    if (!trySlot('strip-bottom')) panel.hidden = true;
    return;
  }
  if (data.kind === 'chests') {
    // Keep the list anchored at its top as it grows. In crowded rooms
    // protect the first target even if a lower priority label needs space.
    const order = ['left-upper','right-upper','left-lower','right-lower'];
    if (order.includes(dock)) order.unshift(order.splice(order.indexOf(dock), 1)[0]);
    const caches = $('#caches');
    const hard = avoid.length;
    const primary = caches.querySelectorAll('li:not(.secondary)').length;
    for (const [columns, density] of [[1,0], [1,1], [1,2], [2,1], [2,2], [3,2]]) {
      const n = density === 2 ? primary : caches.childElementCount;
      if (columns > n && columns > 1) continue;
      panel.classList.toggle('dense', density > 0);
      panel.classList.toggle('compact', density > 1);
      panel.style.width = Math.floor(Math.min(innerWidth*.32*columns, (density ? 425 : 510)*columns)) + 'px';
      panel.style.setProperty('--cache-rows', Math.max(1, Math.ceil(n/columns)));
      avoid.push(...plaques);
      if (order.some(trySlot)) return;
      avoid.length = hard;
      if (density === 2 && order.some(trySlot)) return;
    }
    panel.style.width = '';
    panel.style.removeProperty('--cache-rows');
  } else if (side >= 204 + 2*gap || data.kind === 'shop') {
    panel.style.maxWidth = Math.floor(side - 2*gap) + 'px';
    if (slots.includes(dock) && trySlot(dock) || slots.some(trySlot)) return;
    if (data.kind === 'rooms' || data.kind === 'shop') {
      panel.classList.add('dense');
      if (slots.includes(dock) && trySlot(dock) || slots.some(trySlot)) return;
      if (data.kind === 'rooms') {
        panel.classList.add('compact');
        if (slots.includes(dock) && trySlot(dock) || slots.some(trySlot)) return;
      }
    }
  }
  // Use the lower margin in small game windows. Never fall back over buffs.
  panel.style.maxWidth = '';
  for (const cls of ['strip', 'compact']) {
    panel.classList.add(cls);
    if (trySlot('strip-bottom')) return;
  }
  panel.hidden = true;
}

// One projection for every room mark. A tooltip cuts a window through this
// layer, never changes the side of the badge or the centre of the route.
function maskMap({cards}) {
  const mask = $('#room-mask');
  if (!mask) return;
  mask.replaceChildren(vector('rect', {width:innerWidth, height:innerHeight, fill:'white'}),
    ...cards.map(([x,y,width,height]) => vector('rect', {x,y,width,height,fill:'black'})));
}

function boardLayer(geometry) {
  const layer = vector('svg',{class:'trail','aria-hidden':true});
  const mask = vector('mask',{id:'room-mask',maskUnits:'userSpaceOnUse',x:0,y:0,width:innerWidth,height:innerHeight});
  const art = vector('g',{mask:'url(#room-mask)'});
  geometry.lines = vector('g',{class:'links'});
  geometry.pins = vector('g',{class:'badges'});
  art.append(geometry.lines,geometry.pins);
  layer.append(mask,art);
  $('#marks').append(layer);
  maskMap(geometry);
}

function pin(row, tone, geometry, pinned = false) {
  if (!coords(row.pos)) return;
  const { cards, pitch, pins } = geometry;
  const x = row.pos[0]*innerWidth, y = row.pos[1]*innerHeight;
  const radius = Math.max(11, Math.min(.137*pitch, 24));
  const label = row.label || (row.index == null ? '?' : row.index + 1);
  if (pins && !pinned) {
    const g = vector('g',{class:'pin '+tone,transform:'translate('+x+' '+y+')'});
    const badge = vector('g',{transform:'translate('+(.32*pitch)+' '+(-.278*pitch)+')'});
    const d = vector('circle',{class:'rim',r:.367*pitch});
    const marker = vector('circle',{class:'disc',r:radius});
    const sym = icon(({best:'here',seen:'seen',skip:'gauntlet',locked:'lock'})[tone] || 'unknown');
    sym.removeAttribute('class');
    for (const [k,v] of Object.entries({x:-.74*radius,y:-.74*radius,width:1.48*radius,height:1.48*radius,'stroke-width':2.8}))
      sym.setAttribute(k,v);
    badge.append(marker,sym);
    g.append(d,badge);
    pins.append(g);
    return true;
  }
  // Pinned cards and shop offers have their own fixed anchor in the UI.
  const dx = tone === 'offer' ? innerHeight*.28 : 0;
  if (x+dx < radius || y < radius || x+dx+radius > innerWidth || y+radius > innerHeight ||
      overlaps([x+dx-radius,y-radius,2*radius,2*radius], cards)) return false;
  const el = document.createElement('span');
  el.className = 'pin ' + tone;
  el.textContent = label;
  el.style.left = (x+dx)+'px';
  el.style.top = y+'px';
  $('#marks').append(el);
  return true;
}

function trail(start, route, { pitch, lines }) {
  if (!lines) return;
  const point = pos => [pos[0]*innerWidth, pos[1]*innerHeight];
  let [x,y] = point(start);
  const r = pitch*.367;
  for (const step of route) {
    if (!coords(step?.pos)) break;
    const [cx,cy] = point(step.pos);
    const dist = Math.hypot(cx-x, cy-y);
    if (dist < 2*r || cx <= x) break;
    const dx = (cx-x)*r/dist, dy = (cy-y)*r/dist;
    const segment = {x1:x+dx,y1:y+dy,x2:cx-dx,y2:cy-dy};
    const cls = step.now ? 'now' : 'later';
    lines.append(vector('line',{...segment,class:'shadow'}),vector('line',{...segment,class:cls}));
    if (step.now) {
      const angle = Math.atan2(cy-y,cx-x)*180/Math.PI;
      lines.append(vector('path',{class:'arrowhead',d:'M-5 -7 5 0 -5 7',
        transform:'translate('+((x+cx)/2)+' '+((y+cy)/2)+') rotate('+angle+') scale('+Math.max(.74,pitch/115)+')'}));
    } else lines.append(vector('circle',{cx,cy,r,class:cls}));
    x=cx; y=cy;
  }
}

function position(rooms, best, pinned, t) {
  if (rooms.length < 2 || !rooms.every(r => coords(r.pos))) return '';
  const axis = pinned ? 0 : 1;
  const sorted = [...rooms].sort((a, b) => a.pos[axis] - b.pos[axis]);
  const i = sorted.indexOf(best);
  if (sorted.some((r, j) => j !== i && Math.abs(r.pos[axis] - best.pos[axis]) < .02)) return '';
  if (!i) return pinned ? t('à esquerda', 'left') : t('em cima', 'top');
  if (i === rooms.length - 1) return pinned ? t('à direita', 'right') : t('embaixo', 'bottom');
  if (rooms.length === 3) return t('no meio', 'middle');
  return (i + 1) + (pinned ? t('ª da esquerda', ' from left') : t('ª de cima', ' from top'));
}

const pathText = steps => (steps || []).map(r => [r.room?.replace(' Trial',''), r.reward,
  r.affliction].filter(Boolean).join(' · ')).join(' → ');

function itinerary(data, t) {
  if (!data.previousPlan?.length) return {
    mode:t('Sekhemas','Sekhemas'), title:'', reason:t('Abra o mapa para comparar as saídas.', 'Open the map to compare exits.')
  };
  $('#mini').append(routeStrip(data.previousPlan));
  return {mode: t('Rota salva', 'Saved plan'), title: '', reason: objective(data.previousPlan[0], t)};
}

function route(data, t, geometry) {
  if (!data.pinned) boardLayer(geometry);
  const rooms = (data.rooms || []).filter(numbered);
  const v = data.vision || {};
  const avoid = data.action === 'avoid';
  const restricted = r => r.hiddenRoom || r.hiddenReward || r.hiddenAffliction;
  const limited = v.hiddenAll || restricted(v) ||
    rooms.some(r => restricted(r) || r.typeOnly || r.room === 'Unknown Trial');
  const hasType = r => r?.room && r.room !== 'Unknown Trial' && !r.hiddenRoom && !v.hiddenRoom &&
    !v.hiddenAll && r.visible !== false;
  // Comparing what is visible is not the same as reading a whole card.
  // A forced or provisional choice must never turn an unknown into a check mark.
  const readable = r => hasType(r) && !r.typeOnly && (v.hiddenAffliction || r.affliction !== '?') &&
    (v.hiddenReward || r.reward || !r.room.endsWith(' Trial'));
  const full = r => readable(r) && !restricted(r) && !restricted(v);
  const seen = new Set(rooms.filter(full).map(r => r.index)).size;
  const total = amount(data.expected) && data.expected > 0 ? data.expected : null;
  const best = !avoid && data.complete === true && !data.partial && total === rooms.length &&
    new Set(rooms.filter(readable).map(r => r.index)).size === total &&
    rooms.find(r => r.index === data.confirmed);
  const match = (r, pos) => coords(r.pos) && Math.abs(r.pos[0]-pos[0]) < .02 && Math.abs(r.pos[1]-pos[1]) < .032;
  const places = !data.pinned && data.nodes?.length ? data.nodes.filter(coords)
    : [...rooms].sort((a, b) => a.index-b.index).map(r => r.pos);
  const any = data.action === 'any' || data.action === 'hidden';
  const target = !best && coords(data.target) && places.find(p => match({pos:p}, data.target));
  const hidden = v.hiddenAll || data.action === 'saved' || data.action === 'branches' || data.action === 'hidden';
  const guided = hidden || any || avoid || data.action === 'only';
  const quiet = guided || limited;
  const last = data.history?.at(-1);
  const past = last ? t('Concluída · ', 'Completed · ') + pathText([last]) : '';
  const saved = data.previousPlan?.length ? t('Plano anterior · ', 'Prior plan · ') + pathText(data.previousPlan) : '';
  places.forEach((pos, i) => {
    const r = rooms.find(r => coords(pos) ? match(r, pos) : r.index === i);
    const goal = (r && r === best) || pos === target;
    const avoided = r?.room === 'Gauntlet Trial' && data.avoidGauntlet !== false && !goal && hasType(r) && places.length > 1;
    const line = document.createElement('li'), name = document.createElement('span'), status = document.createElement('b');
    const read = r && full(r);
    const concealed = !hasType(r) && (hidden || v.hiddenRoom || r?.hiddenRoom || r?.room === 'Unknown Trial');
    if (coords(pos)) pin({pos, label:goal ? '➜' : read ? '✓' : '?'},
      goal ? 'best' : avoided ? 'skip' : concealed ? 'locked' : read ? 'seen' : 'uncertain', geometry, data.pinned);
    line.className = goal ? 'chosen' : avoided ? 'avoid' : read ? 'read' : '';
    const exit = places.length === 1 ? t('Saída','Exit') :
      i === 0 ? (data.pinned ? t('Esquerda','Left') : t('Em cima','Top')) :
      i === places.length-1 ? (data.pinned ? t('Direita','Right') : t('Embaixo','Bottom')) :
      places.length === 3 ? t('Meio','Middle') : t('Saída ','Exit ')+(i+1);
    name.append(icon(concealed ? 'lock' : roomKey(r)), concealed ? exit : short(r?.room) || exit);
    if (r?.reward && !v.hiddenReward && !r.hiddenReward) name.append(rewardIcon(r.reward), short(r.reward));
    if (r?.affliction && !(r.typeOnly && r.affliction === '?' && !r.hiddenAffliction)) {
      const penalty = document.createElement('small');
      penalty.append(icon('danger'), v.hiddenAffliction || r.hiddenAffliction ? t('Aflição oculta','Hidden affliction')
        : r.affliction === '?' ? t('Aflição incerta','Unclear affliction') : r.affliction);
      name.append(penalty);
    }
    status.append(icon(goal?'here':avoided?'gauntlet':read?'seen':concealed?'lock':quiet?'eye':'unknown'));
    status.append(goal ? (avoid && !hasType(r) ? t('Tente', 'Try') : t('Siga', 'Go')) : avoided ? t('Evite','Avoid') : read ? t('Lida', 'Read')
      : concealed ? t('Oculta','Hidden') : quiet ? t('Parcial', 'Partial') : r ? t('Conferir', 'Recheck') : t('Falta ler', 'Unread'));
    line.append(name, status);
    $('#choices').append(line);
  });
  const future = (data.future || []).filter(coords);
  const destination = best?.pos || target;
  minimap(data, places, future, destination, readable, t);
  let ahead = 0;
  for (const pos of future) {
    const known = (data.preview || []).some(r => match(r, pos) && readable(r));
    if (known) ahead++;
    if (known || !quiet) pin({pos, label: known ? '✓' : '?'}, known ? 'seen' : 'future', geometry);
  }
  const types = rooms.filter(hasType).length;
  const count = (limited || avoid || hidden) && types >= seen ? types + '/' + (total ?? '–') +
    t(total === 1 ? ' tipo' : ' tipos', total === 1 ? ' type' : ' types')
    : seen + '/' + (total ?? '–') + t(total === 1 ? ' lida' : ' lidas', ' read');
  if (!best && (any || target)) {
    if (target && coords(data.origin)) trail(data.origin, [{pos:target, now:true}], geometry);
    const exits = places.map(pos => ({pos}));
    const i = places.indexOf(target);
    const choice = target && rooms.find(r => match(r,target));
    const name = i >= 0 ? [hasType(choice) ? short(choice.room) : t('Saída ', 'Exit ') + (i+1),
      position(exits, exits[i], false, t)].filter(Boolean).join(' · ') : '';
    return {count, mode: any ? t('Sem preferência', 'No preference') : data.action === 'only'
        ? t('Única saída', 'Only exit') : avoid ? t('Visão limitada','Restricted vision') : t('Rota salva','Saved plan'),
      title: '', directive:name || t('Qualquer saída','Any exit'), symbol:hasType(choice) ? roomKey(choice) : 'here',
      reason:data.hint, detail: data.warning,
      tone: target && !avoid ? 'best' : 'provisional', next: any || avoid ? '' : saved, tip: past};
  }
  const exits = places.map(pos => ({pos}));
  const unread = !quiet && total && exits.find(e => coords(e.pos) && !rooms.some(r=>match(r,e.pos)&&full(r)));
  const whereNext = unread && position(exits,unread,data.pinned,t);
  if (!best) return {
    count, mode: t('Lendo o mapa', 'Reading map'), title: '',
    directive: whereNext ? t('Leia a sala ', 'Read room · ') + whereNext :
      limited ? t('Visão limitada', 'Restricted vision') : t('Compare as salas','Compare rooms'), symbol:'eye',
    detail: data.warning, next: saved, tip: past, reason: data.hint || (quiet ? '' : !total || seen === total
      ? t('Afaste o mouse para ver todas as saídas.', 'Move the mouse off the rooms to see all exits.')
      : t('Passe o mouse nas salas com ? até aparecer ✓.', 'Hover over each ? until it shows ✓.')),
  };
  const where = position(rooms, best, data.pinned, t);
  const steps = data.route || [];
  if (!data.pinned && coords(best.pos)) {
    if (coords(data.origin)) trail(data.origin, [{...best, now:true}, ...steps], geometry);
    else if (steps.length) trail(best.pos, steps, geometry);
  }
  if (steps.length) $('#next').append(routeStrip(steps));
  const tip = limited ? '' : !hidden && ahead < future.length && best.room?.endsWith(' Trial') ? t('Passe o mouse nas próximas salas para planejar a rota.',
        'Hover over rooms ahead to plan the route.') : '';
  return {
    count, tone: 'best', mode: t('Rota confirmada', 'Route confirmed'),
    directive: [short(best.room),where].filter(Boolean).join(' · '), symbol: roomKey(best),
    title: '', detail: limited ? data.warning : '', tip: [!limited && data.warning, past, tip].filter(Boolean).join('  •  '),
    reason: limited && data.hint || best.reason || objective(best,t),
  };
}

function merchant(data, t, geometry) {
  const { water, cost, remaining, partial } = data;
  const stock = (data.stock || []).filter(numbered);
  const order = (data.buy || []).map(i => stock.find(r => r.index === i));
  const safe = !partial && stock.length && amount(water) && stock.every(r => amount(r.price))
    && order.every(r => r?.buy && r.name) && new Set(order).size === order.length
    && amount(cost) && amount(remaining) && water - cost === remaining
    && order.reduce((sum, r) => sum + r.price, 0) === cost;
  const head = { right: true, mode: 'Balbala', count: amount(water) ? t('Água ', 'Water ') + water : '',
    tip: data.waterNote };
  if (!safe) return {
    ...head, title: t('Leitura incompleta', 'Incomplete reading'),
    reason: t('Confira o saldo e os preços na loja.', 'Check your water and prices in the shop.'),
  };
  head.detail = t('Total ', 'Total ') + cost + t(' · Sobram ', ' · Left ') + remaining;
  const first = order[0];
  if (!first) return { ...head, title: t('Guarde a água', 'Save your water'),
    reason: t('Nenhuma oferta indicada agora.', 'No suggested purchases right now.') };
  // O número azul é sempre a prioridade de compra, inclusive na própria loja.
  for (const [priority, row] of order.entries()) {
    const visible = row.visible !== false && coords(row.pos);
    if (visible) pin({ pos: row.pos, index: priority }, 'offer', geometry);
    const item = document.createElement('li');
    const name = document.createElement('span');
    const where = document.createElement('small');
    where.textContent = visible ? t('Oferta ', 'Offer ') + (row.index + 1) :
      t('Role a lista para encontrar', 'Scroll to find');
    name.append(row.name, where);
    const price = document.createElement('strong');
    price.append(icon('water'),String(row.price));
    item.append(name, price);
    $('#orders').append(item);
  }
  return {
    ...head, tone: 'offer', title: t('Ordem de compra', 'Purchase order') + ' · ' + order.length,
    reason: first.reason,
  };
}

function pledge(data, t) {
  const rows = (data.offers || []).filter(numbered).sort((a, b) => a.index - b.index);
  const both = r => r.gain?.trim() && r.cost?.trim();
  const read = rows.filter(both).length;
  const full = data.complete === true && !data.partial && read > 0 && read === rows.length &&
    rows.every((r, i) => r.index === i);
  const pick = full && rows.find(r => r.index === data.pick && r.action === 'take');
  const skip = full && data.pick == null && rows.every(r => r.action === 'skip');
  const headings = $('#mini');
  for (const label of [t('Benefício', 'Benefit'), t('Custo', 'Cost')]) {
    const cell = document.createElement('span');
    cell.textContent = label;
    headings.append(cell);
  }
  for (const row of rows) {
    const li = document.createElement('li');
    if (row === pick) li.className = 'chosen';
    const badge = document.createElement('b');
    badge.textContent = row.index + 1;
    li.append(badge);
    for (const text of [row.gain, row.cost]) {
      const cell = document.createElement('span');
      cell.textContent = text?.trim() || t('Não lido', 'Unread');
      li.append(cell);
    }
    if (full && row.reason) {
      const note = document.createElement('small');
      note.textContent = row.reason;
      li.append(note);
    }
    $('#orders').append(li);
  }
  return {
    mode: pick ? t('Aceite o pacto ', 'Take pledge ') + (pick.index + 1) :
      skip ? t('Pactos · feche sem aceitar', 'Pledges · skip all') :
      full ? t('Confira os pactos', 'Review pledges') : t('Pactos · leitura parcial', 'Pledges · partial scan'),
    count: rows.length ? read + '/' + rows.length + t(rows.length === 1 ? ' lido' : ' lidos', ' read') : '',
    title: '', tone: pick ? 'best' : '',
    reason: full ? data.hint : t('Não aceite ainda. Afaste o cursor e confira os dois lados.', 'Wait. Move the cursor away and check both sides.'),
  };
}

function chests(data, t, geometry) {
  const { avoid } = geometry;
  geometry.plaques = [];
  const rows = (data.chests || []).filter(row => row?.name);
  const keys = { bronze:'Bronze', silver:t('Prata','Silver'), gold:t('Ouro','Gold') };
  const colors = { bronze:'#edae79', silver:'#d1deec', gold:'#ffcf60' };
  const pending = Object.keys(keys).filter(key => data.chestUncertain?.includes(key));
  const visible = row => !data.paused && row.visible !== false && coords(row.pos);
  // A hidden #1 remains #1 until the next key reading confirms an opening.
  const order = rows.filter(row => row.open === true && !row.used && !row.pending);
  const first = order[0];
  const w = innerWidth, h = innerHeight, gap = Math.max(5, .012*h);
  let location = '';
  // Give each recommended opening its own number. Group only the remainder
  // and never merge a used cache with a namesake that is still unopened.
  const remaining = new Map();
  for (const row of rows) {
    if (order.includes(row)) continue;
    const group = [row.name, !!row.pending, !!row.used].join('|');
    if (!remaining.has(group)) remaining.set(group, []);
    remaining.get(group).push(row);
  }
  const other = [...remaining.values()].sort(([a],[b]) => Number(!!b.pending) - Number(!!a.pending));
  const grouped = [...order.map(row => [row]), ...other];
  let secondary = 0;
  for (const [index, group] of grouped.entries()) {
    const [row] = group;
    const item = document.createElement('li'), rank = document.createElement('b');
    const name = document.createElement('span'), status = document.createElement('small');
    const recommended = index < order.length;
    const n = group.length, here = group.filter(visible).length;
    rank.textContent = row.used ? '✓' : row.pending ? '?' : recommended ? index + 1 : '–';
    name.textContent = row.name + (n > 1 ? ' ×' + n : '');
    status.textContent = row.used ? t('Aberto','Opened') : row.pending ? t('Conferir','Check') :
      here ? (n > 1 ? here + '/' + n + ' ' : '') + t('Na tela','On screen') :
      t('Fora da tela','Off screen');
    item.className = row === first ? 'target' : recommended ? 'recommended' : row.pending ? 'pending' : '';
    if (!recommended && !row.pending && (order.length || index >= 5)) {
      item.classList.add('secondary');
      secondary += n;
    }
    if (row.used) item.classList.add('used');
    if (!here) status.className = 'away';
    item.append(rank, icon('key', colors[row.key]), name, status);
    $('#caches').append(item);
  }
  if (secondary) {
    const note = document.createElement('span');
    note.className = 'others';
    note.textContent = '+' + secondary + t(' no Hideout', ' in Hideout');
    $('#keys').append(note);
  }
  for (const row of rows) {
    if (!visible(row)) continue;
    const exact = Array.isArray(row.rect) && row.rect.length === 4 && row.rect.every(Number.isFinite)
      && row.rect[2] > 0 && row.rect[3] > 0;
    const width = Math.max(.27, .014*row.name.length);
    const [x, y, a, b] = exact ? row.rect :
      [row.pos[0] - width*h/(2*w), row.pos[1] - .03, width*h/w, .06];
    const plaque = [x*w-gap, y*h-gap, a*w+2*gap, b*h+2*gap];
    if (row !== first) {
      geometry.plaques.push(plaque);
      continue;
    }
    const blocked = overlaps(plaque, avoid);
    avoid.push(plaque);
    const [cx, cy] = row.pos;
    location = [cy < .35 ? t('alto', 'top') : cy > .65 ? t('baixo', 'bottom') : '',
      cx < .35 ? t('esquerda', 'left') : cx > .65 ? t('direita', 'right') : ''].filter(Boolean).join(' · ')
      || t('centro', 'centre');
    if (blocked) continue;
    // Contorno transparente, sem número nem texto em cima da placa do jogo.
    const el = document.createElement('span');
    el.className = 'chest-mark best';
    Object.assign(el.style, { left: x*100 + '%', top: y*100 + '%', width: a*100 + '%', height: b*100 + '%' });
    $('#marks').append(el);
  }
  const hud = data.run?.hud || {};
  for (const [key, label] of Object.entries(keys)) {
    const count = document.createElement('span');
    count.append(icon('key', colors[key]), label + ' ' + (amount(hud[key]) ? hud[key] : '—'));
    $('#keys').append(count);
  }
  const count = rows.length + t(rows.length === 1 ? ' visto' : ' vistos', ' seen') +
    ' · ' + rows.filter(visible).length + t(' na tela', ' on screen');
  const next = pending.length ? t('Confirme no Hideout qual baú abriu', 'Confirm the opened chest in Hideout') +
    ' · ' + pending.map(k => keys[k]).join(', ') : '';
  if (!first) return {
    count, next, mode: t('Baús da sala', 'Room chests'), title: '',
    reason: rows.find(row => !row.used && row.reason)?.reason ||
      (rows.length && rows.every(r => r.used) ? t('Todos abertos.', 'All opened.') :
        t('Confira os nomes e as chaves.', 'Check the labels and your keys.')),
  };
  return {
    count, next, mode: t('Ordem de abertura', 'Opening order'), tone: 'best', title: '',
    detail: [location ? t('Primeiro', 'First') + ' · ' + location :
      t('Localize o primeiro', 'Find the first chest'), first.reason].filter(Boolean).join(' · '),
  };
}

function altarGoal({goal, cells, hovered}, t) {
  const {parts, total, projected, perfect, covered, full, need} = goal;
  const box = document.createElement('div');
  box.className = 'relic-farm';
  const add = (parent, cls, text) => {
    const node = document.createElement('div');
    node.className = cls;
    node.textContent = text;
    parent.append(node);
    return node;
  };
  const grid = add(box, 'relic-board', '');
  const taken = new Set();
  function tile(x, y, w, h, cls, label) {
    const node = add(grid, cls, label);
    node.style.gridArea = (y+1)+' / '+(x+1)+' / span '+h+' / span '+w;
    for(let i=x;i<x+w;i++) for(let j=y;j<y+h;j++) taken.add(i+j*5);
    return node;
  }
  const focus = parts.find(p=>hovered?.x===p.x && hovered.y===p.y);
  for(const p of parts) {
    const node = tile(p.x,p.y,p.w,p.h,p.action+(p===focus?' focus':''),p.pos);
    const value = document.createElement('b');
    value.textContent = p.value==null ? '?' : p.value+'%';
    node.append(value);
  }
  for(let i=0;i<20;i++) {
    if(i===4 || i===15 || taken.has(i)) continue;
    const x=i%5, y=Math.floor(i/5);
    tile(x,y,1,1,'read',cells.some(([a,b])=>x===a && y===b)?'?':'·');
  }
  const facts = add(box,'relic-steps','');
  const actions = {read:t('Reler','Rescan'),swap:t('Trocar','Replace'),move:t('Mover','Move'),keep:t('Manter','Keep')};
  for (const action of ['read','swap','move']) {
    const points = parts.filter(p=>p.action===action).map(p=>p.pos);
    if(points.length) add(facts,action,actions[action]+' · '+points.join(' '));
  }
  if (perfect) add(facts,'keep',perfect+'/9 '+t('com 20%','at 20%'));
  const missing = Object.entries(need||{}).map(([key,n])=>n+'× '+key.split(' ')[0]).join(' + ');
  if (missing) add(facts,'buy',t('Faltam ','Need ')+missing+' · 20%');
  if (!full) add(facts,'progress',covered+'/18 '+t('casas lidas','slots read'));
  $('#mini').append(box);
  const amount = covered ? total+'% → '+String(projected).replace('.',t(',','.'))+'%' : t('Leia o altar','Scan the altar');
  const hint = total===180 ? t('Altar pronto. Procure Enchanted Urn.', 'Altar ready. Look for Enchanted Urn.') :
    full ? t('Priorize as trocas em vermelho.', 'Replace the red relics first.') :
    t('Passe o mouse nas peças com “?”.','Hover over the relics marked “?”.');
  return {
    right:true, mode:t('Relíquias · 234%','Relics · 234%'),
    count:full?(total===180?t('Pronto','Ready'):t('Faltam ','Missing ')+(180-total)+t(' na base',' base')):t('Parcial','Partial'),
    title:amount, tone:total===180?'best':'provisional',
    reason:covered?t('Base → previsão com Enchanted Urn. ','Base → estimate with Enchanted Urn. ')+hint:hint,
    detail:focus ? actions[focus.action]+' '+focus.pos+' · '+focus.base+(focus.value==null?'':' · '+focus.value+'%') : '',
    lines:focus ? (hovered.mods||[]).slice(0,2).map(s=>s.toLowerCase()) : [],
  };
}

function altar(data, t) {
  const { seen, empty, cells = [], relics = [], hovered } = data.run?.altar || {};
  if (data.run?.altar?.goal && (cells.length || relics.length)) return altarGoal(data.run.altar, t);
  const read = relics.filter(r => r.mods?.length);
  const n = read.length;
  if (cells.length) {
    const grid = document.createElement('div');
    grid.className = 'altar-grid';
    for (let y=0; y<4; ++y) for (let x=0; x<5; ++x) {
      const cell = document.createElement('span');
      if ((x===4 && y===0) || (x===0 && y===3)) cell.className = 'blocked';
      else if (cells.some(([a,b])=>x===a && y===b)) cell.className = 'placed';
      if (read.some(r => r.x === x && r.y === y)) cell.append(icon('seen'));
      if (hovered?.x === x && hovered.y === y) cell.classList.add('inspecting');
      grid.append(cell);
    }
    const caption = document.createElement('div');
    caption.append(cells.length + t('/18 casas ocupadas','/18 slots filled'));
    const legend = document.createElement('small');
    legend.append(icon('seen'), t('Relíquia lida','Relic read'));
    caption.append(legend);
    $('#mini').append(grid, caption);
  }
  const count = n ? n + t(n === 1 ? ' lida' : ' lidas', ' read') : '';
  const head = { right: true, mode: t('Altar de relíquias', 'Relic Altar'), count };
  if (seen === true && empty === true && !cells.length && !relics.length && !hovered) return {
    ...head, tone: 'empty', title: t('Altar vazio', 'Empty altar'),
    reason: t('Sumiram após o portal? Relogue com o mesmo personagem antes de confirmar.', 'Missing after a portal? Log back into the same character before confirming.'),
  };
  if (!hovered) return {
    ...head, title: t('Confira as relíquias', 'Check your relics'),
    reason: t('Passe o mouse sobre cada relíquia da grade para ler os efeitos.',
              'Hover over each relic in the grid to read its effects.'),
  };
  const mods = (hovered.mods || []).slice(0, 2).join(' · ');
  return {
    ...head, title: hovered.name || hovered.base, detail: mods,
    reason: mods ? t('Passe o mouse sobre a próxima relíquia.', 'Hover over the next relic.')
      : t('Mantenha o mouse na peça até aparecerem os efeitos.', 'Keep hovering until the effects appear.'),
  };
}

function resources(data, t) {
  const {hud = {}, honourPct, stale, boons, afflictions} = data.run || {};
  const foot = $('#stats'), reserve = $('#reserve');
  foot.replaceChildren();
  reserve.replaceChildren();
  if (data.kind === 'altar') return;
  const add = (to, key, color, text) => {
    const chip = document.createElement('span');
    chip.append(icon(key,color), String(text));
    to.append(chip);
  };
  const goal = { relics:t('Relíquias','Relics'), farm:t('Chaves','Keys'), safe:t('Concluir','Finish'),
    speed:t('Velocidade','Speed'), nohit:t('Sem hit','No hit') }[data.goal];
  if (hud.floor >= 1 && hud.floor <= 4) add(foot,'door','#f3cf8d',t('Andar ','Floor ')+hud.floor+'/4');
  if (data.kind === 'chests') return;
  const total = amount(hud.current) && amount(hud.maximum) && hud.maximum > 0 && hud.current <= hud.maximum;
  const pct = total ? Math.round(hud.current*100/hud.maximum) : honourPct;
  if (amount(pct) && pct <= 100) {
    const prefix = stale ? t('Última ', 'Last ') : '';
    add(foot,'heart',stale ? '#b3aa9b' : '#ff9380',prefix+(total ? hud.current+'/'+hud.maximum : pct+'%'));
    const bar = document.createElement('div');
    bar.className = 'honour' + (stale?' stale':pct<=35?' critical':'');
    bar.style.setProperty('--filled',pct+'%');
    foot.append(bar);
  }
  if (data.kind !== 'shop' && amount(hud.water)) add(foot,'water','#74ceff',hud.water);
  if (!['rooms','hud'].includes(data.kind)) return;
  if (goal) add(reserve,'compass','#e8bc6b',goal);
  for (const [kind, color] of [['bronze','#eea368'],['silver','#cfe1ef'],['gold','#ffd558']])
    if (amount(hud[kind])) add(reserve,'key',color,hud[kind]);
  if (boons) add(reserve,'ritual','#88eab1',boons);
  if (afflictions) add(reserve,'danger','#ff9070',afflictions);
}

function positionPanel(panel, data, geometry) {
  panel.removeAttribute('style');
  panel.classList.remove('strip','dense','compact');
  panel.hidden = false;
  place(panel, data, geometry);
}

let current, drawn = '', queued = false;
function render(data) {
  const panel = $('aside');
  const geometry = layout(data);
  // The tooltip and pointer are occluders, never part of the map.
  // A hover can update the clipping alone without remounting a single pin.
  if (data.kind === 'rooms' && !data.pinned) {
    const {cards, cursor, ...decision} = data;
    const key = JSON.stringify([innerWidth,innerHeight,decision]);
    if (drawn === key && $('#room-mask')) {
      maskMap(geometry);
      const r = panel.getBoundingClientRect();
      if (panel.hidden || overlaps([r.x,r.y,r.width,r.height],geometry.avoid))
        positionPanel(panel,data,geometry);
      return;
    }
    drawn = key;
  } else drawn = '';
  $('#marks').replaceChildren();
  $('#marks').classList.toggle('tentative', data.kind === 'rooms' && data.action === 'avoid');
  $('#mini').replaceChildren();
  $('#next').replaceChildren();
  $('#orders').replaceChildren();
  $('#choices').replaceChildren();
  $('#keys').textContent = '';
  $('#caches').replaceChildren();
  const draw = { rooms: route, shop: merchant, altar, chests, pledge, hud: itinerary }[data.kind];
  if (!draw) {
    panel.hidden = true;
    return;
  }
  document.documentElement.lang = data.lang === 'en' ? 'en' : 'pt-BR';
  const t = (pt, en) => data.lang === 'en' ? en : pt;
  const info = draw(data, t, geometry);
  panel.className = [data.kind, info.right && 'right', info.tone].filter(Boolean).join(' ');
  $('#mode').replaceChildren(icon(({shop:'merchant', chests:'chest', altar:'ritual', pledge:'pledge'})[data.kind] || 'compass'),
    (data.paused ? t('Pausa · ', 'Paused · ') : '') + info.mode);
  $('#count').textContent = info.count || '';
  $('h1').textContent = info.title;
  $('#detail').textContent = info.detail || '';
  $('p').textContent = info.reason || '';
  if (info.next) $('#next').textContent = info.next;
  $('#tip').textContent = info.tip || '';
const directive = $('#directive');
  directive.replaceChildren();
  if (info.directive) directive.append(icon(info.symbol), info.directive);
  resources(data,t);
  positionPanel(panel, data, geometry);
}

function schedule() {
  if (queued || !current) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    render(current);
  });
}
ipcRenderer.on('sekhemas', (_, data) => {
  if (current?.kind !== data.kind) dock = '';
  current = data;
  schedule();
});
window.addEventListener('resize', schedule);
document.fonts.addEventListener('loadingdone', () => { drawn = ''; schedule(); });
