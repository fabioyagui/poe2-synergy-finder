// A vista Equipamento: o jogador e o Squire como no inventário do jogo (arte, sockets e runas), o item escolhido ao
// lado e o que cada troca muda nos números. O item continua sendo texto; esta tela só o reescreve (sockets.js).
import { h, fill, $, num } from './dom.js';
import { state, hooks, engineBuild } from './state.js';
import * as engineHost from './engine.js';
import * as itemEditor from './items.js';
import { drawGroups } from './skills.js';
import { fmt, deltaText } from './summary.js';
import { withSockets, rolls, rollText, withRoll, variants, withVariant } from './sockets.js';

const ART = 'https://image.ggpk.exposed/poe2/Art/';
const MAX_SOCKETS = 6; // o teto do campo de sockets do PoB (ItemsTab.lua)

/** Tipos de base que cada slot aceita. */
const HANDS = ['One Hand Mace', 'Two Hand Mace', 'One Hand Sword', 'Two Hand Sword', 'One Hand Axe', 'Two Hand Axe', 'Spear', 'Flail', 'Dagger', 'Claw', 'Bow', 'Crossbow', 'Staff', 'Talisman', 'Sceptre', 'Wand', 'Trap'];
const OFF = ['Shield', 'Focus', 'Quiver', 'One Hand Mace', 'One Hand Sword', 'One Hand Axe', 'Dagger', 'Claw', 'Spear', 'Flail', 'Wand', 'Sceptre', 'Two Hand Mace', 'Two Hand Sword', 'Two Hand Axe'];
function typesOf(slot) {
  if (slot.startsWith('Weapon 1')) return HANDS;
  if (slot.startsWith('Weapon 2')) return OFF;
  if (slot.startsWith('Ring')) return ['Ring'];
  if (slot.startsWith('Flask')) return ['Flask'];
  if (slot.startsWith('Charm')) return ['Charm'];
  if (slot.startsWith('Jewel')) return ['Jewel'];
  return [slot];
}

const PLAYER_ROWS = [
  { field: 'TotalDPS', label: 'Total DPS', big: true, format: 'dec' }, { field: 'Life', label: 'Life' }, { field: 'EnergyShield', label: 'Energy Shield' },
  { field: 'Mana', label: 'Mana' }, { field: 'Spirit', label: 'Spirit' }, { field: 'TotalEHP', label: 'Total EHP' }, { field: 'Armour', label: 'Armour' }, { field: 'Evasion', label: 'Evasion' },
  { field: 'FireResist', label: 'Fire Res', format: 'pct' }, { field: 'ColdResist', label: 'Cold Res', format: 'pct' },
  { field: 'LightningResist', label: 'Lightning Res', format: 'pct' }, { field: 'ChaosResist', label: 'Chaos Res', format: 'pct' },
  { field: 'Str', label: 'Strength' }, { field: 'Dex', label: 'Dexterity' }, { field: 'Int', label: 'Intelligence' },
];
const SQUIRE_ROWS = [
  { field: 'TotalDPS', label: 'DPS do Squire', big: true, format: 'dec' }, { field: 'AverageDamage', label: 'Average Damage', format: 'dec' },
  { field: 'Speed', label: 'Attack Rate', format: 'dec' }, { field: 'CritChance', label: 'Crit Chance', format: 'pct' },
  { field: 'Str', label: 'Strength' }, { field: 'Dex', label: 'Dexterity' }, { field: 'Int', label: 'Intelligence' },
  { field: 'Armour', label: 'Armour' }, { field: 'FireResist', label: 'Fire Res', format: 'pct' }, { field: 'ColdResist', label: 'Cold Res', format: 'pct' },
  { field: 'LightningResist', label: 'Lightning Res', format: 'pct' }, { field: 'ChaosResist', label: 'Chaos Res', format: 'pct' },
];
const METRICS = {
  player: [['TotalDPS', 'Total DPS'], ['TotalEHP', 'Total EHP'], ['Life', 'Life'], ['EnergyShield', 'Energy Shield'], ['Str', 'Strength']],
  squire: [['TotalDPS', 'DPS do Squire'], ['Str', 'Strength do Squire']],
};

