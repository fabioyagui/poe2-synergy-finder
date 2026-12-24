// Moedas: o valor de cada uma ao longo da liga, e no mesmo dia das ligas passadas. Faz parte de prices.js.
import { h, fill } from '../../js/dom.js';
import { locale } from '../../js/i18n.js';
import { COINS, load, store, style, translator } from './common.js';
import { lineChart } from './chart.js';

style('coins.css');
const t = await translator('coins');
/** Conferidas para daltonismo e contraste no fundo escuro. A liga de agora é sempre a primeira. */
const COLORS = ['#c98500', '#3987e5', '#d55181'];
const DAY = 86400000, FIRST = 12;
const small = new Intl.NumberFormat(locale, { maximumSignificantDigits: 3 });
const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit' });
const hour = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const amount = (v) => (v == null ? '—' : (v >= 100 ? whole : small).format(v));
const percent = (v) => (v == null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${whole.format(Math.abs(v) * 100)}%`);

let chosen = load('coin', COINS.chaos), mode = load('coin-mode', 'now'), every = false;

/** A série na moeda escolhida: tudo está em divine, então divide pelo preço da moeda de conta no mesmo ponto. */
export const inUnit = (line, base) => line.map((v, i) => (v == null || !base[i] ? null : v / base[i]));

/** Variação em cerca de `days` dias até o último ponto; null quando a linha não chega lá. */
export function moved(line, times, days) {
  const end = line.findLastIndex((v) => v != null);
  if (end < 0) return null;
  const goal = times[end] - days * DAY;
  let best = -1;
  for (let i = 0; i < end; i += 1) if (line[i] != null && (best < 0 || Math.abs(times[i] - goal) < Math.abs(times[best] - goal))) best = i;
  return best < 0 || Math.abs(times[best] - goal) > DAY * 0.5 ? null : line[end] / line[best] - 1;
}

/** `items`: a lista geral (para o volume); `unit`: div, chaos ou ex; `spark`: a linha pequena de prices.js. */
export function drawCoins(el, d, unit) {
  const c = d.coins;
  if (!c?.items?.length) { fill(el); return; }
  const times = c.times.map(Date.parse), name = COINS[unit], short = unit;
  const base = c.items.find((x) => x.name === name);
  const volume = new Map(d.items.map((i) => [i.name, i.vol.at(-1) ?? 0]));
  // A moeda de conta vale sempre 1 nela mesma: sai da lista.
  const list = c.items.filter((x) => x.name !== name).sort((a, b) => (volume.get(b.name) || 0) - (volume.get(a.name) || 0));
  const line = (x) => (base ? inUnit(x.line, base.line) : x.line.map(() => null));
  const one = list.find((x) => x.name === chosen) || list.find((x) => x.name === COINS.chaos) || list[0];
  const past = c.leagues.length > 0 && d.start;
  const view = past && mode === 'past' ? 'past' : 'now';
  const redraw = (focus) => { drawCoins(el, d, unit); if (focus) el.querySelector(focus)?.focus(); };

  const shown = every ? list : list.slice(0, FIRST);
  if (!shown.includes(one)) shown.push(one);
  const rows = shown.map((x) => {
    const values = line(x), week = moved(values, times, 7);
    return h('li', {}, h('button', { type: 'button', 'aria-pressed': String(x === one), onclick: () => { chosen = x.name; store('coin', chosen); redraw('.fk-list [aria-pressed="true"]'); } },
      h('span', {}, x.name), h('b', {}, amount(values.findLast((v) => v != null))), h('em', { class: week > 0.005 ? 'fp-up' : week < -0.005 ? 'fp-down' : '' }, percent(week))));
  });

  const values = line(one), now = values.findLast((v) => v != null);
  const yText = (v) => (v == null ? '—' : `${amount(v)} ${short}`);
  let chart, table;
  if (view === 'now') {
    const points = times.map((x, i) => ({ x, y: values[i] }));
    const days = [...new Set(times.map((x) => new Date(x).setHours(12, 0, 0, 0)))].filter((x) => x >= times[0] && x <= times.at(-1));
    chart = { series: [{ name: d.league, color: COLORS[0], points }], xTicks: days.map((x) => ({ x, text: date.format(x) })), xText: (x) => hour.format(x) };
    table = [[t('Quando'), short], points.filter((p) => p.y != null).reverse().map((p) => [hour.format(p.x), amount(p.y)])];
  } else {
    const all = [[d.league, one.daily, base?.daily], ...c.leagues.map((n, i) => [n, one.past[i], base?.past[i]])]
      .map(([n, v, b], i) => ({ name: n, color: COLORS[i % COLORS.length], points: (b ? inUnit(v, b) : []).map((y, x) => ({ x, y })) })).filter((x) => x.points.some((p) => p.y != null));
    const end = Math.max(0, ...all.map((x) => x.points.length - 1));
    chart = { series: all, xTicks: Array.from({ length: end + 1 }, (_, x) => x).filter((x) => x % (end > 30 ? 10 : 5) === 0).map((x) => ({ x, text: t('dia {0}', x) })), xText: (x) => t('dia {0} de liga', x) };
    table = [[t('Dia'), ...all.map((x) => x.name)], Array.from({ length: end + 1 }, (_, x) => [x, ...all.map((s) => amount(s.points[x]?.y))])];
  }
  const label = t('{0} em {1}', one.name, name);
  const tabs = [['now', t('Esta liga')], ['past', t('Comparar com ligas passadas')]];
  const delta = (days, text) => { const v = moved(values, times, days); return h('div', {}, h('dt', {}, text), h('dd', { class: v > 0.005 ? 'fp-up' : v < -0.005 ? 'fp-down' : '' }, percent(v))); };
  const some = chart.series.length && chart.series.some((x) => x.points.some((p) => p.y != null));
  fill(el, h('h2', {}, t('Valor das moedas')),
    h('div', { class: 'fk' },
      h('div', { class: 'fk-side' }, h('p', { class: 'fk-cols' }, h('span', {}, t('Moeda')), h('span', {}, short), h('span', {}, t('7 dias'))),
        h('ul', { class: 'fk-list' }, rows),
        list.length > FIRST ? h('button', { type: 'button', class: 'fk-more', 'aria-expanded': String(every), onclick: () => { every = !every; redraw('.fk-more'); } }, every ? t('Só as mais negociadas') : t('Ver as {0} moedas', list.length)) : null),
      h('div', { class: 'fk-main' },
        h('header', {}, h('div', {}, h('h3', {}, one.name), h('strong', {}, yText(now))),
          h('dl', {}, delta(1, t('24 h')), delta(3, t('3 dias')), delta(7, t('7 dias'))),
          past ? h('div', { class: 'seg', role: 'group', 'aria-label': t('O que o gráfico mostra') }, tabs.map(([id, text]) => h('button', { type: 'button', 'aria-pressed': String(id === view), 'aria-checked': String(id === view), dataset: { mode: id }, onclick: () => { mode = id; store('coin-mode', id); redraw(`[data-mode="${id}"]`); } }, text))) : null),
        some ? lineChart({ ...chart, yText, axisText: amount, label }) : h('p', { class: 'fp-none' }, t('Sem dado para esta moeda.')),
        h('p', { class: 'hint' }, view === 'now' ? t('Um ponto por retrato; nos dias sem retrato, um ponto por dia do poe.ninja. O eixo não começa em zero.')
          : t('Cada linha é uma liga, um ponto por dia. Duas ligas são pouca amostra: mostram o que já aconteceu, não o que vai acontecer.')),
        some ? h('details', { class: 'fk-table' }, h('summary', {}, t('Ver os números')), h('div', { tabIndex: 0, role: 'region', 'aria-label': label },
          h('table', {}, h('thead', {}, h('tr', {}, table[0].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, table[1].map((r) => h('tr', {}, r.map((x, i) => h(i ? 'td' : 'th', i ? {} : { scope: 'row' }, String(x))))))))) : null)));
}
