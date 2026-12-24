// Gráfico de linhas em SVG, sem biblioteca: eixos, grade, legenda e leitura com o mouse, o dedo ou as setas do teclado.
import { h, fill } from '../../js/dom.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, ...children) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
};

/** Marcas redondas (1, 2 ou 5 vezes uma potência de 10) que cobrem o intervalo. */
export function ticks(lo, hi, count = 5) {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / count, base = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * base).find((x) => x >= raw * 0.999);
  const out = [];
  for (let i = Math.ceil(lo / step - 1e-9); i * step <= hi + step * 1e-9; i += 1) out.push(Number((i * step).toPrecision(12)));
  return out;
}

/**
 * series: [{ name, color, points: [{ x, y }] }], y null = sem dado (a linha se interrompe).
 * xTicks: [{ x, text }]; xText(x) e yText(y): a leitura; axisText(y): o eixo; label: o que o gráfico mostra.
 */
export function lineChart({ series, xTicks, xText, yText, axisText = yText, label, height = 340 }) {
  const box = h('div', { class: 'fc' });
  const plot = h('div', { class: 'fc-plot', tabIndex: 0, role: 'group', 'aria-label': label });
  const tip = h('div', { class: 'fc-tip', hidden: true });
  const said = h('p', { class: 'sr-only', role: 'status' });
  if (series.length > 1) box.append(h('ul', { class: 'fc-legend' }, series.map((x) => h('li', {}, h('i', { style: `background:${x.color}` }), x.name))));
  box.append(plot, said);
  const known = series.flatMap((x) => x.points.filter((p) => p.y != null));
  const xs = [...new Set(series.flatMap((x) => x.points.map((p) => p.x)))].sort((a, b) => a - b);
  let lo = Math.min(...known.map((p) => p.y)), hi = Math.max(...known.map((p) => p.y));
  const room = (hi - lo) * 0.08 || Math.abs(hi) * 0.1 || 1;
  lo = lo >= 0 ? Math.max(0, lo - room) : lo - room; hi += room;
  let at = -1, place = () => {};

  function draw() {
    const w = plot.clientWidth;
    if (!w) return;
    const yMarks = ticks(lo, hi), left = Math.max(...yMarks.map((v) => axisText(v).length)) * 8.5 + 14, right = 14, top = 10, bottom = 30;
    const X = (x) => left + (xs.length > 1 ? (x - xs[0]) / (xs.at(-1) - xs[0]) : 0.5) * (w - left - right);
    const Y = (y) => top + (1 - (y - lo) / (hi - lo)) * (height - top - bottom);
    const svg = s('svg', { width: w, height, 'aria-hidden': 'true' });
    for (const v of yMarks) {
      const text = s('text', { x: left - 9, y: Y(v) + 5, 'text-anchor': 'end' }); text.textContent = axisText(v);
      svg.append(s('line', { x1: left, x2: w - right, y1: Y(v), y2: Y(v), class: 'fc-grid' }), text);
    }
    let free = -Infinity;
    for (const m of xTicks) {
      const half = m.text.length * 4.2, x = Math.min(Math.max(X(m.x), left + half - 8), w - right - half + 8);
      if (x - half < free) continue; // sem espaço: pula a marca em vez de sobrepor
      free = x + half + 14;
      const text = s('text', { x, y: height - 8, 'text-anchor': 'middle' }); text.textContent = m.text;
      svg.append(text);
    }
    for (const one of [...series].reverse()) { // a primeira série fica por cima
      let path = '', open = false;
      for (const p of one.points) {
        if (p.y == null) { open = false; continue; }
        path += `${open ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`; open = true;
      }
      svg.append(s('path', { d: path, class: 'fc-line', stroke: one.color }));
      const end = one.points.findLast((p) => p.y != null);
      if (end) svg.append(s('circle', { cx: X(end.x), cy: Y(end.y), r: 4.5, fill: one.color, class: 'fc-dot' }));
    }
    const hair = s('line', { y1: top, y2: height - bottom, class: 'fc-hair' }), dots = s('g', {});
    svg.append(hair, dots);
    fill(plot, svg, tip);
    place = () => {
      const show = at >= 0;
      tip.hidden = !show; hair.style.display = show ? '' : 'none'; dots.replaceChildren();
      if (!show) return;
      const x = xs[at], px = X(x);
      hair.setAttribute('x1', px); hair.setAttribute('x2', px);
      const rows = series.map((one) => ({ one, y: one.points.find((p) => p.x === x)?.y }));
      for (const { one, y } of rows) if (y != null) dots.append(s('circle', { cx: px, cy: Y(y), r: 5, fill: one.color, class: 'fc-dot' }));
      fill(tip, h('small', {}, xText(x)), rows.map(({ one, y }) => h('p', {}, series.length > 1 ? h('i', { style: `background:${one.color}` }) : null, h('b', {}, yText(y)), series.length > 1 ? h('span', {}, one.name) : null)));
      tip.style.left = `${Math.min(Math.max(px + (px > w / 2 ? -tip.offsetWidth - 14 : 14), 0), w - tip.offsetWidth)}px`;
    };
    place();
    plot.onpointermove = plot.onpointerdown = (e) => {
      const mx = e.clientX - plot.getBoundingClientRect().left;
      let best = 0;
      xs.forEach((x, i) => { if (Math.abs(X(x) - mx) < Math.abs(X(xs[best]) - mx)) best = i; });
      if (best !== at) { at = best; place(); }
    };
  }
  const leave = () => { at = -1; place(); };
  plot.onpointerleave = leave; plot.onblur = leave;
  plot.onkeydown = (e) => {
    const to = { ArrowLeft: at < 0 ? xs.length - 1 : at - 1, ArrowRight: at < 0 ? 0 : at + 1, Home: 0, End: xs.length - 1 }[e.key];
    if (e.key === 'Escape') { leave(); return; }
    if (to === undefined) return;
    e.preventDefault();
    at = Math.min(Math.max(to, 0), xs.length - 1); place();
    said.textContent = tip.innerText.replace(/\s+/g, ' ');
  };
  new ResizeObserver(draw).observe(plot);
  return box;
}