let root = null;
let gear = null; // índice: bases, uniques, runas
let art = null;
let sockets = null; // ids dos Jewel Sockets da árvore
let who = 'player';
let picked = 'Weapon 1';
let reference = null; // resultado contra o qual os números são comparados
let error = '';
const reads = new Map();

const isOpen = () => Boolean(root) && !root.hidden;
const squire = () => state.build.companions.find((c) => /squire/i.test(c.skill));
const listOf = (actor) => (actor === 'squire' ? (squire() || { items: [] }).items : state.build.items);
const itemAt = (actor, slot) => listOf(actor).find((i) => i.slot === slot);
const outputOf = (result, actor) => {
  if (!result) return null;
  if (actor === 'player') return result.player.output;
  const m = (result.minions || []).find((x) => /squire/i.test(x.name));
  return m ? m.output : null;
};

/** Como o motor lê o item (sockets, runas, propriedades). Guardado por texto: a tela pergunta a cada redesenho. */
function read(slot, text) {
  const key = `${slot}|${state.build.level}|${text}`;
  if (!reads.has(key)) {
    const engine = hooks.engine();
    if (!engine) return null;
    if (reads.size > 400) reads.clear();
    try { reads.set(key, JSON.parse(engine.inspect_item(slot, text, state.build.level))); } catch (e) { reads.set(key, { error: String(e.message || e) }); }
  }
  return reads.get(key);
}

function artOf(kind, name) {
  return art && art[kind].get(name);
}
function itemArt(text, r) {
  const head = itemEditor.headOf(text);
  const unique = head.rarity === 'unique' || head.rarity === 'relic';
  const base = (r && r.base && r.base.name) || head.base || head.name;
  return (unique && artOf('uniques', head.name)) || artOf('bases', base) || null;
}
/** A arte do jogo; sem ela (ou sem internet) fica o nome. */
function picture(a, name) {
  if (!a) return h('span', { class: 'g-noart' }, name);
  const img = h('img', { src: `${ART}${encodeURI(a[0])}.dds?format=png`, alt: '', loading: 'lazy', draggable: false, referrerPolicy: 'no-referrer' });
  img.addEventListener('error', () => img.replaceWith(h('span', { class: 'g-noart' }, name)), { once: true });
  return img;
}

function put(actor, slot, text) {
  const list = listOf(actor);
  const at = list.findIndex((i) => i.slot === slot);
  if (text == null) { if (at >= 0) list.splice(at, 1); } else if (at >= 0) list[at] = { slot, text }; else list.push({ slot, text });
  hooks.changed();
  draw();
}

const socketed = (r) => Array.from({ length: r.sockets || 0 }, (_, i) => {
  const n = (r.socketed || [])[i];
  return n && n !== 'None' ? n : null;
});
/** Linhas `(rune)` que o motor não reconheceu como runa dos dados: mexer nos sockets apagaria essas linhas. */
const unknownRunes = (r, text) => !socketed(r).some(Boolean) && /\(rune\)|\{rune\}/.test(text);
const canSocket = (r) => Boolean(r && !r.error && (r.socket_limit || r.sockets));

function setRunes(actor, slot, runes) {
  const item = itemAt(actor, slot);
  put(actor, slot, withSockets(item.text, runes));
}

// ---------- boneco ----------

function socketRow(actor, slot, r) {
  const runes = socketed(r);
  return h('span', { class: 'g-sockets' }, runes.map((name, i) => h('button', {
    type: 'button', class: `g-socket ${name ? 'is-full' : ''}`, title: name || 'Socket vazio: escolher runa', 'aria-label': `${slot}, socket ${i + 1}: ${name || 'vazio'}`,
    onclick: () => { picked = slot; draw(); pickRune(actor, slot, i); },
  }, name ? picture(artOf('runes', name), name.slice(0, 2)) : null)));
}

