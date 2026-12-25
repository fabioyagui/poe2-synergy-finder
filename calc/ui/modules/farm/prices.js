// Parte Preços da aba Farm. Os dados saem de build_prices.py (data/prices.json, só local): retratos do exchange do
// poe.ninja da liga atual e o que cada item fez nas ligas passadas a partir do mesmo dia de liga.
import { h, fill } from '../../js/dom.js';
import { locale } from '../../js/i18n.js';
import { HERE, translator, style, load, store } from './common.js';
import { buildQuery, linkOf } from '../../js/trade.js';
import { drawCoins } from './coins.js';

style('prices.css');
const t = await translator('prices');

const DAY = 86400000;
const UNITS = { div: 'div', chaos: 'chaos', ex: 'ex' };
const MOVE = 0.1; // variação mínima para entrar em "caindo" ou "subindo"
const LIST = 6, TABLE = 40;

// ---------- dados ----------

let pending = null;
/** O JSON dos preços, uma vez só; null quando ainda não foi gerado. Uma falha não fica guardada. */
function data() {
  pending ??= fetch(new URL('data/prices.json', HERE)).then((r) => {
    if (r.status === 404) { pending = null; return null; }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }).catch((e) => { pending = null; throw e; });
  return pending;
}

/** Preço de um item no último retrato: { value (em divine), at (hora ISO), league }, ou null se não houver. */
export async function priceOf(name) {
  const d = await data().catch(() => null);
  const want = String(name ?? '').trim().toLowerCase();
  const value = d?.items.find((i) => i.name.toLowerCase() === want)?.line.at(-1);
  return value == null ? null : { value, at: d.snapshots.last, league: d.league };
}

// ---------- formato ----------

const small = new Intl.NumberFormat(locale, { maximumSignificantDigits: 3 });
const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
const stamp = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const amount = (v) => (v == null ? '—' : (v >= 100 ? whole : small).format(v));
const priced = (v) => (v == null ? '—' : `${amount(v)} ${UNITS[unit]}`);
const percent = (v) => (v == null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${whole.format(Math.abs(v) * 100)}%`);
const trend = (v) => (v == null || Math.abs(v) < 0.005 ? '' : v > 0 ? 'fp-up' : 'fp-down');
const typeName = (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2');

function age(ms) {
  const hours = Math.floor(ms / 3600000);
  if (hours < 1) return t('menos de 1 h');
  return hours < 48 ? t('{0} h', hours) : t('{0} dias', Math.floor(hours / 24));
}

// ---------- estado ----------

let d = null;
let host = null;
const ui = {};
let unit = load('prices-unit', 'div');
if (!UNITS[unit]) unit = 'div';
let period = load('prices-period', 'all');
let all = false;
let sort = { by: 'price', down: true };
const shown = { down: LIST, up: LIST, table: TABLE };

/** Preço de um ponto da linha na moeda escolhida, pela cotação daquele mesmo retrato. */
function at(item, i) {
  const v = item.line[i];
  if (v == null || unit === 'div') return v ?? null;
  return d.rates[unit][i] ? v * d.rates[unit][i] : null;
}

const change = (a, b) => (a && b != null ? b / a - 1 : null);

/** Períodos que os retratos cobrem: o ponto de partida de cada um. */
function periods() {
  const times = d.times.map(Date.parse), end = times.at(-1);
  const out = [];
  for (const [id, days] of [['1', 1], ['3', 3]]) {
    const from = times.findIndex((x) => Math.abs(end - days * DAY - x) <= 3 * 3600000);
    if (from > 0) out.push({ id, from, label: days === 1 ? t('24 h') : t('{0} dias', days) });
  }
  if (times.length > 1) out.push({ id: 'all', from: 0, label: t('Desde o primeiro retrato') });
  return out;
}

const since = () => { const list = periods(); return list.find((p) => p.id === period) ?? list.at(-1) ?? null; };

function rows() {
  const from = since()?.from;
  const end = d.times.length - 1;
  return d.items.map((item) => {
    const now = at(item, end), then = from == null ? null : at(item, from);
    return { item, now, then, change: change(then, now), vol: item.vol.at(-1), volThen: from == null ? null : item.vol[from] };
  });
}

/** O que o item fez em cada liga passada, do mesmo dia de liga até `ahead` dias depois, na moeda escolhida. */
function history(item) {
  return d.past.map((league, i) => {
    const p = item.past?.[i];
    const conv = (v, k) => (v == null ? null : unit === 'div' ? v : league[unit][k] ? v * league[unit][k] : null);
    const a = conv(p?.a, 0), b = conv(p?.b, 1);
    return { league: league.league, a, b, change: change(a, b), vol: p?.v, half: p?.half, jump: p?.jump };
  });
}

// ---------- peças ----------

const SVG = 'http://www.w3.org/2000/svg';
function spark(item) {
  const values = d.times.map((_, i) => at(item, i));
  const known = values.filter((v) => v != null);
  if (known.length < 2) return h('span', { class: 'fp-spark muted' }, '—');
  const lo = Math.min(...known), span = Math.max(...known) - lo;
  const t0 = Date.parse(d.times[0]), width = Date.parse(d.times.at(-1)) - t0;
  let path = '', open = false;
  values.forEach((v, i) => {
    if (v == null) { open = false; return; }
    const x = 2 + ((Date.parse(d.times[i]) - t0) / width) * 92, y = span ? 26 - ((v - lo) / span) * 22 : 15;
    path += `${open ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    open = true;
  });
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 96 30');
  svg.setAttribute('class', `fp-spark ${trend(change(known[0], known.at(-1)))}`);
  svg.setAttribute('aria-hidden', 'true');
  const line = document.createElementNS(SVG, 'path');
  line.setAttribute('d', path);
  svg.append(line);
  return svg;
}

