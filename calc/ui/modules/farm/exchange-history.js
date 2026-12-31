// The chart reads only observed Ange prices. A point is [Unix seconds, native price].
import { h, fill } from '../../js/dom.js';
import { lang, locale } from '../../js/i18n.js';

const label = (pt, en) => lang === 'pt' ? pt : en;
const unitName = { chaos: 'Chaos', div: 'Divine' };
const nf = new Intl.NumberFormat(locale, { maximumSignificantDigits: 5 });
const date = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const when = point => date.format(point[0] * 1000);

export function series(data, unit) {
  return (data?.[unit] ?? []).filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[1] > 0);
}

export function geometry(points, width, height, pad) {
  if (!points.length) return null;
  const values = points.map(p => p[1]);
  const low = Math.min(...values), high = Math.max(...values);
  const start = points[0][0], end = points.at(-1)[0];
  const xy = points.map(([time, value]) => [
    end === start ? width / 2 : pad + (width - 2 * pad) * (time - start) / (end - start),
    high === low ? height / 2 : pad + (height - 2 * pad) * (high - value) / (high - low),
  ]);
  return { low, high, xy };
}

function svg(tag, attrs, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

function plot(points, large = false) {
  const [w, h, pad] = large ? [620, 190, 12] : [62, 24, 4];
  const chart = svg('svg', { viewBox: '0 0 ' + w + ' ' + h, 'aria-hidden': true });
  const geo = geometry(points, w, h, pad);
  const { xy } = geo;
  if (large) for (let i = 0; i < 5; i++) {
    const y = pad + i * (h - 2 * pad) / 4;
    chart.append(svg('line', { x1: pad, x2: w - pad, y1: y, y2: y, stroke: '#443a2e', 'stroke-dasharray': '4 5' }));
  }
  if (xy.length > 1) chart.append(svg('polyline', { points: xy.join(' '), stroke: 'currentColor',
    'stroke-width': large ? 2.5 : 1.6, 'stroke-linejoin': 'round', fill: 'none' }));
  if (large) for (const [cx, cy] of xy) chart.append(svg('circle', { cx, cy, r: 2.8, fill: 'currentColor' }));
  const [cx, cy] = xy.at(-1);
  const cursor = svg('circle', { cx, cy, r: large ? 5 : 2.6, fill: 'currentColor', stroke: '#130f0a' });
  chart.append(cursor);
  return { chart, cursor, ...geo };
}

function expand(name, data, initial, picture) {
  const body = h('div', { class: 'ah-body' });
  const close = h('button', { type: 'button', 'aria-label': label('Fechar', 'Close'), onclick: () => dialog.close() }, '×');
  const dialog = h('dialog', { class: 'ah-dialog', 'aria-label': name, onclose: () => dialog.remove() },
    h('header', {}, picture?.(name, 34), h('strong', {}, name), close), body);
  function render(unit) {
    const pts = series(data, unit);
    const tabs = ['chaos', 'div'].map(u => h('button', { type: 'button', disabled: !series(data, u).length,
      'aria-pressed': String(u === unit), onclick: () => { render(u); body.querySelector('[aria-pressed="true"]').focus(); } }, unitName[u]));
    const market = name === 'Orb of Extraction' ? label('Compra', 'Buy') : label('Venda', 'Sell');
    const { chart, cursor, xy, low, high } = plot(pts, true);
    const value = h('strong', {}), at = h('time', {});
    const slider = h('input', { type: 'range', min: 0, max: pts.length - 1, value: pts.length - 1,
      'aria-label': label('Leitura', 'Reading'), oninput: e => select(Number(e.target.value)) });
    function select(i) {
      cursor.setAttribute('cx', xy[i][0]);
      cursor.setAttribute('cy', xy[i][1]);
      slider.value = i;
      value.textContent = nf.format(pts[i][1]) + ' ' + unitName[unit];
      at.textContent = when(pts[i]);
      slider.setAttribute('aria-valuetext', value.textContent + ' · ' + at.textContent);
    }
    chart.addEventListener('pointermove', e => {
      const rect = chart.getBoundingClientRect();
      const x = 620 * (e.clientX - rect.left) / rect.width;
      select(xy.reduce((best, p, i) => Math.abs(x - p[0]) < Math.abs(x - xy[best][0]) ? i : best, 0));
    });
    select(pts.length - 1);
    fill(body, h('div', { class: 'ah-tabs' }, ...tabs, h('span', {}, 'Ange · ' + market + ' · ' + pts.length + (pts.length === 1 ? label(' leitura', ' reading') : label(' leituras', ' readings')))),
      h('div', { class: 'ah-value' }, value, at), chart,
      pts.length > 1 ? [slider, h('div', { class: 'ah-range' }, h('span', {}, when(pts[0])), h('span', {}, when(pts.at(-1))))] :
        h('p', {}, label('A próxima leitura iniciará a linha.', 'The line starts with the next reading.')),
      h('footer', {}, label('Mínimo ', 'Low ') + nf.format(low) + '   ·   ' + label('Máximo ', 'High ') + nf.format(high) + ' ' + unitName[unit]));
  }
  render(initial);
  document.body.append(dialog);
  dialog.showModal();
}

export function miniHistory(name, data, picture) {
  const unit = series(data, 'chaos').length ? 'chaos' : 'div';
  const pts = series(data, unit);
  const prefix = label('Histórico da Ange', 'Ange history') + ' · ' + name;
  if (!pts.length) return h('span', { class: 'ah-empty', title: prefix + ' · ' + label('Sem leituras', 'No readings') }, '—');
  const title = prefix + ' · ' + nf.format(pts.at(-1)[1]) + ' ' + unitName[unit] + ' · ' + when(pts.at(-1));
  const direction = Math.sign(pts.at(-1)[1] - pts[0][1]);
  return h('button', { type: 'button', class: 'ah-mini', title, 'aria-label': title, 'aria-haspopup': 'dialog',
    dataset: { direction }, onclick: () => expand(name, data, unit, picture) },
    plot(pts).chart, h('small', {}, unit === 'chaos' ? 'C' : 'D'));
}
