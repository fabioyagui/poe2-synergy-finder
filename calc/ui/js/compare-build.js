// Aba Comparar, além dos números: de onde vem a diferença (trocar em A só uma parte pela de B) e as peças lado a lado.
import { h, num } from './dom.js';
import { t } from './i18n.js';
import { state, hooks, engineBuild } from './state.js';
import { headOf } from './items.js';
import { openMarket } from './market.js';
import { fmt, deltaText } from './summary.js';
import * as engineHost from './engine.js';

let tree = null; // nós por id
let memo = { key: '', parts: null };

const clone = (x) => JSON.parse(JSON.stringify(x));
const isSquire = (x) => /squire/i.test(x.name || x.skill || '');
const squireOf = (build) => (build.companions || []).find(isSquire);

function measure(engine, build) {
  try {
    const r = JSON.parse(engine.preview(JSON.stringify(build), 'TotalDPS,TotalEHP,Life,EnergyShield'));
    const s = r.minions.find(isSquire);
    return { dps: r.player.TotalDPS, ehp: r.player.TotalEHP, squire: s && s.output.TotalDPS };
  } catch (e) { return { error: String(e.message || e) }; }
}

const put = (items, slots, from) => [...items.filter((i) => !slots.includes(i.slot)), ...from.filter((i) => slots.includes(i.slot))];
// O mesmo item exportado duas vezes muda só em linhas que não têm efeito.
const core = (x) => (x || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^(Unique ID|Item Level|LevelReq|Prefix|Suffix|Crafted):/.test(l)).join('\n');
const read = (slot, text) => {
  try { const r = JSON.parse(hooks.engine().inspect_item(slot, text, state.build.level)); return JSON.stringify([r.name, r.base.id, r.quality, r.socketed, r.lines.map((l) => l.text).sort()]); } catch { return core(text); }
};
const SAME = (a, b, slot) => core(a) === core(b) || Boolean(a && b && read(slot, a) === read(slot, b));
const textAt = (items, slot) => (items.find((i) => i.slot === slot) || {}).text;