function segment(label, options, get, set) {
  const buttons = options.map(([id, text]) => h('button', { type: 'button', role: 'radio', onclick: () => pick(id) }, text));
  const mark = () => options.forEach(([id], i) => {
    buttons[i].setAttribute('aria-checked', String(id === get()));
    buttons[i].tabIndex = id === get() ? 0 : -1;
  });
  function pick(id) { set(id); mark(); }
  mark();
  return h('div', { class: 'fp-control' }, h('span', { class: 'fp-label' }, label),
    h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label, onkeydown: (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const next = (options.findIndex(([id]) => id === get()) + step + options.length) % options.length;
      pick(options[next][0]);
      buttons[next].focus();
    } }, buttons));
}

/** Botão "mostrar mais"; o foco passa para a primeira linha nova, porque o botão pode sumir. */
function more(key, total, step, draw) {
  const left = total - shown[key];
  if (left <= 0) return null;
  return h('button', { type: 'button', class: 'fp-more', onclick: () => {
    const first = shown[key];
    shown[key] += step;
    draw();
    host.querySelectorAll(`[data-list="${key}"]`)[first]?.focus();
  } }, t('Mostrar mais {0} (faltam {1})', Math.min(step, left), left));
}

/** Avisos da linha: o que enfraquece o número. */
function notes({ item, vol, volThen }) {
  const out = [];
  const gone = item.line.at(-1) == null;
  if (gone) out.push(t('fora do último retrato'));
  if (vol != null && vol < d.lowVolume) out.push(t('volume baixo'));
  else if (volThen != null && volThen < d.lowVolume) out.push(t('volume baixo no início'));
  if (d.snapshots.count < 4) out.push(t('só {0} retrato(s)', d.snapshots.count));
  else if (item.seen && item.seen < d.snapshots.count * 0.8) out.push(t('em {0} de {1} retratos', item.seen, d.snapshots.count));
  return out.map((s) => h('span', { class: 'fp-note' }, s));
}

