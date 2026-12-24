// Editor de itens: por slot, colar o texto do item (do jogo com Ctrl+C ou do PoB), ver como o motor o leu
// (Engine.inspect_item: base, propriedades calculadas, cada linha modelada ou não) e remover.
import { t } from './i18n.js';
import { h, fill, $, num } from './dom.js';
import { state, hooks, engineBuild } from './state.js';
import * as engineHost from './engine.js';
import { openMarket } from './market.js';

/** Slots que o motor veste, na ordem do PoB. Os de troca são o segundo conjunto de armas. */
export const PLAYER_SLOTS = ['Weapon 1', 'Weapon 2', 'Weapon 1 Swap', 'Weapon 2 Swap', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Belt'];
export const COMPANION_SLOTS = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots'];
const THIRD_NOTE = t('Terceiro conjunto de armas: o motor guarda o item, mas só calcula os conjuntos 1 e 2. Use "Trocar com o conjunto 1" para medi-lo.');
const SLOT_NOTES = { 'Weapon 1 Set 3': THIRD_NOTE, 'Weapon 2 Set 3': THIRD_NOTE };
const KIND_NAMES = { Enchant: 'enchant', Rune: 'runa', Implicit: t('implícito'), Explicit: '' };

/** Nome, base e raridade só pelo texto, para a lista (sem motor). */
export function headOf(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let rarity = '';
  const names = [];
  for (const l of lines) {
    const m = /^Rarity:\s*(\w+)/i.exec(l);
    if (m) { rarity = m[1].toLowerCase(); continue; }
    if (/^Item Class:/i.test(l)) continue;
    if (/^-{4,}$/.test(l) || /^[A-Za-z ]+:\s/.test(l)) { if (names.length) break; continue; }
    names.push(l);
    if (names.length === 2) break;
  }
  return { rarity, name: names[0] || t('Item sem nome'), base: names[1] || '' };
}

let target = null; // { items, slot, level, redraw }
let seq = 0;

function reading(r) {
  const props = [];
  const pair = (name, value) => props.push(h('dt', {}, name), h('dd', {}, value));
  if (r.quality) pair('Quality', `+${num(r.quality)}%`);
  if (r.weapon) {
    for (const [type, [min, max]] of Object.entries(r.weapon.damage)) pair(`${type} Damage`, `${num(min)}–${num(max)}`);
    pair('Critical Hit Chance', `${num(r.weapon.crit_chance)}%`);
    pair('Attacks per Second', num(r.weapon.attack_rate));
    if (r.weapon.reload_time != null) pair('Reload Time', `${num(r.weapon.reload_time)} s`);
  }
  if (r.armour) {
    const a = r.armour;
    if (a.armour) pair('Armour', num(a.armour));
    if (a.evasion) pair('Evasion Rating', num(a.evasion));
    if (a.energy_shield) pair('Energy Shield', num(a.energy_shield));
    if (a.ward) pair('Ward', num(a.ward));
    if (a.block_chance != null) pair('Block Chance', `${num(a.block_chance)}%`);
  }
  if (r.spirit != null) pair('Spirit', num(r.spirit));
  if (r.sockets) pair('Sockets', `${r.sockets}${r.runes && r.runes.length ? ` (${r.runes.join(', ')})` : ''}`);
  const counts = { modelled: 0, unmodelled: 0, bonded: 0 };
  for (const l of r.lines) counts[l.state] += 1;
  const STATE = { modelled: ['ok', 'modelada'], unmodelled: ['no', t('não modelada')], bonded: ['off', t('Bonded: inativa')] };
  return h('div', { class: 'item-read' },
    h('p', { class: `item-name r-${r.rarity.toLowerCase()}` }, r.name || r.base.name),
    h('p', { class: 'hint' }, [r.base.name, r.base.type, r.base.sub_type, r.rarity.toLowerCase(), r.corrupted ? 'Corrupted' : null].filter(Boolean).join(' · ')),
    r.tied_bases.length ? h('p', { class: 'hint warn-text' }, t`Há ${r.tied_bases.length} bases com este nome; o motor usou ${r.base.id.split('/').pop()}.`) : null,
    props.length ? h('dl', { class: 'item-props' }, props) : null,
    props.length ? h('p', { class: 'hint' }, t('Propriedades calculadas pelo motor (base, qualidade e mods locais), não as do cabeçalho do texto.')) : null,
    h('h4', { class: 'eyebrow' }, t`Linhas · ${counts.modelled} modeladas${counts.unmodelled ? t` · ${counts.unmodelled} não` : ''}${counts.bonded ? ` · ${counts.bonded} Bonded` : ''}`),
    r.lines.length
      ? h('ul', { class: 'item-lines' }, r.lines.map((l) => h('li', { class: `l-${STATE[l.state][0]}` },
        h('span', { class: 'l-text' }, l.text, KIND_NAMES[l.kind] ? h('small', {}, ` ${KIND_NAMES[l.kind]}`) : null),
        h('span', { class: 'l-state' }, STATE[l.state][1]),
        l.note ? h('small', { class: 'l-note' }, l.note) : null)))
      : h('p', { class: 'hint' }, t('O item não tem linhas de modificador.')),
    counts.bonded ? h('p', { class: 'hint' }, t('Bônus Bonded só valem com o nó ou item que os libera (CanUseBonded); o motor decide no cálculo.')) : null,
    r.other_unmodelled.length
      ? h('div', {}, h('h4', { class: 'eyebrow' }, t('Também fora do cálculo')), h('ul', { class: 'plain' }, r.other_unmodelled.map((u) => h('li', {}, u))))
      : null,
  );
}

async function inspect() {
  const mine = ++seq;
  const text = $('itemText').value;
  const out = $('itemReading');
  $('itemApply').disabled = true;
  $('itemMarket').disabled = true;
  if (!text.trim()) {
    out.replaceChildren(h('p', { class: 'hint' }, t('Cole o texto do item: no jogo, Ctrl+C com o mouse sobre o item; no PoB, Ctrl+C no item.')));
    return;
  }
  try {
    engineHost.need('items');
    const engine = await engineHost.engineFor(engineBuild());
    if (mine !== seq) return;
    const r = JSON.parse(engine.inspect_item(target.slot, text, target.level));
    out.replaceChildren(reading(r));
    $('itemApply').disabled = false;
    $('itemMarket').disabled = !engineHost.hasIndex('trade');
  } catch (e) {
    if (mine !== seq) return;
    out.replaceChildren(h('p', { class: 'error-text' }, t`O motor não leu este texto como item: ${e.message || e}`));
  }
}

export function open(items, slot, level, redraw, who) {
  target = { items, slot, level, redraw };
  const current = items.find((i) => i.slot === slot);
  $('itemDialogTitle').textContent = `${slot}${who ? ` · ${who}` : ''}`;
  $('itemSlotNote').textContent = SLOT_NOTES[slot] || '';
  $('itemSlotNote').hidden = !SLOT_NOTES[slot];
  $('itemMarket').hidden = !engineHost.hasIndex('trade');
  $('itemText').value = current ? current.text : '';
  $('itemDialog').showModal();
  $('itemText').focus();
  inspect();
}

export function wire() {
  let timer = 0;
  $('itemText').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(inspect, 120); });
  $('itemCancel').addEventListener('click', () => $('itemDialog').close());
  $('itemMarket').addEventListener('click', () => openMarket(target.slot, $('itemText').value));
  $('itemApply').addEventListener('click', () => {
    const text = $('itemText').value.replace(/\r\n/g, '\n').trim();
    const { items, slot, redraw } = target;
    const at = items.findIndex((i) => i.slot === slot);
    const entry = { slot, text: `${text}\n` };
    if (at >= 0) items[at] = entry; else items.push(entry);
    $('itemDialog').close();
    redraw();
    hooks.changed();
  });
}

