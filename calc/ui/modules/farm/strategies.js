// Farm > Estratégias: as estratégias deste navegador, em ordem de lucro por hora MEDIDO, e as mecânicas do jogo.
// Dados: build_strategies.py grava data/mechanics.json, art/ e private/strategies.json. Os três podem faltar.
import { h, fill, num } from '../../js/dom.js';
import { locale } from '../../js/i18n.js';
import { GAME_ART } from '../../js/site.js';
import { HERE, COINS, load, store, style, translator } from './common.js';

style('strategies.css');
const t = await translator('strategies');

const STATES = [
  ['ideia', t('ideia')], ['pendente', t('pendente de teste')], ['medida', t('medida')],
  ['descartada', t('descartada')], ['invalidada', t('invalidada')],
];
const STATE = Object.fromEntries(STATES);
/** Sem sessão, a ordem é do que está mais perto de ser jogado para o que já saiu. */
const STATE_ORDER = ['medida', 'pendente', 'ideia', 'descartada', 'invalidada'];
const LONG = 420; // a partir daqui a nota abre recolhida

let catalog = { groups: [], mechanics: [], countAlways: [], masters: [], rule: { max: 4 } };
let icons = {};

const json = (file) => fetch(new URL(file, HERE)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const ready = Promise.all([
  json('data/mechanics.json').then((d) => { if (d?.mechanics) catalog = d; }),
  GAME_ART ? json('art/index.json').then((d) => { icons = d || {}; }) : null,
  json('private/strategies.json').then(merge),
]);

// ---------- o que fica guardado ----------

const rows = () => load('strategies', []).filter((r) => r?.id && r.name);
const save = (list) => store('strategies', list) || (notice(t('Este navegador não deixou gravar. A mudança se perde ao fechar a página.')), false);

/** Junta as do arquivo por id. Vale a mais nova; as excluídas aqui só voltam se o arquivo mudar depois disso. */
function merge(own) {
  if (!Array.isArray(own) || !own.length) return;
  const gone = load('strategies-gone', {});
  const here = new Map(rows().map((r) => [r.id, r]));
  for (const r of own) {
    const mine = here.get(r.id);
    if ((gone[r.id] || '') > (r.updated || '') || (mine && (mine.updated || '') > (r.updated || ''))) continue;
    here.set(r.id, r);
  }
  store('strategies', [...here.values()]);
}

// ---------- medida ----------

const same = (name) => String(name ?? '').replace(/\s+/g, '').toLowerCase();

function median(values) {
  const v = [...values].sort((a, b) => a - b), m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Nome sem espaços -> uma medida por liga e moeda. Moedas não se misturam, e sessão sem lucro por hora não conta. */
function measures() {
  const by = new Map();
  for (const s of load('sessions', [])) {
    if (!Number.isFinite(s?.perHour)) continue;
    const name = same(s.strategy), key = JSON.stringify([s.league || '', s.coin]);
    if (!name) continue;
    if (!by.has(name)) by.set(name, new Map());
    const own = by.get(name);
    if (!own.has(key)) own.set(key, { key, league: s.league || '', coin: s.coin, values: [], last: '' });
    const m = own.get(key);
    m.values.push(s.perHour);
    if (String(s.date || '') > m.last) m.last = String(s.date);
  }
  for (const [name, own] of by) {
    by.set(name, [...own.values()].map((m) => ({ ...m, n: m.values.length, median: median(m.values), min: Math.min(...m.values), max: Math.max(...m.values) }))
      .sort((a, b) => b.n - a.n || b.last.localeCompare(a.last)));
  }
  return by;
}

const rate = (m) => `${num(m.median)} ${m.coin}/h`;
const count = (n) => (n === 1 ? t('uma sessão: amostra') : t('{0} sessões', n));
const scale = (m) => `${m.league || t('sem liga')} · ${m.coin}/h`;

// ---------- estado da tela ----------

let host = null;
let view = 'mine'; // 'mine' | 'mechanics'
let chosen = null; // id da estratégia
let mech = null; // id da mecânica
let opened = false; // em tela estreita, o detalhe cobre a lista
let filter = '';
let board = null; // liga e moeda da ordem
let form = null; // { el, dirty, title() } enquanto edita
const ui = {};

const mechanic = (id) => catalog.mechanics.find((m) => m.id === id);
const mechName = (id) => (mechanic(id) ? t(mechanic(id).name) : id);

function figure(key, name, cls = '') {
  if (!GAME_ART) return null;
  const letter = () => h('span', { class: `fs-icon fs-letter ${cls}`, 'aria-hidden': 'true' }, name[0]);
  if (!icons[key]) return letter();
  return h('img', { class: `fs-icon ${cls}`, src: new URL(`art/${icons[key]}`, HERE).href, alt: '', loading: 'lazy', onerror: (e) => e.target.replaceWith(letter()) });
}

/** Texto com [VERIFY ...] vira a marca "não confirmado no jogo". */
function rich(text) {
  return String(text).split(/(\[VERIFY[^\]]*\])/).filter(Boolean).map((part) => {
    const mark = /^\[VERIFY([^\]]*)\]$/.exec(part);
    return mark ? unsure(mark[1].trim()) : part;
  });
}
const unsure = (more) => h('span', { class: 'fs-unsure' }, t('não confirmado no jogo'), more ? `: ${more}` : '');

