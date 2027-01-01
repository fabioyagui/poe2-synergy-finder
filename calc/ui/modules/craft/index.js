// Aba Craft: módulo opcional. O que ainda pode rolar num item e quanto cada mod vale para esta build. Só mede em cópias:
// nada aqui muda a build. Para tirar da página, apague esta pasta e o nome dela em `MODULES`, em js/main.js.
import { h, fill, num, signed, pct } from '../../js/dom.js';
import { lang } from '../../js/i18n.js';
import { state, hooks, engineBuild } from '../../js/state.js';
import * as engineHost from '../../js/engine.js';
import { headOf } from '../../js/items.js';
import * as craft from './craft.js';

const HERE = new URL('.', import.meta.url);
document.head.append(h('link', { rel: 'stylesheet', href: new URL('craft.css', HERE).href }));
const dict = lang === 'pt' ? {} : await fetch(new URL(`${lang}.json`, HERE)).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
const t = (key, ...values) => (dict[key] ?? key).replace(/\{(\d+)\}/g, (_, i) => values[i] ?? '');

const STORE = 'calc-ui:craft';
const prefs = { sort: null, roll: 'mid' };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(STORE)) || {}); } catch { /* sem armazenamento */ }
const keep = () => { try { localStorage.setItem(STORE, JSON.stringify(prefs)); } catch { /* idem */ } };

const METRICS = [['dps', () => t('DPS da skill principal')], ['squire', () => t('DPS do Squire')], ['ehp', () => 'Total EHP']];
const METRIC_SHORT = { dps: 'DPS', squire: 'Squire', ehp: 'EHP' };
const KIND_NAME = { Prefix: 'Prefix', Suffix: 'Suffix' };

let host = null;
let data = null;
let failed = '';
let ui = null; // partes fixas da tela
let chosen = null; // { from: 'worn' | 'paste', actor, slot }
let pasted = '';
let item = null; // o item lido, com os afixos
let filter = { kind: '', text: '' };
let drawnFor = null; // motor e build do último desenho
let job = 0; // muda a cada troca: quem mede com número antigo para
let results = new Map(); // chave da família + tier -> ganho

const who = (actor) => (actor === 'squire' ? 'Squire' : state.build.ascendancy || state.build.class);
const wornItems = () => [
  ...state.build.items.map((i) => ({ actor: 'player', slot: i.slot, text: i.text })),
  ...(craft.squireOf(state.build)?.items || []).map((i) => ({ actor: 'squire', slot: i.slot, text: i.text })),
].filter((i) => i.text?.trim());

const buildKey = () => JSON.stringify(engineBuild());

async function load() {
  if (data) return;
  try {
    const r = await fetch(new URL('data/craft.json', HERE));
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    data = await r.json();
    failed = '';
  } catch (e) { failed = String(e.message || e); }
}

/** Uma pausa que devolve a vez à página; true quando a medida ainda vale. */
const breathe = async (mine) => { await new Promise((r) => setTimeout(r)); return mine === job; };

// ---------- escolher e ler o item ----------

function choose(next) {
  chosen = next;
  item = null;
  read();
}

/** Lê o item escolhido e redesenha tudo. `keepMarks`: mantém o que o jogador marcou (o item é o mesmo). */
function read(keepMarks = false) {
  job += 1;
  results = new Map();
  const old = item;
  item = null;
  drawPicker();
  const text = chosen?.from === 'paste' ? pasted : wornItems().find((i) => i.actor === chosen?.actor && i.slot === chosen?.slot)?.text;
  if (!text?.trim()) { drawItem(); drawList(); return; }
  const engine = hooks.engine();
  if (!engine) { drawItem(); drawList(); return; }
  let r;
  try { r = JSON.parse(engine.inspect_item(chosen.slot || 'Weapon 1', text, state.build.level)); } catch (e) {
    item = { error: String(e.message || e) };
    drawItem(); drawList();
    return;
  }
  const type = r.base.type;
  const places = chosen.from === 'paste' ? craft.slotsFor(type, state.build) : [{ actor: chosen.actor, slot: chosen.slot }];
  const at = Math.max(0, places.findIndex((p) => p.actor === chosen.actor && p.slot === chosen.slot));
  const tags = new Set(data.bases[r.base.id] || []);
  const rarity = r.rarity.toLowerCase();
  item = {
    text, read: r, type, tags, rarity, places,
    place: places[at] && { ...places[at], pasted: chosen.from === 'paste' },
    sealed: craft.sealed(text) || (r.corrupted ? 'Corrupted' : null), forced: false,
    itemLevel: r.item_level || null, level: r.item_level || 82, as: rarity === 'normal' ? 'magic' : rarity,
    removed: new Set(), sides: new Map(),
  };
  const same = keepMarks && old?.text === text && !old.error;
  if (same) Object.assign(item, { forced: old.forced, level: old.level, as: old.as });
  findAffixes();
  if (same) item.affixes.forEach((a, i) => { if (old.removed.has(old.affixes[i])) item.removed.add(a); if (old.sides.has(old.affixes[i])) { item.sides.set(a, old.sides.get(old.affixes[i])); } });
  drawItem();
  drawList();
}