/** Uma mão depende da outra (duas mãos, quiver): as armas de cada conjunto trocam juntas. */
function groupsOf(a, b, jewelsIn) {
  const slots = [...new Set([...a, ...b].map((i) => i.slot))];
  const order = ['Weapon 1', 'Weapon 2', 'Weapon 1 Swap', 'Weapon 2 Swap', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Ring 3', 'Belt', 'Flask 1', 'Flask 2', 'Charm 1', 'Charm 2', 'Charm 3'];
  const rank = (s) => (order.includes(s) ? order.indexOf(s) : 99);
  const out = [];
  for (const slot of slots.sort((x, y) => rank(x) - rank(y) || x.localeCompare(y))) {
    const hand = /^Weapon [12](.*)$/.exec(slot);
    const id = hand ? `Weapons${hand[1]}` : slot;
    let g = out.find((x) => x.id === id);
    if (!g) { g = { id, slots: [] }; out.push(g); }
    g.slots.push(slot);
  }
  for (const g of out) {
    if (g.id.startsWith('Weapons')) g.slots = ['Weapon 1', 'Weapon 2'].map((s) => s + g.id.slice(7));
    g.same = g.slots.every((s) => SAME(textAt(a, s), textAt(b, s), s));
    g.locked = g.slots.some((s) => { const m = /^Jewel (\d+)$/.exec(s); return m && jewelsIn && !jewelsIn.has(Number(m[1])); });
  }
  return out;
}

/** Troca em A uma parte de cada vez pela de B e mede. Uma vez por par de builds. */
function compute(engine) {
  const a = engineBuild();
  const b = state.baseline.build;
  const key = JSON.stringify([a, b]);
  if (memo.key === key && memo.engine === engine) return memo.parts;
  const now = measure(engine, a);
  const run = (change) => { const x = clone(a); change(x); return measure(engine, x); };
  const whole = [];
  const sameItems = JSON.stringify(a.items) === JSON.stringify(b.items);
  if (!sameItems) whole.push([t('Todo o equipamento de B'), run((x) => { x.items = clone(b.items); })]);
  if (a.class === b.class && (JSON.stringify([...a.passives].sort()) !== JSON.stringify([...b.passives].sort()) || a.ascendancy !== b.ascendancy)) {
    whole.push([t('A árvore e a ascendência de B'), run((x) => { x.passives = [...b.passives]; x.attribute_choices = clone(b.attribute_choices || {}); if (b.ascendancy) x.ascendancy = b.ascendancy; else delete x.ascendancy; })]);
  }
  if (JSON.stringify([a.skills, a.main]) !== JSON.stringify([b.skills, b.main])) whole.push([t('As skills e gems de B'), run((x) => { x.skills = clone(b.skills); x.main = clone(b.main); })]);
  if (JSON.stringify(a.config || {}) !== JSON.stringify(b.config || {})) whole.push([t('A Config de B'), run((x) => { x.config = clone(b.config || {}); })]);
  if (a.level !== b.level) whole.push([t`O nível de B (${b.level})`, run((x) => { x.level = b.level; })]);
  const allocated = new Set(a.passives);
  const player = groupsOf(a.items, b.items, allocated).map((g) => ({ ...g, result: g.same || g.locked ? null : run((x) => { x.items = put(x.items, g.slots, clone(b.items)); }) }));
  const sa = squireOf(a);
  const sb = squireOf(b);
  const squire = sa && sb ? groupsOf(sa.items, sb.items).map((g) => ({ ...g, result: g.same ? null : run((x) => { const c = squireOf(x); c.items = put(c.items, g.slots, clone(sb.items)); }) })) : [];
  memo = { key, engine, parts: { a, b, now, whole, player, squire } };
  return memo.parts;
}

function effect(now, r) {
  if (!r) return h('span', { class: 'muted' }, '—');
  if (r.error) return h('span', { class: 'error-text', title: r.error }, t('o motor recusou'));
  const cells = [['DPS', 'dps', 'dec'], ['EHP', 'ehp'], ['Squire', 'squire', 'dec']].map(([label, key, format]) => {
    const [x, y] = [now[key], r[key]];
    if (x === undefined && y === undefined) return null;
    if (x === undefined || y === undefined) return h('span', { class: 'cb-num' }, h('small', {}, label), h('b', { class: 'muted' }, y === undefined ? t('não calculado') : fmt(y, format)));
    const d = deltaText(y, x, format);
    return d ? h('span', { class: 'cb-num' }, h('small', {}, label), h('b', { class: y > x ? 'up' : 'down' }, d)) : null;
  }).filter(Boolean);
  return cells.length ? h('span', { class: 'cb-nums' }, cells) : h('span', { class: 'muted' }, t('DPS e EHP não mudam'));
}

function use(owner, group, from) {
  const list = owner === 'squire' ? squireOf(state.build) : state.build;
  list.items = put(list.items, group.slots, clone(from));
  hooks.changed();
}

function piece(slot, text, side) {
  if (!text) return h('div', { class: 'cb-piece is-empty' }, h('span', { class: 'muted' }, t('vazio')));
  const head = headOf(text);
  let lines = [];
  let name = head.name;
  try {
    const r = JSON.parse(hooks.engine().inspect_item(slot, text, state.build.level));
    lines = r.lines.map((l) => l.text);
    name = r.name || r.base.name;
  } catch { /* o motor não leu: fica só o nome */ }
  return h('div', { class: 'cb-piece' },
    h('details', {}, h('summary', {}, h('strong', { class: `r-${head.rarity}` }, name), head.base && head.base !== name ? h('small', {}, head.base) : null), h('ul', { class: 'g-mods' }, lines.map((l) => h('li', {}, l)))),
    side === 'b' && engineHost.hasIndex('trade') ? h('button', { type: 'button', class: 'ghost', title: t('Abre a busca do mercado com as linhas deste item'), onclick: () => openMarket(slot, text) }, t('Buscar no mercado')) : null);
}

function gearRows(title, owner, groups, itemsA, itemsB, now, names) {
  const shown = groups.filter((g) => !g.same);
  const same = groups.length - shown.length;
  if (!groups.length) return null;
  return h('section', { class: 'cb-gear' },
    h('h3', { class: 'eyebrow' }, title),
    shown.map((g) => h('article', { class: 'cb-row' },
      h('header', {}, h('strong', {}, g.id.startsWith('Weapons') ? (g.id.endsWith('Swap') ? t('Armas · conjunto 2') : t('Armas')) : g.id),
        g.locked ? h('span', { class: 'hint' }, t('Este Jewel Socket não está alocado em A.')) : effect(now, g.result),
        g.locked ? null : h('button', { type: 'button', onclick: () => use(owner, g, itemsB) }, t('Usar em A'))),
      h('div', { class: 'cb-pair' },
        h('div', { class: 'c-a' }, h('span', { class: 'sr-only' }, names.a), g.slots.filter((s) => g.slots.length === 1 || textAt(itemsA, s)).map((s) => piece(s, textAt(itemsA, s), 'a'))),
        h('div', { class: 'c-b' }, h('span', { class: 'sr-only' }, names.b), g.slots.filter((s) => g.slots.length === 1 || textAt(itemsB, s)).map((s) => piece(s, textAt(itemsB, s), 'b')))))),
    same ? h('p', { class: 'hint' }, same === 1 ? t('1 peça é igual nas duas.') : t`${same} peças são iguais nas duas.`) : null);
}

function treeDiff(a, b, names, redraw) {
  if (!tree) {
    if (engineHost.hasIndex('tree')) engineHost.fetchIndex('tree').then((x) => { tree = new Map(x.nodes.map((n) => [n.i, n])); redraw(); }).catch(() => {});
    return null;
  }
  const only = (x, y) => { const has = new Set(y.passives); return x.passives.filter((id) => !has.has(id)); };
  const list = (ids) => {
    const big = ids.map((id) => tree.get(id)).filter((n) => n && (n.k === 'notable' || n.k === 'keystone'));
    return [h('p', {}, t`${ids.length} nós só aqui`), h('ul', { class: 'cb-nodes' }, big.map((n) => h('li', { class: n.k, title: (n.s || []).join('\n') }, n.n)))];
  };
  const [oa, ob] = [only(a, b), only(b, a)];
  if (!oa.length && !ob.length) return null;
  return h('section', {}, h('h3', { class: 'eyebrow' }, t('Árvore')), h('div', { class: 'cb-pair' },
    h('div', { class: 'c-a' }, h('strong', {}, names.a), list(oa)), h('div', { class: 'c-b' }, h('strong', {}, names.b), list(ob))));
}

function skillsDiff(a, b, names) {
  const list = (x) => h('ul', { class: 'cb-skills' }, x.skills.filter((g) => g.enabled !== false && g.gems.length).map((g) => {
    const i = x.skills.indexOf(g) + 1;
    return h('li', { class: i === x.main.group ? 'is-main' : '' }, h('strong', {}, g.gems[0].name, h('small', {}, ` ${g.gems[0].level}/${num(g.gems[0].quality || 0)}`)), h('span', {}, g.gems.slice(1).map((m) => m.name).join(' · ')));
  }));
  if (JSON.stringify(a.skills) === JSON.stringify(b.skills)) return null;
  return h('section', {}, h('h3', { class: 'eyebrow' }, 'Skills'), h('div', { class: 'cb-pair' },
    h('div', { class: 'c-a' }, h('strong', {}, names.a), list(a)), h('div', { class: 'c-b' }, h('strong', {}, names.b), list(b))));
}

/** As seções que vêm depois da tabela de números. */
export function drawBuildParts(names, redraw) {
  const engine = hooks.engine();
  if (!engine || !state.baseline) return null;
  const p = compute(engine);
  const sa = squireOf(p.a);
  const sb = squireOf(p.b);
  return [
    p.whole.length ? h('section', {}, h('h3', { class: 'eyebrow' }, t('De onde vem a diferença')),
      h('p', { class: 'hint' }, t('Sua build (A) com só uma parte trocada pela de B. As partes se multiplicam, então a soma não fecha com a diferença total.')),
      h('ul', { class: 'cb-whole' }, p.whole.map(([label, r]) => h('li', {}, h('span', {}, label), effect(p.now, r)))),
      p.a.class !== p.b.class ? h('p', { class: 'hint' }, t('As classes são diferentes: a árvore de B não cabe em A.')) : null) : null,
    gearRows(t('Equipamento'), 'player', p.player, p.a.items, p.b.items, p.now, names),
    sa && sb ? gearRows(t('Equipamento do Squire'), 'squire', p.squire, sa.items, sb.items, p.now, names) : null,
    skillsDiff(p.a, p.b, names), treeDiff(p.a, p.b, names, redraw),
  ];
}