let fading = 0;
/** Aviso no pé da página. Com ação (desfazer), fica até ser usado ou fechado; sem ação, some sozinho. */
function notice(text, action, run) {
  if (!ui.notice) return;
  clearTimeout(fading);
  if (text && !action) fading = setTimeout(notice, 6000);
  fill(ui.notice, text && h('div', { class: 'fs-notice-in' }, h('span', {}, text),
    action && h('button', { type: 'button', onclick: () => { notice(); run(); } }, action),
    h('button', { type: 'button', class: 'ghost icon', 'aria-label': t('Fechar aviso'), onclick: () => notice() }, '×')));
}

/** Sair do formulário sem gravar não perde o que foi escrito. */
function leaveForm() {
  const left = form;
  form = null;
  if (left?.dirty) notice(t('A edição de "{0}" não foi gravada.', left.title()), t('Continuar editando'), () => { leaveForm(); form = left; view = 'mine'; opened = true; render(); left.el.querySelector('input').focus(); });
}

function go(change, focus = true) {
  leaveForm();
  change();
  render();
  if (focus) focusDetail();
}
function focusDetail() {
  const title = ui.detail.querySelector('[data-title]');
  title?.focus({ preventScroll: true });
  if (ui.list.offsetParent === null) host.scrollIntoView({ block: 'start' });
}

// ---------- lista das estratégias ----------

function ranking() {
  const by = measures();
  const all = rows().map((r) => ({ r, m: by.get(same(r.name)) || [] }));
  const boards = new Map();
  for (const { m } of all) for (const x of m) {
    const b = boards.get(x.key) || { key: x.key, league: x.league, coin: x.coin, n: 0, last: '' };
    b.n += x.n;
    if (x.last > b.last) b.last = x.last;
    boards.set(x.key, b);
  }
  // A ordem abre na liga jogada por último; na mesma data, onde há mais sessões.
  const options = [...boards.values()].sort((a, b) => b.last.localeCompare(a.last) || b.n - a.n);
  if (!boards.has(board)) board = options[0]?.key ?? null;
  const shown = all.filter(({ r }) => !filter || r.state === filter);
  const on = (x) => x.m.find((k) => k.key === board);
  const byState = (a, b) => STATE_ORDER.indexOf(a.r.state) - STATE_ORDER.indexOf(b.r.state) || a.r.name.localeCompare(b.r.name, locale);
  return {
    total: all.length, options,
    ranked: shown.filter(on).sort((a, b) => on(b).median - on(a).median).map((x) => ({ ...x, main: on(x) })),
    elsewhere: shown.filter((x) => x.m.length && !on(x)).sort(byState).map((x) => ({ ...x, main: x.m[0] })),
    without: shown.filter((x) => !x.m.length).sort(byState),
  };
}

function strategyItem({ r, main }, place) {
  return h('li', {}, h('button', { type: 'button', class: 'fs-item', dataset: { id: r.id }, 'aria-current': r.id === chosen && !form ? 'true' : null, onclick: () => go(() => { chosen = r.id; opened = true; }) },
    h('span', { class: 'fs-place', 'aria-hidden': 'true' }, place || ''),
    h('span', { class: 'fs-item-main' }, h('span', { class: 'fs-item-name' }, r.name),
      h('span', { class: 'fs-item-sub' }, main ? [h('b', {}, rate(main)), ` · ${count(main.n)}${place ? '' : ` · ${main.league || t('sem liga')}`}`] : t('sem sessão medida'))),
    h('span', { class: `fs-state fs-is-${r.state}` }, STATE[r.state] || r.state)));
}

