// A árvore de passivas, desenhada em canvas a partir do índice gerado no build (ui/data/index/tree.json:
// posições pela geometria de órbita do PoB, ligações e texto de cada nó) com a arte do jogo (tree-art.js); de longe, ou sem a arte, círculos por tipo.
// Passar o mouse num nó mostra o texto e o que alocar (ou tirar) aquele nó muda nos campos principais: o motor
// recalcula a build inteira para responder (Engine.preview).
import { t } from './i18n.js';
import { h, fill, num, signed } from './dom.js';
import { state, hooks, engineBuild } from './state.js';
import * as engineHost from './engine.js';
import { TREE_FIELDS, TREE_MINION_FIELDS, allRows, MINION_ROWS, SQUIRE_ROWS } from './main-fields.js';
import { fmt } from './summary.js';
import { label as words } from './groups.js';
import * as art from './tree-art.js';

const RADIUS = { small: 32, attribute: 28, notable: 50, keystone: 62, socket: 42, start: 84, ascstart: 44 };
const MIN_PX = { small: 2.6, attribute: 2.3, notable: 4.2, keystone: 5.2, socket: 3.6, start: 6, ascstart: 3.6 };
/** Com a arte: raio visível da moldura; largura do ícone e da moldura em unidades da árvore (GetNodeTargetSize do PoB). */
const ART_RADIUS = { small: 52, attribute: 52, notable: 76, keystone: 114, socket: 72, start: 84, ascstart: 50 };
const ART_SIZE = { small: [74, 108], attribute: [74, 108], notable: [108, 160], keystone: [164, 240] };
const ASC_SIZE = { small: [74, 160], notable: [108, 200] };
const FRAME = { small: ['PSSkillFrame', 'PSSkillFrameHighlighted', 'PSSkillFrameActive'], notable: ['NotableFrameUnallocated', 'NotableFrameCanAllocate', 'NotableFrameAllocated'], keystone: ['KeystoneFrameUnallocated', 'KeystoneFrameCanAllocate', 'KeystoneFrameAllocated'], socket: ['JewelFrameUnallocated', 'JewelFrameCanAllocate', 'JewelFrameAllocated'] };
const ASC_STATE = ['Normal', 'CanAllocate', 'Allocated'];
const ATTR_ICON = { Str: 'plusstrength', Dex: 'plusdexterity', Int: 'plusintelligence' };
const FAR = 0.045; // abaixo disto um ícone teria uns 3 px: círculos simples
const KIND_NAMES = { small: t('Passiva'), attribute: '+5 to any Attribute', notable: 'Notable', keystone: 'Keystone', socket: 'Jewel Socket', start: t('Início da classe'), ascstart: t('Início da ascendência') };
const ATTR_NAMES = { Str: 'Strength', Dex: 'Dexterity', Int: 'Intelligence' };

let tree = null;      // índice
let byId = new Map();
let links = new Map(); // id -> [ids]
let root = null;
let canvas = null;
let ctx = null;
let card = null;
let menu = null;
const view = { cx: 0, cy: 0, s: 0.1 };
let hover = null;      // nó sob o mouse (ou escolhido na busca)
let pointer = null;    // {x, y} na tela
let query = '';
let matches = new Set();
let defaultAttr = 'Str';
let frame = 0;
let previewCache = new Map();
let fitted = false;
let cardKey = '';
const GUIDE_STORE = 'calc-ui:point-guide';
const guidePrefs = { show: true, route: '', id: null };
try {
  const saved = JSON.parse(localStorage.getItem(GUIDE_STORE));
  guidePrefs.show = saved?.show !== false;
  guidePrefs.route = saved?.route;
  guidePrefs.id = saved?.id;
} catch { /* Mantém os padrões se o navegador bloquear o armazenamento. */ }
const activeGuide = () => guidePrefs.show ? state.pointGuide : null;
const guideRoute = (g) => JSON.stringify([state.build.class, state.build.ascendancy, state.build.level, g.steps]);
const guideIndex = (g) => guidePrefs.route === guideRoute(g) ? Math.max(0, g.steps.indexOf(guidePrefs.id)) : 0;
function saveGuide() {
  try { localStorage.setItem(GUIDE_STORE, JSON.stringify(guidePrefs)); } catch { /* só nesta sessão */ }
}
/** Desfazer e refazer: retratos de { passives, attribute_choices } antes de cada mudança feita na árvore. */
let undoStack = [];
let redoStack = [];
/** "Melhor próximo nó": { field, depth, busy, result } */
const best = { field: 'TotalDPS', depth: 2, busy: false, cancel: false, progress: '', result: null };

// Pontos de passiva por nível: nível − 1, mais os de missão do ato em que o nível cai (tabela `acts` de
// Modules/Build.lua do PoB 0.27.0). Ascendência: até 8.
const QUEST_POINTS = [[65, 24], [61, 20], [54, 16], [46, 12], [33, 8], [16, 4], [1, 0]];
const ASC_POINTS = 8;

const rowsByField = new Map();
for (const r of [...MINION_ROWS, ...SQUIRE_ROWS, ...allRows()]) {
  rowsByField.set(r.field, r);
  if (r.extra && !rowsByField.has(r.extra.field)) rowsByField.set(r.extra.field, { label: words(r.extra.field), format: r.extra.format });
}

// ---------- dados ----------

function ascOf(n) {
  return n.a === undefined ? null : tree.ascendancies[n.a];
}

/** O nó existe para esta build? (árvore principal + a ascendência escolhida) */
function visible(n) {
  if (n.k === 'image') return false;
  const asc = ascOf(n);
  if (!asc) return true;
  const mine = state.build.ascendancy;
  return Boolean(mine) && (asc === mine || Boolean(n.alt && n.alt[mine]));
}

/** Nome e texto do nó como valem para a classe e a ascendência da build (nós que trocam: isSwitchable). */
function textOf(n) {
  const picked = n.v && n.v[state.build.attribute_choices[n.i]];
  if (picked) return { name: picked.name, stats: picked.stats };
  const alt = n.alt && (n.alt[state.build.ascendancy] || n.alt[state.build.class]);
  return { name: (alt && alt.name) || n.n, stats: (alt && alt.stats) || n.s || [] };
}

/** Nó de escolha: +5 de atributo, ou uma das variantes (Tattoos, Karui Lesson, Bannerlord...). */
const hasChoice = (n) => n.k === 'attribute' || Boolean(n.v);
const choicesOf = (n) => (n.v ? Object.keys(n.v) : Object.keys(ATTR_NAMES).filter((o) => (n.o || []).includes(o)));
const choiceName = (n, o) => (n.v && n.v[o] ? n.v[o].stats.join(' · ') || n.v[o].name : ATTR_NAMES[o] || o);
/** Nós de escolha alocados e sem opção: não dão nada no motor. */
export const missingChoices = () => (byId.size ? state.build.passives.map((i) => byId.get(i)).filter((n) => n && n.v && !n.v[state.build.attribute_choices[n.i]]) : []);

const allocated = () => new Set(state.build.passives);
const startId = () => tree.starts[state.build.class];
const ascStartId = () => (state.build.ascendancy ? tree.asc_starts[state.build.ascendancy] : undefined);
/** O nó gasta um ponto? (os inícios e os nós dados por missão ou pela ascendência, `isFreeAllocate`, não gastam) */
/** Não é um dos inícios (que nunca entram em `build.passives` por um clique). */
const costsOrFree = (id) => { const n = byId.get(id); return Boolean(n) && n.k !== 'start' && n.k !== 'ascstart'; };
const costs = (n) => Boolean(n) && n.k !== 'start' && n.k !== 'ascstart' && !n.free;

function budget() {
  const level = state.build.level;
  const quest = QUEST_POINTS.find(([from]) => level >= from)[1];
  return { level: level - 1, quest, total: level - 1 + quest };
}

/** Pontos gastos: { main, asc } contando só nós que existem para esta build. */
function spent(have = allocated()) {
  let main = 0;
  let asc = 0;
  for (const id of have) {
    const n = byId.get(id);
    if (!n || !visible(n) || !costs(n)) continue;
    if (ascOf(n)) asc += 1; else main += 1;
  }
  return { main, asc };
}

/** Dá para andar de `a` para `b`? (não entra em início de outra classe nem cruza entre a árvore e a ascendência) */
function walkable(a, b) {
  if (!b || !visible(b)) return false;
  if (b.k === 'start' && b.i !== startId()) return false;
  return Boolean(ascOf(a)) === Boolean(ascOf(b));
}

/** Os nós de `have` ligados ao início da classe (e, os da ascendência, ao início dela), mais os próprios inícios. */
function connected(have) {
  const seen = new Set([startId(), ascStartId()].filter((id) => id !== undefined && byId.has(id)));
  const stack = [...seen];
  while (stack.length) {
    const a = byId.get(stack.pop());
    for (const next of links.get(a.i) || []) {
      if (seen.has(next) || !have.has(next)) continue;
      if (!walkable(a, byId.get(next))) continue;
      seen.add(next);
      stack.push(next);
    }
  }
  return seen;
}