const limit = () => craft.limits(item.as, item.type, item.read.lines.map((l) => l.text));

function findAffixes() {
  item.essences = craft.essences(data, item.type, item.tags);
  const all = craft.SOURCES.flatMap((s) => craft.pool(data, item.tags, item.type, s));
  const have = new Set(all.map((m) => m.i));
  const extra = item.essences.map((e) => e.family.tiers[0].mod).filter((m) => !have.has(m.i));
  item.affixes = /^(magic|rare)$/.test(item.rarity)
    ? craft.identify(craft.explicitLines(item.text, item.read.lines), [...all, ...extra], craft.limits(item.rarity, item.type, item.read.lines.map((l) => l.text)))
    : [];
}

const sideOf = (a) => item.sides.get(a) || a.kind;
const staying = () => item.affixes.filter((a) => !item.removed.has(a));
/** Vagas e grupos ocupados pelo que fica. */
function room() {
  const used = { Prefix: 0, Suffix: 0 };
  const groups = new Set();
  for (const a of staying()) { const k = sideOf(a); if (k) used[k] += 1; if (a.mod) groups.add(a.mod.g); }
  return { itemLevel: item.level, limit: limit(), used, groups };
}

// ---------- medida ----------

/** Os números de hoje, com o item como está, e os do item já sem o que sai. Uma vez por item e por conjunto de marcas. */
async function context(mine) {
  const engine = hooks.engine();
  const build = engineBuild();
  const text = craft.without(item.text, item.affixes, item.removed);
  const { place, type } = item;
  const base = craft.numbers(engine, craft.dressed(build, place, item.text, type));
  if (!(await breathe(mine)) || engine !== hooks.engine()) return null;
  const bare = craft.numbers(engine, craft.dressed(build, place, text, type), 'trial');
  if (!(await breathe(mine)) || engine !== hooks.engine()) return null;
  return { engine, build, place, type, text, base, bare, start: bare.unread };
}

/** Mede as linhas pedidas em fatias. `rows`: [{ id, mod }]; `each`: chamada a cada fatia, com quantas já foram. */
async function measure(ctx, rows, each) {
  const mine = job;
  let pause = performance.now();
  let done = 0;
  for (const r of rows) {
    if (ctx.engine !== hooks.engine()) return false;
    if (!results.has(r.id)) {
      try { results.set(r.id, craft.gain(ctx.engine, ctx, craft.roll(r.mod, prefs.roll))); } catch (e) { results.set(r.id, { state: 'error', note: String(e.message || e) }); }
    }
    done += 1;
    if (performance.now() - pause > 30) {
      each(done);
      if (!(await breathe(mine))) return false;
      pause = performance.now();
    }
  }
  each(done);
  return mine === job;
}

// ---------- desenho: escolha ----------

function drawPicker() {
  const list = wornItems();
  const value = chosen?.from === 'worn' ? `${chosen.actor}|${chosen.slot}` : '';
  const group = (actor) => {
    const own = list.filter((i) => i.actor === actor);
    return own.length ? h('optgroup', { label: who(actor) }, own.map((i) => {
      const head = headOf(i.text);
      return h('option', { value: `${actor}|${i.slot}`, selected: value === `${actor}|${i.slot}` }, `${i.slot} · ${head.name}${head.rarity === 'unique' ? t(' (Unique)') : ''}`);
    })) : null;
  };
  fill(ui.select, h('option', { value: '', selected: !value }, list.length ? t('Escolha um item da build') : t('A build não tem itens')), group('player'), group('squire'));
  ui.select.disabled = !list.length;
  ui.paste.hidden = chosen?.from !== 'paste';
  ui.pasteButton.setAttribute('aria-expanded', String(chosen?.from === 'paste'));
}