function strategyList() {
  const k = ranking();
  if (!k.total) return null;
  const order = [...k.ranked, ...k.elsewhere, ...k.without];
  if (!order.some(({ r }) => r.id === chosen)) chosen = order[0]?.r.id ?? null;
  const group = (title, list, numbered) => list.length > 0 && [h('h3', {}, title), h('ul', {}, list.map((x, i) => strategyItem(x, numbered ? i + 1 : 0)))];
  const current = k.options.find((o) => o.key === board);
  return [
    h('div', { class: 'fs-tools' },
      k.options.length > 1 && h('label', { class: 'field' }, h('span', {}, t('Ordem pela liga e moeda')),
        h('select', { onchange: (e) => { board = e.target.value; render(); ui.list.querySelector('select').focus(); } }, k.options.map((o) => h('option', { value: o.key, selected: o.key === board }, scale(o))))),
      k.total > 5 && h('label', { class: 'field' }, h('span', {}, t('Estado')),
        h('select', { id: 'fs-filter', onchange: (e) => { filter = e.target.value; render(); document.getElementById('fs-filter').focus(); } },
          h('option', { value: '' }, t('todos')), STATES.map(([id, name]) => h('option', { value: id, selected: id === filter }, name))))),
    group(current ? t('Lucro medido: {0}', scale(current)) : '', k.ranked, true),
    group(t('Medidas em outra liga ou moeda'), k.elsewhere),
    group(t('Sem sessão medida'), k.without),
    !order.length && h('p', { class: 'hint' }, t('Nenhuma estratégia neste estado.')),
  ];
}

// ---------- detalhe da estratégia ----------

const back = (label) => h('button', { type: 'button', class: 'fs-back', onclick: () => { const id = view === 'mine' ? chosen : mech; go(() => { opened = false; }, false); ui.list.querySelector(`[data-id="${CSS.escape(id ?? '')}"]`)?.focus(); } }, label);
const section = (title, ...body) => h('section', { class: 'fs-section' }, h('h3', {}, title), body);
const prose = (text) => h('p', { class: 'fs-prose' }, rich(text));

function longText(text) {
  const p = prose(text);
  if (text.length <= LONG && text.split('\n').length <= 8) return p;
  p.id = 'fs-notes';
  p.classList.add('is-cut');
  const more = h('button', { type: 'button', 'aria-expanded': 'false', 'aria-controls': p.id, onclick: () => {
    const cut = p.classList.toggle('is-cut');
    more.setAttribute('aria-expanded', String(!cut));
    more.textContent = cut ? t('Mostrar tudo') : t('Recolher');
  } }, t('Mostrar tudo'));
  return [p, more];
}

const day = (iso) => { const d = new Date(`${String(iso).slice(0, 10)}T12:00`); return Number.isNaN(+d) ? String(iso) : d.toLocaleDateString(locale); };

function measuredTable(list) {
  if (!list.length) return h('p', { class: 'fs-none' }, h('b', {}, t('sem sessão medida')), ' ', t('O lucro por hora só aparece aqui depois de uma sessão cronometrada com este nome.'));
  return [h('div', { class: 'fs-measures' }, list.map((m) => h('dl', { class: 'fs-measure' },
    h('dt', {}, m.league || t('sem liga')),
    h('dd', { class: 'fs-rate', title: COINS[m.coin] || m.coin }, rate(m)),
    h('dd', {}, m.n === 1 ? count(1) : t('mediana de {0} sessões, de {1} a {2}', m.n, num(m.min), num(m.max))))))];
}

function passiveLine(p, extra) {
  return h('li', { class: 'fs-passive' }, figure(p.icon, p.name), h('div', {}, h('b', {}, p.name), extra && h('span', { class: 'fs-by' }, ` ${extra}`), p.text.map((x) => h('p', {}, x))));
}