/** Nós alocados que não chegam ao início: o jogo e o PoB não os deixariam alocados. */
function loose(have = allocated()) {
  const linked = connected(have);
  return [...have].filter((id) => { const n = byId.get(id); return n && visible(n) && costs(n) && !linked.has(id); });
}

/** O que sai ao desalocar `n`: ele e os nós que só chegavam ao início passando por ele (como o PoB poda). */
function removalOf(n) {
  const have = allocated();
  const before = connected(have);
  const rest = new Set(have);
  rest.delete(n.i);
  const after = connected(rest);
  return [n.i, ...[...rest].filter((id) => before.has(id) && !after.has(id) && costs(byId.get(id)))];
}

function runSearch() {
  matches = new Set();
  const q = query.trim().toLowerCase();
  if (!q) return;
  for (const n of tree.nodes) {
    if (!visible(n)) continue;
    const txt = textOf(n);
    if (txt.name.toLowerCase().includes(q) || txt.stats.some((s) => s.toLowerCase().includes(q))) matches.add(n.i);
  }
}

/** Menor caminho de um nó até a árvore já alocada (ou o início da classe / da ascendência). Devolve os ids a alocar. */
function pathTo(target) {
  const have = allocated();
  if (have.has(target.i)) return [];
  const goals = new Set(have);
  const asc = ascOf(target);
  if (asc) { if (ascStartId() !== undefined) goals.add(ascStartId()); } else if (startId() !== undefined) goals.add(startId());
  const prev = new Map([[target.i, null]]);
  const queue = [target.i];
  while (queue.length) {
    const id = queue.shift();
    if (goals.has(id) && id !== target.i) {
      const path = [];
      for (let at = id; at !== null; at = prev.get(at)) if (!have.has(at) && costsOrFree(at)) path.push(at);
      return path;
    }
    for (const next of links.get(id) || []) {
      if (prev.has(next)) continue;
      if (!walkable(byId.get(id), byId.get(next))) continue;
      prev.set(next, id);
      queue.push(next);
    }
  }
  return [target.i];
}

/** Todos os nós não alocados a até `depth` pontos da árvore alocada, cada um com o caminho mais curto até ele. */
function reachable(depth) {
  const have = allocated();
  const sources = new Set([...have].filter((id) => byId.has(id) && visible(byId.get(id))));
  for (const id of [startId(), ascStartId()]) if (id !== undefined && byId.has(id)) sources.add(id);
  const prev = new Map();
  const cost = new Map();
  let frontier = [...sources];
  for (const id of frontier) cost.set(id, 0);
  const out = [];
  for (let d = 1; d <= depth && frontier.length; d += 1) {
    const next = [];
    for (const id of frontier) {
      for (const to of links.get(id) || []) {
        if (cost.has(to)) continue;
        const n = byId.get(to);
        if (!walkable(byId.get(id), n) || n.k === 'start' || n.k === 'ascstart') continue;
        cost.set(to, d);
        prev.set(to, id);
        next.push(to);
        const path = [];
        for (let at = to; at !== undefined && !sources.has(at); at = prev.get(at)) path.push(at);
        out.push({ node: n, path });
      }
    }
    frontier = next;
  }
  return out;
}

// ---------- mudar a build ----------

function withNodes(ids, on, choice, target) {
  const b = engineBuild();
  const set = new Set(b.passives);
  const choices = { ...b.attribute_choices };
  for (const id of ids) {
    if (on) {
      set.add(id);
      if (byId.get(id).k === 'attribute' && !choices[id]) choices[id] = choice || defaultAttr;
    } else {
      set.delete(id);
      delete choices[id];
    }
  }
  if (choice && on) choices[target === undefined ? ids[0] : target] = choice;
  b.passives = [...set].sort((a, c) => a - c);
  b.attribute_choices = choices;
  return b;
}

const snapshot = () => ({ passives: [...state.build.passives], attribute_choices: { ...state.build.attribute_choices } });

function restore(shot) {
  state.build.passives = shot.passives;
  state.build.attribute_choices = shot.attribute_choices;
  previewCache = new Map();
  best.result = null;
  closeMenu();
  hooks.changed();
  schedule();
}

function apply(ids, on, choice, target) {
  const b = withNodes(ids, on, choice, target);
  undoStack.push(snapshot());
  if (undoStack.length > 200) undoStack.shift();
  redoStack = [];
  restore({ passives: b.passives, attribute_choices: b.attribute_choices });
}

function undo() {
  if (!undoStack.length) return;
  redoStack.push(snapshot());
  restore(undoStack.pop());
}

function redo() {
  if (!redoStack.length) return;
  undoStack.push(snapshot());
  restore(redoStack.pop());
}

/** Tira de uma vez os nós que não chegam ao início. */
function dropLoose() {
  const ids = loose();
  if (ids.length) apply(ids, false);
}

// ---------- prévia ----------

function preview(key, build) {
  if (previewCache.has(key)) return previewCache.get(key);
  const engine = hooks.engine();
  let out = null;
  if (engine && state.result) {
    try {
      const fields = [...new Set([...TREE_FIELDS, ...TREE_MINION_FIELDS])].join(',');
      const t0 = performance.now();
      const r = JSON.parse(engine.preview(JSON.stringify(build), fields));
      out = { r, ms: performance.now() - t0 };
    } catch (e) {
      out = { error: e.message || String(e) };
    }
  }
  previewCache.set(key, out);
  return out;
}

function deltaRows(p) {
  const rows = [];
  const add = (fields, now, next, who) => {
    for (const f of fields) {
      const a = now[f];
      const b = next[f];
      if (a === undefined && b === undefined) continue;
      if (a !== undefined && b !== undefined && Math.abs(b - a) < 1e-9) continue;
      const cfg = rowsByField.get(f) || {};
      const name = (who ? `${who}: ` : '') + (cfg.label || words(f));
      if (a === undefined || b === undefined) {
        rows.push(h('li', {}, h('span', {}, name), h('span', { class: 'd-val' }, b === undefined ? t('deixa de ser calculado') : t`passa a ${fmt(b, cfg.format)}`)));
        continue;
      }
      const d = b - a;
      const scale = cfg.format === 'mult' ? 100 : 1;
      const unit = cfg.format === 'pct' || cfg.format === 'mult' ? '%' : '';
      const rel = a && !unit ? ` (${signed((d / Math.abs(a)) * 100)}%)` : '';
      const shown = cfg.format ? d * scale : Math.abs(d) >= 10 ? Math.round(d) : d;
      rows.push(h('li', {}, h('span', {}, name),
        h('span', { class: `d-val ${d > 0 ? 'up' : 'down'}` }, `${signed(shown)}${unit}${rel}`),
        h('small', {}, `${fmt(a, cfg.format)} → ${fmt(b, cfg.format)}`)));
    }
  };
  add(TREE_FIELDS, state.result.player.output, p.r.player);
  (state.result.minions || []).forEach((m, i) => {
    const next = p.r.minions[i];
    if (next && next.name === m.name) add(TREE_MINION_FIELDS, m.output, next.output, m.name);
  });
  return rows;
}

function deltaBlock(title, key, build) {
  const p = preview(key, build);
  if (!p) return null;
  if (p.error) return h('p', { class: 'error-text' }, t`O motor recusou: ${p.error}`);
  const rows = deltaRows(p);
  return h('div', { class: 'd-block' },
    h('h4', { class: 'eyebrow' }, title),
    rows.length ? h('ul', { class: 'd-list' }, rows) : h('p', { class: 'hint' }, t('Nenhum campo principal muda.')),
  );
}

// ---------- cartão do nó ----------

function drawCard() {
  if (!card) return;
  const n = hover;
  if (!n || menu) { card.hidden = true; cardKey = ''; return; }
  const have = allocated();
  const on = have.has(n.i);
  // O conteúdo só muda com o nó, a build ou o atributo padrão; mexer o mouse sobre o mesmo nó só reposiciona.
  const mark = activeGuide()?.order.get(n.i);
  const key = `${n.i}|${on}|${mark?.point}|${mark?.attr}|${activeGuide()?.refunds.get(n.i)}|${defaultAttr}|${state.build.passives.length}|${state.build.ascendancy}|${state.build.level}|${state.result ? state.result.micros : ''}`;
  if (key !== cardKey || card.hidden) { cardKey = key; fillCard(n, on); }
  card.hidden = false;
  placeCard(n);
}

