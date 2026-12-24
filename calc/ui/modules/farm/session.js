// Farm · Sessão: cronômetro, custo, o que caiu e lucro por hora medido. Tudo fica neste navegador (localStorage).
// `current` é a sessão aberta e sobrevive a fechar a página; `sessions` é o histórico, que a parte Estratégias também lê.
import { h, fill, num, signed } from '../../js/dom.js';
import { locale } from '../../js/i18n.js';
import { state, describe } from '../../js/state.js';
import { COINS, load, store, style, translator } from './common.js';
import { number, elapsed, convert, lineValue, totals, perHour, rounds, median, finish, merge, valid, toFinder } from './session-math.js';

style('session.css');
const t = await translator('session');
const SHORT = { div: 'div', chaos: 'chaos', ex: 'ex' };
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' });
const maps = (n) => (n === 1 ? t('1 mapa') : t('{0} mapas', n));
const money = (v, coin) => (v == null ? '—' : `${num(v)} ${SHORT[coin]}`);
const clock = (ms) => { const s = Math.floor(ms / 1000), p = (n) => String(n).padStart(2, '0'); return `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`; };

let root = null, el = {}, now = load('current', null), past = load('sessions', []).filter(valid);
let timer = 0, removed = null, chosen = '';

function save() {
  const kept = store('current', now);
  if (el.warn) el.warn.hidden = kept;
}
/** Grava o histórico em cima do que está guardado agora: outra aba pode ter terminado uma sessão. */
function savePast(change) {
  past = change(merge(load('sessions', []).filter(valid), []));
  const kept = store('sessions', past);
  if (el.warn) el.warn.hidden = kept;
  return kept;
}

const field = (label, input, note) => h('label', { class: 'fe-field' }, h('span', {}, label), input, note ? h('small', {}, note) : null);
const numeric = (value, onchange, attrs = {}) => h('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', value: value == null ? '' : String(value).replace('.', locale === 'pt-BR' ? ',' : '.'), onchange, ...attrs });
const coinSelect = (value, onchange, label) => h('select', { onchange, 'aria-label': label }, Object.keys(COINS).map((c) => h('option', { value: c, selected: c === value }, SHORT[c])));
const seg = (value, onpick, label) => h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, Object.entries(COINS).map(([c, name]) => h('button', {
  type: 'button', role: 'radio', 'aria-checked': String(c === value), title: name, onclick: () => onpick(c) }, SHORT[c])));

async function priceOf(name) {
  try { return await (await import('./prices.js')).priceOf(name); } catch { return null; }
}

// ---------- antes de começar ----------

function drawSetup() {
  const last = past[0];
  const known = [...new Set([...past.map((s) => s.strategy), ...load('strategies', []).map((s) => s.name || s.nome).filter(Boolean)])];
  let coin = last?.coin || 'div';
  const f = {
    strategy: h('input', { type: 'text', required: true, maxLength: 120, value: chosen || last?.strategy || '', placeholder: t('ex.: Breach em mapa T15'), autocomplete: 'off' }),
    league: h('input', { type: 'text', required: true, maxLength: 60, value: last?.league || '', autocomplete: 'off' }),
    build: h('input', { type: 'text', maxLength: 120, value: describe(state.build), autocomplete: 'off' }),
  };
  f.strategy.setAttribute('list', 'feKnown');
  const coins = h('div');
  const pick = (c) => { coin = c; fill(coins, seg(c, pick, t('Moeda da conta'))); };
  pick(coin);
  if (!last) priceOf('Chaos Orb').then((p) => { if (p?.league && !f.league.value) f.league.value = p.league; });
  fill(el.now, h('form', { class: 'fe-setup', onsubmit: (e) => {
    e.preventDefault();
    now = { id: uid(), strategy: f.strategy.value.trim(), league: f.league.value.trim(), build: f.build.value.trim(), coin, rates: { ...(last?.rates || {}) }, ran: 0, since: Date.now(), marks: [], entries: [] };
    // O custo por mapa da última sessão da mesma estratégia já entra: só o preço pode ter mudado.
    const same = past.find((s) => s.strategy.toLowerCase() === now.strategy.toLowerCase());
    if (same) now.entries = same.entries.filter((x) => x.kind === 'cost' && x.each).map((x) => ({ ...x, id: uid() }));
    chosen = '';
    save(); draw(); fillRates();
  } },
  h('h2', {}, t('Nova sessão')),
  h('p', { class: 'fe-lead' }, t('Marque o tempo, o que gastou e o que caiu. O lucro por hora sai do que você mediu, não de estimativa.')),
  field(t('Estratégia'), f.strategy), h('datalist', { id: 'feKnown' }, known.map((n) => h('option', { value: n }))),
  h('div', { class: 'fe-two' }, field(t('Liga'), f.league), field(t('Build'), f.build)),
  h('div', { class: 'fe-field' }, h('span', {}, t('Moeda da conta')), coins),
  h('button', { type: 'submit', class: 'primary fe-start' }, t('Começar'))));
}