function strategyDetail() {
  const r = rows().find((x) => x.id === chosen);
  if (!r) return null;
  const master = catalog.masters.find((m) => m.id === r.master);
  const passives = (master?.passives || []).filter((p) => (r.passives || []).includes(p.id));
  return [
    back(t('Voltar à lista')),
    h('p', { class: `fs-state fs-is-${r.state}` }, STATE[r.state] || r.state),
    h('h2', { 'data-title': true, tabIndex: -1 }, r.name),
    h('div', { class: 'fs-actions' },
      h('button', { type: 'button', class: 'primary', onclick: () => dispatchEvent(new CustomEvent('farm:open', { detail: { part: 'session', strategy: r.name } })) }, t('Começar sessão')),
      h('button', { type: 'button', onclick: () => edit(r) }, t('Editar')),
      h('button', { type: 'button', class: 'ghost', onclick: () => remove(r) }, t('Excluir'))),
    section(t('Lucro por hora medido'), measuredTable(measures().get(same(r.name)) || [])),
    r.mechanics?.length > 0 && section(t('Mecânicas'), h('ul', { class: 'fs-links' }, r.mechanics.map((id) => h('li', {},
      mechanic(id) ? h('button', { type: 'button', onclick: () => go(() => { view = 'mechanics'; mech = id; opened = true; }) }, mechName(id)) : id)))),
    r.entry && section(t('Entrada'), prose(r.entry)),
    r.tablets && section('Tablets', prose(r.tablets)),
    r.build && section('Build', prose(r.build)),
    master && section(t('Mestre do atlas: {0}', master.id), passives.length ? h('ul', {}, passives.map((p) => passiveLine(p))) : h('p', { class: 'hint' }, t('Nenhuma passiva escolhida.'))),
    (r.publicSource || r.publicDate) && section(t('Quando ficou pública'), h('p', { class: 'fs-prose' }, [r.publicDate && day(r.publicDate), r.publicSource].filter(Boolean).join(' · '))),
    r.notes && section(t('Notas'), longText(r.notes)),
    (r.created || r.updated) && h('p', { class: 'hint' }, [r.created && t('Criada em {0}', day(r.created)), r.updated && t('mudada em {0}', day(r.updated))].filter(Boolean).join(', ')),
  ];
}

function remove(r) {
  const list = rows(), at = list.findIndex((x) => x.id === r.id);
  if (at < 0 || !save(list.filter((x) => x.id !== r.id))) return;
  store('strategies-gone', { ...load('strategies-gone', {}), [r.id]: new Date().toISOString() });
  chosen = null;
  opened = false;
  render();
  notice(t('Estratégia excluída: {0}', r.name), t('Desfazer'), () => {
    const { [r.id]: _, ...gone } = load('strategies-gone', {});
    store('strategies-gone', gone);
    const now = rows().filter((x) => x.id !== r.id);
    now.splice(at, 0, r);
    if (!save(now)) return;
    go(() => { view = 'mine'; chosen = r.id; opened = true; });
  });
  ui.notice.querySelector('button')?.focus();
}

// ---------- formulário ----------