function fillCard(n, on) {
  const txt = textOf(n);
  const choice = state.build.attribute_choices[n.i];
  const { point, attr } = activeGuide()?.order.get(n.i) || {};
  const refund = activeGuide()?.refunds.get(n.i);
  const parts = [
    h('div', { class: 'card-head' },
      h('strong', {}, txt.name),
      refund ? h('span', { class: 'chip guide-refund' }, t`Devolver ponto ${refund}`) :
        point ? h('span', { class: 'chip' }, t`Ponto ${point}`, n.k === 'attribute' && attr ? ` · ${ATTR_NAMES[attr]}` : '') : null,
      h('span', { class: 'chip' }, KIND_NAMES[n.k] || n.k),
      on ? h('span', { class: 'chip chip-on' }, n.k === 'attribute' && choice ? t`alocado · ${ATTR_NAMES[choice] || choice}` : n.v && !n.v[choice] ? t('alocado · falta escolher') : t('alocado')) : null),
    txt.stats.length ? h('ul', { class: 'card-stats' }, txt.stats.map((s) => h('li', {}, s))) : null,
  ];
  if (n.k === 'start' || n.k === 'ascstart') {
    parts.push(h('p', { class: 'hint' }, n.k === 'start' ? (n.i === startId() ? t('O começo da árvore desta classe.') : t('Começo de outra classe.')) : t('O começo da ascendência.')));
  } else {
    const points = (k) => t`${k} ponto${k === 1 ? '' : 's'}`;
    if (on) {
      const gone = removalOf(n);
      const back = gone.filter((id) => costs(byId.get(id))).length;
      const isLoose = loose().includes(n.i);
      if (isLoose) parts.push(h('p', { class: 'banner' }, t('Solto: não chega ao início da classe. O jogo não deixaria este nó alocado.')));
      parts.push(h('p', { class: 'card-cost' }, t`Desalocar devolve ${points(back)}`,
        gone.length > 1 ? h('small', {}, t` · leva junto ${gone.length - 1} nó${gone.length > 2 ? 's' : ''} que ficaria${gone.length > 2 ? 'm' : ''} solto${gone.length > 2 ? 's' : ''}`) : null));
      parts.push(deltaBlock(t('Se desalocar'), `off:${n.i}`, withNodes(gone, false)));
    } else {
      const path = pathTo(n);
      const cost = path.filter((id) => costs(byId.get(id))).length;
      const sp = spent();
      const left = ascOf(n) ? ASC_POINTS - sp.asc : budget().total - sp.main;
      parts.push(h('p', { class: `card-cost ${cost > left ? 'over' : ''}` }, t`Custa ${points(cost)}`,
        h('small', {}, path.length > 1 ? t` · caminho de ${path.length} nós` : t(' · vizinho da árvore alocada'),
          cost > left ? t` · você tem ${Math.max(0, left)} livre${left === 1 ? '' : 's'}` : '')));
      if (hasChoice(n)) {
        parts.push(...choicesOf(n).map((o) => deltaBlock(t`Se alocar como ${choiceName(n, o)}`, `on:${n.i}:${o}:${defaultAttr}`, withNodes(path, true, o, n.i))));
      } else if (n.k === 'socket' && path.length === 1) {
        parts.push(h('p', { class: 'hint' }, t('Um socket vazio não muda números; a joia dele se põe em Itens, na calculadora.')));
      } else {
        parts.push(deltaBlock(path.length > 1 ? t('Se alocar com o caminho') : t('Se alocar'), `on:${n.i}:${defaultAttr}`, withNodes(path, true)));
      }
    }
    const p = [...previewCache.values()].filter(Boolean).pop();
    parts.push(h('p', { class: 'hint' },
      n.v ? t('Clique: escolher a opção.') : n.k === 'attribute' ? t('Clique: escolher o atributo.') : on ? t('Clique: desalocar.') : t('Clique: alocar com o caminho mais curto.'),
      p && p.ms !== undefined ? t` Motor: ${num(p.ms)} ms por prévia.` : ''));
  }
  card.replaceChildren(...parts.filter(Boolean));
}

/** Ao lado do ponteiro (ou do nó), sem sair da área do canvas. */
function placeCard(n) {
  const box = canvas.getBoundingClientRect();
  const at = pointer || toScreen(n);
  const w = card.offsetWidth;
  const hgt = card.offsetHeight;
  let x = at.x + 18;
  let y = at.y + 14;
  if (x + w > box.width - 8) x = at.x - w - 18;
  if (y + hgt > box.height - 8) y = Math.max(8, box.height - hgt - 8);
  card.style.left = `${Math.max(8, x)}px`;
  card.style.top = `${y}px`;
}

function closeMenu() {
  if (menu) { menu.remove(); menu = null; }
}