function pastLine(p) {
  const extra = [];
  if (p.vol != null) extra.push(p.vol < d.lowVolume ? t('volume baixo: {0} div', amount(p.vol)) : t('volume {0} div', amount(p.vol)));
  if (p.half != null) extra.push(t('metade do pico no dia {0}', p.half));
  if (p.jump) extra.push(t('maior alta em 2 dias: {0} no dia {1}', percent(p.jump[1]), p.jump[0]));
  return h('li', null, h('b', null, p.league), ' ',
    p.a == null && p.b == null ? t('sem preço nesses dias')
      : [`${amount(p.a)} → ${priced(p.b)} `, h('span', { class: `fp-n ${trend(p.change)}` }, `(${percent(p.change)})`)],
    extra.length ? h('span', { class: 'muted' }, ` · ${extra.join(' · ')}`) : null);
}

/** Resumo das ligas passadas: em quantas o item caiu ou subiu depois deste dia. */
function verdict(list, rising) {
  const known = list.filter((p) => p.change != null);
  if (!known.length) return t('Ligas passadas: sem dado para este item nesses dias.');
  const same = known.filter((p) => (rising ? p.change > 0 : p.change < 0)).length;
  return t(rising ? 'Ligas passadas, do dia {0} ao {1}: subiu em {2} de {3}.' : 'Ligas passadas, do dia {0} ao {1}: caiu em {2} de {3}.',
    d.day, d.day + d.ahead, same, known.length);
}

/** Onde comprar: a busca do item no trade (compra imediata) e o nome copiado para a busca do Currency Exchange, no jogo. */
function buy(name) {
  const link = h('a', { target: '_blank', rel: 'noopener noreferrer', 'aria-label': t('Comprar {0} no trade', name) }, t('Comprar no trade'));
  linkOf(d.league, buildQuery(null, { type: name, props: [], lines: [] })).then((url) => { link.href = url; });
  const copy = h('button', { type: 'button', title: t('Para colar na busca do Currency Exchange, no Alva'), onclick: async () => {
    const ok = await navigator.clipboard.writeText(name).then(() => true, () => false);
    copy.textContent = ok ? t('Nome copiado') : t('Não deu para copiar');
    setTimeout(() => { copy.textContent = t('Copiar para o Alva'); }, 1800);
  } }, t('Copiar para o Alva'));
  return h('div', { class: 'fp-buy' }, link, copy);
}

function mover(row, key) {
  const past = history(row.item);
  return h('li', { class: 'fp-mover', tabIndex: -1, dataset: { list: key } },
    h('div', { class: 'fp-mover-top' },
      h('div', { class: 'fp-name' }, h('strong', null, row.item.name), h('span', { class: 'muted' }, typeName(row.item.type)), notes(row)),
      spark(row.item),
      h('span', { class: `fp-change ${trend(row.change)}` }, percent(row.change))),
    h('p', { class: 'fp-evidence' },
      h('span', null, t('Antes'), ' ', h('b', null, priced(row.then))), h('span', null, t('Agora'), ' ', h('b', null, priced(row.now))),
      h('span', null, t('Volume'), ' ', h('b', null, `${amount(row.volThen)} → ${amount(row.vol)} div`))),
    buy(row.item.name),
    d.past.length && d.day != null ? h('div', { class: 'fp-past' }, h('p', null, verdict(past, key === 'up')), past.some((p) => p.a != null || p.b != null) ? h('ul', null, past.map(pastLine)) : null) : null);
}

// ---------- telas ----------

function drawAge() {
  if (!d) return;
  const last = Date.parse(d.snapshots.last), old = Date.now() - last;
  const stale = old > DAY;
  ui.age.className = `fp-age${stale ? ' fp-stale' : ''}`;
  fill(ui.age,
    h('p', { class: 'fp-age-main' }, stale ? t('Preços velhos: de {0} atrás', age(old)) : t('Preços de {0} atrás', age(old))),
    h('p', null, t('Último retrato em {0}.', stamp.format(last)), ' ',
      stale ? t('Passou de 24 h: confira no jogo antes de vender ou comprar.') : null),
    updating ? h('p', { class: 'fp-busy' }, t('Buscando os preços de agora no poe.ninja…')) : local ? h('div', { class: 'fp-now' }, h('button', { type: 'button', onclick: () => update() }, t('Atualizar agora')), failed ? h('span', null, t('Não deu para atualizar. Os preços guardados continuam aqui.')) : null) : null,
    howTo(false));
}