/** Cotação do dia para as moedas que faltam. A que a pessoa digitou não muda. */
async function fillRates() {
  const s = now;
  for (const [coin, name] of [['chaos', COINS.chaos], ['ex', COINS.ex]]) {
    const p = await priceOf(name);
    if (now !== s || !p?.value || s.typed?.[coin]) continue;
    s.rates[coin] = Math.round((1 / p.value) * 100) / 100;
    s.ratesAt = p.at; s.ratesLeague = p.league;
  }
  if (now === s && el.rates) { save(); drawRates(); drawLines(); tick(); }
}

// ---------- sessão aberta ----------

function drawOpen() {
  el.clock = h('strong', { class: 'fe-clock', role: 'timer' });
  el.play = h('button', { type: 'button', onclick: toggle });
  el.count = h('strong'); el.unit = h('span'); el.lap = h('small'); el.gain = h('strong', { class: 'fe-gain' }); el.sum = h('small');
  el.undoMap = h('button', { type: 'button', class: 'ghost', onclick: () => { now.marks.pop(); save(); drawLines(); tick(); } }, t('Tirar 1'));
  el.rates = h('div', { class: 'fe-rates' }); el.cost = h('div'); el.loot = h('div'); el.notice = h('p', { class: 'fe-notice', role: 'status' });
  fill(el.now,
    h('header', { class: 'fe-title' }, h('h2', {}, now.strategy), h('p', {}, [now.league, now.build].filter(Boolean).join(' · '))),
    h('div', { class: 'fe-board' },
      h('section', { 'aria-label': t('Tempo') }, el.clock, h('div', { class: 'fe-row' }, el.play)),
      h('section', { 'aria-label': t('Mapas') }, h('span', { class: 'fe-big' }, el.count, el.unit), el.lap,
        h('div', { class: 'fe-row' }, h('button', { type: 'button', onclick: addMap }, t('Terminei um mapa')), el.undoMap)),
      h('section', { 'aria-label': t('Lucro por hora') }, el.gain, el.sum,
        h('div', { class: 'fe-row' }, h('button', { type: 'button', class: 'primary', onclick: end }, t('Terminar')), h('button', { type: 'button', class: 'ghost', onclick: discard }, t('Descartar'))))),
    el.notice, el.rates,
    h('div', { class: 'fe-lists' },
      h('section', {}, h('h3', {}, t('O que gastou')), el.cost), h('section', {}, h('h3', {}, t('O que caiu')), el.loot)));
  el.costForm = lineForm('cost'); el.lootForm = lineForm('loot');
  drawRates(); drawLines(); tick();
}

function toggle() {
  if (now.since == null) now.since = Date.now();
  else { now.ran = elapsed(now); now.since = null; }
  save(); tick();
}

function addMap() {
  now.marks.push(elapsed(now));
  save(); drawLines(); tick();
}

function drawRates() {
  const rate = (coin) => field(t('1 div em {0}', SHORT[coin]), numeric(now.rates[coin], (e) => {
    const v = number(e.target.value);
    if (v) now.rates[coin] = v; else delete now.rates[coin];
    now.typed = { ...now.typed, [coin]: true };
    save(); drawLines(); tick();
  }));
  const at = now.ratesAt && new Date(now.ratesAt);
  const other = now.ratesLeague && now.ratesLeague !== now.league;
  fill(el.rates, rate('chaos'), rate('ex'), h('small', {}, at && !Number.isNaN(+at)
    ? t('Cotação do poe.ninja de {0}, liga {1}. Mude se for outra agora.', at.toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }), now.ratesLeague || '—') + (other ? ` ${t('A sua sessão é em outra liga.')}` : '')
    : t('Só é preciso quando você anota preços em mais de uma moeda.')));
}