function edit(r = {}) {
  leaveForm();
  let mechs = [...(r.mechanics || [])];
  let picks = {};
  const master0 = catalog.masters.find((m) => m.id === r.master);
  for (const p of master0?.passives || []) if ((r.passives || []).includes(p.id)) picks[p.row] = p.id;

  const input = (name, label, attrs = {}, hint) => h('div', { class: `field ${attrs.wide ? 'fs-wide' : ''}` },
    h('label', { for: `fs-${name}` }, label),
    h(attrs.rows ? 'textarea' : 'input', { id: `fs-${name}`, name, value: r[name] || '', ...attrs, wide: null, 'aria-describedby': `fs-${name}-hint` }),
    h('p', { class: 'hint', id: `fs-${name}-hint` }, hint));

  // mecânicas: as escolhidas em cima, uma lista para acrescentar embaixo
  const chips = h('ul', { class: 'fs-links' });
  const add = h('select', { id: 'fs-mech', 'aria-describedby': 'fs-mech-error' });
  const drawMechs = () => {
    fill(chips, mechs.map((id) => h('li', {}, h('button', { type: 'button', 'aria-label': t('Tirar {0}', mechName(id)), onclick: () => { mechs = mechs.filter((x) => x !== id); form.dirty = true; drawMechs(); add.focus(); } }, mechName(id), h('span', { 'aria-hidden': 'true' }, ' ×')))));
    fill(add, h('option', { value: '' }, t('escolha uma mecânica')), catalog.groups.map((g) => h('optgroup', { label: t(g.name) },
      catalog.mechanics.filter((m) => m.group === g.id && !mechs.includes(m.id)).map((m) => h('option', { value: m.id }, t(m.name))))));
  };
  drawMechs();
  const mechError = h('p', { class: 'error-text', id: 'fs-mech-error' });

  // passivas: uma escolha por fileira do mestre
  const board4 = h('div', { class: 'fs-rows' });
  const master = h('select', { id: 'fs-master', onchange: () => { picks = {}; drawRows(); } }, h('option', { value: '' }, t('nenhum')),
    catalog.masters.map((m) => h('option', { value: m.id, selected: m.id === r.master }, `${m.id} · ${m.title}`)));
  const drawRows = () => {
    const m = catalog.masters.find((x) => x.id === master.value);
    fill(board4, m && [
      m.unlock && h('p', { class: 'hint' }, rich(t(m.unlock))),
      h('p', {}, t('Uma passiva por fileira, até {0} ao todo.', catalog.rule.max), ' ', unsure()),
      [...new Set(m.passives.map((p) => p.row))].map((row) => h('fieldset', {}, h('legend', {}, t('Fileira {0}', row)),
        [...m.passives.filter((p) => p.row === row), null].map((p) => h('label', { class: `fs-pick ${p ? '' : 'fs-pick-none'}` },
          h('input', { type: 'radio', name: `row${row}`, value: p?.id || '', checked: (picks[row] || '') === (p?.id || ''), onchange: () => { if (p) picks[row] = p.id; else delete picks[row]; } }),
          p ? [figure(p.icon, p.name), h('span', {}, h('b', {}, p.name), p.text.map((x) => h('span', { class: 'fs-pick-text' }, x)))] : h('span', {}, t('nenhuma'))))))]);
  };
  drawRows();

  const linked = r.id ? (measures().get(same(r.name)) || []).reduce((n, m) => n + m.n, 0) : 0;
  const nameError = h('p', { class: 'error-text', id: 'fs-name-error' });
  const el = h('form', { class: 'fs-form', noValidate: true, oninput: () => { form.dirty = true; }, onsubmit: (e) => { e.preventDefault(); submit(); } },
    h('h2', { 'data-title': true, tabIndex: -1 }, r.id ? t('Editar estratégia') : t('Nova estratégia')),
    h('div', { class: 'fs-fields' },
      h('div', { class: 'field fs-wide' }, h('label', { for: 'fs-name' }, t('Nome')), h('input', { id: 'fs-name', name: 'name', value: r.name || '', autocomplete: 'off', 'aria-describedby': 'fs-name-error fs-name-hint' }), nameError,
        h('p', { class: 'hint', id: 'fs-name-hint' }, linked ? t('As sessões se ligam pelo nome. Se mudar, {0} já gravadas deixam de contar aqui.', linked) : t('As sessões se ligam à estratégia por este nome.'))),
      h('div', { class: 'field' }, h('label', { for: 'fs-state' }, t('Estado')), h('select', { id: 'fs-state', name: 'state' }, STATES.map(([id, name]) => h('option', { value: id, selected: id === (r.state || 'ideia') }, name)))),
      h('div', { class: 'field fs-wide' }, h('label', { for: 'fs-mech' }, t('Mecânicas')), chips,
        catalog.mechanics.length ? h('div', { class: 'fs-add' }, add, h('button', { type: 'button', onclick: () => { if (!add.value) return; mechs.push(add.value); form.dirty = true; drawMechs(); mechError.textContent = ''; add.focus(); } }, t('Acrescentar'))) : h('p', { class: 'hint' }, t('O catálogo de mecânicas não veio nesta cópia da página.')), mechError),
      input('entry', t('Entrada'), { rows: 3, wide: true }, t('O que você gasta para rodar: waystones, fragments, consumíveis.')),
      input('tablets', 'Tablets', {}, t('Quais e quantas por rodada.')),
      input('build', 'Build', {}, t('A build que roda este conteúdo.')),
      input('publicSource', t('Onde ficou pública'), {}, t('Vídeo, guia ou post. Depois disso o preço da saída tende a cair.')),
      input('publicDate', t('Quando ficou pública'), { type: 'date' }),
      input('notes', t('Notas'), { rows: 7, wide: true }, t('O que vende, o que contar e o resultado que faria você desistir.')),
      catalog.masters.length > 0 && h('div', { class: 'field fs-wide' }, h('label', { for: 'fs-master' }, t('Mestre do atlas')), master, board4)),
    h('div', { class: 'fs-actions' }, h('button', { type: 'submit', class: 'primary' }, t('Gravar estratégia')), h('button', { type: 'button', class: 'ghost', onclick: () => { form = null; if (!chosen) opened = false; render(); focusDetail(); } }, t('Cancelar'))));

  function submit() {
    const f = el.elements, name = f.name.value.trim().replace(/\s+/g, ' ');
    const list = rows(), old = list.find((x) => x.id === r.id);
    // Nome repetido somaria as sessões das duas: a sessão só conhece a estratégia pelo nome.
    nameError.textContent = !name ? t('Escreva um nome.') : list.some((x) => x.id !== r.id && same(x.name) === same(name)) ? t('Já existe uma estratégia com este nome.') : '';
    mechError.textContent = catalog.mechanics.length && !mechs.length ? t('Escolha pelo menos uma mecânica.') : '';
    f.name.setAttribute('aria-invalid', String(!!nameError.textContent));
    add.setAttribute('aria-invalid', String(!!mechError.textContent));
    if (nameError.textContent) return f.name.focus();
    if (mechError.textContent) return add.focus();
    const now = new Date().toISOString();
    const text = (k) => f[k].value.trim();
    const row = { ...old, id: r.id || `s-${Date.now().toString(36)}`, name, state: f.state.value, mechanics: mechs, master: catalog.masters.length ? master.value : r.master || '', passives: catalog.masters.length ? Object.values(picks) : r.passives || [],
      entry: text('entry'), tablets: text('tablets'), build: text('build'), publicSource: text('publicSource'), publicDate: f.publicDate.value, notes: text('notes'), created: old?.created || r.created || now, updated: now };
    if (!save(old ? list.map((x) => (x.id === row.id ? row : x)) : [...list, row])) return undefined;
    form = null; chosen = row.id; filter = ''; opened = true;
    render();
    notice(t('Estratégia gravada neste navegador.'));
    return focusDetail();
  }

  form = { el, dirty: false, title: () => el.elements.name.value.trim() || t('Nova estratégia') };
  view = 'mine'; opened = true;
  render();
  el.elements.name.focus({ preventScroll: true });
  if (ui.list.offsetParent === null) host.scrollIntoView({ block: 'start' });
}