const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
/** Como gerar ou atualizar os preços: só faz sentido no PC que tem o projeto. */
function howTo(first) {
  if (!local) return null;
  return h('details', { class: 'fp-how', open: first }, h('summary', null, t('Como os preços se atualizam')),
    h('p', null, t('Com esta tela aberta, os preços se atualizam sozinhos a cada 3 h. Para atualizar sem a página, rode na pasta do projeto:')),
    h('code', null, 'python calc/ui/modules/farm/track.py'));
}

function drawMovers() {
  const p = since();
  const list = rows().filter((r) => r.change != null && (all || (r.vol >= d.lowVolume && r.volThen >= d.lowVolume && r.item.line.at(-1) >= d.minPrice)));
  const down = list.filter((r) => r.change <= -MOVE).sort((a, b) => a.change - b.change);
  const up = list.filter((r) => r.change >= MOVE).sort((a, b) => b.change - a.change);
  fill(ui.span, p ? t('Comparação: {0} → {1}, em {2}.', stamp.format(Date.parse(d.times[p.from])), stamp.format(Date.parse(d.snapshots.last)), UNITS[unit])
    : t('Um retrato só: ainda não dá para ver o que cai e o que sobe.'));
  ui.rule.textContent = all ? t('Entram todos os itens que mudaram 10% ou mais, também os baratos e os de volume baixo, em que o preço engana mais.')
    : t('Entram itens que mudaram 10% ou mais, a partir de {0} div e com volume de {1} div ou mais no começo e no fim do período.', small.format(d.minPrice), d.lowVolume);
  const column = (key, title, text, items) => h('section', { class: 'fp-col', 'aria-label': title },
    h('h3', { class: key === 'up' ? 'fp-up' : 'fp-down' }, title, h('span', { class: 'fp-count' }, items.length)),
    h('p', { class: 'hint' }, text),
    items.length ? h('ul', { class: 'fp-movers' }, items.slice(0, shown[key]).map((r) => mover(r, key))) : h('p', { class: 'fp-none' }, t('Nenhum item nesse critério.')),
    more(key, items.length, LIST, drawMovers));
  fill(ui.movers,
    column('down', t('Está caindo'), t('Quem guardou perdeu valor no período.'), down),
    column('up', t('Está subindo'), t('Quem guardou ganhou valor no período.'), up));
}

const COLUMNS = [
  { id: 'name', label: () => t('Item'), get: (r) => r.item.name },
  { id: 'type', label: () => t('Tipo'), get: (r) => typeName(r.item.type) },
  { id: 'price', label: () => t('Preço ({0})', UNITS[unit]), get: (r) => r.now, n: true },
  { id: 'change', label: () => t('Variação'), get: (r) => r.change, n: true },
  { id: 'volume', label: () => t('Volume (div)'), get: (r) => r.vol, n: true },
];