/** O formulário fica o mesmo entre um item e outro, para dar para digitar em sequência. */
function lineForm(kind) {
  const cost = kind === 'cost';
  const name = h('input', { type: 'text', required: true, maxLength: 80, autocomplete: 'off', 'aria-label': t('Item'), placeholder: t('Item') });
  const qty = numeric(1, null, { 'aria-label': t('Quantidade'), class: 'fe-num' });
  const price = numeric(null, null, { 'aria-label': t('Preço de cada um'), placeholder: t('preço'), class: 'fe-num' });
  const coin = coinSelect(now.coin, null, t('Moeda'));
  const flag = h('input', { type: 'checkbox', checked: cost });
  const note = h('small', { class: 'fe-from', role: 'status' });
  name.setAttribute('list', `feItems-${kind}`);
  const names = h('datalist', { id: `feItems-${kind}` });
  el[`${kind}Names`] = names;
  let from = null, asked = 0;
  price.addEventListener('input', () => { from = null; note.textContent = ''; });
  name.addEventListener('change', async () => {
    const typed = name.value.trim(), turn = ++asked;
    if (!typed || (price.value && !from)) return;
    const p = await priceOf(typed);
    if (turn !== asked || name.value.trim() !== typed || (price.value && !from)) return;
    if (p?.value == null) { if (from) price.value = ''; from = null; note.textContent = ''; return; }
    const inCoin = convert(p.value, 'div', now.coin, now.rates);
    const v = inCoin ?? p.value;
    coin.value = inCoin == null ? 'div' : now.coin;
    price.value = String(Number(v.toPrecision(4))).replace('.', locale === 'pt-BR' ? ',' : '.');
    from = p;
    const at = new Date(p.at);
    note.textContent = t('Preço do poe.ninja de {0}, liga {1}.', Number.isNaN(+at) ? '—' : at.toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }), p.league || '—');
  });
  return h('form', { class: 'fe-add', onsubmit: (e) => {
    e.preventDefault();
    const q = number(qty.value), p = number(price.value);
    if (!q || (price.value.trim() && p == null)) { note.textContent = t('Use só números na quantidade e no preço.'); (q ? price : qty).focus(); return; }
    now.entries.push({ id: uid(), kind, name: name.value.trim(), qty: q, price: p, coin: coin.value, ...(cost ? { each: flag.checked } : { stuck: flag.checked }) });
    asked += 1; from = null;
    name.value = ''; qty.value = '1'; price.value = ''; note.textContent = ''; if (!cost) flag.checked = false;
    save(); drawLines(); tick(); name.focus();
  } }, names, h('div', { class: 'fe-fields' }, qty, name, price, coin, h('button', { type: 'submit' }, t('Somar'))),
  h('div', { class: 'fe-under' }, h('label', {}, flag, cost ? t('gasto em cada mapa') : t('parado: ninguém comprou')), note));
}