function cell(slot, area, label) {
  const item = itemAt(who, slot);
  const r = item ? read(slot, item.text) : null;
  const head = item ? itemEditor.headOf(item.text) : null;
  const toggle = /^(Flask|Charm) \d$/.test(slot) ? `active${slot.replace(' ', '')}` : null;
  const on = toggle && state.build.config[toggle];
  return h('div', { class: `g-cell ${item ? `q-${head.rarity}` : 'is-empty'} ${picked === slot ? 'is-picked' : ''}`, style: area ? `grid-area:${area}` : '' },
    h('button', {
      type: 'button', class: 'g-item', 'aria-pressed': String(picked === slot), title: item ? `${head.name}${head.base ? ` · ${head.base}` : ''}` : `${slot}: vazio`,
      onclick: () => { picked = slot; draw(); },
      ondblclick: () => pickItem(who, slot),
    }, item ? picture(itemArt(item.text, r), head.name) : h('span', { class: 'g-slot' }, label || slot)),
    r && !r.error && r.sockets ? socketRow(who, slot, r) : null,
    toggle && item ? h('label', { class: 'g-on', title: 'Ligado: o efeito entra no cálculo' },
      h('input', { type: 'checkbox', checked: Boolean(on), 'aria-label': `${slot} ligado`, onchange: (e) => { if (e.target.checked) state.build.config[toggle] = true; else delete state.build.config[toggle]; hooks.changed(); } })) : null);
}

