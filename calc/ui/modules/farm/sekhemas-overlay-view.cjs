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
  const all = [...places, ...future], origin = coords(data.origin) ? data.origin : null;
  if (origin) all.unshift(origin);
  const rows = [...(data.rooms || []), ...(data.preview || [])];
  const path = [origin, goal, ...(data.route || []).map(r => r.pos)].filter(coords);
  const same = (a,b) => coords(a) && coords(b) && Math.abs(a[0]-b[0]) < .012 && Math.abs(a[1]-b[1]) < .02;
  const columns = [...new Set(all.map(p => Math.round(p[0]*100)))].sort((a,b)=>a-b);
  const minY = Math.min(...all.map(p=>p[1])), maxY = Math.max(...all.map(p=>p[1]));
  const height = Math.min(244, Math.max(94, 52 + (maxY-minY)*512));
  const width = 390, step = Math.min(104, (width-64)/Math.max(1,columns.length-1));
  const center = p => [width/2 + (columns.indexOf(Math.round(p[0]*100)) - (columns.length-1)/2)*step,
    height/2 + (p[1]-(minY+maxY)/2)*Math.min(512, (height-48)/(maxY-minY || 1))];
  const map = vector('svg', {viewBox:'0 0 '+width+' '+height, class:'mini-board'});
  const edges = [...(data.edges || []), ...(origin ? places.map(p=>[origin,p]) : [])];
  for (const [a,b] of edges) {
    if (!coords(a) || !coords(b)) continue;
    const [x1,y1] = center(a), [x2,y2] = center(b);
    map.append(vector('line',{x1,y1,x2,y2,class:'branch'}));
  }
  path.slice(1).forEach((p,i)=>{
    const [x1,y1] = center(path[i]), [x2,y2] = center(p);
    map.append(vector('line',{x1,y1,x2,y2,class: same(goal,p) ? 'go' : 'then'}));
  });
  for (const pos of all) {
    const [x,y] = center(pos), row = rows.find(r=>same(r.pos,pos));
    const selected = same(goal,pos), here = same(origin,pos), known = row && readable(row);
    const next = path.some(p=>same(p,pos)), hidden = data.vision?.hiddenAll && !known;
    const color = here ? '#c1a578' : selected ? '#80f3ad' : next ? '#85cfff' : known ? '#b1c2c7' : '#e8bb72';
    const g = vector('g',{transform:'translate('+x+' '+y+')',color});
    if (selected) g.append(vector('circle',{r:20,stroke:color,fill:'none',opacity:.4}));
    g.append(vector('circle',{r:17,stroke:color,'stroke-width':next?2.4:1.35,fill:selected?'#143822':next?'#132b3d':'#1a1611',
      'stroke-dasharray':known||here||selected?'none':'3 3'}));
    const glyph = here ? icon('here') : !known ? icon(hidden?'lock':'unknown') : rewardIcon(row.reward);
    for (const [k,v] of Object.entries({x:-12,y:-12,width:24,height:24})) glyph.setAttribute(k,v);
    g.append(glyph);
    if (row?.affliction) {
      g.append(vector('circle',{cx:13,cy:-12,r:7,fill:'#74291f',stroke:'#ff946d'}));
      const dot = vector('text',{x:13,y:-8,'text-anchor':'middle',fill:'#ffe1ce'});
      dot.textContent = '!'; g.append(dot);
    }
    map.append(g);
  }
  const legend = document.createElement('div');
  legend.className = 'mini-legend';
  const ahead = future.filter(p=>rows.some(r=>same(p,r.pos)&&readable(r))).length;
  if (goal) legend.append(icon('here','#80f3ad'),t('Agora','Now'));
  if (future.length) legend.append(icon('eye','#85cfff'), t('Adiante ','Ahead ')+ahead+'/'+future.length);
  if (rows.some(r=>r.affliction)) legend.append(icon('danger','#ff946d'),t('Aflição','Affliction'));
  $('#mini').append(map,legend);
}

function overlaps([x, y, w, h], boxes) {
  return boxes.some(([a, b, width, height]) => x < a + width && x + w > a && y < b + height && y + h > b);
}