function drawLines() {
  for (const kind of ['cost', 'loot']) {
    const list = now.entries.filter((e) => e.kind === kind);
    fill(el[`${kind}Names`], [...new Set(past.flatMap((s) => s.entries.filter((e) => e.kind === kind).map((e) => e.name)))].slice(0, 200).map((n) => h('option', { value: n })));
    const rows = list.map((e) => {
      const v = lineValue(e, now);
      const each = e.each ? ` × ${maps(now.marks.length)}` : '';
      return h('li', { class: e.stuck ? 'fe-stuck' : '' },
        h('span', {}, `${num(e.qty)} × ${e.name}`, h('small', {}, e.price == null ? t('sem preço: não entra na conta') : `${money(e.price, e.coin)}${each}${v == null ? ` · ${t('falta a cotação de {0}', SHORT[e.coin === 'div' ? now.coin : e.coin])}` : ''}`)),
        h('b', {}, money(v, now.coin)),
        kind === 'loot' ? h('button', { type: 'button', class: 'ghost', 'aria-pressed': String(Boolean(e.stuck)), onclick: () => { e.stuck = !e.stuck; save(); drawLines(); tick(); } }, e.stuck ? t('Vendeu') : t('Parado')) : null,
        h('button', { type: 'button', class: 'ghost', 'aria-label': t('Tirar {0}', e.name), onclick: () => { now.entries = now.entries.filter((x) => x !== e); save(); drawLines(); tick(); } }, '×'));
    });
    const form = el[`${kind}Form`];
    let ul = el[`${kind}List`];
    if (!ul || !el[kind].contains(ul)) { ul = el[`${kind}List`] = h('ul', { class: 'fe-lines' }); fill(el[kind], form, ul); }
    fill(ul, rows.length ? rows : h('li', { class: 'fe-none' }, kind === 'cost' ? t('Nada ainda. Ex.: Waystone, Tablet, entrada de chefe.') : t('Nada ainda. Anote o que você vende, no preço em que vende.')));
  }
}

function tick() {
  if (!now || !el.clock) return;
  const ms = elapsed(now), sum = totals(now), rate = perHour(sum.profit, ms), laps = rounds(now), going = now.since != null;
  el.clock.textContent = clock(ms);
  el.clock.classList.toggle('fe-paused', !going);
  el.play.textContent = going ? t('Pausar') : t('Continuar');
  el.count.textContent = String(now.marks.length);
  el.unit.textContent = ` ${now.marks.length === 1 ? t('mapa') : t('mapas')}`;
  el.undoMap.disabled = !now.marks.length;
  el.lap.textContent = laps.length ? t('média {0} · este {1}', clock(now.marks.at(-1) / laps.length), clock(ms - now.marks.at(-1))) : t('este {0}', clock(ms));
  // Nos primeiros minutos a taxa oscila demais para dizer alguma coisa.
  const early = ms < 300000;
  el.gain.textContent = !sum.cost && !sum.revenue ? '—' : early ? money(sum.profit, now.coin) : `${signed(rate)} ${SHORT[now.coin]}/h`;
  el.gain.classList.toggle('fe-minus', sum.profit < 0);
  el.sum.textContent = `${early ? t('lucro até agora; por hora a partir de 5 min') : t('lucro {0}', money(sum.profit, now.coin))}${sum.stuck ? ` · ${t('parado {0}', money(sum.stuck, now.coin))}` : ''}`;
  el.notice.textContent = sum.unpriced.length ? t('{0} item(ns) sem preço ou sem cotação ficam fora da conta.', sum.unpriced.length) : '';
}

function ask(...content) { fill(el.dialog, ...content); el.dialog.showModal(); }

function discard() {
  ask(h('h2', {}, t('Descartar esta sessão?')), h('p', {}, t('O tempo e os itens anotados somem. O histórico não muda.')),
    h('div', { class: 'fe-row' }, h('button', { type: 'button', onclick: () => el.dialog.close() }, t('Voltar')),
      h('button', { type: 'button', class: 'primary', onclick: () => { el.dialog.close(); now = null; save(); draw(); } }, t('Descartar'))));
}