// ---------- desenho: o item ----------

function field(label, control, note) {
  return h('label', { class: 'cr-field' }, h('span', {}, label), control, note ? h('small', {}, note) : null);
}

/** Por que os números podem não reagir a este slot. */
function idle(place) {
  if (place.actor === 'squire') return null;
  const on = (k) => state.build.config[k] === true || Number(state.build.config[k]) > 0;
  const { slot } = place;
  const second = on('useSecondWeaponSet');
  if (/Set 3$/.test(slot) || (/^Weapon/.test(slot) && / Swap$/.test(slot) !== second)) return t('Este conjunto de armas não está em uso na build: os ganhos saem zerados. Troque o conjunto em Equipamento para medir.');
  if (/^(Flask|Charm)/.test(slot) && !on(`active${slot.replace(' ', '')}`)) return t('Este {0} está desligado na build: ligue em Itens para medir o efeito.', slot.split(' ')[0]);
  const socket = /^Jewel (\d+)$/.exec(slot);
  if (socket && !state.build.passives.includes(Number(socket[1]))) return t('O socket desta joia não está alocado na árvore: os ganhos saem zerados.');
  return null;
}

function affixRow(a, i) {
  const kind = sideOf(a);
  const gone = item.removed.has(a);
  const tier = a.mod && craft.families(craft.pool(data, item.tags, item.type)).flatMap((f) => f.tiers).find((x) => x.mod.i === a.mod.i);
  const name = a.lines.map((l) => l.text);
  return h('li', { class: gone ? 'cr-gone' : '' },
    h('div', { class: 'cr-affix' },
      kind ? h('span', { class: `cr-kind cr-${kind.toLowerCase()}` }, KIND_NAME[kind])
        : h('select', { class: 'cr-side', 'aria-label': t('Lado de {0}', name.join(', ')), onchange: (e) => { item.sides.set(a, e.target.value); drawItem(); drawList(); } },
          h('option', { value: '' }, t('Lado?')), craft.KINDS.map((k) => h('option', { value: k }, KIND_NAME[k]))),
      h('span', { class: 'cr-lines' }, name.map((l) => h('span', {}, l)),
        h('small', {}, [
          tier ? `T${tier.tier}` : null,
          a.fractured ? t('Fractured: não sai') : null,
          a.desecrated ? 'Desecrated' : null,
          !a.mod ? t('mod não reconhecido') : !a.exact ? t('valor fora das faixas: tier aproximado') : null,
        ].filter(Boolean).join(' · '))),
      a.fractured ? null : h('label', { class: 'cr-out' }, h('input', { type: 'checkbox', checked: gone, 'aria-label': t('Tirar {0}', name.join(', ')), dataset: { affix: String(i) }, onchange: (e) => {
        if (e.target.checked) item.removed.add(a); else item.removed.delete(a);
        drawItem(); drawList();
        ui.item.querySelector(`[data-affix="${i}"]`)?.focus();
      } }), h('span', {}, t('sai')))),
    h('p', { class: 'cr-worth', dataset: { worth: String(i) } }));
}

const EMPTY_HELP = () => t('Escolha acima um item que você ou o Squire usa, ou cole um do jogo ou do market. A lista mostra os mods que ainda podem rolar nele e quanto cada um muda nesta build.');

