// Read the same normal (l) and Bonded (b) lines as the Equipment picker, without touching trade.
import { h, fill } from '../../js/dom.js';
import { augmentLines } from './extraction-combos.js';
import { historyHint } from './exchange-history.js';

let gear, active, tip;
const getGear = () => gear ??= fetch(new URL('../../data/index/gear.json', import.meta.url))
  .then(r => r.ok ? r.json() : Promise.reject(new Error('gear')))
  .then(d => new Map(d.runes.map(r => [r.n, r.s]))).catch(() => { gear = null; return new Map(); });

function hide() {
  if (!active) return;
  active.removeAttribute('aria-describedby');
  active = null;
  tip.remove();
  window.removeEventListener('scroll', hide, true);
  window.removeEventListener('resize', hide);
  document.removeEventListener('keydown', escape);
}
function escape(e) { if (e.key === 'Escape') hide(); }

export function hintFor(el, name, count, t, picture, price) {
  el.classList.add('ax-hint');
  if (el.tabIndex < 0) el.tabIndex = 0;
  const leave = () => { if (active === el) hide(); };
  async function show() {
    hide();
    active = el;
    tip ??= h('aside', { id: 'ax-effect', class: 'ax-effect', role: 'tooltip' });
    const index = await getGear();
    if (active !== el || !el.isConnected) return;
    const lines = augmentLines(index.get(name) ?? {}, count);
    const section = bonded => {
      const group = lines.filter(l => l.bonded === bonded);
      return h('section', { class: bonded ? 'ax-bonded' : '' },
        h('strong', {}, bonded ? 'Bonded' : t('Efeito no item')),
        group.length ? group.map(l => h('div', {}, h('b', {}, l.slots.join(' / ')),
          h('span', {}, l.total, count > 1 ? h('small', {}, t('Cada um · {0}', l.line)) : null))) :
          h('small', {}, t('Sem efeito cadastrado')));
    };
    fill(tip, h('header', {}, picture(name, 38),
      h('div', {}, h('strong', {}, count > 1 ? count + ' × ' + name : name),
        price ? h('small', {}, t('Preço unitário · {0}', price)) : null)),
      historyHint(el.nextElementSibling) ?? historyHint(el.closest('.au-card')?.querySelector('.ah-mini')),
      lines.length ? [section(false), section(true)] : h('small', {}, t('Sem efeito cadastrado')));
    document.body.append(tip);
    el.setAttribute('aria-describedby', tip.id);
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, height = tip.offsetHeight;
    const left = r.right + w + 18 < innerWidth ? r.right + 10 : r.left - w - 10;
    tip.style.left = Math.max(8, Math.min(left, innerWidth - w - 8)) + 'px';
    tip.style.top = Math.max(8, Math.min(r.top - 32, innerHeight - height - 8)) + 'px';
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    document.addEventListener('keydown', escape);
  }
  el.addEventListener('mouseenter', show);
  el.addEventListener('mouseleave', leave);
  el.addEventListener('focus', show);
  el.addEventListener('blur', leave);
  el.addEventListener('click', leave);
  return el;
}
export { hide as closeHint };