function layout(data) {
  const w = innerWidth, h = innerHeight;
  const pitch = h * (data.step > .07 && data.step < .17 ? data.step : .107);
  const cards = (data.cards || []).filter(b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite))
    .map(([x, y, a, b]) => [x*w - .015*h, y*h - .015*h, a*w + .03*h, b*h + .03*h]);
  // Se o OCR não conseguiu delimitar uma descrição, reserve espaço acima e abaixo do cursor.
  // Reserve the top of the client even if the effects change mid-fight.
  // Never mask a live buff with a label or a route marker.
  cards.push([0, 0, .32*w, .25*h]);
  const avoid = [...cards];
  if (data.serviceRect) {
    const [x, y, width, height] = data.serviceRect;
    avoid.push([x*w-6, y*h-6, width*w+12, height*h+12]);
  }
  if (data.kind === 'rooms' && !cards.length && coords(data.cursor)) {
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
function place(panel, data, { avoid, pitch }) {
  const gap = Math.max(6, innerHeight * .012);
  const top = Math.ceil(innerHeight * .26);
  const base = Math.floor(innerHeight * .805);
  const side = data.kind === 'rooms' ? innerWidth*Math.max(data.center ?? .5, 1-(data.center ?? .5)) - 4.1*pitch : innerWidth * .35;
  const right = data.kind === 'shop' || !data.nodes?.length || data.nodes[0]?.[0] < .5;
  const edges = data.kind === 'rooms' || data.kind === 'hud' ? ['left', 'right'] : right ? ['right', 'left'] : ['left', 'right'];
  const heights = data.kind === 'rooms' ? ['upper','middle','lower'] : ['middle','upper','lower'];
  const slots = edges.flatMap(edge => heights.map(v => edge + '-' + v));
  const trySlot = key => {
    const { offsetWidth: w, offsetHeight: h } = panel;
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
  if (side >= 204 + 2*gap || data.kind === 'shop') {
    panel.style.maxWidth = Math.floor(side - 2*gap) + 'px';
    if (slots.includes(dock) && trySlot(dock) || slots.some(trySlot)) return;
    if (data.kind === 'rooms' || data.kind === 'shop') {
      panel.classList.add('dense');
      if (slots.includes(dock) && trySlot(dock) || slots.some(trySlot)) return;
    }
  }
  if (data.kind === 'chests') {
    // Deixe as placas livres mesmo quando há muitos nomes de baús.
    panel.classList.add('dense');
    for (const edge of edges) {
      const space = Math.min(side, ...avoid.map(([x, , w]) => edge === 'left' ? x : innerWidth - x - w));
      if (space < 148 + 2*gap) continue;
      panel.style.maxWidth = Math.floor(space - 2*gap) + 'px';
      if (trySlot(edge + '-middle')) return;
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

function pin(row, tone, { cards, pitch }, pinned = false) {
  if (!coords(row.pos)) return;
  const x = row.pos[0]*innerWidth, y = row.pos[1]*innerHeight;
  const radius = Math.max(13, .018*innerHeight);
  const offsets = tone === 'offer' ? [[innerHeight*.28, 0]] : pinned ? [[0, 0], [0, -radius]] :
    [[.45*pitch, -.16*pitch], [.45*pitch, .16*pitch], [-.45*pitch, .16*pitch]];
  const offset = offsets.find(([dx, dy]) => x+dx >= radius && y+dy >= radius &&
    x+dx+radius <= innerWidth && y+dy+radius <= innerHeight &&
    !overlaps([x+dx-radius, y+dy-radius, 2*radius, 2*radius], cards));
  if (!offset) return;
  const [dx, dy] = offset;
  const el = document.createElement('span');
  el.className = 'pin ' + tone;
  el.textContent = row.label || (row.index == null ? '?' : row.index + 1);
  el.style.left = (x + dx) + 'px';
  el.style.top = (y + dy) + 'px';
  const d = pitch*.74;
  if (tone === 'best' && !pinned && !overlaps([x-d/2, y-d/2, d, d], cards)) {
    el.classList.add('ring');
    el.style.setProperty('--diameter', d + 'px');
    el.style.setProperty('--dx', -dx + 'px');
    el.style.setProperty('--dy', -dy + 'px');
  }
  $('#marks').append(el);
  return true;
}

function trail(start, route, { pitch, cards }) {
  // Recorte também o traçado. Uma linha entre duas salas livres pode cruzar um cartão.
  const svg = (tag, values) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(values)) el.setAttribute(k, v);
    return el;
  };
  const path = svg('svg', { class: 'trail', 'aria-hidden': 'true' });
  const mask = svg('mask', { id: 'route-mask', maskUnits: 'userSpaceOnUse', width: innerWidth, height: innerHeight });
  mask.append(svg('rect', { width: innerWidth, height: innerHeight, fill: 'white' }));
  for (const [x, y, width, height] of cards) mask.append(svg('rect', { x, y, width, height, fill: 'black' }));
  const lines = svg('g', { mask: 'url(#route-mask)' });
  const point = pos => [pos[0]*innerWidth, pos[1]*innerHeight];
  let [x, y] = point(start);
  const r = pitch*.37;
  for (const step of route) {
    if (!coords(step?.pos)) break;
    const [cx, cy] = point(step.pos);
    const dist = Math.hypot(cx-x, cy-y);
    if (dist < 2*r || cx <= x) break;
    const dx = (cx-x)*r/dist, dy = (cy-y)*r/dist;
    const cls = step.now ? 'now' : 'later';
    lines.append(svg('line', { x1: x+dx, y1: y+dy, x2: cx-dx, y2: cy-dy, class: cls }),
      svg('circle', { cx, cy, r, class: cls }));
    x = cx;
    y = cy;
  }
  path.append(mask, lines);
  $('#marks').prepend(path);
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
  $('#mini').append(routeStrip(data.previousPlan));
  return {mode: t('Rota salva', 'Saved plan'), title: '', reason: objective(data.previousPlan[0], t)};
}

function route(data, t, geometry) {
  const rooms = (data.rooms || []).filter(numbered);
  const v = data.vision || {};
  const readable = r => r.visible !== false && (v.hiddenAffliction || r.affliction !== '?') &&
    (r.room || v.hiddenRoom) && (v.hiddenReward || r.reward || (r.room && !r.room.endsWith(' Trial')));
  const seen = new Set(rooms.filter(readable).map(r => r.index)).size;
  const total = amount(data.expected) && data.expected > 0 ? data.expected : null;
  const best = data.complete === true && !data.partial && total === rooms.length && seen === total &&
    rooms.find(r => r.index === data.confirmed);
  const match = (r, pos) => coords(r.pos) && Math.abs(r.pos[0]-pos[0]) < .02 && Math.abs(r.pos[1]-pos[1]) < .032;
  const places = !data.pinned && data.nodes?.length ? data.nodes.filter(coords)
    : [...rooms].sort((a, b) => a.index-b.index).map(r => r.pos);
  const any = data.action === 'any' || data.action === 'hidden';
  const target = !best && coords(data.target) && places.find(p => match({pos:p}, data.target));
  const hidden = v.hiddenAll || data.action === 'saved' || data.action === 'branches';
  const last = data.history?.at(-1);
  const past = last ? t('Concluída · ', 'Completed · ') + pathText([last]) : '';
  const saved = data.previousPlan?.length ? t('Plano anterior · ', 'Prior plan · ') + pathText(data.previousPlan) : '';
  places.forEach((pos, i) => {
    const r = rooms.find(r => coords(pos) ? match(r, pos) : r.index === i);
    const goal = (r && r === best) || pos === target;
    if (pos === target) pin({ pos, label:'➜' }, 'best', geometry);
    else if (!r && !hidden && !any) pin({ pos }, 'uncertain', geometry);
    const line = document.createElement('li'), name = document.createElement('span'), status = document.createElement('b');
    const read = r && readable(r);
    line.className = goal ? 'chosen' : read ? 'read' : '';
    name.append(icon(hidden && !r ? 'lock' : roomKey(r)), r ? short(r.room) : hidden ? t('Oculta', 'Hidden')
      : goal ? t('Saída', 'Exit') : t('Passe o mouse', 'Hover here'));
    if (r?.reward) name.append(rewardIcon(r.reward), short(r.reward));
    if (r?.affliction) {
      const penalty = document.createElement('small');
      penalty.append(icon('danger'), r.affliction === '?' ? t('Aflição incerta','Unclear affliction') : r.affliction);
      name.append(penalty);
    }
    status.append(icon(goal?'here':read?'seen':hidden?'lock':'unknown'));
    status.append(goal ? t('Siga', 'Go') : read ? t('Lida', 'Read') : hidden ? '' : r ? t('Conferir', 'Recheck') : t('Falta ler', 'Unread'));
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
    if (known || !hidden) pin({pos, label: known ? '✓' : '?'}, known ? 'seen' : 'future', geometry);
  }
  let marked = false;
  for (const r of rooms) {
    if ((target && match(r,target)) || (hidden && !readable(r))) continue;
    const drawn = pin({ ...r, label: r === best ? '➜' : readable(r) ? '✓' : '?' },
      r === best ? 'best' : readable(r) ? 'seen' : 'uncertain', geometry, data.pinned);
    if (r === best) marked = drawn;
  }
  const count = seen + '/' + (total ?? '–') + t(total === 1 ? ' lida' : ' lidas', ' read');
  if (!best && (any || target)) {
    if (target && coords(data.origin)) trail(data.origin, [{pos:target, now:true}], geometry);
    const name = target && places.length > 1 ? t('Saída ', 'Exit ') + (places.indexOf(target)+1) : '';
    return {count, mode: any ? t('Sem preferência', 'No preference') : data.action === 'only'
        ? t('Única saída', 'Only exit') : name, title: data.hint, detail: data.warning,
      tone: target ? 'best' : '', next: any ? '' : saved, tip: past};
  }
  if (!best) return {
    count, mode: 'Sekhemas', title: t('Compare as salas', 'Compare rooms'),
    detail: data.warning, next: saved, tip: past, reason: data.hint || (!total || seen === total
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
  const tip = coords(best.pos) && !marked ? t('Afaste o mouse para ver a sala.', 'Move the cursor away to see the room.')
    : !hidden && ahead < future.length && best.room?.endsWith(' Trial') ? t('Passe o mouse nas próximas salas para planejar a rota.',
        'Hover over rooms ahead to plan the route.') : '';
  return {
    count, tone: 'best', mode: [t('Vá aqui', 'Go here'), where].filter(Boolean).join(' · '),
    title: '', tip: [data.warning, past, tip].filter(Boolean).join('  •  '),
    reason: best.affliction ? best.reason : objective(best,t) || best.reason,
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
    price.textContent = row.price;
    item.append(name, price);
    $('#orders').append(item);
  }
  return {
    ...head, tone: 'offer', title: t('Ordem de compra', 'Purchase order'),
    reason: first.reason,
  };
}

function chests(data, t, { avoid }) {
  const rows = (data.chests || []).filter(row => row?.name);
  const first = rows.find(row => row.open === true);
  const w = innerWidth, h = innerHeight, gap = Math.max(5, .012*h);
  const groups = new Map();
  let location = '';
  for (const row of rows) {
    groups.set(row.name, (groups.get(row.name) || 0) + 1);
    if (row.visible === false || !coords(row.pos)) continue;
    const exact = Array.isArray(row.rect) && row.rect.length === 4 && row.rect.every(Number.isFinite)
      && row.rect[2] > 0 && row.rect[3] > 0;
    const width = Math.max(.27, .014*row.name.length);
    const [x, y, a, b] = exact ? row.rect :
      [row.pos[0] - width*h/(2*w), row.pos[1] - .03, width*h/w, .06];
    avoid.push([x*w-gap, y*h-gap, a*w+2*gap, b*h+2*gap]);
    if (row !== first) continue;
    const [cx, cy] = row.pos;
    location = [cy < .35 ? t('alto', 'top') : cy > .65 ? t('baixo', 'bottom') : '',
      cx < .35 ? t('esquerda', 'left') : cx > .65 ? t('direita', 'right') : ''].filter(Boolean).join(' · ')
      || t('centro', 'centre');
    // Contorno transparente, sem número nem texto em cima da placa do jogo.
    const el = document.createElement('span');
    el.className = 'chest-mark best';
    Object.assign(el.style, { left: x*100 + '%', top: y*100 + '%', width: a*100 + '%', height: b*100 + '%' });
    $('#marks').append(el);
  }
  for (const [name, n] of groups) {
    const item = document.createElement('li');
    item.textContent = name + (n > 1 ? ' × ' + n : '');
    if (name === first?.name) item.className = 'target';
    $('#caches').append(item);
  }
  const hud = data.run?.hud || {};
  const keyCount = (key, label) => label + ' ' + (amount(hud[key]) ? hud[key] : '—');
  $('#keys').textContent = [t('Chaves', 'Keys'), keyCount('bronze', 'Bronze'),
    keyCount('silver', t('Prata', 'Silver')), keyCount('gold', t('Ouro', 'Gold'))].join(' · ');
  const count = rows.length + t(rows.length === 1 ? ' baú' : ' baús', rows.length === 1 ? ' chest' : ' chests');
  if (!first) return {
    count, mode: 'Sekhemas', title: t('Nenhum baú indicado', 'No chest recommended'),
    reason: rows.find(row => row.reason)?.reason || t('Confira os nomes e as chaves.', 'Check the labels and your keys.'),
  };
  const keys = { bronze: t('Chave de bronze', 'Bronze Key'), silver: t('Chave de prata', 'Silver Key'),
    gold: t('Chave de ouro', 'Gold Key') };
  return {
    count, mode: t('Abra primeiro', 'Open first'), tone: 'best', title: first.name,
    detail: [keys[first.key], location].filter(Boolean).join(' · '), reason: first.reason,
    tip: location ? '' : t('Volte ao jogo para localizar o baú.', 'Resume to locate this chest.'),
  };
}

function altar(data, t) {
  const { seen, empty, cells = [], relics = [], hovered } = data.run?.altar || {};
  const n = relics.length;
  const count = n ? n + t(n === 1 ? ' lida' : ' lidas', ' read') : '';
  const head = { right: true, mode: t('Altar de relíquias', 'Relic Altar'), count };
  if (seen === true && empty === true && !cells.length && !n && !hovered) return {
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

function stats(data, t) {
  const { hud = {}, honourPct, stale } = data.run || {};
  const parts = [];
  const goals = { relics: t('Relíquias', 'Relics'), farm: t('Chaves', 'Keys'), safe: t('Concluir', 'Finish'),
    speed: t('Velocidade', 'Speed'), nohit: t('Sem tomar hit', 'No hit') };
  if (goals[data.goal]) parts.push(t('Meta · ', 'Goal · ') + goals[data.goal]);
  if (amount(hud.floor) && hud.floor >= 1 && hud.floor <= 4)
    parts.push(t('Andar ', 'Floor ') + hud.floor);
  if (data.kind !== 'chests' && amount(honourPct) && honourPct <= 100) {
    const label = stale ? t('Honra anterior', 'Last Honour') : t('Honra', 'Honour');
    const numbers = amount(hud.current) && amount(hud.maximum) ? hud.current + '/' + hud.maximum + ' · ' : '';
    parts.push(label + ' ' + numbers + honourPct + '%');
  }
  if (data.kind === 'rooms' && amount(hud.water)) parts.push(hud.water + t(' de água', ' water'));
  return parts.join(' · ');
}

let current;
function render(data) {
  const panel = $('aside');
  $('#marks').replaceChildren();
  $('#mini').replaceChildren();
  $('#next').replaceChildren();
  $('#orders').replaceChildren();
  $('#choices').replaceChildren();
  $('#keys').textContent = '';
  $('#caches').replaceChildren();
  const draw = { rooms: route, shop: merchant, altar, chests,
    hud: data.previousPlan?.length ? itinerary : null }[data.kind];
  if (!draw) {
    panel.hidden = true;
    return;
  }
  document.documentElement.lang = data.lang === 'en' ? 'en' : 'pt-BR';
  const t = (pt, en) => data.lang === 'en' ? en : pt;
  const geometry = layout(data);
  const info = draw(data, t, geometry);
  panel.removeAttribute('style');
  panel.className = [data.kind, info.right && 'right', info.tone].filter(Boolean).join(' ');
  $('#mode').replaceChildren(icon(({shop:'merchant', chests:'chest', altar:'ritual'})[data.kind] || 'compass'),
    (data.paused ? t('Pausa · ', 'Paused · ') : '') + info.mode);
  $('#count').textContent = info.count || '';
  $('h1').textContent = info.title;
  $('#detail').textContent = info.detail || '';
  $('p').textContent = info.reason || '';
  if (info.next) $('#next').textContent = info.next;
  $('#tip').textContent = info.tip || '';
  $('#stats').textContent = data.kind === 'altar' ? '' : stats(data, t);
  if (data.kind === 'rooms' && data.run?.hud) {
    const {hud, honourPct, stale} = data.run;
    const foot = $('#stats');
    foot.replaceChildren();
    if (hud.floor) foot.append(icon('door'), t('Andar ', 'Floor ') + hud.floor);
    if (amount(hud.current) && hud.maximum)
      foot.append(icon('heart','#ff978c'), (stale ? '~' : '')+hud.current+'/'+hud.maximum);
    else if (amount(honourPct)) foot.append(icon('heart','#ff978c'), honourPct+'%');
    if (amount(hud.water)) foot.append(icon('water','#75d9fd'), String(hud.water));
  }
  panel.hidden = false;
  place(panel, data, geometry);
}

ipcRenderer.on('sekhemas', (_, data) => {
  if (current?.kind !== data.kind) dock = '';
  current = data;
  render(data);
});
window.addEventListener('resize', () => { if (current) render(current); });
document.fonts.addEventListener('loadingdone', () => { if (current) render(current); });