function end() {
  if (now.since != null) toggle();
  const sum = totals(now), mins = Math.max(0.1, Math.round(elapsed(now) / 6000) / 10);
  const minutes = numeric(mins, null, { required: true });
  const source = h('input', { type: 'text', required: true, maxLength: 120, value: t('preço em que vendi, {0}', today()) });
  const notes = h('textarea', { rows: 3, maxLength: 1000 });
  const error = h('p', { class: 'error-text', role: 'alert' }), rate = h('strong', { class: 'fe-gain' });
  const show = () => { const m = number(minutes.value); rate.textContent = m ? `${signed(perHour(sum.profit, m * 60000))} ${SHORT[now.coin]}/h` : '—'; rate.classList.toggle('fe-minus', sum.profit < 0); };
  minutes.addEventListener('input', show); show();
  ask(h('form', { onsubmit: (e) => {
    e.preventDefault();
    const m = number(minutes.value);
    if (!m) { error.textContent = t('Escreva a duração em minutos.'); minutes.focus(); return; }
    const done = finish(now, { minutes: m, source: source.value.trim(), notes: notes.value.trim(), date: today() });
    if (!savePast((all) => merge(all, [done]))) { past = past.filter((x) => x.id !== done.id); error.textContent = t('O navegador não deixou guardar. A sessão continua aberta.'); return; }
    el.dialog.close(); now = null; save(); draw();
  } }, h('h2', {}, t('Terminar a sessão')), rate,
  h('p', { class: 'hint' }, t('Receita {0}, custo {1}.', money(sum.revenue, now.coin), money(sum.cost, now.coin)), sum.stuck ? ` ${t('Fora da conta: {0} parados.', money(sum.stuck, now.coin))}` : '', sum.unpriced.length ? ` ${t('{0} item(ns) sem preço ou sem cotação ficam fora da conta.', sum.unpriced.length)}` : ''),
  field(t('Duração em minutos'), minutes, t('Corrija se o relógio correu com você parado.')),
  field(t('De onde vêm os preços'), source), field(t('Notas'), notes), error,
  h('div', { class: 'fe-row' }, h('button', { type: 'button', onclick: () => el.dialog.close() }, t('Voltar')), h('button', { type: 'submit', class: 'primary' }, t('Guardar no histórico')))));
}

// ---------- histórico ----------

function drawPast() {
  const groups = new Map();
  for (const s of past) if (s.perHour != null) {
    const key = [s.strategy.toLowerCase(), s.league, s.coin].join('|');
    (groups.get(key) || groups.set(key, []).get(key)).push(s);
  }
  const ranking = [...groups.values()].map((g) => ({ g, mid: median(g.map((s) => s.perHour)) }))
    .sort((a, b) => a.g[0].coin.localeCompare(b.g[0].coin) || b.mid - a.mid);
  const tools = h('div', { class: 'fe-row fe-tools' },
    past.length ? h('button', { type: 'button', onclick: download }, t('Baixar cópia')) : null,
    h('button', { type: 'button', onclick: () => el.file.click() }, t('Abrir cópia')),
    past.length ? h('button', { type: 'button', onclick: copyRows }, t('Copiar para o Finder')) : null);
  fill(el.past, h('div', { class: 'fe-head' }, h('h2', {}, t('Histórico')), tools), el.said,
    !past.length ? h('p', { class: 'hint' }, t('As sessões terminadas aparecem aqui, com o lucro por hora de cada uma. Ficam só neste navegador: baixe uma cópia para levar a outro.')) : [
      h('div', { class: 'fe-scroll', tabIndex: 0, role: 'region', 'aria-label': t('Lucro por estratégia') }, h('table', {}, h('thead', {}, h('tr', {}, [t('Estratégia'), t('Lucro por hora (mediana)'), t('Menor e maior'), t('Sessões')].map((x) => h('th', { scope: 'col' }, x)))),
        h('tbody', {}, ranking.map(({ g, mid }) => h('tr', {}, h('th', { scope: 'row' }, g[0].strategy, h('small', {}, g[0].league)),
          h('td', { class: mid < 0 ? 'fe-minus' : 'fe-plus' }, `${signed(mid)} ${SHORT[g[0].coin]}/h`), h('td', {}, g.length > 1 ? `${num(Math.min(...g.map((s) => s.perHour)))} – ${num(Math.max(...g.map((s) => s.perHour)))}` : '—'),
          h('td', {}, g.length === 1 ? t('1: só uma amostra') : g.length < 3 ? t('{0}: ainda poucas', g.length) : g.length)))))),
      h('h3', {}, t('Todas as sessões')),
      h('div', { class: 'fe-all' }, past.slice(0, el.more).map((s) => h('details', {},
        h('summary', {}, h('span', {}, s.strategy, h('small', {}, `${day(s.date)} · ${s.league}`)), h('span', {}, `${num(s.minutes)} min${s.rounds ? ` · ${maps(s.rounds)}` : ''}`),
          h('b', { class: s.perHour < 0 ? 'fe-minus' : 'fe-plus' }, `${signed(s.perHour)} ${SHORT[s.coin]}/h`)),
        h('div', { class: 'fe-detail' }, h('p', {}, t('Receita {0}, custo {1}.', money(s.revenue, s.coin), money(s.cost, s.coin)), s.stuck ? ` ${t('Fora da conta: {0} parados.', money(s.stuck, s.coin))}` : ''),
          s.unpriced ? h('p', {}, t('{0} item(ns) sem preço ou sem cotação ficam fora da conta.', s.unpriced)) : null,
          h('p', { class: 'hint' }, [s.build, s.source].filter(Boolean).join(' · ')), s.notes ? h('p', {}, s.notes) : null,
          s.entries.length ? h('ul', {}, s.entries.map((e) => h('li', {}, `${e.kind === 'cost' ? '−' : '+'} ${num(e.qty)} × ${e.name}${e.each ? ` × ${maps(s.rounds)}` : ''}`, h('small', {}, e.price == null ? t('sem preço') : money(e.price, e.coin))))) : null,
          h('button', { type: 'button', class: 'ghost', onclick: () => remove(s) }, t('Apagar sessão')))))),
      past.length > el.more ? h('button', { type: 'button', onclick: () => { el.more += 30; drawPast(); } }, t('Mostrar mais')) : null]);
}