// ---------- mecânicas ----------

function mechanicList() {
  if (!mechanic(mech)) mech = catalog.mechanics[0]?.id ?? null;
  return catalog.groups.map((g) => [h('h3', {}, t(g.name)), h('ul', {}, catalog.mechanics.filter((m) => m.group === g.id).map((m) => h('li', {},
    h('button', { type: 'button', class: 'fs-item', dataset: { id: m.id }, 'aria-current': m.id === mech ? 'true' : null, onclick: () => go(() => { mech = m.id; opened = true; }) },
      figure(m.icon, m.name), h('span', { class: 'fs-item-main' }, h('span', { class: 'fs-item-name' }, t(m.name)))))))]);
}

function mechanicDetail() {
  const m = mechanic(mech);
  if (!m) return h('p', { class: 'hint' }, t('O catálogo de mecânicas não veio nesta cópia da página.'));
  const bullets = (list) => h('ul', { class: 'fs-bullets' }, list.map((x) => h('li', {}, rich(t(x)))));
  const passives = catalog.masters.flatMap((x) => x.passives.filter((p) => m.passives.includes(p.id)).map((p) => passiveLine(p, `${x.id}, ${t('fileira {0}', p.row)}`)));
  const mine = rows().filter((r) => r.mechanics?.includes(m.id));
  return [
    back(t('Voltar à lista')),
    h('div', { class: 'fs-head' }, figure(m.icon, m.name, 'fs-big'), h('h2', { 'data-title': true, tabIndex: -1 }, t(m.name))),
    h('p', { class: 'fs-lead' }, rich(t(m.summary))),
    h('div', { class: 'fs-actions' }, h('button', { type: 'button', class: 'primary', onclick: () => edit({ mechanics: [m.id] }) }, t('Nova estratégia com esta mecânica'))),
    h('div', { class: 'fs-pair' }, section(t('Entrada'), prose(t(m.entry))), section(t('Saídas'), prose(t(m.outputs)))),
    section(t('O que aumenta o lucro'), bullets(m.levers)),
    section(t('O que contar por sessão'), bullets(m.count), h('p', { class: 'fs-always' }, t('Em toda sessão, conte também:')), bullets(catalog.countAlways)),
    m.verify && section(t('Ressalva'), prose(t(m.verify))),
    passives.length > 0 && section(t('Passivas dos mestres que citam a mecânica'), h('p', { class: 'hint' }, t('Achadas pelo texto do jogo: é uma pista, não prova de que rendem.')), h('ul', {}, passives)),
    mine.length > 0 && section(t('Suas estratégias com ela'), h('ul', { class: 'fs-links' }, mine.map((r) => h('li', {}, h('button', { type: 'button', onclick: () => go(() => { view = 'mine'; filter = ''; chosen = r.id; opened = true; }) }, r.name))))),
  ];
}