function drawItem() {
  if (!item) { fill(ui.item, chosen ? h('p', { class: 'hint' }, t('Cole o texto do item: no jogo, Ctrl+C com o mouse sobre o item (Ctrl+Alt+C diz também o que é prefix e suffix); no market, o botão de copiar.')) : null); return; }
  if (item.error) { fill(ui.item, h('p', { class: 'error-text' }, t('O motor não leu este texto como item: {0}', item.error))); return; }
  const r = item.read;
  const small = item.type === 'Flask' || item.type === 'Charm';
  const { limit: max, used } = room();
  const unknown = staying().filter((a) => !sideOf(a)).length;
  const deduced = item.affixes.length > 0 && !item.affixes.some((a) => a.lines[0].header);
  const rollable = /^(normal|magic|rare)$/.test(item.rarity);
  fill(ui.item,
    h('div', { class: 'cr-head' }, h('h2', { class: `r-${item.rarity}` }, r.name || r.base.name), h('p', {}, [r.base.name, r.base.type, item.rarity].filter(Boolean).join(' · '))),
    item.place ? null : h('p', { class: 'warn-text' }, t('Esta build não tem slot para {0}.', item.type)),
    item.places.length > 1 ? field(t('Medir em'), h('select', { onchange: (e) => { const p = item.places[Number(e.target.value)]; Object.assign(chosen, { actor: p.actor, slot: p.slot }); read(true); } },
      item.places.map((p, i) => h('option', { value: String(i), selected: p.slot === item.place.slot && p.actor === item.place.actor }, `${who(p.actor)} · ${p.slot}`)))) : null,
    item.place && idle(item.place) ? h('p', { class: 'warn-text' }, idle(item.place)) : null,
    !rollable ? null : [
      h('div', { class: 'cr-two' },
        field('Item level', h('input', { type: 'number', min: 1, max: 100, value: String(item.level), onchange: (e) => { item.level = Math.min(100, Math.max(1, Math.round(Number(e.target.value)) || 82)); e.target.value = item.level; drawList(); } }),
          item.itemLevel ? null : t('O texto não diz: usei 82.')),
        field(t('Contar vagas como'), h('select', { onchange: (e) => { item.as = e.target.value; drawItem(); drawList(); } },
          (small ? ['magic'] : item.rarity === 'rare' ? ['rare'] : ['magic', 'rare']).map((x) => h('option', { value: x, selected: x === item.as }, x === 'magic' ? 'Magic' : 'Rare'))),
        item.rarity === 'normal' ? t('Item Normal não tem afixo: conta como depois de subir a raridade.') : null)),
      h('p', { class: 'cr-slots' }, craft.KINDS.map((k) => h('span', { class: used[k] >= max[k] ? 'cr-full' : '' }, h('b', {}, `${used[k]}/${max[k]}`), ` ${KIND_NAME[k]}`))),
      unknown ? h('p', { class: 'warn-text' }, t('{0} linha(s) sem lado conhecido: escolha Prefix ou Suffix para a conta de vagas fechar.', unknown)) : null,
      item.affixes.length ? [
        h('h3', {}, t('Mods que já estão nele')),
        h('ul', { class: 'cr-affixes' }, item.affixes.map(affixRow)),
        h('p', { class: 'hint' }, t('Marque "sai" para liberar a vaga: os ganhos da lista passam a ser o saldo da troca.')),
        deduced ? h('p', { class: 'hint' }, t('Prefix, suffix e tier foram deduzidos pelos valores. Com Ctrl+Alt+C o jogo diz os lados.')) : null,
      ] : null,
    ]);
}

// ---------- desenho: a lista ----------

const modLines = (lines) => h('span', { class: 'cr-lines' }, lines.map((l) => h('span', {}, l)));

function gains(id, base) {
  const r = results.get(id);
  if (!r) return h('span', { class: 'cr-wait' }, '…');
  if (r.state === 'unread') return h('span', { class: 'cr-none', title: t('O motor não lê esta linha. Isso não quer dizer que ela vale zero.') }, t('não calculado'));
  if (r.state === 'error') return h('span', { class: 'cr-none', title: r.note }, t('não calculado'));
  if (r.state === 'unused') return h('span', { class: 'cr-none', title: t('O motor lê a linha, mas nenhuma conta desta build a usa. Pode valer algo que ele não mede.') }, t('lido, sem uso na conta'));
  return METRICS.filter(([k]) => base[k] != null).map(([k]) => {
    const v = Math.abs(r[k]) < 0.005 ? 0 : r[k];
    return h('span', { class: `cr-gain ${v > 0 ? 'cr-up' : v < 0 ? 'cr-down' : ''}` },
      h('small', {}, METRIC_SHORT[k]), h('b', {}, v ? signed(Math.abs(v) >= 10 ? Math.round(v) : v) : '0'), h('small', {}, v ? pct(base[k] + v, base[k]) : ''));
  }).concat(r.state === 'partial' ? h('span', { class: 'cr-none' }, t('parte das linhas não é calculada')) : []);
}

const rowId = (family, tier) => `${family.key}|${tier.mod.i}`;
const value = (id) => { const r = results.get(id); return !r ? -Infinity : ['ok', 'partial'].includes(r.state) ? r[prefs.sort] ?? 0 : r.state === 'unused' ? -1e300 : -Infinity; };
/** Empate no número escolhido: decide a soma dos outros, em % do que a build tem hoje. */
const rest = (id, base) => { const r = results.get(id); return METRICS.reduce((sum, [k]) => sum + (base[k] && r?.[k] ? r[k] / Math.abs(base[k]) : 0), 0); };
const byGain = (base) => (a, b) => { const [x, y] = [a, b].map((r) => rowId(r.family, craft.bestTier(r.family, item.level))); return value(y) - value(x) || rest(y, base) - rest(x, base); };
const matches = (family, title = '') => (!filter.kind || family.kind === filter.kind || !family.kind)
  && filter.text.toLowerCase().split(/\s+/).every((w) => `${title} ${family.tiers.map((x) => x.mod.t.join(' ')).join(' ')}`.toLowerCase().includes(w));