function drawTable() {
  const words = ui.search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const col = COLUMNS.find((c) => c.id === sort.by);
  const list = rows().filter((r) => (!ui.type.value || r.item.type === ui.type.value) && words.every((w) => r.item.name.toLowerCase().includes(w)));
  list.sort((a, b) => {
    const x = col.get(a), y = col.get(b);
    if (x == null || y == null) return (x == null) - (y == null); // sem dado fica sempre no fim
    return (col.n ? x - y : x.localeCompare(y, locale)) * (sort.down ? -1 : 1) || a.item.name.localeCompare(b.item.name);
  });
  for (const c of COLUMNS) {
    const on = c.id === sort.by;
    c.th.setAttribute('aria-sort', on ? (sort.down ? 'descending' : 'ascending') : 'none');
    fill(c.button, c.label(), h('span', { class: 'fp-arrow', 'aria-hidden': 'true' }, on ? (sort.down ? '▼' : '▲') : ''));
  }
  ui.total.textContent = t('{0} de {1} itens', list.length, d.items.length);
  fill(ui.body, list.slice(0, shown.table).map((r) => h('tr', { role: 'row', tabIndex: -1, dataset: { list: 'table' } },
    h('th', { scope: 'row', role: 'rowheader', class: 'fp-c-name' }, r.item.name, notes(r)),
    h('td', { role: 'cell', class: 'fp-c-type muted' }, typeName(r.item.type)),
    h('td', { role: 'cell', class: 'fp-n fp-c-price' }, amount(r.now), h('span', { class: 'fp-cell-unit' }, ` ${UNITS[unit]}`)),
    h('td', { role: 'cell', class: `fp-n fp-c-change ${trend(r.change)}` }, percent(r.change)),
    h('td', { role: 'cell', class: 'fp-n fp-c-vol' }, h('span', { class: 'fp-cell-label' }, `${t('Volume')} `), amount(r.vol)),
    h('td', { role: 'cell', class: 'fp-c-spark' }, spark(r.item)))));
  fill(ui.more, list.length ? more('table', list.length, TABLE, drawTable) : h('p', { class: 'fp-none' }, t('Nenhum item com esse nome e tipo.')));
}

const draw = () => { drawCoins(ui.coins, d, unit); drawMovers(); drawTable(); };

function facts() {
  const { count, first, last } = d.snapshots;
  const ex = d.rates.ex.at(-1), chaos = d.rates.chaos.at(-1);
  const cell = (name, ...value) => h('div', null, h('dt', null, name), h('dd', null, value));
  return h('dl', { class: 'fp-facts' },
    cell(t('Liga'), d.league, d.day == null ? null : h('span', { class: 'muted' }, ` · ${t('dia {0} no último retrato', d.day)}`)),
    cell(t('1 divine vale'), `${amount(ex)} ex · ${amount(chaos)} chaos`),
    cell(t('Fonte'), t('{0}, {1} retratos', d.source, count), h('span', { class: 'muted fp-range' }, `${stamp.format(Date.parse(first))} – ${stamp.format(Date.parse(last))}`)));
}

function build() {
  const choices = periods();
  if (!choices.some((p) => p.id === period)) period = 'all';
  ui.age = h('div', { role: 'status' });
  ui.coins = h('section', { 'aria-label': t('Moedas') });
  ui.span = h('p', { class: 'hint' });
  ui.rule = h('p', { class: 'hint' });
  ui.movers = h('div', { class: 'fp-cols' });
  ui.search = h('input', { type: 'search', id: 'fp-search', autocomplete: 'off', oninput: () => { shown.table = TABLE; drawTable(); } });
  ui.type = h('select', { id: 'fp-type', onchange: () => { shown.table = TABLE; drawTable(); } }, h('option', { value: '' }, t('Todos os tipos')),
    [...new Set(d.items.map((i) => i.type))].sort().map((x) => h('option', { value: x }, typeName(x))));
  ui.total = h('span', { class: 'fp-total muted', role: 'status' });
  ui.body = h('tbody', { role: 'rowgroup' });
  ui.more = h('div', { class: 'fp-foot' });
  for (const c of COLUMNS) {
    c.button = h('button', { type: 'button', class: 'fp-sort', onclick: () => {
      sort = { by: c.id, down: sort.by === c.id ? !sort.down : Boolean(c.n) };
      shown.table = TABLE;
      drawTable();
    } });
    c.th = h('th', { scope: 'col', role: 'columnheader', class: c.n ? 'fp-n' : null }, c.button);
  }
  const reset = () => { shown.down = shown.up = LIST; draw(); };
  fill(host, h('div', { class: 'fp' },
    h('header', { class: 'fp-head' }, ui.age, facts()),
    h('div', { class: 'fp-controls' },
      segment(t('Preço em'), Object.keys(UNITS).map((id) => [id, { div: 'Divine', chaos: 'Chaos', ex: 'Exalted' }[id]]), () => unit, (id) => { unit = id; store('prices-unit', id); reset(); }),
      choices.length ? segment(t('Comparar com'), choices.map((p) => [p.id, p.label]), () => period, (id) => { period = id; store('prices-period', id); reset(); }) : null,
      h('label', { class: 'fp-check' }, h('input', { type: 'checkbox', checked: all, onchange: (e) => { all = e.target.checked; reset(); } }),
        t('Incluir baratos e de volume baixo'))),
    ui.coins,
    h('section', null,
      h('h2', null, t('O que está caindo e subindo')),
      ui.span,
      ui.rule,
      h('p', { class: 'hint' }, t('É o que o preço fez, não uma previsão. Preço de saída também não é lucro por hora: isso só uma sessão medida mostra.')),
      ui.movers),
    h('section', null,
      h('h2', null, t('Todos os itens')),
      h('div', { class: 'fp-filters' },
        h('div', { class: 'fp-field fp-grow' }, h('label', { htmlFor: 'fp-search' }, t('Buscar item')), ui.search),
        h('div', { class: 'fp-field' }, h('label', { htmlFor: 'fp-type' }, t('Tipo')), ui.type),
        ui.total),
      h('table', { class: 'fp-table', role: 'table', 'aria-label': t('Todos os itens') },
        h('thead', { role: 'rowgroup' }, h('tr', { role: 'row' }, COLUMNS.map((c) => c.th), h('th', { scope: 'col', role: 'columnheader', class: 'fp-c-spark' }, t('Evolução')))),
        ui.body),
      ui.more)));
  drawAge();
  draw();
}