function say(text, ...more) { fill(el.said, text, ...more); }

function remove(s) {
  removed = s;
  savePast((all) => all.filter((x) => x.id !== s.id));
  drawPast();
  say(t('Sessão apagada.'), ' ', h('button', { type: 'button', onclick: () => { savePast((all) => merge(all, [removed])); say(''); drawPast(); } }, t('Desfazer')));
}

function download() {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ hideout: 'farm-sessions', sessions: past }, null, 1)], { type: 'application/json' }));
  h('a', { href: url, download: `hideout-farm-${today()}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function openFile(file) {
  try {
    const list = JSON.parse(await file.text())?.sessions;
    const good = Array.isArray(list) ? list.filter(valid) : [];
    if (!good.length) throw new Error('vazio');
    const before = past.length;
    savePast((all) => merge(all, good)); drawPast();
    say(t('{0} sessões no arquivo, {1} novas aqui.', good.length, past.length - before));
  } catch { say(t('Este arquivo não é uma cópia de sessões do Hideout.')); }
}

async function copyRows() {
  try { await navigator.clipboard.writeText(toFinder(past)); say(t('Copiado. Cole no fim da tabela em private/farm/sessoes.md.')); } catch { say(t('O navegador não deixou copiar.')); }
}

// ---------- montagem ----------

function draw() {
  clearInterval(timer);
  el.clock = null; el.costList = null; el.lootList = null;
  if (now) { drawOpen(); timer = setInterval(tick, 1000); } else drawSetup();
  drawPast();
}

function build(host) {
  root = host;
  el = { now: h('section', { class: 'fe-now' }), past: h('section', { class: 'fe-past' }), said: h('p', { class: 'fe-said', role: 'status' }), dialog: h('dialog', { class: 'fe-dialog' }), more: 30,
    warn: h('p', { class: 'error-text', role: 'alert', hidden: true }, t('Este navegador não está guardando os dados: ao fechar a página, a sessão some.')),
    file: h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: (e) => { if (e.target.files[0]) openFile(e.target.files[0]); e.target.value = ''; } }) };
  fill(host, el.warn, el.now, el.past, el.dialog, el.file);
  addEventListener('storage', (e) => {
    if (e.key === 'calc-ui:farm:sessions') { past = load('sessions', []).filter(valid); drawPast(); }
    if (e.key === 'calc-ui:farm:current') { now = load('current', null); draw(); }
  });
  draw();
}

export default {
  id: 'session', label: 'Sessão',
  show(host) { if (!root) build(host); else if (!now && !el.now.querySelector('input').value.trim()) drawSetup(); },
  /** Vem da parte Estratégias. Com uma sessão aberta, ela não se perde: só avisa. */
  receive({ strategy }) {
    if (now) { say(t('Já existe uma sessão aberta. Termine ou descarte antes de começar outra.')); return; }
    chosen = strategy || ''; drawSetup();
  },
};
