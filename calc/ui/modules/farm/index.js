// Aba Farm: módulo opcional. Para tirar da página, apague esta pasta (ui/modules/farm) e o nome dela em `MODULES`, em
// js/main.js. Cada parte é um arquivo daqui que exporta { id, label, show(el), refresh?() }; a que não carregar fica fora.
import { h, fill } from '../../js/dom.js';
import { style, load, store, translator } from './common.js';

style('farm.css');
const t = await translator('farm');
const asked = new URLSearchParams(location.search); // antes das partes: a que lê um link limpa o endereço
const PARTS = ['session', 'strategies', 'prices', 'fits', 'sekhemas', 'breach', 'ange-flip'];
const parts = [];
for (const name of PARTS) {
  try { parts.push((await import(`./${name}.js`)).default); } catch (e) { console.warn(`farm: ${name} fora:`, e); }
}

let host = null;
let open = asked.has('breach') && parts.some((p) => p.id === 'breach') ? 'breach' : load('part', 'session');

export const hasPart = (id) => parts.some((p) => p.id === id);
if (asked.get('farm') === 'ange-flip' && hasPart('ange-flip')) open = 'ange-flip';
if (asked.get('farm') === 'sekhemas' && hasPart('sekhemas')) open = 'sekhemas';

function go(id) {
  open = parts.some((p) => p.id === id) ? id : parts[0]?.id;
  store('part', open);
  for (const p of parts) {
    p.button.setAttribute('aria-selected', String(p.id === open));
    p.button.tabIndex = p.id === open ? 0 : -1;
    p.el.hidden = p.id !== open;
  }
  const part = parts.find((p) => p.id === open);
  part?.show(part.el);
}

/** Uma parte abre outra, com um recado (ex.: a estratégia escolhida vai para a sessão). */
addEventListener('farm:open', (e) => { if (host) { go(e.detail.part); parts.find((p) => p.id === open)?.receive?.(e.detail); } });

function build(el) {
  host = el;
  const bar = h('div', { class: 'fm-parts', role: 'tablist', 'aria-label': 'Farm', onkeydown: (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const at = parts.findIndex((p) => p.id === open);
    go(parts[(at + step + parts.length) % parts.length].id);
    parts.find((p) => p.id === open).button.focus();
  } }, parts.map((p) => (p.button = h('button', { type: 'button', role: 'tab', id: `fm-tab-${p.id}`, 'aria-controls': `fm-${p.id}`, onclick: () => go(p.id) }, t(p.label)))));
  fill(host, parts.length > 1 ? bar : null, parts.map((p) => (p.el = h('div', { id: `fm-${p.id}`, class: `fm-part fm-${p.id}`, role: 'tabpanel', 'aria-labelledby': `fm-tab-${p.id}`, hidden: true }))));
}

export default {
  id: 'farm', label: 'Farm', before: 'gabarito',
  show(el) { if (!host) build(el); go(open); },
  refresh() { parts.find((p) => p.id === open)?.refresh?.(); },
};