function doll() {
  const player = who === 'player';
  const second = player && Boolean(state.build.config.useSecondWeaponSet);
  const suffix = second ? ' Swap' : '';
  const main = [
    cell(`Weapon 1${suffix}`, 'w1', 'Weapon 1'), cell('Helmet', 'he'), cell(`Weapon 2${suffix}`, 'w2', 'Weapon 2'),
    cell('Body Armour', 'bo'), cell('Gloves', 'gl'), cell('Boots', 'ft'),
  ];
  if (!player) return h('div', { class: 'g-doll is-squire' }, main);
  main.push(cell('Amulet', 'am'), cell('Ring 1', 'r1'), cell('Ring 2', 'r2'), cell('Belt', 'be'));
  const has = (s) => state.build.items.some((i) => i.slot === s);
  const allocated = new Set(state.build.passives);
  const jewels = new Set(state.build.items.map((i) => i.slot).filter((s) => /^Jewel \d+$/.test(s)));
  for (const id of sockets || []) if (allocated.has(id)) jewels.add(`Jewel ${id}`);
  const useSet = (two) => {
    if (two) state.build.config.useSecondWeaponSet = true; else delete state.build.config.useSecondWeaponSet;
    if (/^Weapon [12]/.test(picked)) picked = `${picked.slice(0, 8)}${two ? ' Swap' : ''}`;
    hooks.changed(); draw();
  };
  return [
    h('div', { class: 'g-sets' }, h('span', { class: 'hint' }, 'Armas na mão'),
      h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Conjunto de armas' }, [false, true].map((two) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(second === two), onclick: () => useSet(two) }, two ? 'Conjunto 2' : 'Conjunto 1')))),
    h('div', { class: 'g-doll' }, main),
    has('Ring 3') ? h('div', { class: 'g-line' }, cell('Ring 3')) : null,
    h('h3', { class: 'eyebrow' }, 'Flasks e charms'),
    h('div', { class: 'g-line' }, ['Flask 1', 'Flask 2', 'Charm 1', 'Charm 2', 'Charm 3'].map((s) => cell(s))),
    h('h3', { class: 'eyebrow' }, 'Jewels'),
    jewels.size ? h('div', { class: 'g-line' }, [...jewels].map((s) => cell(s, null, 'Jewel'))) : h('p', { class: 'hint' }, 'Nenhum Jewel Socket alocado na árvore.'),
  ];
}

// ---------- item escolhido ----------

function socketEditor(actor, slot, item, r) {
  const runes = socketed(r);
  const limit = r.socket_limit || 0;
  const locked = unknownRunes(r, item.text);
  const grow = (n) => setRunes(actor, slot, n > runes.length ? [...runes, null] : runes.slice(0, -1));
  return h('section', { class: 'g-panel' },
    h('div', { class: 'g-row' }, h('h4', { class: 'eyebrow' }, 'Sockets'),
      h('div', { class: 'g-step' },
        h('button', { type: 'button', class: 'icon', disabled: !runes.length || locked, 'aria-label': 'Tirar um socket', onclick: () => grow(runes.length - 1) }, '−'),
        h('strong', { 'aria-live': 'polite' }, String(runes.length)),
        h('button', { type: 'button', class: 'icon', disabled: runes.length >= MAX_SOCKETS || locked, 'aria-label': 'Aumentar um socket', onclick: () => grow(runes.length + 1) }, '+'))),
    h('p', { class: `hint ${limit && runes.length > limit ? 'warn-text' : ''}` }, limit
      ? (runes.length > limit ? `Acima do limite da base nos dados do PoB (${limit}): bom para testar, talvez não exista no jogo.` : `Limite da base nos dados do PoB: ${limit}.`)
      : 'A base não tem limite de sockets nos dados.'),
    locked ? h('p', { class: 'hint warn-text' }, 'O motor não reconheceu a runa deste item pelo texto. Para não perder as linhas dela, os sockets ficam travados; edite o texto se quiser trocar.') : null,
    h('ul', { class: 'g-runes' }, runes.map((name, i) => {
      const info = name && gear.runes.find((x) => x.n === name);
      const lines = info ? (r.socket_types || []).flatMap((t) => (info.s[t] ? info.s[t].l : [])) : [];
      return h('li', {},
        h('button', { type: 'button', class: 'g-rune', disabled: locked, onclick: () => pickRune(actor, slot, i) },
          h('span', { class: `g-socket ${name ? 'is-full' : ''}` }, name ? picture(artOf('runes', name), name.slice(0, 2)) : null),
          h('span', {}, h('strong', {}, name || 'Vazio'), h('small', {}, name ? lines.join(' · ') || 'sem efeito neste tipo de item' : 'escolher runa'))),
        name ? h('button', { type: 'button', class: 'ghost icon', 'aria-label': `Tirar ${name}`, onclick: () => setRunes(actor, slot, runes.map((x, j) => (j === i ? null : x))) }, '×') : null);
    })));
}

function rollEditor(actor, slot, item) {
  const v = variants(item.text);
  const list = rolls(item.text);
  if (!v && !list.length) return null;
  return h('details', { class: 'g-panel', open: list.length > 0 && list.length <= 8 },
    h('summary', { class: 'eyebrow' }, v ? 'Variante e rolls' : 'Rolls'),
    v ? h('label', { class: 'field' }, h('span', {}, 'Variante'),
      h('select', { onchange: (e) => put(actor, slot, withVariant(item.text, Number(e.target.value))) }, v.names.map((n, i) => h('option', { value: i + 1, selected: i + 1 === v.selected }, n)))) : null,
    list.map((x) => {
      const label = h('span', {}, rollText(x.line, x.roll));
      return h('label', { class: 'g-roll' }, label, h('input', {
        type: 'range', min: 0, max: 1, step: 0.05, value: x.roll,
        oninput: (e) => { label.textContent = rollText(x.line, Number(e.target.value)); },
        onchange: (e) => put(actor, slot, withRoll(item.text, x.index, Number(e.target.value))),
      }));
    }));
}

function card(r, text) {
  if (!r) return h('p', { class: 'hint' }, 'Lendo o item…');
  if (r.error) return h('p', { class: 'error-text' }, `O motor não leu este item: ${r.error}`);
  const props = [];
  const add = (n, v) => props.push(h('li', {}, `${n}: `, h('b', {}, v)));
  if (r.quality) add('Quality', `+${num(r.quality)}%`);
  if (r.weapon) {
    for (const [t, [a, b]] of Object.entries(r.weapon.damage)) add(`${t} Damage`, `${num(Math.round(a))}–${num(Math.round(b))}`);
    add('Critical Hit Chance', `${num(r.weapon.crit_chance)}%`); add('Attacks per Second', num(r.weapon.attack_rate));
  }
  if (r.armour) for (const [k, n] of [['armour', 'Armour'], ['evasion', 'Evasion Rating'], ['energy_shield', 'Energy Shield'], ['ward', 'Ward']]) if (r.armour[k]) add(n, num(Math.round(r.armour[k])));
  if (r.armour && r.armour.block_chance) add('Block Chance', `${num(r.armour.block_chance)}%`);
  if (r.spirit != null) add('Spirit', num(r.spirit));
  const lines = r.lines.filter((l) => l.kind !== 'Rune');
  const group = (kind) => lines.filter((l) => (kind === 'Explicit') === (l.kind === 'Explicit'));
  const li = (l) => h('li', { class: l.state === 'unmodelled' ? 'is-out' : '', title: l.state === 'unmodelled' ? 'O motor leu esta linha e ainda não a calcula' : '' }, l.text);
  const rare = r.rarity.toLowerCase();
  return h('article', { class: `g-card q-${rare}` },
    h('header', {}, h('strong', { class: `r-${rare}` }, r.name || r.base.name), r.name !== r.base.name ? h('span', { class: `r-${rare}` }, r.base.name) : null),
    h('div', { class: 'g-card-art' }, picture(itemArt(text, r), r.base.name)),
    props.length ? h('ul', { class: 'g-props' }, props) : null,
    group('Implicit').length ? h('ul', { class: 'g-mods' }, group('Implicit').map(li)) : null,
    group('Explicit').length ? h('ul', { class: 'g-mods' }, group('Explicit').map(li)) : null,
    r.corrupted ? h('p', { class: 'error-text' }, 'Corrupted') : null,
    lines.some((l) => l.state === 'unmodelled') ? h('p', { class: 'hint' }, 'Linhas riscadas: o motor lê e ainda não calcula.') : null);
}

function sidePanel() {
  const item = itemAt(who, picked);
  const other = who === 'player' ? 'squire' : 'player';
  const shared = itemEditor.COMPANION_SLOTS.includes(picked) && (other === 'player' || squire());
  const level = state.build.level;
  const paste = () => itemEditor.open(listOf(who), picked, level, draw, who === 'squire' ? 'Squire' : null);
  const r = item ? read(picked, item.text) : null;
  return [
    h('div', { class: 'g-row' }, h('h3', {}, picked.replace(' Swap', ' · conjunto 2')),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary', onclick: () => pickItem(who, picked) }, item ? 'Trocar' : 'Escolher item'),
        h('button', { type: 'button', onclick: paste }, item ? 'Editar texto' : 'Colar texto'))),
    item ? card(r, item.text) : h('p', { class: 'hint' }, 'Vazio. Escolha no catálogo, ou copie o item no jogo com Ctrl+C e aperte Ctrl+V aqui.'),
    item && canSocket(r) ? socketEditor(who, picked, item, r) : null,
    item ? rollEditor(who, picked, item) : null,
    item ? h('div', { class: 'actions' },
      shared ? h('button', { type: 'button', onclick: () => { put(other, picked, item.text); } }, other === 'squire' ? 'Copiar para o Squire' : 'Copiar para o jogador') : null,
      h('button', { type: 'button', class: 'ghost', onclick: () => put(who, picked, null) }, 'Remover')) : null,
  ];
}