function openAttrMenu(n) {
  closeMenu();
  const have = allocated();
  const on = have.has(n.i);
  const current = state.build.attribute_choices[n.i];
  const options = [...choicesOf(n), ...(current && !choicesOf(n).includes(current) ? [current] : [])];
  const title = n.v ? n.n : '+5 to any Attribute';
  const at = toScreen(n);
  menu = h('div', { class: 'tree-menu', role: 'menu', 'aria-label': title },
    h('p', { class: 'eyebrow' }, title),
    options.map((o) => h('button', {
      type: 'button', role: 'menuitemradio', 'aria-checked': String(on && current === o), class: n.v ? 'a-variant' : `a-${o.toLowerCase()}`,
      onclick: () => apply(on ? [n.i] : pathTo(n), true, o, n.i),
    }, choiceName(n, o))),
    on ? h('button', { type: 'button', role: 'menuitem', class: 'ghost', onclick: () => apply(removalOf(n), false) }, t('Desalocar')) : null,
    h('button', { type: 'button', role: 'menuitem', class: 'ghost', onclick: () => { closeMenu(); canvas.focus(); drawCard(); } }, t('Fechar')));
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeMenu(); canvas.focus(); } });
  canvas.parentElement.append(menu);
  const box = canvas.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(at.x + 14, box.width - menu.offsetWidth - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(at.y + 14, box.height - menu.offsetHeight - 8))}px`;
  menu.querySelector('button').focus();
  drawCard();
}

/** Clique: aloca com o caminho mais curto; num nó alocado, desaloca e poda o que ficou solto (como o PoB). */
function click(n) {
  if (!n || n.k === 'start' || n.k === 'ascstart') return;
  if (hasChoice(n)) return openAttrMenu(n);
  if (allocated().has(n.i)) return apply(removalOf(n), false);
  apply(pathTo(n), true);
}

// ---------- desenho ----------

const toScreen = (n) => ({ x: (n.x - view.cx) * view.s + canvas.clientWidth / 2, y: (n.y - view.cy) * view.s + canvas.clientHeight / 2 });
const pictured = () => art.ready() && view.s >= FAR;
const radiusPx = (n) => Math.max((pictured() ? ART_RADIUS : RADIUS)[n.k] * view.s, (MIN_PX[n.k] || 1.5) * (pictured() ? 1.4 : view.s < 0.05 ? 0.62 : 1));

/** A joia de um socket alocado: o nome do unique ou da base, se houver arte. */
function jewelArt(id) {
  const item = state.build.items.find((i) => i.slot === `Jewel ${id}`);
  if (!item || !item.text) return null;
  return item.text.split('\n').slice(0, 8).map((l) => l.trim()).find((l) => l && art.hasFrame(l)) || null;
}

/** Um nó com a arte do jogo. `level`: 0 apagado, 1 no caminho que o clique alocaria, 2 alocado. */
function drawPicture(n, x, y, level, dpr) {
  const k = radiusPx(n) / ART_RADIUS[n.k]; // px por unidade, já com o tamanho mínimo na tela
  if (n.k === 'ascstart') { art.frame(ctx, 'AscendancyMiddle', x, y, 100 * k, dpr); return; }
  const special = n.f === undefined ? null : tree.frames[n.f][level];
  if (n.k === 'socket') {
    art.frame(ctx, special || FRAME.socket[level], x, y, 152 * k, dpr);
    const jewel = level === 2 && jewelArt(n.i);
    if (jewel) art.frame(ctx, jewel, x, y, 152 * k, dpr);
    return;
  }
  const asc = ascOf(n);
  const alt = n.alt && (n.alt[state.build.ascendancy] || n.alt[state.build.class]);
  let path = (alt && alt.icon) || tree.icons[n.c];
  const chosen = level === 2 && n.k === 'attribute' && ATTR_ICON[state.build.attribute_choices[n.i]];
  if (chosen) path = `Art/2DArt/SkillIcons/passives/${chosen}.dds`;
  const [inner, outer] = (asc && ASC_SIZE[n.k]) || ART_SIZE[n.k];
  if (n.q) { // recompensa de missão: a moldura é um disco, fica embaixo do ícone
    art.frame(ctx, special, x, y, 160 * k, dpr);
    art.icon(ctx, path, level > 0, x, y, 144 * k, dpr);
    return;
  }
  if (path) art.icon(ctx, path, level > 0, x, y, inner * k, dpr);
  const size = n.k === 'notable' ? 'Large' : 'Small';
  const own = asc && [state.build.ascendancy, asc].map((a) => `${a}Frame${size}${ASC_STATE[level]}`).find(art.hasFrame);
  art.frame(ctx, own || special || (FRAME[n.k] || FRAME.small)[level], x, y, outer * k, dpr);
}

function schedule() {
  if (frame || !canvas) return;
  frame = requestAnimationFrame(() => { frame = 0; paint(); });
}

function paint() {
  if (!canvas || !canvas.isConnected || !canvas.clientWidth) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const hgt = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hgt * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hgt * dpr);
  }
  const css = getComputedStyle(canvas); // a árvore é sempre escura, como no jogo
  const c = (name) => css.getPropertyValue(name).trim();
  const col = { bg: c('--bg'), panel: c('--panel'), line: c('--line-strong'), faint: c('--line'), text: c('--text'), muted: c('--muted'), gold: c('--gold'), int: c('--int'), str: c('--str'), dex: c('--dex') };
  const have = allocated();
  const adrift = new Set(loose(have));
  col.down = c('--down');
  const searching = matches.size > 0 || query.trim() !== '';
  const s = view.s;
  const X = (x) => (x - view.cx) * s + w / 2;
  const Y = (y) => (y - view.cy) * s + hgt / 2;
  const pad = 120;
  const inView = (n) => { const x = X(n.x); const y = Y(n.y); return x > -pad && x < w + pad && y > -pad && y < hgt + pad; };

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, hgt);
  ctx.lineCap = 'round';

  const pics = pictured();
  const st = byId.get(startId());
  const dim = searching ? 0.4 : 1;
  ctx.imageSmoothingQuality = 'high';
  ctx.globalAlpha = dim;
  art.center(ctx, [state.build.ascendancy, state.build.class], st ? Math.PI / 2 + Math.atan2(st.y, st.x) : null, X(0), Y(0), s, dpr);
  const route = new Set(hover && visible(hover) && !have.has(hover.i) && hover.k !== 'start' && hover.k !== 'ascstart' ? pathTo(hover) : []);
  if (art.ready()) {
    // desenhos de fundo dos grupos e dos notables: acesos só com o notable alocado
    const reach = 380 * s;
    for (const n of tree.nodes) {
      if (n.e === undefined || (n.a !== undefined && !visible(n))) continue;
      const x = X(n.x);
      const y = Y(n.y);
      if (x < -reach || x > w + reach || y < -reach || y > hgt + reach) continue;
      ctx.globalAlpha = dim * (have.has(n.i) || route.has(n.i) ? 1 : 0.15);
      art.pattern(ctx, tree.patterns[n.e], x, y, reach * 2, dpr);
    }
  }

  // ligações: primeiro as apagadas, depois as entre dois nós alocados
  const guide = activeGuide();
  const focus = guide && (guide.steps[guideIndex(guide)] ?? guide.next);
  const arrows = [];
  const edgePath = (onlyOn) => {
    ctx.beginPath();
    for (const e of tree.edges) {
      const a = byId.get(e[0]);
      const b = byId.get(e[1]);
      if (!visible(a) || !visible(b)) continue;
      const on = have.has(a.i) && have.has(b.i);
      if (on !== onlyOn) continue;
      if (!inView(a) && !inView(b)) continue;
      const direction = guide && s >= 0.09 && !guide.refunds.has(a.i) && !guide.refunds.has(b.i)
        ? guide.parents.get(b.i) === a.i ? 1 : guide.parents.get(a.i) === b.i ? -1 : 0
        : 0;
      if (e.length > 2) {
        const a1 = Math.atan2(a.y - e[3], a.x - e[2]);
        const a2 = Math.atan2(b.y - e[3], b.x - e[2]);
        let d = a2 - a1;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d <= -Math.PI) d += 2 * Math.PI;
        ctx.moveTo(X(a.x), Y(a.y));
        ctx.arc(X(e[2]), Y(e[3]), e[4] * s, a1, a1 + d, d < 0);
        if (direction) {
          const mid = a1 + d / 2;
          arrows.push([X(e[2] + e[4] * Math.cos(mid)), Y(e[3] + e[4] * Math.sin(mid)),
            mid + Math.sign(d * direction) * Math.PI / 2, direction > 0 ? b : a]);
        }
      } else {
        ctx.moveTo(X(a.x), Y(a.y));
        ctx.lineTo(X(b.x), Y(b.y));
        if (direction) arrows.push([X((a.x + b.x) / 2), Y((a.y + b.y) / 2),
          Math.atan2((b.y - a.y) * direction, (b.x - a.x) * direction), direction > 0 ? b : a]);
      }
    }
  };
  Object.assign(col, { edge: c('--tree-edge'), node: c('--tree-node'), nodeLine: c('--tree-node-line'), notable: c('--tree-notable'), socket: c('--tree-socket'), hi: c('--gold-hi') });
  ctx.lineJoin = 'round';
  ctx.globalAlpha = searching ? 0.4 : 1;
  edgePath(false);
  const far = s < 0.05; // árvore inteira na tela: traço mais leve para não empastar
  const thin = Math.min(pics ? 16 : 7, Math.max(far ? 1.8 : 3.2, 22 * s));
  // com a arte: trilho de metal, borda clara e miolo escuro, como a textura do jogo
  ctx.strokeStyle = art.ready() ? '#8b7f62' : col.edge;
  ctx.lineWidth = thin;
  ctx.stroke();
  if (pics && thin >= 3) {
    ctx.strokeStyle = '#17120a';
    ctx.lineWidth = thin * 0.62;
    ctx.stroke();
    ctx.strokeStyle = '#3d2e14';
    ctx.lineWidth = thin * 0.24;
    ctx.stroke();
  }
  // caminho alocado: halo largo, traço de ouro e um fio claro por cima
  edgePath(true);
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = col.gold;
  ctx.lineWidth = Math.min(28, Math.max(far ? 7 : pics ? 9 : 12, 60 * s));
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineWidth = Math.min(pics ? 18 : 12, Math.max(far ? 3 : pics ? 4 : 5.5, 32 * s));
  ctx.stroke();
  ctx.globalAlpha = 0.75;
  ctx.strokeStyle = col.hi;
  ctx.lineWidth = Math.min(3.2, Math.max(1.2, 8 * s));
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Setas no meio da ligação, tangentes aos arcos. O contorno escuro separa o ouro do trilho.
  for (const [x, y, angle, to] of arrows) {
    const r = Math.min(7, 26 * s);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(-r, -r);
    ctx.lineTo(r * 0.6, 0);
    ctx.lineTo(-r, r);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#100e09';
    ctx.stroke();
    ctx.strokeStyle = to.i === focus ? col.dex : have.has(to.i) ? col.hi : col.muted;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  // nós
  const shape = (n, x, y, r) => {
    ctx.beginPath();
    if (n.k === 'keystone') {
      const d = r * 1.2;
      ctx.moveTo(x, y - d); ctx.lineTo(x + d, y); ctx.lineTo(x, y + d); ctx.lineTo(x - d, y); ctx.closePath();
    } else if (n.k === 'socket') {
      const d = r * 0.88;
      if (ctx.roundRect) ctx.roundRect(x - d, y - d, d * 2, d * 2, d * 0.35); else ctx.rect(x - d, y - d, d * 2, d * 2);
    } else {
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
  };
  const labels = [];
  for (const n of tree.nodes) {
    if (!visible(n) || !inView(n)) continue;
    const x = X(n.x);
    const y = Y(n.y);
    const r = radiusPx(n);
    const on = have.has(n.i);
    const hit = matches.has(n.i);
    if (art.ready() && n.k === 'start') continue; // o anel do centro já mostra o início da classe
    const minor = n.k === 'small' || n.k === 'attribute';
    const mine = n.k === 'start' ? n.i === startId() : n.k === 'ascstart';
    const lit = on || mine;
    const base = on && n.k === 'attribute' ? ({ Str: col.str, Dex: col.dex, Int: col.int }[state.build.attribute_choices[n.i]] || col.muted) : col.gold;
    ctx.globalAlpha = searching && !hit && !on ? 0.28 : 1;
    if (pics) drawPicture(n, x, y, on || n === hover ? 2 : route.has(n.i) ? 1 : 0, dpr);
    if (!pics && lit && r >= 2.5) {
      // halo
      const a = ctx.globalAlpha;
      ctx.globalAlpha = a * 0.2;
      ctx.beginPath();
      ctx.arc(x, y, r + Math.min(26, r * (minor ? 1.3 : 0.9)), 0, Math.PI * 2);
      ctx.fillStyle = base;
      ctx.fill();
      ctx.globalAlpha = a;
    }
    if (!pics && n.k === 'keystone' && r >= 6) {
      // moldura externa do keystone
      shape(n, x, y, r * 1.32);
      ctx.strokeStyle = lit ? col.gold : col.nodeLine;
      ctx.lineWidth = Math.max(1, 3 * s);
      ctx.stroke();
    }
    if (!pics) shape(n, x, y, r);
    if (pics) { /* já desenhado */ } else if (lit) {
      if (r >= 6) {
        const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.25);
        g.addColorStop(0, base === col.gold ? col.hi : '#fff');
        g.addColorStop(0.45, base);
        g.addColorStop(1, base);
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = base;
      }
    } else {
      ctx.fillStyle = col.node;
    }
    if (!pics) ctx.fill();
    ctx.lineWidth = Math.min(5, minor ? Math.max(far ? 1.2 : 1.8, 9 * s) : Math.max(far ? 1.6 : 2.4, 14 * s));
    ctx.strokeStyle = lit ? col.hi : n.k === 'socket' ? col.socket : minor ? col.nodeLine : col.notable;
    if (!pics) ctx.stroke();
    if (!pics && !lit && !minor && r >= 5 && n.k !== 'start') {
      // miolo do notable, keystone e socket apagados
      shape(n, x, y, r * 0.36);
      ctx.fillStyle = n.k === 'socket' ? col.socket : col.notable;
      ctx.globalAlpha *= 0.7;
      ctx.fill();
      ctx.globalAlpha = searching && !hit && !on ? 0.28 : 1;
    }
    if (adrift.has(n.i)) {
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.setLineDash([5, 4]);
      ctx.arc(x, y, r + Math.max(4, 12 * s), 0, Math.PI * 2);
      ctx.strokeStyle = col.down;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (hit) {
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(x, y, r + Math.max(4, 14 * s), 0, Math.PI * 2);
      ctx.strokeStyle = col.int;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
    if ((n.k === 'notable' || n.k === 'keystone') && s >= 0.2) labels.push([n, x, y + r * (n.k === 'keystone' && !pics ? 1.35 : 1)]);
    if (n.k === 'start' && s >= 0.04) labels.push([n, x, y + r]);
  }
  ctx.globalAlpha = 1;

  if (!pics && route.size) {
    // o caminho que o clique alocaria
    ctx.beginPath();
    for (const id of route) {
      const n = byId.get(id);
      const p = toScreen(n);
      ctx.moveTo(p.x + radiusPx(n) + 3, p.y);
      ctx.arc(p.x, p.y, radiusPx(n) + 3, 0, Math.PI * 2);
    }
    ctx.strokeStyle = col.gold;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (hover && visible(hover)) {
    const p = toScreen(hover);
    ctx.beginPath();
    ctx.arc(p.x, p.y, radiusPx(hover) + 5, 0, Math.PI * 2);
    ctx.strokeStyle = col.hi;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  const labelPx = Math.round(Math.max(11, Math.min(14, 44 * s)));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const [n, x, y] of labels) {
    const name = n.k === 'start' ? (n.i === startId() ? state.build.class : '') : textOf(n).name;
    if (!name) continue;
    ctx.globalAlpha = searching && !matches.has(n.i) && !have.has(n.i) ? 0.3 : 1;
    ctx.font = `${have.has(n.i) ? 600 : 500} ${labelPx}px Fontin, "Palatino Linotype", Georgia, serif`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = c('--tree-bg');
    ctx.strokeText(name, x, y + 5);
    ctx.fillStyle = have.has(n.i) ? col.hi : col.notable;
    ctx.fillText(name, x, y + 5);
  }
  ctx.globalAlpha = 1;
  if (guide) drawPointOrder(X, Y, inView, have, col, guide, focus);
}

/** Ordem dos pontos. Dourado até a etapa atual, apagado nas próximas. */
function drawPointOrder(X, Y, inView, have, col, guide, focus) {
  ctx.save();
  // O alvo e as devoluções continuam visíveis mesmo com a árvore inteira enquadrada.
  for (const id of [focus, ...guide.refunds.keys()]) {
    const n = byId.get(id);
    if (!n || !visible(n) || !inView(n)) continue;
    ctx.beginPath();
    ctx.arc(X(n.x), Y(n.y), radiusPx(n) + 8, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#100e09';
    ctx.stroke();
    ctx.strokeStyle = id === focus ? col.dex : col.down;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.font = '600 13px Fontin, "Palatino Linotype", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const colors = { Str: col.str, Dex: col.dex, Int: col.int };
  const marks = new Map(guide.order);
  for (const [id, old] of guide.refunds) marks.set(id, { point: `−${old}` });
  for (const [id, { point, attr }] of marks) {
    if (view.s < 0.09 && id !== focus) continue;
    const n = byId.get(id);
    if (!n || !visible(n) || !inView(n) || !costsOrFree(id)) continue;
    const r = radiusPx(n) * 0.75;
    const x = X(n.x) + r;
    const y = Y(n.y) - r;
    const on = have.has(id);
    const label = n.k === 'attribute' && attr ? attr.toUpperCase() : '';
    const stacked = label && view.s < 0.16;
    const numberWidth = Math.max(22, Math.ceil(ctx.measureText(point).width) + 6);
    const attrWidth = label ? Math.ceil(ctx.measureText(label).width) + 7 : 0;
    const w = stacked ? Math.max(numberWidth, attrWidth) : numberWidth + attrWidth;
    const height = stacked ? 32 : 18;
    const refund = guide.refunds.has(id);
    const accent = refund ? col.down : id === focus ? col.dex : null;
    ctx.globalAlpha = on || accent ? 1 : 0.85;
    ctx.fillStyle = refund ? '#3e1212' : id === focus ? '#102817' : on ? '#4a3512' : '#14110d';
    ctx.strokeStyle = accent || (on ? col.gold : col.line);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.rect(x - w / 2, y - height / 2, w, height);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent || (on ? col.hi : col.muted);
    ctx.fillText(point, stacked ? x : x - attrWidth / 2, y + (stacked ? -6.5 : 0.5));
    if (label) {
      ctx.fillStyle = colors[attr];
      ctx.fillText(label, stacked ? x : x + numberWidth / 2, y + (stacked ? 7.5 : 0.5));
    }
  }
  ctx.restore();
}

function fit(ids) {
  const list = (ids && ids.length ? ids : [...allocated()]).map((i) => byId.get(i)).filter((n) => n && visible(n));
  const w = canvas.clientWidth || 800;
  const hgt = canvas.clientHeight || 600;
  if (!list.length) {
    const st = byId.get(startId());
    if (st) { view.cx = st.x; view.cy = st.y; view.s = 0.11; } else { view.cx = 0; view.cy = 0; view.s = Math.min(w, hgt) / 50000; }
    return schedule();
  }
  const xs = list.map((n) => n.x);
  const ys = list.map((n) => n.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  view.cx = (x0 + x1) / 2;
  view.cy = (y0 + y1) / 2;
  view.s = Math.max(0.012, Math.min(0.6, Math.min(w / (x1 - x0 + 900), hgt / (y1 - y0 + 900))));
  schedule();
}

function goTo(n, showCard = true) {
  view.cx = n.x;
  view.cy = n.y;
  view.s = Math.max(view.s, 0.22);
  hover = showCard ? n : null;
  pointer = null;
  schedule();
  drawCard();
}

function nodeAt(px, py) {
  let best = null;
  let bestD = Infinity;
  const w = canvas.clientWidth;
  const hgt = canvas.clientHeight;
  for (const n of tree.nodes) {
    if (!visible(n)) continue;
    const x = (n.x - view.cx) * view.s + w / 2;
    const y = (n.y - view.cy) * view.s + hgt / 2;
    const d = Math.hypot(x - px, y - py);
    const reach = Math.max(radiusPx(n) + 3, 7);
    if (d <= reach && d < bestD) { best = n; bestD = d; }
  }
  return best;
}

// ---------- painel lateral ----------

/** Navegar pelo guia só muda a câmera. A etapa já contém os pontos planejados. */
function drawGuide(panel) {
  const g = state.pointGuide;
  panel.hidden = !g || !(g.order.size || g.refunds.size);
  if (panel.hidden) return;
  const index = guideIndex(g);
  const target = g.steps[index] ?? g.next;
  const mark = g.order.get(target);
  const button = (key, label, text, onclick, disabled = false) => h('button', {
    type: 'button', class: key, title: label, 'aria-label': label, disabled, onclick,
  }, text);
  const move = (delta) => {
    guidePrefs.route = guideRoute(g);
    guidePrefs.id = g.steps[index + delta];
    saveGuide();
    drawGuide(panel);
    goTo(byId.get(guidePrefs.id), false);
  };
  const focused = panel.contains(document.activeElement) && document.activeElement.className;
  const caption = mark && [t`Ponto ${mark.point}`, mark.attr?.toUpperCase()].filter(Boolean).join(' · ');
  fill(panel,
    h('label', {}, h('input', { type: 'checkbox', class: 'guide-switch', checked: guidePrefs.show, onchange(e) {
      guidePrefs.show = e.target.checked;
      saveGuide();
      drawGuide(panel);
      drawCard();
      schedule();
    } }), t('Guia de pontos')),
    guidePrefs.show && [
      g.refunds.size ? h('div', { class: 'guide-refunds' }, t('Devolver da etapa anterior'),
        [...g.refunds].map(([id, point]) => button('guide-refund', t`Devolver ponto ${point}`, `−${point}`, () => goTo(byId.get(id), false)))) : null,
      mark && h('div', { class: 'guide-step', 'aria-live': 'polite' },
        h('small', {}, g.steps.length ? t`Nesta etapa · ${index + 1} de ${g.steps.length}` : t('Próxima etapa')),
        button('guide-prev', t('Ponto anterior'), '←', () => move(-1), index === 0),
        button('guide-target', t`Localizar · ${caption}`, caption, () => goTo(byId.get(target), false)),
        button('guide-next', t('Próximo ponto'), '→', () => move(1), index + 1 >= g.steps.length)),
      h('p', { class: 'hint' }, t('Verde indica o passo em foco. Cinza indica pontos futuros. A1, A2… são da ascendência.')),
    ]);
  if (focused) {
    const control = panel.querySelector(`.${focused}:not(:disabled)`) || panel.querySelector('.guide-target');
    control?.focus({ preventScroll: true });
  }
}

function drawSide() {
  const side = root && root.querySelector('.tree-side-live');
  if (!side) return;
  const have = allocated();
  const nodes = [...have].map((i) => byId.get(i)).filter(Boolean);
  const asc = nodes.filter((n) => ascOf(n) && n.k !== 'ascstart').length;
  const main = nodes.filter((n) => !ascOf(n) && n.k !== 'start').length;
  const attrs = nodes.filter((n) => n.k === 'attribute');
  const count = { Str: 0, Dex: 0, Int: 0, none: 0 };
  for (const n of attrs) { const ch = state.build.attribute_choices[n.i]; if (count[ch] !== undefined) count[ch] += 1; else if (!ch) count.none += 1; }
  const out = state.result ? state.result.player.output : {};
  const unknown = [...have].filter((i) => !byId.has(i)).length;
  const list = [...matches].map((i) => byId.get(i)).sort((a, b) => (a.k === b.k ? textOf(a).name.localeCompare(textOf(b).name) : (b.k === 'keystone') - (a.k === 'keystone') || (b.k === 'notable') - (a.k === 'notable')));
  const sp = spent(have);
  const bud = budget();
  const adrift = loose(have);
  const undecided = missingChoices();
  const undoBtn = root.querySelector('.tool-undo');
  const redoBtn = root.querySelector('.tool-redo');
  if (undoBtn) undoBtn.disabled = undoStack.length === 0;
  if (redoBtn) redoBtn.disabled = redoStack.length === 0;
  drawGuide(root.querySelector('.tree-guide'));
  fill(side,
    h('dl', { class: 'rest tree-points' },
      h('dt', {}, t('Pontos de passiva')),
      h('dd', { class: sp.main > bud.total ? 'over' : '' }, t`${sp.main} de ${bud.total}`,
        h('small', {}, sp.main > bud.total ? t` · ${sp.main - bud.total} a mais` : t` · ${bud.total - sp.main} livre${bud.total - sp.main === 1 ? '' : 's'}`)),
      h('dt', {}, t('Pontos de ascendência')),
      h('dd', { class: sp.asc > ASC_POINTS ? 'over' : asc || state.build.ascendancy ? '' : 'muted' }, state.build.ascendancy ? t`${sp.asc} de ${ASC_POINTS}` : t('sem ascendência')),
      h('dt', {}, t('Nós +5 de atributo')), h('dd', { class: attrs.length ? '' : 'muted' }, attrs.length ? `${count.Str} Str · ${count.Dex} Dex · ${count.Int} Int` : '0')),
    h('p', { class: 'hint' }, t`Nível ${state.build.level}: ${bud.level} do nível + ${bud.quest} de missões (o PoB conta até 24, pelo ato do nível). Ascendência: até ${ASC_POINTS}. Passar do limite só avisa; o motor calcula o que estiver alocado.`),
    adrift.length ? h('p', { class: 'banner banner-warn' }, t`${adrift.length} nó${adrift.length > 1 ? 's' : ''} solto${adrift.length > 1 ? 's' : ''}: não chega${adrift.length > 1 ? 'm' : ''} ao início da classe (contorno tracejado). `,
      h('span', { class: 'actions' },
        h('button', { type: 'button', onclick: () => goTo(byId.get(adrift[0])) }, t('Ver o primeiro')),
        h('button', { type: 'button', onclick: dropLoose }, t('Tirar os soltos')))) : null,
    count.none ? h('p', { class: 'banner' }, t`${count.none} nó${count.none > 1 ? 's' : ''} +5 sem atributo escolhido: não dão nada. `,
      h('button', { type: 'button', onclick: () => { for (const n of attrs) if (!state.build.attribute_choices[n.i]) state.build.attribute_choices[n.i] = defaultAttr; previewCache = new Map(); hooks.changed(); } }, t`Definir como ${ATTR_NAMES[defaultAttr]}`)) : null,
    undecided.length ? h('p', { class: 'banner banner-warn' }, t`${undecided.length} nó${undecided.length > 1 ? 's' : ''} de escolha sem opção: não ${undecided.length > 1 ? t('dão') : t('dá')} bônus até você escolher. Importar a build de novo traz as escolhas do jogo. `,
      h('span', { class: 'actions' }, undecided.map((n) => h('button', { type: 'button', onclick: () => { goTo(n); openAttrMenu(n); } }, n.n)))) : null,
    unknown ? h('p', { class: 'banner' }, t`${unknown} id${unknown > 1 ? 's' : ''} da build não existe${unknown > 1 ? 'm' : ''} nesta árvore.`) : null,
    query.trim()
      ? h('div', { class: 'tree-results' },
        h('h4', { class: 'eyebrow' }, t`${matches.size} nó${matches.size === 1 ? '' : 's'} com "${query.trim()}"`),
        h('ul', {}, list.slice(0, 40).map((n) => h('li', {}, h('button', {
          type: 'button', class: `ghost ${have.has(n.i) ? 'is-on' : ''}`, title: t('Levar a vista até o nó'),
          onclick: () => goTo(n),
        }, h('span', {}, textOf(n).name), h('small', {}, `${KIND_NAMES[n.k]}${have.has(n.i) ? t(' · alocado') : ''}`))))),
        list.length > 40 ? h('p', { class: 'hint' }, t`Mais ${list.length - 40} acesos no desenho.`) : null)
      : null,
    bestPanel(),
    h('h4', { class: 'eyebrow' }, t('Campos principais')),
    h('dl', { class: 'rest tree-fields' }, TREE_FIELDS.filter((f) => out[f] !== undefined).flatMap((f) => {
      const cfg = rowsByField.get(f) || {};
      return [h('dt', {}, cfg.label || words(f)), h('dd', {}, fmt(out[f], cfg.format))];
    })),
  );
}

// ---------- melhor próximo nó ----------

const BEST_FIELDS = ['TotalDPS', 'CombinedDPS', 'AverageDamage', 'TotalEHP', 'Life', 'Mana', 'EnergyShield', 'Spirit', 'Armour', 'Evasion',
  'PhysicalMaximumHitTaken', 'FireMaximumHitTaken', 'ColdMaximumHitTaken', 'LightningMaximumHitTaken', 'ChaosMaximumHitTaken'];
const fieldLabel = (f) => (rowsByField.get(f) || {}).label || words(f);

/** O que o motor enxerga de um nó: o texto dele (dois nós de texto igual somam igual); um socket é ele mesmo. */
const nodeSig = (n) => (n.k === 'socket' ? `#${n.i}` : `${n.n}|${(n.s || []).join(';')}`);