/** Uma linha da lista, com os outros tiers dentro (medidos só ao abrir). */
function modRow(ctx, { family, title, note }, open) {
  const best = craft.bestTier(family, item.level);
  const id = rowId(family, best);
  const many = family.tiers.length > 1;
  const tiers = h('ul', { class: 'cr-tiers' });
  const drawTiers = () => fill(tiers, family.tiers.map((x) => h('li', { class: x.mod.l > item.level ? 'cr-locked' : '' },
    h('span', { class: 'cr-tier' }, `T${x.tier}`), modLines(x.mod.t),
    h('span', { class: 'cr-gains' }, x.mod.l > item.level ? t('pede item level {0}', x.mod.l) : gains(rowId(family, x), ctx.base)))));
  const head = [
    h('span', { class: `cr-kind cr-${(family.kind || 'none').toLowerCase()}` }, family.kind ? KIND_NAME[family.kind] : t('lado não confirmado')),
    h('span', { class: 'cr-mod' }, title ? h('strong', {}, title) : null, modLines(craft.roll(best.mod, prefs.roll)),
      h('small', {}, [best.tier ? t('T{0} de {1}', best.tier, family.tiers.length) : null, best.mod.l ? `item level ${best.mod.l}` : null, best.mod.t.some((l) => l.includes('(')) ? t('faixa {0}', best.mod.t.join(' / ')) : null, note].filter(Boolean).join(' · '))),
    h('span', { class: 'cr-gains' }, gains(id, ctx.base)),
  ];
  if (!many) return h('li', { class: 'cr-row' }, head);
  const el = h('details', { open: open.has(family.key), ontoggle: async () => {
    if (!el.open) { open.delete(family.key); return; }
    open.add(family.key);
    drawTiers();
    await measure(ctx, family.tiers.filter((x) => x.mod.l <= item.level).map((x) => ({ id: rowId(family, x), mod: x.mod })), drawTiers);
  } }, h('summary', { class: 'cr-row' }, head), tiers);
  return h('li', {}, el);
}

/** Uma lista de mods: mede em fatias, mostra o andamento e ordena no fim. Devolve { el, start, draw }. */
function modList(ctx, rows, none) {
  const list = h('ul', { class: 'cr-list' });
  const progress = h('progress', { max: Math.max(1, rows.length), value: 0, 'aria-label': t('Medindo os mods') });
  const status = h('p', { class: 'cr-status', role: 'status' });
  const open = new Set();
  let done = false;
  const draw = () => {
    const shown = rows.filter((r) => matches(r.family, r.title));
    if (done) shown.sort(byGain(ctx.base));
    fill(list, shown.map((r) => modRow(ctx, r, open)));
    if (rows.length && !shown.length) fill(list, h('li', { class: 'cr-empty' }, t('Nenhum mod com esse filtro.')));
    if (!rows.length) fill(list, h('li', { class: 'cr-empty' }, none));
  };
  const start = async () => {
    draw();
    if (done || !rows.length) { progress.hidden = true; return; }
    const all = rows.map((r) => { const b = craft.bestTier(r.family, item.level); return { id: rowId(r.family, b), mod: b.mod }; });
    done = await measure(ctx, all, (n) => { progress.value = n; status.textContent = t('Medindo {0} de {1} mods…', n, rows.length); });
    if (!done) return;
    progress.hidden = true;
    status.textContent = t('{0} mods medidos, do maior ganho em {1} para o menor.', rows.length, METRICS.find(([k]) => k === prefs.sort)[1]());
    draw();
  };
  return { el: h('div', {}, h('div', { class: 'cr-progress' }, status, progress), list), start, draw, count: rows.length };
}

const WHY = { group: () => t('já há um mod do mesmo grupo'), full: () => t('sem vaga'), level: () => t('item level baixo') };
let lists = [];