/** Abre o item de um slot do jogador (usado pelo "Não modelado" para ir à origem de uma linha). */
export function openSlot(slot) {
  const b = state.build;
  open(b.items, slot, b.level, () => hooks.redrawItems(), null);
}

function slotRow(items, slot, { who, level, redraw, label, extra, lead }) {
  const item = items.find((i) => i.slot === slot);
  const head = item ? headOf(item.text) : null;
  const unmodelled = (state.result && state.result.unmodelled) || [];
  const misses = who ? 0 : unmodelled.filter((u) => u.source === `Item:${slot}`).length;
  return h('li', { class: `slot ${item ? '' : 'is-empty'}`, dataset: { slot } },
    h('span', { class: 'slot-name' }, label || slot),
    lead || null,
    h('button', {
      type: 'button', class: 'slot-item',
      title: item ? t('Ver como o motor leu, ou trocar o texto') : t('Colar o texto de um item'),
      onclick: () => open(items, slot, level, redraw, who),
    },
      item
        ? [h('span', { class: `item-name r-${head.rarity}` }, head.name), head.base ? h('small', {}, head.base) : null]
        : h('span', { class: 'muted' }, t('vazio · colar item'))),
    extra || null,
    misses ? h('span', { class: 'chip chip-warn', title: t('Linhas deste item que o motor leu e não calcula') }, t`${misses} fora`) : null,
    item
      ? h('button', {
        type: 'button', class: 'ghost icon', title: t('Remover o item'), 'aria-label': t`Remover o item de ${slot}`,
        onclick: () => { items.splice(items.indexOf(item), 1); redraw(); hooks.changed(); },
      }, '×')
      : null);
}