/**
 * Avalia cada nó alcançável com até `best.depth` pontos (com o caminho) e ordena por ganho por ponto no campo.
 * Caminhos que somam os mesmos textos dão a mesma build para o motor: calcula-se uma vez só. O cálculo vai em
 * lotes, devolvendo a linha principal entre eles, para a página não travar e dar para cancelar.
 */
async function runBest() {
  const engine = hooks.engine();
  if (!engine || !state.result || best.busy) return;
  best.busy = true;
  best.cancel = false;
  best.result = null;
  best.progress = t('Calculando…');
  drawSide();
  const pause = () => new Promise((r) => setTimeout(r, 0));
  await pause();
  try {
    const field = best.field;
    const depth = best.depth;
    const base = state.result.player.output[field];
    const buildJson = JSON.stringify(engineBuild());
    const cands = [];
    const jobs = new Map(); // assinatura -> { add, choices, out }
    for (const cand of reachable(depth)) {
      if (cand.node.k === 'socket') continue; // socket vazio não tem texto: nunca é o alvo
      const options = hasChoice(cand.node) ? choicesOf(cand.node) : [null];
      for (const o of options) {
        const choices = {};
        const parts = [];
        for (const id of cand.path) {
          const n = byId.get(id);
          const pick = !hasChoice(n) ? '' : id === cand.node.i ? o : n.v ? '' : defaultAttr;
          if (pick) choices[id] = pick;
          parts.push(`${nodeSig(n)}${pick ? `=${pick}` : ''}`);
        }
        const sig = parts.sort().join('||');
        if (!jobs.has(sig)) jobs.set(sig, { add: cand.path, choices, out: undefined });
        cands.push({ cand, choice: o, sig });
      }
    }
    const list = [...jobs.values()];
    const t0 = performance.now();
    let ms = 0;
    const BATCH = 24;
    for (let at = 0; at < list.length && !best.cancel; at += BATCH) {
      const part = list.slice(at, at + BATCH);
      const r = JSON.parse(engine.preview_many(buildJson, JSON.stringify(part.map((x) => ({ add: x.add, choices: x.choices }))), field));
      ms += r.ms;
      part.forEach((x, i) => { x.out = r.results[i]; });
      best.progress = t`${Math.min(at + BATCH, list.length)} de ${list.length} builds…`;
      const el = root.querySelector('.best-progress');
      if (el) el.textContent = best.progress;
      await pause();
    }
    // Se a build mudou no meio do caminho, o ranking já não vale.
    if (best.cancel || buildJson !== JSON.stringify(engineBuild())) {
      best.result = null;
    } else {
      const wall = performance.now() - t0;
      const bySig = new Map();
      let refused = 0;
      for (const x of cands) {
        const out = jobs.get(x.sig).out;
        if (!out) { refused += 1; continue; }
        const value = out[field];
        if (value === undefined || base === undefined) continue;
        const cost = x.cand.path.filter((id) => costs(byId.get(id))).length || 1;
        const key = `${x.sig}@${ascOf(x.cand.node) ? 'a' : 'm'}`;
        const had = bySig.get(key);
        if (had) { had.same += 1; continue; }
        bySig.set(key, { node: x.cand.node, path: x.cand.path, choice: x.choice, value, gain: value - base, cost, per: (value - base) / cost, same: 0 });
      }
      // Um caminho cujo último nó não acrescenta nada ao nó anterior só repete a linha do anterior: fica de fora.
      const gainOf = new Map();
      for (const x of cands) {
        const out = jobs.get(x.sig).out;
        if (out && out[field] !== undefined && base !== undefined) gainOf.set(x.cand.node.i, Math.max(gainOf.get(x.cand.node.i) ?? -Infinity, out[field] - base));
      }
      const adds = (x) => x.path.length < 2 || !gainOf.has(x.path[1]) || x.gain > gainOf.get(x.path[1]) + 1e-9;
      const rows = [...bySig.values()].filter((x) => x.gain > 1e-9 && adds(x)).sort((a, b) => b.per - a.per || a.cost - b.cost);
      best.result = { field, depth, base, rows, builds: list.length, cands: cands.length, ms, wall, refused, attr: defaultAttr };
    }
  } catch (e) {
    best.result = { error: e.message || String(e) };
  }
  best.busy = false;
  drawSide();
}