// ---------- números ----------

function numbers() {
  const now = outputOf(state.result, who) || {};
  const base = outputOf(state.baseline ? state.baseline.result : reference, who) || {};
  const rows = who === 'player' ? PLAYER_ROWS : SQUIRE_ROWS;
  return h('section', { class: 'g-numbers', 'aria-label': 'Números' },
    h('div', { class: 'g-row' }, h('h3', { class: 'eyebrow' }, who === 'player' ? 'Jogador' : 'Squire'),
      h('button', { type: 'button', class: 'ghost', title: 'As diferenças passam a contar a partir de agora', disabled: Boolean(state.baseline), onclick: () => { reference = state.result; draw(); } }, 'Zerar diferenças')),
    h('dl', {}, rows.filter((x) => now[x.field] !== undefined || x.big).map((x) => {
      const v = now[x.field];
      const d = v !== undefined && base[x.field] !== undefined ? deltaText(v, base[x.field], x.format) : null;
      return h('div', { class: x.big ? 'is-big' : '' }, h('dt', {}, x.label),
        h('dd', {}, v === undefined ? h('span', { class: 'muted' }, 'não calculado') : fmt(v, x.format), d ? h('small', { class: v > base[x.field] ? 'up' : 'down' }, d) : null));
    })),
    h('p', { class: 'hint' }, state.baseline ? 'Diferença contra a build fixada em Comparar.' : 'Diferença desde que você abriu esta tela.'));
}