/** Lista simples de slots (o equipamento de um companion). */
export function drawSlots(el, items, slots, level, who) {
  const redraw = () => drawSlots(el, items, slots, level, who);
  const extra = items.map((i) => i.slot).filter((s) => !slots.includes(s));
  fill(el,
    h('ul', { class: 'slots' }, [...slots, ...extra].map((s) => slotRow(items, s, { who, level, redraw }))),
  );
}

const ARMOUR_SLOTS = ['Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Ring 3', 'Belt'];
const SET_SUFFIX = { 1: '', 2: ' Swap', 3: ' Set 3' };
const isOn = (v) => v === true || (typeof v === 'number' && v !== 0);

/** Sockets de joia da árvore: Map id -> nome, quando o índice da árvore já foi lido (ele só é pedido ao abrir Itens). */
let sockets = null;
let socketsAsked = false;

async function loadSockets(redraw) {
  if (socketsAsked || !engineHost.hasIndex('tree')) return;
  socketsAsked = true;
  try {
    const tree = await engineHost.fetchIndex('tree');
    sockets = new Map(tree.nodes.filter((n) => n.k === 'socket').map((n) => [n.i, n.n || 'Jewel Socket']));
    redraw();
  } catch { socketsAsked = false; }
}

/**
 * Os itens do jogador: os três conjuntos de armas (com a troca), armadura e joalheria, frascos e charms
 * (ligados por config, como a caixa do slot no PoB) e as joias, uma por socket alocado da árvore.
 */