function bestPanel() {
  const r = best.result;
  const cfg = r && !r.error ? rowsByField.get(r.field) || {} : {};
  const sp = spent();
  const left = { main: budget().total - sp.main, asc: ASC_POINTS - sp.asc };
  return h('section', { class: 'tree-best', 'aria-label': t('Melhor próximo nó') },
    h('h4', { class: 'eyebrow' }, t('Melhor próximo nó')),
    h('div', { class: 'best-form' },
      h('label', { class: 'field' }, h('span', {}, t('Campo')),
        h('select', { disabled: best.busy, onchange: (e) => { best.field = e.target.value; best.result = null; drawSide(); } },
          BEST_FIELDS.map((f) => h('option', { value: f, selected: f === best.field }, fieldLabel(f))))),
      h('label', { class: 'field best-depth' }, h('span', {}, t('Até quantos pontos')),
        h('input', { type: 'number', min: 1, max: 5, step: 1, value: best.depth, disabled: best.busy, title: t('De 1 a 5. Cada ponto a mais multiplica as builds a calcular.'), oninput: (e) => { const v = Math.round(Number(e.target.value)); if (v >= 1 && v <= 5) { best.depth = v; best.result = null; } } })),
      best.busy
        ? h('button', { type: 'button', onclick: () => { best.cancel = true; } }, t('Cancelar'))
        : h('button', { type: 'button', class: 'primary', disabled: !state.result, onclick: runBest }, t('Avaliar'))),
    best.busy ? h('p', { class: 'best-count best-progress', role: 'status' }, best.progress) : null,
    h('p', { class: 'hint' }, t('Amostra limitada, não um otimizador: testa cada nó a até N pontos da árvore alocada, sozinho com o caminho mais curto, e ordena por ganho por ponto. Não combina dois ramos nem olha além de N.')),
    r && r.error ? h('p', { class: 'error-text' }, t`O motor recusou: ${r.error}`) : null,
    r && !r.error
      ? [
        h('p', { class: 'best-count', role: 'status' }, h('strong', {}, `${r.builds} builds`), t` calculadas em ${num(Math.round(r.ms))} ms`,
          h('small', {}, t` (${num(Math.round(r.wall))} ms com o JSON e as pausas) · ${r.cands} candidatos a até ${r.depth} ponto${r.depth > 1 ? 's' : ''}; caminhos de texto igual contam uma build só · nós +5 no caminho como ${ATTR_NAMES[r.attr]}`,
            r.refused ? t` · ${r.refused} recusados pelo motor` : '')),
        r.base === undefined
          ? h('p', { class: 'banner' }, t`O motor não escreve ${fieldLabel(r.field)} nesta build: não há o que comparar.`)
          : r.rows.length
            ? h('ol', { class: 'best-list' }, r.rows.slice(0, 15).map((x) => {
              const over = x.cost > (ascOf(x.node) ? left.asc : left.main);
              const via = x.path.slice(1).reverse().map((id) => textOf(byId.get(id)).name);
              return h('li', {},
                h('button', { type: 'button', class: 'ghost best-go', title: t('Levar a vista até o nó'), onclick: () => goTo(x.node) },
                  h('span', { class: 'best-name' }, textOf(x.node).name, x.choice ? ` (${x.choice})` : ''),
                  h('span', { class: 'best-gain up' }, t`${signed(cfg.format === 'mult' ? x.per * 100 : Math.abs(x.per) >= 10 ? Math.round(x.per) : x.per)} por ponto`),
                  h('small', {}, t`${KIND_NAMES[x.node.k]}${ascOf(x.node) ? t(' · ascendência') : ''} · ${x.cost} ponto${x.cost > 1 ? 's' : ''} · ${fmt(r.base, cfg.format)} → ${fmt(x.value, cfg.format)}`,
                    over ? h('span', { class: 'warn-text' }, t(' · passa dos pontos livres')) : null),
                  via.length ? h('small', { class: 'best-via' }, t`caminho: ${via.join(' → ')} → ${textOf(x.node).name}`) : null,
                  x.same ? h('small', { class: 'best-via' }, t`mais ${x.same} lugar${x.same > 1 ? 'es' : ''} com o mesmo texto e custo`) : null),
                h('button', { type: 'button', title: t`Alocar ${textOf(x.node).name} com o caminho`, onclick: () => apply(x.path, true, x.choice || undefined, x.node.i) }, t('Alocar')));
            }))
            : h('p', { class: 'hint' }, t`Nenhum nó a até ${r.depth} ponto${r.depth > 1 ? 's' : ''} aumenta ${fieldLabel(r.field)}.`),
        r.rows.length > 15 ? h('p', { class: 'hint' }, t`Mais ${r.rows.length - 15} nós com ganho menor por ponto.`) : null,
      ]
      : null,
  );
}