function squirePanel(c) {
  const box = h('div', { class: 'skills' });
  const i = state.build.companions.indexOf(c);
  const field = (key, label, min) => h('label', { class: 'mini' }, h('span', {}, label), h('input', { type: 'number', min, max: 40, value: c[key], onchange: (e) => { const v = Math.round(Number(e.target.value)); if (v >= min && v <= 40) { c[key] = v; hooks.changed(); } } }));
  drawGroups(box, `c${i}`, c.skills, false);
  return h('section', { class: 'g-squire' }, h('div', { class: 'g-row' }, h('h3', { class: 'eyebrow' }, 'Skills do Squire'), h('div', { class: 'actions' }, field('level', 'Nível da gem', 1), field('quality', 'Quality', 0))), box);
}

function draw() {
  if (!isOpen()) return;
  if (error) { fill(root, h('p', { class: 'error-text' }, error)); return; }
  if (!gear || !hooks.engine()) { fill(root, h('p', { class: 'hint' }, 'Carregando o equipamento…')); return; }
  const c = squire();
  const tab = (id, label) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(who === id), onclick: () => { who = id; if (id === 'squire' && !itemEditor.COMPANION_SLOTS.includes(picked)) picked = 'Weapon 1'; draw(); } }, label);
  const addSquire = () => {
    state.build.companions.push({ skill: 'Summon Squire', level: 20, quality: 0, items: [], skills: [] });
    engineHost.need('skills', 'items', 'minions');
    hooks.changed(); draw();
  };
  const place = root.scrollTop;
  fill(root,
    h('section', { class: 'g-stage' },
      h('div', { class: 'g-row' }, h('div', { class: 'seg', role: 'tablist', 'aria-label': 'De quem é o equipamento' }, tab('player', state.build.ascendancy || state.build.class), tab('squire', 'Squire')),
        h('span', { class: 'hint' }, 'Clique para ver, duplo clique para trocar.')),
      who === 'squire' && !c
        ? h('div', { class: 'empty' }, h('p', {}, 'Esta build não tem Squire.'), h('button', { type: 'button', class: 'primary', onclick: addSquire }, 'Adicionar Summon Squire'))
        : [doll(), who === 'squire' ? squirePanel(c) : null]),
    h('aside', { class: 'g-side', 'aria-label': 'Item escolhido' }, who === 'squire' && !c ? null : sidePanel()),
    who === 'squire' && !c ? null : numbers());
  root.scrollTop = place;
}

// ---------- catálogo ----------

let job = 0;
let choose = null; // { all, actor, search, metric }

/** Quanto cada opção muda o número escolhido: troca o item numa cópia da build e recalcula. Em fatias, para não travar. */
async function measure(actor, slot, cells, metric, done) {
  const mine = ++job;
  const engine = hooks.engine();
  const build = JSON.parse(JSON.stringify(engineBuild()));
  const list = actor === 'squire' ? build.companions.find((c) => /squire/i.test(c.skill)).items : build.items;
  const at = list.findIndex((i) => i.slot === slot);
  const entry = { slot, text: at >= 0 ? list[at].text : '' };
  if (at >= 0) list[at] = entry; else list.push(entry);
  const value = (b) => { const o = outputOf(JSON.parse(engine.calculate(JSON.stringify(b), 1)), actor); return o ? o[metric] : undefined; };
  const before = value(at >= 0 ? build : { ...build, ...(actor === 'player' ? { items: list.slice(0, -1) } : {}) });
  let pause = performance.now();
  for (const c of cells) {
    if (mine !== job || engine !== hooks.engine() || !$('pickDialog').open) return;
    try { entry.text = c.text; c.gain = value(build) - (before || 0); } catch { c.gain = NaN; }
    if (performance.now() - pause > 40) { await new Promise((r) => setTimeout(r)); pause = performance.now(); }
  }
  if (mine === job) done();
}

