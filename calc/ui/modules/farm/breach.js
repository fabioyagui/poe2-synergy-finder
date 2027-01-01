// Farm · Breach: a Genesis Tree, onde os Wombgifts nascem, e a subárvore Breach do Atlas, que dá pontos a ela. As contas ficam em
// breach-rules.js; os dados e a arte saem do cliente do jogo por build_breach.py. Nada vem de site quando a tela abre.
import { h, fill } from '../../js/dom.js';
import { GAME_ART } from '../../js/site.js';
import { HERE, load, store, style, translator } from './common.js';
import * as rules from './breach-rules.js';
import { BOOST, farms, single } from './breach-presets.js';
import { logbook } from './breach-log.js';
import { stated } from './breach-math.js';
import { change, exported, mapper, planOf } from './breach-maps.js';
import { atlasOf } from './breach-setups.js';

style('breach.css');
const t = await translator('breach');
const NS = 'http://www.w3.org/2000/svg';
const NAMES = { Currency: 'Currency', Rings: 'Ring', Amulets: 'Amulet', Belts: 'Belt', Atlas: t('Atlas de Breach'), Core: t('Atlas principal') };
const KIND = { small: t('Passiva'), notable: 'Notable', choice: t('Passiva de escolha') };
/** Ícone e moldura, em unidades da árvore. */
const SIZE = { tree: { small: [104, 176], notable: [150, 250], choice: [150, 262] }, atlas: { small: [44, 66], notable: [70, 102], choice: [84, 126] } };
const svg = (tag, attrs, ...children) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, v); el.append(...children.flat().filter(Boolean)); return el; };

let ix = null, art = {}, host = null, problem = '';
let plan = rules.blank(), at = load('breach-at', 'Currency'), level = load('breach-level', 80), undo = [], redo = [];
let note = null, menu = null, naming = '', asking = '';
let shelf = null, saved = [], batches = null, book = null, chart = null, runs = null, page = 'tree', masters = null; // `page`: 'tree', 'log' (levas) ou 'map' (mapas)
/** O farm aberto e quantos pontos dele estão na árvore. `ordered`: os números da ordem sobre os nós. */
let ready = [], farm = load('breach-farm', null), upTo = 0, ordered = load('breach-order', true), explained = load('breach-why', false), prices = null;
const ui = {};
SIZE.core = { small: [84, 126], notable: [118, 172], choice: [132, 198] };
const BOARD = { Atlas: 'atlas', Core: 'core' }, boardOf = (w) => BOARD[w] ?? 'tree';
/** A arte e as medidas do Atlas servem aos dois quadros dele. */
const artOf = (kind) => (kind === 'tree' ? 'tree' : 'atlas');

