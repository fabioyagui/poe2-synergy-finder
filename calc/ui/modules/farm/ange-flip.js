// A Ange tem um livro distinto por par. As estimativas manuais nunca entram nas leituras.
import { h, fill, num, signed } from '../../js/dom.js';
import { lang } from '../../js/i18n.js';
import { HERE, COINS, load, store, style } from './common.js';
import { steps, routes, simulate, equivalent, quote, fxQuote } from './ange-flip-math.js';
import { currencyNames, historicalRows, filterExamples, manualReason } from './ange-flip-examples.js';

const tr = (pt, en) => lang === 'en' ? en : pt;
const units = ['chaos', 'div', 'ex'], bases = Object.values(COINS);
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
const box = (cls, ...children) => h('div', { class: 'af-' + cls }, children);
const small = (...content) => h('small', {}, content);
const button = (label, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, label);
const field = (label, control) => h('label', {}, label, control);
const amount = (value, unit, sign = false) => (sign ? signed(value, true) : num(value, true)) + ' ' + unit;
const pairUnits = [...units, 'ann']; // Annulment só existe no simulador manual.
const coin = (value, onchange, choices = pairUnits) => h('select', { onchange },
  choices.map(u => h('option', { value: u, selected: value === u }, currencyNames[u])));
const isPair = (a, b) => a && b && ['name', 'from', 'to'].every(k => a[k] === b[k]);
const note = (text) => h('p', { class: 'af-note' }, text);
const rate = (from, to, q) => q == null ? '—' : q >= 1 ? '1 ' + to + ' = ' + amount(q, from) : '1 ' + from + ' = ' + amount(1 / q, to);
const age = n => n < 60 ? n + ' s' : Math.floor(n / 60) + ' min ' + n % 60 + ' s';
const stockLabel = status => ({ ok: tr('Lote coberto', 'Stock seen'), short: tr('Estoque insuficiente', 'Low stock'), unknown: tr('Confira o estoque', 'Check stock') }[status]);
const defaults = { name: 'Orb of Annulment', from: 'chaos', to: 'div', unit: 'chaos', min: 0, quantity: 1 };
let prefs = { ...defaults, ...load('ange-flip', {}) };
if (![prefs.from, prefs.to].every(u => pairUnits.includes(u)) || !units.includes(prefs.unit) || prefs.from === prefs.to) prefs = { ...defaults };

let host, data, icons = {}, catalog = [], started, pending = false, error = '', request = 0;
const ui = {};
const target = () => ({ name: prefs.name, from: prefs.from, to: prefs.to });
const icon = name => icons[name] ? h('img', { alt: '', src: new URL('../exchange/art/' + icons[name], HERE).href }) : null;
const item = name => h('span', { class: 'af-item' }, icon(name), name);
const canRead = () => !!data?.flip && !data.old;
const saved = () => store('ange-flip', prefs);
const number = el => Number(el.value.trim().replace(',', '.'));
const indicative = (r, options) => equivalent(data?.flip, r.profit, r.from, prefs.unit, options);
const missing = from => tr('Meça', 'Read') + ' I WANT ' + COINS[prefs.unit] + ' · I HAVE ' + COINS[from];