function split(families, as) {
  const rules = room();
  if (as) rules.limit = craft.limits(as, item.type);
  const fit = [];
  const out = [];
  for (const f of families) { const why = craft.blocked(f.family, rules); if (why) out.push({ ...f, why }); else fit.push(f); }
  return { fit, out };
}

function section(ctx, title, note, families, none, as) {
  const { fit, out } = split(families, as);
  if (!families.length) return null;
  const list = modList(ctx, fit, none);
  lists.push(list);
  return h('details', { class: 'cr-section', ontoggle: (e) => { if (e.target === e.currentTarget && e.target.open) list.start(); } },
    h('summary', {}, h('strong', {}, title), h('span', { class: 'cr-count' }, out.length ? t('{0} entram, {1} não', fit.length, out.length) : t('{0} entram', fit.length))),
    h('p', { class: 'hint' }, h('span', { class: 'cr-unsure' }, t('não confirmado no jogo')), ' ', note), list.el);
}

function drawControls(base) {
  const usable = METRICS.filter(([k]) => base[k] != null);
  if (!usable.some(([k]) => k === prefs.sort)) prefs.sort = (item.place.actor === 'squire' && base.squire != null ? 'squire' : usable[0]?.[0]) || 'ehp';
  const seg = (label, options, now, pick) => h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label, onkeydown: (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = [...e.currentTarget.children];
    const next = all[(all.indexOf(e.target) + step + all.length) % all.length];
    next.focus(); next.click();
  } }, options.map(([v, text]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === now), tabIndex: v === now ? 0 : -1, onclick: (e) => {
    for (const b of e.currentTarget.parentNode.children) { b.setAttribute('aria-checked', String(b === e.currentTarget)); b.tabIndex = b === e.currentTarget ? 0 : -1; }
    pick(v);
  } }, text)));
  return h('div', { class: 'cr-tools' },
    field(t('Ordenar por'), h('select', { onchange: (e) => { prefs.sort = e.target.value; keep(); for (const l of lists) l.draw(); } }, usable.map(([k, name]) => h('option', { value: k, selected: k === prefs.sort }, name())))),
    h('div', { class: 'cr-field' }, h('span', {}, t('Valor usado na conta')), seg(t('Valor usado na conta'), [['mid', t('Meio da faixa')], ['max', t('Máximo da faixa')]], prefs.roll, (v) => { prefs.roll = v; keep(); drawList('roll'); })),
    h('div', { class: 'cr-field' }, h('span', {}, t('Mostrar')), seg(t('Mostrar'), [['', t('Todos')], ['Prefix', 'Prefix'], ['Suffix', 'Suffix']], filter.kind, (v) => { filter.kind = v; for (const l of lists) l.draw(); })),
    field(t('Buscar'), h('input', { type: 'search', value: filter.text, placeholder: t('ex.: life, resistance'), oninput: (e) => { filter.text = e.target.value; for (const l of lists) l.draw(); } })));
}

const empty = (title, text) => h('div', { class: 'cr-blank' }, h('h2', {}, title), h('p', {}, text));