// ---------- a página ----------

function empty() {
  return h('div', { class: 'fs-empty' }, h('h2', { 'data-title': true, tabIndex: -1 }, t('Nenhuma estratégia ainda')),
    h('p', {}, t('Uma estratégia junta o conteúdo que você roda, o que gasta para entrar e a build. Depois de cada sessão cronometrada, a lista fica em ordem de lucro por hora medido.')),
    h('p', { class: 'hint' }, t('Tudo fica só neste navegador.')),
    h('div', { class: 'fs-actions' }, h('button', { type: 'button', class: 'primary', onclick: () => edit() }, t('Criar a primeira estratégia')),
      h('button', { type: 'button', onclick: () => go(() => { view = 'mechanics'; opened = false; }) }, t('Ver as mecânicas do jogo'))));
}

function render() {
  const mine = view === 'mine';
  for (const [id, b] of Object.entries(ui.tabs)) b.setAttribute('aria-pressed', String(id === view));
  const list = mine ? strategyList() : mechanicList();
  ui.create.hidden = !mine || !list || !!form;
  fill(ui.list, list);
  ui.list.setAttribute('aria-label', mine ? t('Suas estratégias') : t('Mecânicas do jogo'));
  fill(ui.detail, form && mine ? form.el : mine && !list ? empty() : mine ? strategyDetail() : mechanicDetail());
  ui.split.classList.toggle('is-open', opened);
  ui.split.classList.toggle('is-single', mine && !list);
}

/** Setas, Home e End andam pela lista. */
function walk(e) {
  const items = [...ui.list.querySelectorAll('.fs-item')], at = items.indexOf(document.activeElement);
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
  if (at < 0 || to === undefined) return;
  e.preventDefault();
  items[Math.max(0, Math.min(items.length - 1, to))].focus();
}

function build(el) {
  host = el;
  const tab = (id, label) => (ui.tabs[id] = h('button', { type: 'button', onclick: () => { if (view !== id) go(() => { view = id; opened = false; }, false); } }, label));
  ui.tabs = {};
  ui.create = h('button', { type: 'button', onclick: () => edit() }, t('Nova estratégia'));
  ui.list = h('nav', { class: 'fs-list', onkeydown: walk });
  ui.detail = h('div', { class: 'fs-detail' });
  ui.split = h('div', { class: 'fs-split' }, ui.list, ui.detail);
  ui.notice = h('div', { class: 'fs-notice', role: 'status' });
  fill(host, h('div', { class: 'fs-root' },
    h('div', { class: 'fs-bar' }, h('div', { class: 'seg fs-seg', role: 'group', 'aria-label': t('O que mostrar') }, tab('mine', t('Suas estratégias')), tab('mechanics', t('Mecânicas do jogo'))), ui.create),
    ui.split, ui.notice));
}

export default {
  id: 'strategies', label: 'Estratégias',
  async show(el) {
    await ready;
    if (host !== el) build(el);
    if (!form) render(); // as sessões podem ter mudado; quem está editando continua onde estava
  },
  refresh() {},
  /** Outra parte pode abrir uma estratégia pelo nome. */
  receive(detail) {
    if (detail?.strategy) ready.then(() => { const r = rows().find((x) => same(x.name) === same(detail.strategy)); if (r && host) go(() => { view = 'mine'; filter = ''; chosen = r.id; opened = true; }); });
  },
};