function openPicker(title, note, actor, slot, options, tabs) {
  const metrics = METRICS[actor];
  choose = { text: '', tab: tabs ? tabs[0][0] : null, metric: null };
  const search = h('input', { type: 'search', placeholder: 'Buscar por nome ou efeito', 'aria-label': 'Buscar', autocomplete: 'off' });
  const grid = $('pickGrid');
  let shown = [];
  const paint = () => {
    const best = choose.metric;
    const list = best ? [...shown].sort((a, b) => (b.gain || 0) - (a.gain || 0)) : shown;
    const label = best && metrics.find((m) => m[0] === best)[1];
    fill(grid, list.slice(0, 160).map((o) => h('button', { type: 'button', class: `g-option q-${o.rarity || 'normal'}`, onclick: () => { job += 1; $('pickDialog').close(); o.pick(); } },
      h('span', { class: 'g-option-art' }, picture(o.art, o.name)),
      h('span', { class: 'g-option-text' }, h('strong', { class: `r-${o.rarity || 'normal'}` }, o.name), o.sub ? h('small', {}, o.sub) : null, o.lines.slice(0, 7).map((l) => h('span', {}, l))),
      best && Number.isFinite(o.gain) ? h('span', { class: `g-gain ${o.gain > 0 ? 'up' : o.gain < 0 ? 'down' : ''}` }, `${o.gain > 0 ? '+' : ''}${num(Math.abs(o.gain) >= 10 ? Math.round(o.gain) : o.gain)} ${label}`) : null)),
    list.length ? null : h('p', { class: 'hint' }, 'Nada com essa busca.'));
    $('pickNote').textContent = `${note}${list.length > 160 ? ` Mostrando 160 de ${list.length}; refine a busca.` : ''}`;
  };
  const filter = () => {
    job += 1;
    const q = choose.text.toLowerCase().split(/\s+/).filter(Boolean);
    shown = options.filter((o) => (!choose.tab || o.tab === choose.tab) && q.every((w) => o.find.includes(w)));
    paint();
    if (choose.metric) {
      $('pickNote').textContent = `Calculando ${shown.length} opções…`;
      measure(actor, slot, shown, choose.metric, paint);
    }
  };
  let timer = 0;
  search.addEventListener('input', () => { choose.text = search.value; clearTimeout(timer); timer = setTimeout(filter, 180); });
  const seg = tabs ? h('div', { class: 'seg', role: 'tablist' }, tabs.map(([id, label]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(id === choose.tab), onclick: (e) => { choose.tab = id; for (const b of seg.children) b.setAttribute('aria-selected', String(b === e.currentTarget)); filter(); } }, label))) : null;
  fill($('pickTools'), seg, search,
    h('label', { class: 'mini' }, h('span', {}, 'Ordenar por ganho em'), h('select', { onchange: (e) => { choose.metric = e.target.value || null; filter(); } },
      h('option', { value: '' }, 'sem ordenar'), metrics.map(([v, t]) => h('option', { value: v }, t)))));
  $('pickTitle').textContent = title;
  $('pickDialog').showModal();
  filter();
  search.focus();
}

function pickRune(actor, slot, index) {
  const item = itemAt(actor, slot);
  const r = read(slot, item.text);
  if (unknownRunes(r, item.text)) return;
  const runes = socketed(r);
  const make = (name) => withSockets(item.text, runes.map((x, j) => (j === index ? name : x)));
  const options = gear.runes.map((x) => {
    const slots = (r.socket_types || []).map((t) => x.s[t]).filter(Boolean);
    if (!slots.length) return null;
    const lines = slots.flatMap((s) => s.l);
    const bonded = slots.flatMap((s) => s.b).map((l) => `Bonded: ${l}`);
    return { name: x.n, art: x.a, sub: `${slots[0].k}${slots[0].r ? ` · level ${slots[0].r}` : ''}`, lines: [...lines, ...bonded], text: make(x.n), find: `${x.n} ${lines.join(' ')} ${slots[0].k}`.toLowerCase(), pick: () => put(actor, slot, make(x.n)) };
  }).filter(Boolean);
  openPicker(`Socket ${index + 1} · ${slot}`, `${options.length} augments servem neste item.`, actor, slot, options);
}