export function drawPlayerItems(el, build, opened) {
  const { items, config } = build;
  const redraw = () => drawPlayerItems(el, build, opened);
  const opts = { level: build.level, redraw, who: null };
  const has = (slot) => items.some((i) => i.slot === slot);
  if (opened) loadSockets(redraw);

  // --- armas ---
  const second = isOn(config.useSecondWeaponSet);
  const useSet = (n) => {
    if (n === 2) config.useSecondWeaponSet = true; else delete config.useSecondWeaponSet;
    redraw(); hooks.changed();
  };
  /** O motor não tem terceiro conjunto: para medi-lo, as armas dele trocam de lugar com as do conjunto 1. */
  const swapThird = () => {
    for (const i of items) {
      const m = /^(Weapon [12])( Set 3)?$/.exec(i.slot);
      if (m) i.slot = m[2] ? m[1] : `${m[1]} Set 3`;
    }
    redraw(); hooks.changed();
  };
  const setRows = (n) => ['Weapon 1', 'Weapon 2'].map((hand) => slotRow(items, `${hand}${SET_SUFFIX[n]}`, { ...opts, label: hand }));
  const third = has('Weapon 1 Set 3') || has('Weapon 2 Set 3');
  const weapons = h('div', { class: 'slot-block' },
    h('div', { class: 'slot-head' },
      h('h4', { class: 'eyebrow' }, t('Armas')),
      h('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('Conjunto de armas em uso') },
        [1, 2].map((n) => h('button', { type: 'button', role: 'radio', 'aria-checked': String((n === 2) === second), title: t`Calcular com o conjunto ${n} na mão`, onclick: () => useSet(n) }, t`Conjunto ${n}`)))),
    [1, 2].map((n) => h('div', { class: `wset ${(n === 2) === second ? 'is-used' : ''}` },
      h('p', { class: 'wset-name' }, t`Conjunto ${n}`, (n === 2) === second ? h('span', { class: 'chip chip-on' }, t('em uso')) : null),
      h('ul', { class: 'slots' }, setRows(n)))),
    h('details', { class: 'wset', open: third },
      h('summary', { class: 'wset-name' }, t('Conjunto 3'), third ? null : h('span', { class: 'muted' }, t(' · vazio'))),
      h('ul', { class: 'slots' }, setRows(3)),
      h('p', { class: 'hint' }, t('O motor calcula os conjuntos 1 e 2. Para medir o terceiro, troque as armas dele com as do conjunto 1.')),
      h('button', { type: 'button', disabled: !third && !has('Weapon 1') && !has('Weapon 2'), onclick: swapThird }, t('Trocar com o conjunto 1'))));

  // --- armadura e joalheria ---
  const armour = ARMOUR_SLOTS.filter((s) => s !== 'Ring 3' || has('Ring 3'));

  // --- frascos e charms ---
  const charmCount = Math.max(3, ...items.map((i) => (/^Charm (\d+)$/.exec(i.slot) || [0, 0])[1]).map(Number));
  const toggles = ['Flask 1', 'Flask 2', ...Array.from({ length: Math.min(6, charmCount) }, (_, i) => `Charm ${i + 1}`)];
  const toggle = (slot) => {
    const key = `active${slot.replace(' ', '')}`;
    return h('label', { class: 'slot-on', title: t`${has(slot) ? '' : t('Slot vazio. ')}Ligado, os efeitos de "durante o efeito" e as condições Using Flask / Using Charm valem (config ${key}; no PoB é a caixa do slot)` },
      h('input', { type: 'checkbox', checked: isOn(config[key]), disabled: !has(slot), onchange: (e) => { if (e.target.checked) config[key] = true; else delete config[key]; hooks.changed(); } }),
      h('span', {}, 'ligado'));
  };

  // --- joias ---
  const allocated = new Set(build.passives);
  const jewelIds = new Set(items.map((i) => /^Jewel (\d+)$/.exec(i.slot)).filter(Boolean).map((m) => Number(m[1])));
  if (sockets) for (const id of sockets.keys()) if (allocated.has(id)) jewelIds.add(id);
  const jewelRows = [...jewelIds].sort((a, b) => a - b).map((id) => slotRow(items, `Jewel ${id}`, {
    ...opts,
    label: `Socket ${id}`,
    extra: allocated.has(id) ? null : h('span', { class: 'chip chip-warn', title: t('A joia só conta com o socket alocado na árvore') }, t('socket não alocado')),
  }));

  const known = new Set([...[1, 2, 3].flatMap((n) => ['Weapon 1', 'Weapon 2'].map((x) => `${x}${SET_SUFFIX[n]}`)), ...ARMOUR_SLOTS, ...toggles]);
  const others = items.map((i) => i.slot).filter((s) => !known.has(s) && !/^Jewel \d+$/.test(s));

  fill(el,
    weapons,
    h('div', { class: 'slot-block' }, h('h4', { class: 'eyebrow' }, t('Armadura e joalheria')),
      h('ul', { class: 'slots' }, armour.map((s) => slotRow(items, s, opts)))),
    h('div', { class: 'slot-block' }, h('h4', { class: 'eyebrow' }, t('Frascos e charms')),
      h('p', { class: 'hint' }, t('Só contam os ligados. Charms ligados valem até o limite do cinto (Charm Slots).')),
      h('ul', { class: 'slots' }, toggles.map((s) => slotRow(items, s, { ...opts, lead: toggle(s) })))),
    h('div', { class: 'slot-block' }, h('h4', { class: 'eyebrow' }, t('Joias')),
      jewelRows.length
        ? h('ul', { class: 'slots' }, jewelRows)
        : h('p', { class: 'hint' }, sockets || !engineHost.hasIndex('tree') ? t('Nenhum Jewel Socket alocado. Aloque um socket na árvore para pôr uma joia.') : t('Lendo os sockets da árvore…')),
      jewelRows.length ? h('p', { class: 'hint' }, t('Uma joia por Jewel Socket alocado. As Time-Lost entram com o raio; as Timeless o motor ainda não calcula.')) : null),
    others.length
      ? h('div', { class: 'slot-block' }, h('h4', { class: 'eyebrow' }, t('Outros slots da build')),
        h('p', { class: 'hint' }, t('Vieram com a build em slots que esta tela não conhece; ficam guardados.')),
        h('ul', { class: 'slots' }, others.map((s) => slotRow(items, s, opts))))
      : null,
  );
}