// ---------- montagem ----------

function build(el) {
  canvas = h('canvas', { class: 'tree-canvas', tabindex: 0, role: 'application', 'aria-label': t('Árvore de passivas. Setas movem, + e − aproximam, 0 enquadra, Enter aloca ou desaloca o nó em destaque, Ctrl+Z desfaz. Use a busca ao lado para chegar a um nó pelo teclado.') });
  ctx = canvas.getContext('2d');
  card = h('div', { class: 'tree-card', hidden: true, role: 'status' });
  const searchInput = h('input', { type: 'search', placeholder: t('Nome ou texto do nó'), autocomplete: 'off', 'aria-label': t('Buscar nós'), value: query });
  searchInput.addEventListener('input', () => { query = searchInput.value; runSearch(); drawSide(); schedule(); });
  const attrPick = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('Atributo dos novos nós +5') },
    Object.keys(ATTR_NAMES).map((a) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(a === defaultAttr), class: `a-${a.toLowerCase()}`,
      onclick: (e) => { defaultAttr = a; for (const b of e.currentTarget.parentElement.children) b.setAttribute('aria-checked', String(b === e.currentTarget)); previewCache = new Map(); drawSide(); },
    }, a)));
  fill(el,
    h('div', { class: 'tree-stage' },
      canvas, card,
      h('div', { class: 'tree-tools' },
        h('button', { type: 'button', title: t('Enquadrar os nós alocados (0)'), onclick: () => fit() }, t('Enquadrar')),
        h('button', { type: 'button', title: t('Ver a árvore inteira'), onclick: () => fit(tree.nodes.filter((n) => !ascOf(n)).map((n) => n.i)) }, t('Árvore inteira')),
        h('button', { type: 'button', class: 'tool-asc', title: t('Ir para a ascendência'), onclick: () => { const a = state.build.ascendancy; fit(tree.nodes.filter((n) => ascOf(n) && visible(n) && a).map((n) => n.i)); } }, t('Ascendência')),
        h('button', { type: 'button', class: 'tool-undo', title: t('Desfazer a última mudança na árvore (Ctrl+Z)'), disabled: true, onclick: undo }, t('Desfazer')),
        h('button', { type: 'button', class: 'tool-redo', title: t('Refazer (Ctrl+Y)'), disabled: true, onclick: redo }, t('Refazer')),
        h('button', { type: 'button', class: 'icon', title: t('Aproximar (+)'), 'aria-label': t('Aproximar'), onclick: () => zoom(1.4) }, '+'),
        h('button', { type: 'button', class: 'icon', title: t('Afastar (−)'), 'aria-label': t('Afastar'), onclick: () => zoom(1 / 1.4) }, '−')),
      h('ul', { class: 'tree-legend', 'aria-label': t('Legenda') },
        h('li', {}, h('i', { class: 'lg lg-small' }), t('Passiva')),
        h('li', {}, h('i', { class: 'lg lg-notable' }), 'Notable'),
        h('li', {}, h('i', { class: 'lg lg-keystone' }), 'Keystone'),
        h('li', {}, h('i', { class: 'lg lg-socket' }), 'Jewel Socket'),
        h('li', {}, h('i', { class: 'lg lg-on' }), t('Alocado')),
        h('li', {}, h('i', { class: 'lg lg-loose' }), t('Solto')),
        h('li', {}, h('i', { class: 'lg lg-hit' }), t('Busca')))),
    h('aside', { class: 'tree-side', 'aria-label': t('Árvore: busca e resumo') },
      h('h2', { class: 'eyebrow' }, t('Árvore de passivas')),
      h('p', { class: 'tree-who' }),
      h('div', { class: 'tree-guide', hidden: true }),
      h('label', { class: 'field' }, h('span', {}, t('Buscar ( / )')), searchInput),
      h('div', { class: 'field' }, h('span', {}, t('Novos nós "+5 to any Attribute" entram como')), attrPick),
      h('div', { class: 'tree-side-live' })),
  );

  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    closeMenu();
    drag = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy, moved: false };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    const box = canvas.getBoundingClientRect();
    pointer = { x: e.clientX - box.left, y: e.clientY - box.top };
    if (drag) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      if (drag.moved) {
        view.cx = drag.cx - dx / view.s;
        view.cy = drag.cy - dy / view.s;
        canvas.classList.add('is-dragging');
        card.hidden = true;
        schedule();
        return;
      }
    }
    const n = nodeAt(pointer.x, pointer.y);
    if (n !== hover) { hover = n; schedule(); }
    canvas.style.cursor = n && n.k !== 'start' && n.k !== 'ascstart' ? 'pointer' : '';
    drawCard();
  });
  canvas.addEventListener('pointerup', (e) => {
    const was = drag;
    drag = null;
    canvas.classList.remove('is-dragging');
    if (was && !was.moved) {
      const box = canvas.getBoundingClientRect();
      click(nodeAt(e.clientX - box.left, e.clientY - box.top));
    }
  });
  canvas.addEventListener('pointerleave', () => { if (!drag) { hover = null; pointer = null; card.hidden = true; schedule(); } });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const box = canvas.getBoundingClientRect();
    zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - box.left, e.clientY - box.top);
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const step = 80 / view.s;
    if (e.key === 'ArrowLeft') view.cx -= step;
    else if (e.key === 'ArrowRight') view.cx += step;
    else if (e.key === 'ArrowUp') view.cy -= step;
    else if (e.key === 'ArrowDown') view.cy += step;
    else if (e.key === '+' || e.key === '=') return zoom(1.3);
    else if (e.key === '-') return zoom(1 / 1.3);
    else if (e.key === '0') return fit();
    else if (e.key === 'Enter' && hover) return click(hover);
    else return undefined;
    e.preventDefault();
    return schedule();
  });
  new ResizeObserver(() => { if (!fitted && canvas.clientWidth) { fitted = true; fit(); } schedule(); }).observe(canvas);
}