async function sync(body) {
  if (!local || pending) return;
  const id = ++request;
  pending = !!body;
  try {
    const r = await fetch('/local/farm/exchange', body ? {
      method: 'POST', headers: { 'X-Hideout': 'farm', 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    } : { cache: 'no-store' });
    if (!r.ok) throw Error('HTTP ' + r.status);
    const state = await r.json();
    if (id !== request) return;
    if (state.ok === false) throw Error(state.error || 'Leitor');
    data = state;
    if (body) error = '';
  } catch (e) {
    if (id !== request) return;
    if (!body) data = null;
    error = body ? String(e.message) : '';
  } finally {
    if (id === request) { pending = false; if (ui.result) render(); }
  }
}

function choose({ name = prefs.name, from = prefs.from, to = prefs.to }) {
  const changed = !isPair({ name, from, to }, prefs);
  Object.assign(prefs, { name, from, to });
  ui.name.value = name;
  ui.from.value = from;
  ui.to.value = to;
  if (changed) for (const input of ui.manual) input.value = '';
  saved(); render();
}

const manualHint = route => ({
  currency: tr('O leitor não compara Orb of Annulment. Confira a cotação na Ange.', 'The reader does not compare Orb of Annulment. Check the price at Ange.'),
  level: tr('O leitor agrupa níveis. Confira o nível nas duas ordens.', 'The reader groups levels. Check the level on both orders.'),
  catalog: tr('Item fora do catálogo do leitor. Confira os dois pares na Ange.', 'Item outside the reader catalog. Check both pairs at Ange.')
}[manualReason(route, catalog)]);

function referenceList(info, rows) {
  const search = h('input', { id: 'af-example-search', type: 'search', autocomplete: 'off',
    placeholder: tr('Item ou canal', 'Item or channel'), oninput: update });
  const select = (id, entries) => h('select', { id: 'af-example-' + id, onchange: update },
    entries.map(([value, text]) => h('option', { value }, text)));
  const currencies = key => [['', tr('Todas', 'All')], ...Array.from(new Set(rows.map(r => r[key])), k => [k, currencyNames[k]])];
  const from = select('from', currencies('from')), to = select('to', currencies('to'));
  const sort = select('sort', [['desc', tr('Maior volume', 'Highest volume')], ['asc', tr('Menor volume', 'Lowest volume')], ['name', tr('Nome do item', 'Item name')]]);
  const count = h('output', { class: 'af-example-count', 'aria-live': 'polite' });
  const empty = note(tr('Nenhuma rota. Limpe os filtros para ver a lista completa.', 'No matches. Clear the filters to see all routes.'));
  const list = h('div', { class: 'af-example-list', tabIndex: 0, role: 'region', 'aria-labelledby': 'af-example-title' });
  const reset = button(tr('Limpar', 'Clear'), () => {
    search.value = from.value = to.value = ''; sort.value = 'desc'; update();
  }, 'af-example-clear');
  const date = value => new Date(value).toLocaleDateString(lang === 'en' ? 'en-US' : 'pt-BR', { timeZone: 'UTC' });
  const last = info.snapshots?.last || info.times?.at(-1);
  const stamped = Number.isFinite(Date.parse(last));
  const link = (href, label, cls = '') => h('a', { href, class: cls, target: '_blank', rel: 'noopener noreferrer' }, label);
  const currency = code => h('span', { class: 'af-example-coin' }, icon(code === 'ann' ? 'Orb of Annulment' : COINS[code]), currencyNames[code]);
  const bars = series => {
    if (series.length !== 7 || !series.every(v => Number.isFinite(v) && v >= 0) || !(info.times?.length >= 7)) return null;
    const peak = Math.max(...series) || 1;
    const title = info.times.slice(-7).map((d, i) => date(d) + ' · ' + num(series[i], true) + ' div').join('\n');
    return h('span', { class: 'af-example-bars', title, 'aria-label': title, role: 'img' },
      series.map(v => h('i', { style: 'height:' + (100 * v / peak) + '%' })));
  };
  const nodes = new Map(rows.map(r => {
    const { name, author, from, to, seconds, extra, volume } = r;
    const hint = manualHint(r);
    const stamp = seconds == null ? tr('Descrição', 'Description') : Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    const pick = button([item(name), box('example-pair', currency(from), '→', currency(to)),
      box('example-volume', stamped && volume != null ? [bars(r.series), num(volume, true) + ' div'] : '—')],
      () => choose(r), 'af-example-pick');
    pick.title = hint || tr('Preencher item e moedas', 'Fill item and currencies');
    const evidence = h('details', { class: 'af-example-evidence' },
      h('summary', { title: hint }, hint ? tr('Conferência manual', 'Manual check') : tr(...r.evidence)),
      h('p', {}, manualReason(r, catalog) === 'catalog' ? [hint, ' ', tr(...r.evidence), ' · '] : null,
        tr(...r.note), extra ? [' ', link(extra.href, tr(...extra.label))] : null));
    const node = h('div', { class: 'af-example-row', dataset: { name, from, to, author, volume: volume ?? '' } },
      pick, evidence, link(r.href, author + ' · ' + stamp, 'af-example-source'));
    if (hint) node.classList.add('af-example-manual');
    return [r, node];
  }));
  ui.highlight = () => {
    for (const [row, node] of nodes) {
      const picked = ui.name.value === row.name && isPair(row, prefs);
      node.classList.toggle('af-picked', picked);
      node.firstElementChild.setAttribute('aria-pressed', String(picked));
    }
  };
  function update() {
    const shown = filterExamples(rows, { search: search.value, from: from.value, to: to.value, sort: sort.value });
    for (const [row, node] of nodes) node.hidden = !shown.includes(row);
    fill(list, shown.map(row => nodes.get(row)), rows.filter(row => nodes.get(row).hidden).map(row => nodes.get(row)), empty);
    list.scrollTop = 0;
    empty.hidden = !!shown.length;
    const total = stamped && shown.length && shown.every(r => r.volume != null)
      ? ' · ' + num(shown.reduce((v, r) => v + r.volume, 0), true) + ' div' : '';
    count.textContent = shown.length + tr(' de ', ' of ') + rows.length + tr(' rotas', ' routes') + total;
  }
  update();
  return h('section', { class: 'af-examples', 'aria-labelledby': 'af-example-title' },
    box('example-tools', h('h3', { id: 'af-example-title' }, tr('Rotas históricas', 'Historical routes')),
      field(tr('Buscar', 'Search'), search), field(tr('Comprar com', 'Pay with'), from), field(tr('Vender por', 'Sell for'), to),
      field(tr('Ordenar por', 'Sort by'), sort), reset),
    box('example-stats', count, stamped ? small([info.source, info.league, date(last) + ' ' + new Date(last).toISOString().slice(11, 16) + ' UTC',
      tr('Volume diário em todos os pares · 7 dias em escala própria por item', 'Daily volume across all pairs · 7 days scaled per item')].filter(Boolean).join(' · ')) : null),
    list, small(tr('Clique no item para preencher os campos. Há simulações e vendas parciais. Volume não garante lucro nem liquidez. Confira o lote, o câmbio de volta e o ouro.',
      'Click an item to fill the fields. Some examples are simulations or partial sales. Volume does not guarantee profit or liquidity. Check the lot, return rate and gold.')));
}

function build(info, rows) {
  ui.name = h('input', { list: 'af-catalog', type: 'search', value: prefs.name, autocomplete: 'off',
    onfocus: e => e.target.select(), oninput: e => {
      const name = catalog.find(n => n.toLowerCase() === e.target.value.trim().toLowerCase());
      if (name) choose({ name }); else render();
    } });
  ui.from = coin(prefs.from, e => choose({ from: e.target.value, to: e.target.value === prefs.to ? prefs.from : prefs.to }));
  ui.to = coin(prefs.to, e => choose({ to: e.target.value, from: e.target.value === prefs.from ? prefs.to : prefs.from }));
  ui.unit = coin(prefs.unit, e => { prefs.unit = e.target.value; saved(); render(); }, units);
  const numeric = (name, min, step) => h('input', { type: 'number', min, step, name, value: prefs[name],
    oninput: e => { if (e.target.value && e.target.validity.valid) { prefs[name] = number(e.target); saved(); } render(); },
    onblur: e => { e.target.value = prefs[name]; render(); } });
  ui.qty = numeric('quantity', 1, 1);
  ui.min = numeric('min', 0, 'any');
  ui.start = button('', () => {
    if (!ui.start.disabled && !manualReason(prefs, catalog)) sync({ on: true, lang, flipTarget: target() });
  }, 'af-guide');
  ui.end = button(tr('Voltar à extração', 'Back to extraction'), () => sync({ flipTarget: null }));
  ui.stop = button(tr('Desligar leitor', 'Stop reader'), () => sync({ on: false }));
  ui.status = box('status');
  ui.path = box('path'); ui.result = box('result');
  ui.markets = box('markets'); ui.results = box('results');
  ui.manual = [1, 2, 3].map(() => h('input', { type: 'text', inputMode: 'decimal', placeholder: '0', oninput: manual }));
  ui.labels = ui.manual.map(() => h('span'));
  ui.what = box('what');
  const examples = [];
  for (const type of ['Ritual', 'Breach', 'Currency', 'Essences', 'Fragments']) {
    const hit = ui.catalog.find(i => i.type === type && !['Mirror of Kalandra', "Hinekora's Lock"].includes(i.name));
    if (hit) examples.push(button(item(hit.name), () => choose(hit)));
  }
  fill(host,
    box('head', h('div', {}, h('h2', {}, tr('Flip na Ange', 'Ange flips')), ui.status),
      box('buttons', ui.start, ui.end, ui.stop)),
    box('top', box('controls',
      field(tr('Item da Ange', 'Exchange item'), ui.name),
      h('datalist', { id: 'af-catalog' }, catalog.map(value => h('option', { value }))),
      field(tr('Comprar com', 'Pay with'), ui.from),
      button('⇄', () => choose({ from: prefs.to, to: prefs.from }), 'af-reverse'),
      field(tr('Vender por', 'Sell for'), ui.to),
      field(tr('Lote', 'Quantity'), ui.qty),
      field(tr('Equivalente em', 'Equivalent in'), ui.unit),
      field(tr('Lucro mínimo', 'Minimum profit'), ui.min)),
      box('quick', small(tr('Por volume na categoria', 'By volume in category')), examples)),
    referenceList(info, rows), ui.path, ui.result,
    box('section', h('h3', {}, tr('Cotações diretas da Ange', 'Direct Ange quotes')), ui.markets),
    h('details', { class: 'af-manual' }, h('summary', {}, tr('Simular com preços digitados', 'Try manual prices')),
      box('inputs', ui.manual.map((input, k) => field(ui.labels[k], input)), ui.what),
      small(tr('A simulação usa apenas os três valores digitados e o lote acima.', 'Uses only these three inputs and the selected quantity.'))),
    box('section', h('h3', {}, tr('Rotas que atingem o lucro mínimo', 'Routes that meet the profit target')), ui.results),
    note(tr('Validade de 5 minutos. O custo arredonda para cima e os recebimentos para baixo. Confira o lote e o ouro na Ange antes de enviar a ordem.',
      'Quotes expire in 5 minutes. Costs round up and proceeds round down. Check quantities and gold in Ange before placing an order.')));
  const reverse = host.querySelector('.af-reverse');
  reverse.title = tr('Inverter moedas', 'Swap currencies');
  reverse.setAttribute('aria-label', reverse.title);
  render();
}

function manual() {
  const { from, to, quantity } = prefs;
  const [buy, sell, fx] = ui.manual.map(number);
  ui.labels[0].textContent = tr('Pagar por item', 'Pay per item') + ' · ' + from;
  ui.labels[1].textContent = tr('Receber por item', 'Receive per item') + ' · ' + to;
  ui.labels[2].textContent = '1 ' + to + ' → ' + from;
  const r = valid() ? simulate(buy, sell, fx, quantity) : null;
  fill(ui.what, r ? [amount(r.cost, from) + ' → ' + amount(r.sale, to) + ' → ' + amount(r.returned, from),
    h('b', {}, tr('Simulação', 'Simulation') + ' · ' + amount(r.profit, from, true) + ' (' + signed(r.roi) + '%)')] : '—');
}

function valid() {
  return [ui.qty, ui.min].every(el => el.value !== '' && el.validity.valid) && Number.isSafeInteger(number(ui.qty));
}

function render() {
  const { name, from, to, quantity, unit, min } = prefs, flip = data?.flip || {};
  const options = { now: Date.now() / 1000, ttl: 300, quantity };
  const active = data?.on && data.flipTarget;
  const same = isPair(active, prefs);
  const hint = ui.name.value === name && name ? manualHint(prefs) : '';
  const known = ui.name.value === name && !!name && !hint;
  ui.highlight();
  ui.start.disabled = !known || !canRead() || !!same || pending;
  ui.start.textContent = same ? tr('Guia ativo', 'Guide active') : active ? tr('Atualizar guia', 'Update guide') : tr('Guiar na Ange', 'Guide in Ange');
  ui.end.hidden = !active;
  ui.stop.hidden = !data?.on;
  fill(ui.status, error || (!canRead() ? tr('Leitor local indisponível. Use a simulação manual.', 'Local reader unavailable. Use the manual simulator.')
    : data.error ? tr('Verifique o leitor do jogo.', 'Check the in-game reader.')
    : active ? tr('Guia no jogo', 'In-game guide') + ' · ' + active.name + ' · ' + active.from + ' → ' + active.to
      : tr('Escolha o item e passe o mouse no Market Ratio de cada par.', 'Select an item and hover over Market Ratio for each pair.')));
  manual();
  const all = valid() ? routes(flip, options) : [];
  const match = all.find(r => isPair(r, prefs));
  const titles = [tr('Compra', 'Buy'), tr('Venda', 'Sell'), tr('Câmbio de volta', 'Return exchange')];
  const plan = known ? steps(flip, prefs, options) : [];
  const next = plan.findIndex(p => !p.q);
  fill(ui.path, known ? plan.map(({ want, have, q }, k) => {
    const price = !q ? tr('Medir na Ange', 'Read in Ange') : k === 2 ? rate(from, to, q.price) : amount(q.price, k ? to : from) + tr(' por item', ' each');
    const stock = !q ? tr('Passe o mouse no Market Ratio', 'Hover over Market Ratio') :
      [age(Math.max(0, Math.ceil(options.now - q.at))), q.stock == null ? tr('Estoque desconhecido', 'Unknown stock') :
        tr('Estoque visto', 'Stock seen') + ' ' + num(q.stock) + (k === 2 ? ' ' + to : '')].join(' · ');
    return box('step' + (k === next ? ' af-next' : ''),
      h('h3', {}, h('span', {}, k + 1), titles[k]),
      box('side', h('b', {}, 'I WANT'), item(want)), box('side', h('b', {}, 'I HAVE'), item(have)),
      h('strong', {}, price), small(stock));
  }) : null);
  if (hint) fill(ui.result, h('b', {}, tr('Conferência manual', 'Manual check')), hint);
  else if (!valid() || !known) fill(ui.result, !valid() ? tr('Informe um lote inteiro positivo e um lucro mínimo válido.', 'Enter a valid quantity and profit target.') :
    tr('Escolha um item da lista para ver as cotações.', 'Select a listed item to see live quotes.'));
  else if (!match) fill(ui.result, h('b', {}, (3 - plan.filter(p => !p.q).length) + '/3 · ' + tr('Preços válidos', 'Valid quotes')),
    tr('Falta medir ou reconferir', 'Read or recheck') + ' · ' + titles.filter((_, k) => !plan[k].q).join(' + '));
  else {
    const equiv = indicative(match, options);
    const meets = equiv != null && equiv >= min && match.profit > 0 && match.stock === 'ok';
    const why = !match.returned ? tr('Lote pequeno demais', 'Lot too small') : match.stock !== 'ok' ? stockLabel(match.stock) :
      equiv == null ? missing(from) : match.profit <= 0 ? tr('Sem lucro', 'No profit') :
        meets ? tr('Meta atingida antes do ouro', 'Target met before gold') : tr('Abaixo da meta', 'Below target');
    fill(ui.result, box('flow', amount(match.cost, from) + ' → ' + amount(match.sale, to) + ' → ' + amount(match.returned, from),
      small(tr('Custo → venda → retorno estimado', 'Cost → sale → estimated return'))),
      h('strong', { class: meets ? 'af-up' : match.profit < 0 ? 'af-down' : '' },
        amount(match.profit, from, true) + ' (' + signed(match.roi) + '%)',
        equiv == null || unit === from ? null : small('≈ ' + amount(equiv, unit, true))),
      h('div', {}, why, match.profit <= 0 && match.minQuantity ?
        small(tr('Primeiro lote positivo', 'First profitable lot') + ' · ' + match.minQuantity) : null));
  }
  const fmt = q => q ? num(q.price, true) : '—';
  fill(ui.markets, units.map(u => box('market', item(COINS[u]), small(
    tr('Compra ', 'Buy ') + fmt(known && quote(flip, name, u, 'buy', options)) + '  ·  ' +
    tr('Venda ', 'Sell ') + fmt(known && quote(flip, name, u, 'sell', options))))),
    [['div', 'chaos'], ['div', 'ex'], ['chaos', 'ex']].map(([a, b]) => box('market',
      '1 ' + a + ' → ' + fmt(fxQuote(flip, b, a, options)) + ' ' + b,
      small('1 ' + b + ' → ' + fmt(fxQuote(flip, a, b, options)) + ' ' + a))));
  const comparable = all.map(r => ({ ...r, eq: indicative(r, options) }));
  const good = comparable.filter(r => r.eq != null && r.eq >= min && r.profit > 0 && r.stock === 'ok')
    .sort((a, b) => b.eq - a.eq || b.roi - a.roi);
  const awaiting = comparable.filter(r => r.profit > 0 && (r.eq == null || r.stock !== 'ok'));
  const summary = tr('Rotas medidas', 'Routes measured') + ' ' + all.length + ' · ' + awaiting.length + tr(' com estoque ou câmbio a conferir', ' pending stock or FX checks');
  fill(ui.results, small(summary), good.length ? good.map(r => box('route',
    button(item(r.name), () => choose(r)),
    amount(r.cost, r.from) + ' → ' + amount(r.sale, r.to) + ' → ' + amount(r.returned, r.from),
    h('b', { class: 'af-up' }, (unit === r.from ? '' : '≈ ') + amount(r.eq, unit, true)),
    signed(r.roi) + '%', small(age(r.age)))) :
    note(tr('Nenhuma rota com lucro e estoque suficientes. Meça os dois lados dos pares para comparar até seis direções.',
      'No routes with enough profit and stock. Read both sides of each pair to compare up to six directions.')),
    awaiting.slice(0, 8).map(r => box('check', button(item(r.name), () => choose(r)), r.from + ' → ' + r.to,
      r.eq == null ? missing(r.from) : stockLabel(r.stock))));
}

async function start() {
  style('ange-flip.css');
  const json = path => fetch(new URL(path, HERE)).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  const [info, art] = await Promise.all([json('data/prices.json'), json('../exchange/art/index.json'), sync()]);
  icons = art;
  const excluded = new Set([...bases, ...(data?.flipExcluded || [])]);
  ui.catalog = (info.items || []).filter(i => !('count' in i) && !excluded.has(i.name) && !/\(Level /i.test(i.name))
    .sort((a, b) => (b.vol?.at(-1) || 0) - (a.vol?.at(-1) || 0));
  catalog = ui.catalog.map(i => i.name).sort();
  const rows = historicalRows(info);
  if (!catalog.includes(prefs.name) && !rows.some(row => row.name === prefs.name)) prefs.name = catalog[0] || '';
  build(info, rows);
  if (local) setInterval(() => { if (host.offsetParent && !document.hidden) sync(); }, 3000);
}

export default {
  id: 'ange-flip', label: 'Flip · Ange',
  async show(el) {
    host = el;
    if (!started) { fill(host, note(tr('Carregando a Ange…', 'Loading Ange…'))); started = start(); }
    else if (ui.result) await sync();
    return started;
  },
};