const message = (title, ...body) => fill(host, h('div', { class: 'fp' }, h('div', { class: 'fp-empty' }, h('h2', null, title), body)));

let busy = false;
export default {
  id: 'prices', label: 'Preços',
  async show(el) {
    host = el;
    if (d) { if (ui.age?.isConnected && el.contains(ui.age)) drawAge(); else build(); keepFresh(); return; }
    if (busy) return;
    busy = true;
    message(t('Carregando preços…'));
    try {
      const got = await data();
      if (!got) message(t('Ainda não há preços aqui'), h('p', null, t('Esta tela lê os retratos do exchange do poe.ninja guardados no computador do autor. Eles não vêm com a página.')), howTo(true));
      else { d = got; build(); keepFresh(); }
    } catch (e) {
      console.warn('farm: preços:', e);
      d = null;
      message(t('Não consegui ler os preços'), h('p', null, String(e.message || e)), howTo(true));
    } finally { busy = false; }
  },
  refresh() {},
};

// ---------- atualização (só na página local, que tem o programa que busca) ----------

const EVERY = 3 * 3600000;
let updating = false, failed = 0;

async function update() {
  if (updating) return;
  updating = true; drawAge();
  try {
    const r = await fetch('/local/farm/update', { method: 'POST', headers: { 'X-Hideout': 'farm' } });
    if (!r.ok || !(await r.json()).ok) throw new Error(`HTTP ${r.status}`);
    pending = null;
    const got = await data();
    if (got) { d = got; failed = 0; }
  } catch (e) { console.warn('farm: atualização:', e); failed = Date.now(); }
  updating = false;
  if (!host || !d) return;
  const typed = ui.search?.value, type = ui.type?.value, scroll = scrollY;
  build();
  if (typed || type) { ui.search.value = typed; ui.type.value = type; drawTable(); }
  scrollTo(0, scroll);
}

/** Com a aba Preços aberta, um retrato novo a cada 3 h; depois de uma falha, espera meia hora. */
function keepFresh() {
  if (local && d && !updating && Date.now() - Date.parse(d.snapshots.last) > EVERY && Date.now() - failed > 1800000) update();
}

setInterval(() => { if (ui.age?.isConnected && !host.hidden) { drawAge(); keepFresh(); } }, 60000);