function pickItem(actor, slot) {
  const types = typesOf(slot);
  const byBase = new Map(gear.bases.map((b) => [b.n, b]));
  const clean = (l) => l.replace(/\{[^}]*\}/g, '');
  const uniques = gear.uniques.filter((u) => types.includes(byBase.get(u.b).t)).map((u) => {
    const lines = u.x.split('\n').slice(3).filter((l) => l && !/^(Variant|Selected|Implicits|Has Alt|LevelReq|Limited to|Radius|Sockets|Base Type Id|Crafted|Allow)/.test(l)).map(clean);
    return { tab: 'u', rarity: 'unique', name: u.n, sub: u.b, art: u.a || byBase.get(u.b).a, lines, text: u.x, find: `${u.n} ${u.b} ${lines.join(' ')}`.toLowerCase(), pick: () => put(actor, slot, u.x) };
  });
  const bases = gear.bases.filter((b) => types.includes(b.t) && !b.h).map((b) => {
    const text = `Rarity: NORMAL\n${b.n}\n`;
    const req = b.q.map((v, i) => (v ? `${v} ${['Str', 'Dex', 'Int'][i]}` : '')).filter(Boolean).join(', ');
    return { tab: 'b', rarity: 'normal', name: b.n, sub: [b.s || b.t, b.r ? `level ${b.r}` : ''].filter(Boolean).join(' · '), art: b.a, lines: req ? [req] : [], text, find: `${b.n} ${b.t} ${b.s || ''}`.toLowerCase(), pick: () => put(actor, slot, text) };
  }).reverse();
  openPicker(`${slot}${actor === 'squire' ? ' · Squire' : ''}`, 'Uniques entram com os rolls no meio da faixa; ajuste depois. O motor não confere se você cumpre os requisitos.', actor, slot, [...uniques, ...bases], [['u', `Uniques (${uniques.length})`], ['b', `Bases (${bases.length})`]]);
}

// ---------- ligação com a página ----------

/** Depois de cada cálculo. */
export function refresh() {
  if (!reference) reference = state.result;
  const busy = root && root.contains(document.activeElement) && /^(INPUT|SELECT)$/.test(document.activeElement.tagName);
  if (isOpen() && !busy) draw();
  else if (isOpen()) { const old = root.querySelector('.g-numbers'); if (old) old.replaceWith(numbers()); }
}

/** A build foi trocada inteira. */
export function reset() {
  reference = null;
  if (isOpen()) draw();
}

export async function show(el) {
  root = el;
  reference = state.result;
  draw();
  if (gear) return;
  try {
    // Os dados de itens são pedidos já: uma build sem itens não os teria.
    engineHost.need('items', 'skills', 'minions');
    const [index, tree] = await Promise.all([engineHost.fetchIndex('gear'), engineHost.hasIndex('tree') ? engineHost.fetchIndex('tree') : null]);
    const names = (rows) => new Map(rows.map((x) => [x.n, x.a]));
    art = { bases: names(index.bases), uniques: names(index.uniques), runes: names(index.runes) };
    sockets = tree ? tree.nodes.filter((n) => n.k === 'socket').map((n) => n.i) : [];
    gear = index;
    reads.clear();
    hooks.changed(); // recalcula com os dados que acabaram de ser pedidos
  } catch (e) { error = String(e.message || e); }
  draw();
}

export function wire() {
  $('pickClose').addEventListener('click', () => $('pickDialog').close());
  $('pickDialog').addEventListener('click', (e) => { if (e.target === $('pickDialog')) $('pickDialog').close(); });
  $('pickDialog').addEventListener('close', () => { job += 1; });
  // Ctrl+V com a vista aberta: o texto copiado no jogo vai para o slot escolhido.
  document.addEventListener('paste', (e) => {
    if (!isOpen() || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const text = e.clipboardData.getData('text');
    if (!/^(Item Class|Rarity):/m.test(text) || (who === 'squire' && !squire())) return;
    e.preventDefault();
    put(who, picked, `${text.replace(/\r\n/g, '\n').trim()}\n`);
  });
}