function zoom(factor, px, py) {
  const w = canvas.clientWidth;
  const hgt = canvas.clientHeight;
  const x = px === undefined ? w / 2 : px;
  const y = py === undefined ? hgt / 2 : py;
  const wx = (x - w / 2) / view.s + view.cx;
  const wy = (y - hgt / 2) / view.s + view.cy;
  view.s = Math.max(0.01, Math.min(1.4, view.s * factor));
  view.cx = wx - (x - w / 2) / view.s;
  view.cy = wy - (y - hgt / 2) / view.s;
  card.hidden = true;
  schedule();
}

let loading = null;
/** Baixa o índice da árvore e as ligações, sem desenhar (a aba Synergy usa só isto). */
export function load() {
  loading ||= engineHost.fetchIndex('tree').then((data) => {
    byId = new Map(data.nodes.map((n) => [n.i, n]));
    for (const [a, b] of data.links) {
      if (!links.has(a)) links.set(a, []);
      if (!links.has(b)) links.set(b, []);
      links.get(a).push(b);
      links.get(b).push(a);
    }
    tree = data;
    return data;
  }).catch((e) => { loading = null; throw e; });
  return loading;
}

/** Pôr (com o caminho até ele) ou tirar (com o que cai junto) um nó: a build resultante e quantos pontos isso mexe. */
export function plan(id) {
  const n = byId.get(id);
  if (!n || !visible(n)) return null;
  const on = !allocated().has(id);
  const ids = on ? pathTo(n) : removalOf(n);
  return { on, ids, points: ids.filter((i) => costs(byId.get(i))).length, choice: hasChoice(n), build: withNodes(ids, on) };
}

/** O que o corte do leveling precisa saber da árvore, para a classe e a ascendência da build na tela; null antes de carregar. */
export function cutData() {
  if (!tree) return null;
  return {
    starts: [startId(), ascStartId()],
    next: (id) => (links.get(id) || []).filter((to) => walkable(byId.get(id), byId.get(to)) && costsOrFree(to)),
    kind: (id) => { const n = byId.get(id); return !n || !visible(n) || !costs(n) ? 'free' : ascOf(n) ? 'asc' : 'main'; },
    goal: (id) => ['notable', 'keystone', 'socket'].includes(byId.get(id).k),
    quest: (id) => Boolean(byId.get(id)?.q),
  };
}

/** Nome do nó, só dos que se reconhece pelo nome (notable, keystone). */
export function nodeName(id) {
  const n = byId.get(id);
  return n && (n.k === 'notable' || n.k === 'keystone') ? textOf(n).name : '';
}

/** Outra etapa da mesma build na tela: esquece o desfazer e o ranking, sem mexer na câmera. */
export function swapped() {
  undoStack = [];
  redoStack = [];
  best.result = null;
  closeMenu();
  refresh();
}

/** Mostra a vista da árvore em `el` (monta na primeira vez). */
export async function showTree(el) {
  root = el;
  if (!canvas) {
    el.replaceChildren(h('p', { class: 'hint tree-loading' }, t('Carregando a árvore…')));
    try {
      await load();
    } catch (e) {
      el.replaceChildren(h('div', { class: 'banner banner-error' }, t`Não consegui carregar a árvore: ${e.message || e}`));
      return;
    }
    build(el);
  }
  // A prévia de um nó precisa dos dados da árvore no motor, mesmo com a build ainda sem nós.
  engineHost.need('passives');
  art.start(schedule);
  hooks.changed();
  refresh();
}

/** A build ou o resultado mudou. */
export function refresh(buildReplaced = false) {
  // Outra build: o histórico de desfazer e o ranking não valem mais, mesmo com a vista fechada.
  if (buildReplaced) { undoStack = []; redoStack = []; best.result = null; fitted = false; }
  if (!tree || !root || root.hidden) return;
  previewCache = new Map();
  if (buildReplaced) { fitted = false; closeMenu(); hover = null; undoStack = []; redoStack = []; best.result = null; if (canvas.clientWidth) { fitted = true; fit(); } }
  // O ranking vale para a build em que foi calculado.
  if (best.result && !best.busy && state.result && best.result.base !== state.result.player.output[best.result.field]) best.result = null;
  runSearch();
  const who = root.querySelector('.tree-who');
  if (who) who.textContent = t`${state.build.class}${state.build.ascendancy ? ` · ${state.build.ascendancy}` : t(' · sem ascendência')} · nível ${state.build.level}`;
  const ascButton = root.querySelector('.tool-asc');
  if (ascButton) ascButton.hidden = !state.build.ascendancy;
  drawSide();
  drawCard();
  schedule();
}

export function focusSearch() {
  root?.querySelector('.tree-side input[type="search"]')?.focus();
}

/** Ctrl+Z / Ctrl+Y (ou Ctrl+Shift+Z) com a vista da árvore aberta. Devolve true se tratou a tecla. */
export function shortcut(e) {
  if (!tree || !root || root.hidden || !(e.ctrlKey || e.metaKey)) return false;
  const key = e.key.toLowerCase();
  if (key === 'z' && !e.shiftKey) undo();
  else if (key === 'y' || (key === 'z' && e.shiftKey)) redo();
  else return false;
  return true;
}

/** Leva a vista até um nó (quem chama já abriu a vista da árvore). */
export function reveal(id) {
  const n = tree && byId.get(Number(id));
  if (n) goTo(n);
  return Boolean(n);
}