async function drawList(reason) {
  const mine = ++job;
  results = new Map();
  lists = [];
  const out = ui.list;
  if (reason !== 'roll') fill(ui.tools);
  if (failed) { fill(out, empty(t('Faltam os dados de craft'), t('Rode calc/ui/modules/craft/build_craft.py e recarregue a página. ({0})', failed))); return; }
  if (!item) { fill(out, empty(t('Nenhum item escolhido'), EMPTY_HELP())); return; }
  if (item.error || !item.place) { fill(out); return; }
  if (!/^(normal|magic|rare)$/.test(item.rarity)) { fill(out, empty(t('Este item não recebe mods'), t('Um Unique tem mods fixos: não há prefix nem suffix para rolar. Escolha um item Normal, Magic ou Rare.'))); return; }
  if (item.sealed && !item.forced) {
    fill(out, empty(t('{0}: o craft comum não muda mais este item', item.sealed), t('Você ainda pode ver o que valeria a pena procurar numa base igual, sem essa marca.')),
      h('button', { type: 'button', class: 'cr-anyway', onclick: () => { item.forced = true; drawList(); } }, t('Ver como se fosse uma base igual')));
    return;
  }
  let ctx;
  try { ctx = await context(mine); } catch (e) { fill(out, empty(t('O motor não calculou esta build'), String(e.message || e))); return; }
  if (!ctx) return;
  const own = craft.families(craft.pool(data, item.tags, item.type)).map((family) => ({ family }));
  const { fit, out: blocked } = split(own);
  const full = craft.KINDS.filter((k) => room().used[k] >= room().limit[k]);
  const main = modList(ctx, fit, full.length === 2 ? t('Não há vaga de prefix nem de suffix. Marque como "sai" um mod do item para ver o que entra no lugar.') : t('Nenhum mod entra com este item level e estas vagas.'));
  lists.push(main);
  const change = item.removed.size ? METRICS.filter(([k]) => ctx.base[k] != null).map(([k]) => `${METRIC_SHORT[k]} ${signed(Math.round((ctx.bare[k] ?? 0) - ctx.base[k]))}`).join(' · ') : null;
  const from = (source) => craft.families(craft.pool(data, item.tags, item.type, source)).map((family) => ({ family }));
  const essences = item.essences.filter((e) => e.needs === item.as).map((e) => ({ family: e.family, title: e.name }));
  const others = [
    section(ctx, 'Essences', item.as === 'magic'
      ? t('Lesser, normal e Greater: pedem item Magic e o deixam Rare. O item level não foi conferido.')
      : t('Perfect e especiais: pedem item Rare e tiram um mod ao acaso. Marque como "sai" o mod que você quer simular.'), essences, t('Nenhum entra com estas vagas.'), 'rare'), // a essence de item Magic já entra nele como Rare
    section(ctx, 'Desecrated', t('Mods próprios de desecration. A quantidade por item e o item level pedido não foram conferidos.'), from('desecrated'), t('Nenhum entra com estas vagas.')),
    section(ctx, 'Genesis Tree', t('Só aparecem nos dados com a tag da Genesis Tree: não saem do craft comum.'), from('genesis'), t('Nenhum entra com estas vagas.')),
    section(ctx, 'Bloodmarked', t('Mods da liga, de fonte própria.'), from('bloodmarked'), t('Nenhum entra com estas vagas.')),
  ].filter(Boolean);
  const names = { group: [], full: [], level: [] };
  for (const b of blocked) names[b.why].push(b.family);
  if (reason !== 'roll') fill(ui.tools, drawControls(ctx.base));
  fill(out,
    item.forced ? h('p', { class: 'warn-text' }, t('Este item está {0}: a lista vale para uma base igual sem essa marca.', item.sealed)) : null,
    ctx.base.dps == null ? h('p', { class: 'warn-text' }, t('A build não tem dano de skill principal calculado: a coluna DPS fica fora. Escolha a skill principal em Cálculo.')) : null,
    change ? h('p', { class: 'cr-net' }, t('Só de tirar os marcados: {0}. Os ganhos abaixo já descontam isso.', change)) : null,
    main.el,
    blocked.length ? h('details', { class: 'cr-section' }, h('summary', {}, h('strong', {}, t('Não entram agora')), h('span', { class: 'cr-count' }, String(blocked.length))),
      ['full', 'group', 'level'].filter((k) => names[k].length).map((k) => [h('h3', {}, WHY[k]()), h('ul', { class: 'cr-off' }, names[k].map((f) => h('li', {}, h('span', { class: `cr-kind cr-${f.kind.toLowerCase()}` }, KIND_NAME[f.kind]), modLines((craft.bestTier(f, item.level) || f.tiers.at(-1)).mod.t))))])) : null,
    others.length ? h('h2', { class: 'cr-others' }, t('De outras fontes')) : null, others);
  await main.start();
  if (mine === job) worth(ctx, mine);
}

/** Quanto cada mod que já está no item vale hoje: os números sem ele. */
async function worth(ctx, mine) {
  for (const [i, a] of item.affixes.entries()) {
    if (!(await breathe(mine)) || ctx.engine !== hooks.engine()) return;
    const el = ui.item.querySelector(`[data-worth="${i}"]`);
    if (!el) return;
    const missing = JSON.parse(ctx.engine.inspect_item(ctx.place.slot, item.text, state.build.level)).lines.filter((l) => l.state === 'unmodelled').map((l) => l.text);
    if (a.lines.every((l) => missing.includes(l.text))) { el.textContent = t('Vale hoje: não calculado'); continue; }
    const now = craft.numbers(ctx.engine, craft.dressed(ctx.build, ctx.place, craft.without(item.text, item.affixes, new Set([a])), item.type));
    const parts = METRICS.filter(([k]) => ctx.base[k] != null).map(([k]) => [k, ctx.base[k] - (now[k] ?? 0)]).filter(([, v]) => Math.abs(v) >= 0.5).map(([k, v]) => `${METRIC_SHORT[k]} ${signed(Math.round(v))}`);
    el.textContent = parts.length ? t('Vale hoje: {0}', parts.join(' · ')) : t('Vale hoje: nada nestes números');
  }
}