const reading = (async () => {
  const json = (file) => fetch(new URL(file, HERE)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [data, images, market, mechanics] = await Promise.all([json('data/breach.json'), GAME_ART ? json('art/breach/index.json') : null, json('data/prices.json'), json('data/mechanics.json')]);
  if (!data?.nodes) { problem = t('Faltam os dados da árvore. Na pasta do Finder, rode: python calc/ui/modules/farm/build_breach.py'); return; }
  ix = rules.index(data); art = images || {};
  prices = market; masters = mechanics?.masters ?? null;
  ready = farms(t, (name) => { const v = divOf(name); return v == null ? null : written(v); });
  if (!ready.some((f) => f.id === farm)) farm = null;
  if (!NAMES[at] && at !== 'all') at = 'Currency';
  const link = new URLSearchParams(location.search).get('breach'), kept = rules.fromCode(ix, load('breach-plan', '1'));
  if (kept) plan = kept.plan;
  if (link) {
    receive(link);
    const url = new URL(location.href); url.searchParams.delete('breach'); try { history.replaceState(null, '', url); } catch { /* arquivo local */ }
  }
  if (farm) upTo = same(current()) ?? 0;
  // A lista de árvores salvas fica também num arquivo deste PC quando a página é a local (keep.js); sem isso, só no navegador.
  const keeper = await import('../../js/keep.js').then((m) => m.keeper, () => null);
  shelf = keeper ? keeper('breach', 'calc-ui:farm:breach-trees') : browserShelf();
  runs = keeper ? keeper('breach-maps', 'calc-ui:farm:breach-runs') : browserShelf('breach-runs');
  batches = keeper ? keeper('breach-log', 'calc-ui:farm:breach-log') : browserShelf('breach-log');
  saved = shelf.list(); shelf.sync?.().then((rows) => { saved = rows; if (host) panel(); });
})();
function browserShelf(key = 'breach-trees') {
  const list = () => load(key, []), write = (rows) => store(key, rows);
  return { list, put: (row) => write([row, ...list().filter((x) => x.id !== row.id)]), remove: (id) => write(list().filter((x) => x.id !== id)) };
}
const image = (key) => (art[key] ? new URL(`art/breach/${art[key]}`, HERE).href : null);

// ---------- o plano ----------

function commit(next) {
  if (next === plan) return;
  undo.push(plan); redo = []; if (undo.length > 200) undo.shift();
  plan = next; keepPlan();
}
function keepPlan() { store('breach-plan', rules.toCode(plan)); paint(); panel(); }
function step(from, to) { if (!from.length) return; to.push(plan); plan = from.pop(); note = null; menu = null; keepPlan(); }
function tell(text, bad = false) { note = { text, bad }; clearTimeout(tell.timer); tell.timer = setTimeout(() => { note = null; status(); }, 6000); status(); }

function press(id) {
  const n = ix.nodes.get(id);
  if (n.k === 'start') return;
  if (rules.has(ix, plan, id)) {
    if (n.opt) { menu = menu === id ? null : id; tip(id); return; }
    remove(id); return;
  }
  const got = rules.take(ix, plan, id);
  if (got.short) { tell(got.short === 1 ? t('Falta 1 ponto em {0} para chegar em {1}.', NAMES[n.w], n.n) : t('Faltam {2} pontos em {0} para chegar em {1}.', NAMES[n.w], n.n, got.short), true); return; }
  note = null; menu = n.opt ? id : null; commit(got.plan); tip(id);
}
function remove(id) {
  const n = ix.nodes.get(id), before = rules.limits(ix, plan), next = rules.drop(ix, plan, id), count = (p) => rules.every(p).length, gone = count(plan) - count(next);
  menu = null; commit(next);
  const over = Object.entries(rules.limits(ix, plan)).find(([w, l]) => l.spent > l.total && before[w].spent <= before[w].total);
  if (over) tell(t('Sem {0}, {1} fica com {2} pontos a mais que o limite.', n.n, NAMES[over[0]], over[1].spent - over[1].total), true);
  else if (gone > 1) tell(t('{0} passivas saíram: só chegavam por {1}.', gone, n.n));
  tip(id);
}
function receive(text) {
  const got = rules.fromCode(ix, text);
  if (!got || !rules.every(got.plan).length) { tell(t('Esse texto não tem uma árvore que eu reconheça.'), true); return false; }
  // O link do Exiles Base é de um ramo ou do Atlas: o resto, que o autor já tinha, fica.
  const own = got.plan, part = /exilesbase|^1\.0\.\./.test(text) && rules.every(plan).length;
  undo.push(plan); redo = []; menu = null;
  plan = !part ? own : own.picks.length ? { ...plan, picks: [...plan.picks.filter((i) => !own.picks.some((k) => ix.nodes.get(k).w === ix.nodes.get(i).w)), ...own.picks], opts: { ...plan.opts, ...own.opts } } : { ...plan, atlas: own.atlas, core: own.core, opts: { ...plan.opts, ...own.opts } };
  const most = ix.data.wombs.map((w) => [w.id, rules.limits(ix, own)[w.id].spent]).sort((a, b) => b[1] - a[1])[0];
  at = most[1] ? most[0] : 'Atlas'; store('breach-at', at); store('breach-plan', rules.toCode(plan));
  tell(got.lost ? t('Árvore aberta. {0} passivas do link não existem mais ou estavam soltas.', got.lost) : t('Árvore aberta.'));
  return true;
}
async function share() {
  const url = new URL(location.pathname, location.origin); url.searchParams.set('breach', rules.toCode(plan)); url.hash = 'farm';
  try { await navigator.clipboard.writeText(url.href); tell(t('Link copiado.')); } catch { ui.paste.value = url.href; ui.paste.select(); tell(t('O navegador não deixou copiar: o link está no campo Abrir link.'), true); }
}

// ---------- farms prontos ----------

const current = () => ready.find((f) => f.id === farm);
/** Preço de hoje em divine, do mesmo arquivo da parte Preços; null sem ele. */
function divOf(name) { return prices?.items?.find((x) => x.name === name)?.line.findLast((v) => v != null) ?? null; }
function written(div) {
  const chaos = prices?.rates?.chaos?.findLast((v) => v), [v, unit] = div >= 1 || !chaos ? [div, 'div'] : [div * chaos, 'chaos'];
  return `${v.toLocaleString(undefined, { maximumSignificantDigits: 3 })} ${unit}`;
}
/** As opções do farm. 'cheap': em cada escolha de "não pode nascer", a mais barata de hoje; sem preço, a escolha fica para o autor. */
function optionsOf(f) {
  if (f.opts !== 'cheap') return f.opts || {};
  return Object.fromEntries(f.order.map((i) => ix.nodes.get(i)).filter((n) => n?.opt).flatMap((n) => {
    const known = n.opt.map((o) => [divOf(single(o.n)), o.i]);
    return known.some(([v]) => v == null) ? [] : [[n.i, known.sort((a, b) => a[0] - b[0])[0][1]]];
  }));
}
/** Quantos pontos do farm a árvore tem, se ela é ele; null quando foi mudada. */
function same(f) {
  const mine = rules.every(plan).filter((i) => ix.nodes.get(i).w === f.w);
  return mine.length && mine.length <= f.order.length && mine.every((i, k) => i === f.order[k]) ? mine.length : null;
}
function follow(f, n, step = false) {
  const next = rules.follow(ix, plan, f.w, f.order, n, optionsOf(f));
  upTo = n; menu = null; note = null;
  if (step) { plan = next; keepPlan(); } else commit(next); // andar pela ordem não enche o Desfazer
}
function useFarm(id) {
  const f = ready.find((x) => x.id === id);
  if (farm === id && at === f.w && same(f) != null) { farm = null; store('breach-farm', null); paint(); panel(); return; }
  farm = id; store('breach-farm', id); at = f.w; store('breach-at', at); tip(null); build();
  follow(f, Math.min(f.order.length, rules.limits(ix, plan)[f.w].total)); fit();
}
/** O farm cujo plano de mapa está valendo; sem nenhum aberto, Gold. */
const mapFarm = () => current() ?? ready[0];
/** A ordem do Atlas para esse farm. */
const guide = (w) => atlasOf(ix, planOf(mapFarm().id).setup, mapFarm().w)[w];
function boost(f) { const got = rules.take(ix, plan, BOOST[f.w]).plan; commit(got); follow(f, Math.min(f.order.length, rules.limits(ix, plan)[f.w].total), true); }

/** "Meus pontos": anda pela ordem, um a um, ou direto pelo número. */
function counter(f) {
  const now = same(f), top = Math.min(rules.limits(ix, plan)[f.w].total, f.order.length), next = ix.nodes.get(f.order[now ?? 0]), none = !rules.limits(ix, plan)[f.w].spent;
  if (now == null && !none) return h('p', { class: 'br-soft' }, t('Você mudou esta árvore.'), ' ', h('button', { type: 'button', onclick: () => follow(f, top) }, t('Voltar ao farm pronto')));
  const n = now ?? 0, move = (d, label, text) => h('button', { type: 'button', class: 'icon', 'aria-label': label, disabled: d < 0 ? n < 1 : n >= top, onclick: () => follow(f, n + d, true) }, text);
  return h('div', { class: 'br-count' }, h('span', {}, t('Meus pontos')), move(-1, t('Um ponto a menos'), '−'), h('input', { type: 'number', min: 0, max: top, value: n, id: 'br-count', 'aria-label': t('Meus pontos'), onchange: (e) => { const v = Math.round(Number(e.target.value)); if (v >= 0 && v <= top) follow(f, v, true); else e.target.value = n; } }), move(1, t('Um ponto a mais'), '+'), n < top && next ? h('small', {}, t('Próximo: {0}', next.n)) : null);
}
function atlasCard() {
  const f = guide(at), own = mapFarm();
  return h('section', { class: 'br-farm' }, h('h2', {}, t('Atlas para {0}', own.name)), h('p', {}, `${t('Como juntar')}: ${planOf(own.id).setup.name}`), counter(f),
    h('p', { class: 'br-do' }, h('button', { type: 'button', onclick: () => turn('map') }, t('Mudar em Mapas'))));
}

function farmCard() {
  const f = current(); if (!f || at !== f.w) return null;
  const total = rules.limits(ix, plan)[f.w].total;
  const list = (title, rows, cls = '') => (rows?.length ? h('div', { class: cls }, h('h3', {}, title), h('ul', {}, rows.map((x) => h('li', {}, x)))) : null);
  return h('section', { class: 'br-farm' }, h('header', {}, h('h2', {}, f.name), h('button', { type: 'button', class: 'ghost icon', 'aria-label': t('Fechar este farm'), onclick: () => { farm = null; store('breach-farm', null); paint(); panel(); } }, '×')),
    h('p', {}, f.goal),
    counter(f),
    h('p', { class: 'br-do' }, f.order.length > total ? h('button', { type: 'button', onclick: () => boost(f) }, t('Usar pontos do Atlas: {0}', ix.nodes.get(BOOST[f.w]).n)) : null, h('button', { type: 'button', onclick: () => turn('map') }, t('Mapas deste farm')), h('button', { type: 'button', onclick: () => turn('log', f.id) }, t('Anotar resultado'))),
    h('details', { open: explained, ontoggle: (e) => { explained = e.currentTarget.open; store('breach-why', explained); } }, h('summary', {}, t('Por que, bom e ruim')),
      list(t('Por que esta ordem'), f.why), list(t('Bom'), f.pro, 'is-good'), list(t('Ruim'), f.con, 'is-bad'), list(t('Falta medir'), f.ask, 'is-open'),
      f.by ? h('small', {}, t('Partiu da árvore de {0}, no Exiles Base.', f.by), f.own ? ` ${f.own}` : '') : null));
}

// ---------- o tabuleiro ----------

const view = { x: 0, y: 0, w: 1, h: 1 };
let framed = true; // ninguém mexeu no enquadramento: ele acompanha o tamanho do quadro
let cells = new Map(), lines = [], drawn = '';
function lineOf([a, b, r, turn]) {
  const p = ix.nodes.get(a), q = ix.nodes.get(b);
  return r ? `M${p.x} ${p.y}A${r} ${r} 0 0 ${turn ? 0 : 1} ${q.x} ${q.y}` : `M${p.x} ${p.y}L${q.x} ${q.y}`;
}
/** Desenha o tabuleiro uma vez; `paint` só troca o estado de cada nó. */
function build() {
  const kind = boardOf(at);
  if (drawn === kind) return;
  drawn = kind; cells = new Map();
  const flat = kind !== 'tree', look = artOf(kind), graph = flat ? ix.data[kind] : ix.data, sizes = SIZE[kind];
  lines = graph.edges.map((e) => ({ e, el: svg('path', { d: lineOf(e), class: 'br-line' }) }));
  const nodes = graph.nodes.map((n) => {
    const [icon, frame] = sizes[n.k] || [0, flat ? 90 : 230], pic = n.c && image(n.c), start = n.k === 'start';
    const gift = start && kind === 'tree' && image(`gift-${n.w.toLowerCase()}`), clip = `br-clip-${kind}-${n.k}`;
    const el = svg('g', { class: `br-node is-${n.k}`, transform: `translate(${n.x} ${n.y})`, 'data-id': n.i, tabindex: start ? null : 0, role: start ? null : 'button' },
      svg('circle', { class: 'br-disc', r: start ? frame / 2 : icon / 2 + (pic ? 0 : 14) }),
      pic ? svg('image', { href: pic, x: -icon / 2, y: -icon / 2, width: icon, height: icon, 'clip-path': `url(#${clip})` }) : null,
      gift ? svg('image', { href: gift, x: -80, y: -80, width: 160, height: 160 }) : null,
      !start && image(`${look}-${n.k}-off`) ? svg('image', { class: 'br-frame', x: -frame / 2, y: -frame / 2, width: frame, height: frame }) : null,
      svg('circle', { class: 'br-hit', r: frame / 2 }),
      start ? null : svg('g', { class: 'br-num', transform: `translate(${frame * 0.5} ${frame * 0.42})${kind === 'core' ? ' scale(.62)' : flat ? ' scale(.3)' : ''}` }, svg('circle', { r: 84 }), svg('text', { y: 36 })));
    cells.set(n.i, { n, el, frame: el.querySelector('.br-frame'), num: el.querySelector('.br-num') });
    return el;
  });
  const back = kind === 'core' ? null : image(flat ? 'atlas-back' : 'back'), all = boxOf(graph.nodes, 0);
  const paper = !back ? null : svg('image', flat ? { href: back, x: all.x - 500, y: all.y - 200, width: all.w + 1000, height: all.h + 400, class: 'br-back' } : { href: back, x: all.x - 800, y: all.y - 800, width: all.w + 1600, height: all.h + 1600, preserveAspectRatio: 'xMidYMid slice', class: 'br-back' });
  ui.svg.replaceChildren(svg('defs', {}, Object.entries(sizes).map(([k, [icon]]) => svg('clipPath', { id: `br-clip-${kind}-${k}` }, svg('circle', { r: icon / 2 })))), ...[paper].filter(Boolean), svg('g', { class: 'br-lines' }, lines.map((l) => l.el)), svg('g', {}, nodes));
  ui.svg.setAttribute('class', `br-svg is-${look}`);
}
function paint(hover = null) {
  if (!ui.svg || !drawn) return;
  const taken = new Set(rules.every(plan)), limit = rules.limits(ix, plan), starts = new Set(Object.values(ix.starts));
  const on = (i) => taken.has(i) || starts.has(i);
  const road = hover != null && !on(hover) ? rules.take(ix, plan, hover) : null, path = new Set(road?.road || []);
  const place = new Map(), f = current();
  if (ordered && drawn !== 'tree') { const g = guide(drawn === 'core' ? 'Core' : 'Atlas'); if (same(g) != null) g.order.forEach((i, k) => place.set(i, k + 1)); else rules.every(plan).filter((i) => ix.nodes.get(i).w === g.w).forEach((i, k) => place.set(i, k + 1)); }
  if (ordered && drawn === 'tree') {
    if (f) f.order.forEach((i, k) => place.set(i, k + 1));
    for (const w of ix.data.wombs) if (!f || f.w !== w.id || same(f) == null) { if (f?.w === w.id) f.order.forEach((i) => place.delete(i)); plan.picks.filter((i) => ix.nodes.get(i).w === w.id).forEach((i, k) => place.set(i, k + 1)); }
  }
  for (const { n, el, frame, num } of cells.values()) {
    if (n.k === 'start') continue;
    if (num) { const k = place.get(n.i); num.setAttribute('visibility', k ? 'visible' : 'hidden'); num.lastChild.textContent = k || ''; }
    const lit = taken.has(n.i), can = !lit && limit[ix.nodes.get(n.i).w].spent < limit[ix.nodes.get(n.i).w].total && (ix.near.get(n.i) || []).some(on), wait = lit && n.opt && !plan.opts[n.i];
    el.setAttribute('class', ['br-node', `is-${n.k}`, lit && 'is-on', can && 'is-can', path.has(n.i) && (road.short ? 'is-far' : 'is-road'), wait && 'is-wait'].filter(Boolean).join(' '));
    const pressed = String(lit), url = frame && image(`${artOf(drawn)}-${n.k}-${lit ? 'on' : can || path.has(n.i) ? 'can' : 'off'}`);
    if (el.getAttribute('aria-pressed') !== pressed) el.setAttribute('aria-pressed', pressed);
    el.setAttribute('aria-label', `${n.n}. ${textOf(n).join('. ')}`);
    if (frame && frame.getAttribute('href') !== url) frame.setAttribute('href', url);
  }
  for (const { e: [a, b], el } of lines) {
    const near = (x, y) => path.has(x) && (path.has(y) || on(y));
    el.setAttribute('class', `br-line${on(a) && on(b) ? ' is-on' : near(a, b) || near(b, a) ? (road.short ? ' is-far' : ' is-road') : ''}`);
  }
}
function boxOf(nodes, pad) {
  const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y), x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
  return { x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y };
}
function aim() { ui.svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`); if (tipOf != null) placeTip(); }
/** Enquadra o ramo aberto (ou a árvore toda). A caixa de visão tem sempre a forma do quadro: tela e árvore usam uma escala só. */
function fit() {
  framed = true;
  const { clientWidth: W, clientHeight: H } = ui.svg; if (!W || !H) return;
  const nodes = (BOARD[at] ? ix.data[BOARD[at]].nodes : ix.data.nodes).filter((n) => at === 'all' || BOARD[at] || n.w === at), b = boxOf(nodes, BOARD[at] ? 90 : 190), s = Math.max(b.w / W, b.h / H);
  Object.assign(view, { w: W * s, h: H * s, x: b.x + b.w / 2 - (W * s) / 2, y: b.y + b.h / 2 - (H * s) / 2 }); aim();
}
function zoom(k, px = ui.svg.clientWidth / 2, py = ui.svg.clientHeight / 2) {
  framed = false;
  const s = view.w / ui.svg.clientWidth, [low, high] = drawn !== 'tree' ? [0.3, 12] : [0.8, 26], next = Math.min(high, Math.max(low, s / k));
  view.x += px * (s - next); view.y += py * (s - next); view.w = ui.svg.clientWidth * next; view.h = ui.svg.clientHeight * next; aim();
}

/** O tabuleiro vai até o pé da janela, embaixo do que houver em cima dele. */
function room() { const top = host.querySelector('.br-main')?.getBoundingClientRect().top + scrollY; if (top) host.style.setProperty('--br-top', `${Math.round(top) + 24}px`); }

// ---------- a dica do nó ----------

let tipOf = null, tipFade = 0;
function textOf(n) {
  const pick = n.opt?.find((o) => o.i === plan.opts[n.i]);
  return (pick || n).fx.map(([, value, text]) => rules.say({ value, text }));
}
function tip(id) {
  clearTimeout(tipFade);
  if (id == null) { if (menu != null) return; tipOf = null; ui.tip.hidden = true; paint(); return; }
  if (menu != null && menu !== id) menu = null;
  tipOf = id;
  const n = ix.nodes.get(id), lit = rules.has(ix, plan, id), got = lit ? null : rules.take(ix, plan, id), cost = got?.road?.length;
  const names = n.opt && h('div', { class: 'br-opts' }, menu === id && lit
    ? [h('p', {}, t('Escolha uma opção:')), n.opt.map((o) => h('button', { type: 'button', 'aria-pressed': String(plan.opts[id] === o.i), onclick: () => { menu = null; commit(rules.choose(plan, id, o.i)); tip(id); cells.get(id)?.el.focus(); } }, o.n)),
      h('button', { type: 'button', class: 'ghost', onclick: () => remove(id) }, t('Tirar esta passiva'))]
    : h('p', {}, `${t('Opções')}: ${n.opt.map((o) => o.n).join(', ')}`));
  fill(ui.tip, h('header', {}, h('strong', {}, n.n), h('small', {}, KIND[n.k])), h('ul', {}, textOf(n).map((x) => h('li', {}, x))), names,
    n.need ? h('p', { class: 'br-need' }, n.need) : null,
    menu === id ? null : h('footer', { class: got?.short ? 'is-short' : '' }, lit ? (n.opt ? t('Clique para trocar a opção') : t('Clique para tirar')) : got.short ? t('Custa {0}, faltam {1}', cost, got.short) : cost === 1 ? t('Custa 1 ponto') : t('Custa {0} pontos', cost)));
  ui.tip.hidden = false; ui.tip.classList.toggle('is-menu', menu === id); placeTip(); paint(id);
}
function placeTip() {
  const n = ix.nodes.get(tipOf), W = ui.svg.clientWidth, H = ui.svg.clientHeight, s = W / view.w, x = (n.x - view.x) * s, y = (n.y - view.y) * s, gap = (cells.get(tipOf)?.n.k === 'small' ? 95 : 135) * s * (drawn !== 'tree' ? 0.45 : 1) + 10;
  const w = ui.tip.offsetWidth, tall = ui.tip.offsetHeight, left = x + gap + w < W ? x + gap : x - gap - w;
  ui.tip.style.left = `${Math.max(6, Math.min(W - w - 6, left))}px`; ui.tip.style.top = `${Math.max(6, Math.min(H - tall - 6, y - tall / 2))}px`;
}

function board() {
  ui.svg = svg('svg', { class: 'br-svg', role: 'group', 'aria-label': t('Árvore de passivas') });
  ui.tip = h('div', { class: 'br-tip', hidden: true, onpointerenter: () => clearTimeout(tipFade), onpointerleave: () => { if (menu == null) tip(null); } });
  const idOf = (e) => { const g = e.target.closest?.('.br-node:not(.is-start)'); return g ? Number(g.dataset.id) : null; };
  let drag = null;
  const fingers = new Map();
  ui.svg.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]); drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, id: idOf(e), moved: fingers.size > 1, far: 0 };
  });
  ui.svg.addEventListener('pointermove', (e) => {
    if (fingers.has(e.pointerId) && fingers.size === 2) { // dois dedos: aproximar
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      const [[ax, ay], [bx, by]] = [...fingers.values()], far = Math.hypot(ax - bx, ay - by), box = ui.svg.getBoundingClientRect();
      if (drag.far) zoom(far / drag.far, (ax + bx) / 2 - box.left, (ay + by) / 2 - box.top);
      drag.far = far; drag.moved = true; return;
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 5) { drag.moved = true; framed = false; ui.svg.setPointerCapture(e.pointerId); ui.svg.classList.add('is-drag'); }
      if (drag.moved) { const s = view.w / ui.svg.clientWidth; view.x = drag.vx - dx * s; view.y = drag.vy - dy * s; aim(); }
      return;
    }
    const id = idOf(e);
    if (menu != null) return;
    if (id != null) { if (id !== tipOf) tip(id); } else if (tipOf != null) { clearTimeout(tipFade); tipFade = setTimeout(() => tip(null), 120); }
  });
  const end = (e) => {
    fingers.delete(e.pointerId);
    if (!drag) return;
    const { moved, id } = drag; drag = null; ui.svg.classList.remove('is-drag');
    if (moved || e.type === 'pointercancel') return;
    if (id != null) press(id); else if (menu != null) { menu = null; tip(null); }
  };
  ui.svg.addEventListener('pointerup', end); ui.svg.addEventListener('pointercancel', end);
  ui.svg.addEventListener('pointerleave', () => { if (!drag && menu == null) { clearTimeout(tipFade); tipFade = setTimeout(() => tip(null), 160); } });
  ui.svg.addEventListener('contextmenu', (e) => { const id = idOf(e); e.preventDefault(); if (id != null && rules.has(ix, plan, id)) remove(id); });
  ui.svg.addEventListener('wheel', (e) => { e.preventDefault(); const b = ui.svg.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - b.left, e.clientY - b.top); }, { passive: false });
  ui.svg.addEventListener('focusin', (e) => { const id = idOf(e); if (id != null && e.target.matches(':focus-visible')) tip(id); });
  const keys = (e) => {
    const id = idOf(e);
    if (e.key === 'Escape') { menu = null; tip(null); } else if (e.key === '+' || e.key === '=') zoom(1.3); else if (e.key === '-') zoom(1 / 1.3); else if (e.key === '0') fit();
    else if (id != null && (e.key === 'Enter' || e.key === ' ')) { press(id); if (menu === id) ui.tip.querySelector('button')?.focus(); }
    else if (id != null && (e.key === 'Delete' || e.key === 'Backspace') && rules.has(ix, plan, id)) remove(id);
    else if (e.ctrlKey && e.key.toLowerCase() === 'z') (e.shiftKey ? step(redo, undo) : step(undo, redo));
    else return;
    e.preventDefault();
  };
  ui.svg.addEventListener('keydown', keys); ui.tip.addEventListener('keydown', (e) => { if (e.key === 'Escape') { const id = tipOf; menu = null; tip(null); cells.get(id)?.el.focus(); } });
  new ResizeObserver(() => { if (!ui.svg.clientWidth) return; if (framed) fit(); else { view.h = view.w * (ui.svg.clientHeight / ui.svg.clientWidth); aim(); } }).observe(ui.svg);
  const tool = (label, text, act) => h('button', { type: 'button', class: 'icon', title: label, 'aria-label': label, onclick: act }, text);
  new ResizeObserver(() => { if (host.offsetParent) room(); }).observe(document.body); // a faixa de câmbio de cima cresce depois
  return h('div', { class: 'br-board' }, ui.svg, ui.tip, h('div', { class: 'br-zoom' }, tool(t('Aproximar'), '+', () => zoom(1.4)), tool(t('Afastar'), '−', () => zoom(1 / 1.4)), tool(t('Enquadrar'), '⤢', fit), h('button', { type: 'button', class: 'icon', title: t('Mostrar a ordem dos pontos'), 'aria-label': t('Mostrar a ordem dos pontos'), 'aria-pressed': String(ordered), onclick: (e) => { ordered = !ordered; store('breach-order', ordered); e.currentTarget.setAttribute('aria-pressed', String(ordered)); paint(); } }, '1·2')), ui.status = h('p', { class: 'br-status', role: 'status' }));
}
function status() { if (!ui.status) return; ui.status.textContent = note?.text || ''; ui.status.className = `br-status${note?.bad ? ' is-bad' : ''}`; ui.status.hidden = !note; }

// ---------- os lados ----------

/** Troca a árvore pela tela das levas ou dos mapas. */
function turn(to, farmId) { page = to; menu = null; tip(null); tabs(); show(); if (to === 'map') chart.draw(); else if (farmId) book.start(farmId); else book.draw(); }
function show() { const tree = page === 'tree'; for (const x of ['main', 'farms', 'tools']) ui[x].hidden = !tree; ui.book.hidden = page !== 'log'; ui.map.hidden = page !== 'map'; }
/** Abre um dos Atlas no plano do farm; vazio, já com a ordem inteira. */
function useAtlas(w) { const f = guide(w); if (!rules.limits(ix, plan)[w].spent) commit(rules.follow(ix, plan, w, f.order, f.order.length, f.opts)); open(w); }
/** O que a tela das levas precisa saber da árvore e dos preços. */
function market() {
  const last = (k) => prices?.rates?.[k]?.findLast((v) => v) ?? null;
  return { farms: () => ready, gift: (w) => ix.wombs.get(w).gift, level: () => level, points: (w) => rules.limits(ix, plan)[w].spent, price: divOf, rates: { chaos: last('chaos'), ex: last('ex') },
    blood: (w, lv, gifts) => { const b = rules.hiveblood(ix, plan, w, lv); return b && b.cost * gifts; }, items: (prices?.items || []).filter((x) => ['Currency', 'Breach', 'Abyss', 'Essences', 'Fragments'].includes(x.type)).map((x) => x.name) };
}
function open(w) { const back = page !== 'tree'; page = 'tree'; if (back) show(); at = w; store('breach-at', w); menu = null; tip(null); build(); paint(); panel(); fit(); }

function tabs() {
  const limit = rules.limits(ix, plan);
  const one = (w, extra) => { const l = limit[w], pic = !BOARD[w] && image(`gift-${w.toLowerCase()}`);
    return h('button', { type: 'button', class: `br-tab ${extra || ''}`, 'aria-pressed': String(page === 'tree' && at === w), 'aria-checked': String(page === 'tree' && at === w), dataset: { tab: w }, onclick: () => open(w) }, pic ? h('img', { src: pic, alt: '' }) : null, h('span', {}, NAMES[w]), h('b', { class: l.spent > l.total ? 'is-over' : l.spent === l.total ? 'is-full' : '' }, `${l.spent}/${l.total}`)); };
  fill(ui.tabs, ix.data.wombs.map((w) => one(w.id)), h('button', { type: 'button', class: 'br-tab', 'aria-pressed': String(page === 'tree' && at === 'all'), dataset: { tab: 'all' }, onclick: () => open('all') }, t('Árvore toda')), one('Atlas', 'is-atlas'), one('Core'),
    h('button', { type: 'button', class: 'br-tab is-atlas', 'aria-pressed': String(page === 'map'), dataset: { tab: 'map' }, onclick: () => turn('map') }, t('Mapas')),
    h('button', { type: 'button', class: 'br-tab', 'aria-pressed': String(page === 'log'), dataset: { tab: 'log' }, onclick: () => turn('log') }, t('Resultados')));
}

function effectsOf(w) {
  const { rows, open: waiting } = rules.effects(ix, plan, w);
  const extra = (r) => { if (!/Surpassing/.test(r.text) || r.value < 100) return null; const { sure, more } = rules.surpass(r.value); return h('small', {}, more ? t('= {0} a mais sempre, e {1}% de chance de outro', sure, more) : t('= {0} a mais sempre', sure)); };
  return [
    waiting.length ? h('p', { class: 'br-wait' }, t('Falta escolher a opção de:'), ' ', waiting.map((i) => h('button', { type: 'button', onclick: () => { if (at !== w && at !== 'all') open(w); menu = i; tip(i); ui.tip.querySelector('button')?.focus(); } }, ix.nodes.get(i).n))) : null,
    rows.length ? h('ul', { class: 'br-fx' }, rows.map((r) => h('li', {}, rules.say(r), extra(r)))) : waiting.length ? null : h('p', { class: 'br-soft' }, t('Nenhuma passiva ainda. Clique numa passiva: o caminho até ela entra junto.')),
  ];
}
function points(w) {
  const l = rules.limits(ix, plan)[w];
  if (w === 'Atlas') {
    const give = ix.data.atlas.nodes.filter((n) => n.give), on = (n) => plan.atlas.includes(n.i);
    return h('section', {}, h('h2', {}, t('Pontos para a Genesis Tree')), h('ul', { class: 'br-give' }, give.map((n) => h('li', { class: on(n) ? 'is-on' : '' }, h('button', { type: 'button', 'aria-pressed': String(on(n)), onclick: () => (on(n) ? remove(n.i) : press(n.i)) }, h('b', {}, n.n), h('span', {}, Object.keys(n.give).length > 1 ? t('+{0} em cada ramo', Object.values(n.give)[0]) : `+${Object.values(n.give)[0]} ${NAMES[Object.keys(n.give)[0]]}`))))));
  }
  return h('p', { class: `br-points${l.spent > l.total ? ' is-over' : ''}` }, h('b', {}, l.spent > l.total ? t('{0} pontos a mais que o limite', l.spent - l.total) : l.total - l.spent === 1 ? t('1 ponto livre') : t('{0} pontos livres', l.total - l.spent)),
    h('span', {}, l.from.length ? `${l.base} + ${l.from.map((x) => `${x.give} (${x.n})`).join(' + ')}` : t('{0} do ramo; o Atlas pode dar mais', l.base)));
}
function blood(w) {
  const womb = ix.wombs.get(w), b = rules.hiveblood(ix, plan, w, level);
  return h('section', {}, h('h2', {}, womb.gift), h('div', { class: 'br-blood' }, h('label', {}, t('Nível'), h('input', { type: 'number', min: 1, max: 100, value: level, id: 'br-level', oninput: (e) => { const v = Number(e.target.value); if (Number.isInteger(v) && v >= 1 && v <= 100) { level = v; store('breach-level', v); ui.cost.replaceWith(ui.cost = cost()); } } })), ui.cost = cost()));
  function cost() { const x = rules.hiveblood(ix, plan, w, level) || b; return h('p', {}, h('b', {}, `${x.cost.toLocaleString()} Hiveblood`), x.cut ? h('small', {}, t('{0} sem o desconto de {1}%', x.base, -x.cut)) : null, x.free ? h('small', {}, t('{0}% de chance de não gastar', x.free)) : null); }
}

/** Estimativa: só as chances que o jogo escreve por inteiro, com o preço de hoje. */
function guess(w) {
  const g = stated(rules.effects(ix, plan, w).rows, divOf); if (!g) return null;
  return h('section', { class: 'br-guess' }, h('h2', {}, t('Estimativa')), h('p', {}, h('b', {}, written(g.value)), ` ${t('por Wombgift, em média')}`),
    h('small', {}, `${t('Só destas chances, escritas no jogo:')} ${g.parts.map((p) => `${p.name} ${(p.chance * 100).toLocaleString(undefined, { maximumFractionDigits: 1 })}% × ${written(p.price)}`).join(', ')}. ${t('{0} itens por nascimento. O resto que nasce fica de fora.', g.items.toLocaleString())}`));
}

function trees() {
  const box = h('input', { type: 'text', value: naming, maxLength: 60, placeholder: t('Nome da árvore'), 'aria-label': t('Nome da árvore'), oninput: (e) => { naming = e.target.value; } });
  ui.paste = h('input', { type: 'text', placeholder: t('Cole um link do Hideout ou do Exiles Base'), 'aria-label': t('Abrir link') });
  const empty = !rules.every(plan).length;
  return h('section', {}, h('h2', {}, t('Árvores salvas')),
    h('form', { class: 'br-row', onsubmit: (e) => { e.preventDefault(); const name = naming.trim(); if (!name || empty) { tell(empty ? t('A árvore está vazia.') : t('Dê um nome antes.'), true); return; } const old = saved.find((x) => x.name === name); shelf.put({ id: old?.id || crypto.randomUUID?.() || String(Date.now()), name, code: rules.toCode(plan), farm, map: exported(mapFarm().id), at: Date.now() }); saved = shelf.list(); naming = ''; tell(old ? t('{0} foi atualizada.', name) : t('{0} foi salva.', name)); panel(); } }, box, h('button', { type: 'submit' }, t('Salvar'))),
    saved.length ? h('ul', { class: 'br-saved' }, saved.map((x) => h('li', {}, h('button', { type: 'button', title: t('Abrir esta árvore'), onclick: () => { if (receive(x.code)) { naming = x.name; if (ready.some((f) => f.id === x.farm)) { farm = x.farm; store('breach-farm', farm); if (x.map) change(farm, x.map); } open(at); } } }, x.name),
      h('button', { type: 'button', class: 'ghost', 'aria-label': t('Apagar {0}', x.name), onclick: () => { if (asking !== x.id) { asking = x.id; panel(); return; } asking = ''; shelf.remove(x.id); saved = shelf.list(); panel(); } }, asking === x.id ? t('Apagar?') : '×')))) : null,
    h('form', { class: 'br-row', onsubmit: (e) => { e.preventDefault(); if (receive(ui.paste.value)) { open(at); } } }, ui.paste, h('button', { type: 'submit' }, t('Abrir'))));
}

function panel() {
  if (!ui.side) return;
  const typing = document.activeElement?.id;
  tabs(); ui.undo.disabled = !undo.length; ui.redo.disabled = !redo.length;
  fill(ui.farms, h('span', {}, t('Farms prontos')), ready.map((f) => h('button', { type: 'button', 'aria-pressed': String(f.id === farm && at === f.w), onclick: () => useFarm(f.id) }, f.name)));
  const l = rules.limits(ix, plan), empty = at === 'all' ? !plan.picks.length : !l[at].spent;
  ui.reset.disabled = empty; ui.reset.textContent = at === 'all' ? t('Limpar a árvore toda') : t('Limpar {0}', NAMES[at]);
  const wombs = at === 'all' ? ix.data.wombs.map((w) => w.id).filter((w) => l[w].spent) : BOARD[at] ? [] : [at];
  fill(ui.side,
    farmCard(),
    BOARD[at] ? atlasCard() : null, at === 'Atlas' ? points('Atlas') : null,
    at === 'Core' ? h('section', {}, h('details', {}, h('summary', {}, t('Efeito somado')), effectsOf(at)))
      : BOARD[at] ? h('section', {}, h('h2', {}, t('Efeito somado')), effectsOf(at)) : at === 'all' && !wombs.length ? h('p', { class: 'br-soft' }, t('Nenhuma passiva ainda. Clique numa passiva: o caminho até ela entra junto.'))
      : wombs.map((w) => h('section', {}, h('h2', {}, at === 'all' ? NAMES[w] : t('Efeito somado')), points(w), effectsOf(w))),
    wombs.length === 1 && at !== 'all' ? [blood(at), guess(at)] : null, trees());
  if (typing) document.getElementById(typing)?.focus();
  status();
}

function screen() {
  const tool = (key, text, act, cls = '') => (ui[key] = h('button', { type: 'button', class: cls, onclick: act }, text));
  ui.tabs = h('div', { class: 'br-tabs', role: 'group', 'aria-label': t('Ramo') }); ui.side = h('aside', { class: 'br-side' });
  fill(host, ui.tabs, h('div', { class: 'br-top' }, ui.farms = h('div', { class: 'br-farms', role: 'group', 'aria-label': t('Farms prontos') }), ui.tools = h('div', { class: 'br-tools' }, tool('undo', t('Desfazer'), () => step(undo, redo)), tool('redo', t('Refazer'), () => step(redo, undo)),
    tool('reset', '', () => { if (at === 'all') commit(ix.data.wombs.reduce((p, w) => rules.clear(ix, p, w.id), plan)); else commit(rules.clear(ix, plan, at)); menu = null; tip(null); }), tool('link', t('Copiar link'), share, 'primary'))),
  ui.main = h('div', { class: 'br-main' }, board(), ui.side), ui.book = h('div', { class: 'br-book', hidden: true }), ui.map = h('div', { class: 'br-maps', hidden: true }));
  book = logbook(ui.book, market(), batches);
  chart = mapper(ui.map, { farms: () => ready, farm: () => mapFarm().id, pick: (id) => { farm = id; store('breach-farm', id); at = current().w; }, league: prices?.league, rates: market().rates, masters, gift: (w) => ix.wombs.get(w).gift, batches: () => batches.list(), use: useAtlas }, runs);
  room(); build(); paint(); panel(); fit();
}

export default {
  id: 'breach', label: 'Breach',
  async show(el) {
    if (host) { if (ui.svg) requestAnimationFrame(room); if (page === 'log') book.draw(); if (page === 'map') chart.draw(); return; }
    host = el; el.classList.add('br'); fill(el, h('p', { role: 'status' }, t('Lendo a árvore…')));
    await reading;
    if (!ix) { fill(el, h('p', { class: 'br-soft', role: 'alert' }, problem)); return; }
    screen();
  },
};