// ---------- montagem ----------

const guides = { maps: () => import('./map-resale.js'), sword: () => import('./sword-guide.js') };
function openGuideTab(view) {
  const box = ui[view];
  if (box.childElementCount) return;
  fill(box, h('p', {}, lang === 'pt' ? 'Carregando…' : 'Loading…'));
  guides[view]().then(m => m.open(box)).catch(e => {
    console.warn(view, e);
    box.textContent = lang === 'pt' ? 'Falha ao abrir. Volte à aba para tentar novamente.' : 'Unable to load. Reopen this tab to try again.';
  });
}

function build(el) {
  host = el;
  host.classList.add('cr');
  let timer = 0;
  ui = { tools: h('div', {}), item: h('div', { class: 'cr-item' }), list: h('div', { class: 'cr-out-list' }) };
  ui.select = h('select', { id: 'cr-pick', onchange: (e) => { const [actor, slot] = e.target.value.split('|'); choose(slot ? { from: 'worn', actor, slot } : null); } });
  const area = h('textarea', { id: 'cr-text', rows: 7, spellcheck: false, oninput: (e) => { clearTimeout(timer); timer = setTimeout(() => { pasted = e.target.value; choose({ from: 'paste' }); }, 200); } });
  ui.paste = h('div', { class: 'cr-paste', hidden: true }, h('label', { htmlFor: 'cr-text' }, t('Texto do item')), area);
  ui.pasteButton = h('button', { type: 'button', 'aria-expanded': 'false', onclick: () => { choose({ from: 'paste' }); area.focus(); } }, t('Colar um item'));
  const views = h('div', { class: 'seg cr-views' });
  views.style.flexWrap = 'wrap';
  const tabs = { gain: lang === 'pt' ? 'Meu item' : 'My item', maps: lang === 'pt' ? 'Mapas e tablets' : 'Maps & tablets', sword: 'Greatsword' };
  const show = (id) => {
    for (const b of views.children) b.setAttribute('aria-checked', String(b.dataset.view === id));
    ui.gain.hidden = ui.intro.hidden = id !== 'gain';
    for (const k of Object.keys(guides)) ui[k].hidden = k !== id;
    if (Object.hasOwn(guides, id)) openGuideTab(id);
  };
  views.setAttribute('role', 'radiogroup');
  for (const [id, name] of Object.entries(tabs)) {
    views.append(h('button', { type: 'button', role: 'radio', dataset: { view: id }, onclick: () => show(id) }, name));
  }
  for (const id of Object.keys(guides)) ui[id] = h('div', { hidden: true });
  fill(host,
    h('header', { class: 'cr-top' },
      h('h1', {}, 'Craft'),
      views, ui.intro = h('p', {}, t('Quanto cada mod que ainda pode rolar num item vale para a sua build. Os dados dizem só se um mod pode cair, não com que frequência: aqui não há chance de sucesso.'))),
    ui.gain = h('div', {}, h('div', { class: 'cr-body' },
      h('aside', { class: 'cr-side-panel', 'aria-label': t('Item') },
        h('label', { class: 'cr-field', htmlFor: 'cr-pick' }, h('span', {}, t('Item da build')), ui.select), ui.pasteButton, ui.paste, ui.item),
      h('section', { class: 'cr-main', 'aria-label': t('Mods que podem rolar') }, ui.tools, ui.list))));
  host.append(ui.maps, ui.sword);
  const target = new URLSearchParams(location.search).get('craft');
  show(Object.hasOwn(guides, target) ? target : 'gain');
}

async function update() {
  await load();
  const engine = hooks.engine();
  const key = buildKey();
  if (drawnFor && drawnFor.engine === engine && drawnFor.key === key) return;
  drawnFor = { engine, key };
  // O item escolhido pode ter saído da build.
  if (chosen?.from === 'worn' && !wornItems().some((i) => i.actor === chosen.actor && i.slot === chosen.slot)) chosen = null;
  if (failed) { drawPicker(); drawList(); return; }
  read(true);
}

export default {
  id: 'craft', label: 'Craft', before: 'gabarito',
  show(el) { if (!host) build(el); return update(); },
  refresh() { if (host) return update(); },
};
