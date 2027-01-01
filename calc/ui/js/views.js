// Registro das abas de cima. Uma aba nova é um arquivo que chama `addView` (veja synergy.js): o botão, a área da página e a
// troca de vista saem daqui, sem mexer no resto. As abas antigas entram pelo mesmo caminho, com os elementos do index.html.
//
//   id         nome curto; vira `#id` no endereço
//   label      texto do botão (só quando a aba cria o próprio botão)
//   before     id da aba que fica à direita dela (sem isso, vai para o fim)
//   available  () => bool, chamada depois que os dados carregam; aba sem os dados dela não aparece
//   show(el)   chamada ao abrir
//   refresh()  chamada depois de cada cálculo, só com a aba aberta
import { h, $ } from './dom.js';

const views = new Map();
const cap = (id) => id[0].toUpperCase() + id.slice(1);
let open = 'calc';

export function addView(view) {
  view.button = document.querySelector(`.views [data-view="${view.id}"]`);
  if (!view.button) {
    view.button = h('button', { type: 'button', dataset: { view: view.id }, hidden: Boolean(view.available) }, view.label);
    const next = views.get(view.before)?.button || document.querySelector(`.views [data-view="${view.before}"]`);
    document.querySelector('.views').insertBefore(view.button, next || null);
  }
  view.el = $(`view${cap(view.id)}`);
  if (!view.el) {
    view.el = h('main', { id: `view${cap(view.id)}`, class: view.id, hidden: true });
    document.querySelector('main:last-of-type').after(view.el);
  }
  view.button.addEventListener('click', () => showView(view.id));
  views.set(view.id, view);
}

export const isOpen = (id) => open === id;

export function showView(id) {
  open = id;
  for (const v of views.values()) {
    if (v.id === id) v.button.setAttribute('aria-current', 'page');
    else v.button.removeAttribute('aria-current');
    v.el.hidden = v.id !== id;
  }
  views.get(id).show?.(views.get(id).el);
  try { history.replaceState(null, '', id === 'calc' ? location.pathname : `#${id}`); } catch { /* arquivo local */ }
}

/** Os dados chegaram: mostra o botão das abas que têm com o que trabalhar. */
export function reveal() {
  for (const v of views.values()) if (v.available) v.button.hidden = !v.available();
}

/** Abre a aba do endereço (`#tree`), se ela existe e está disponível. */
export function openFromAddress() {
  const id = location.hash.slice(1);
  const v = views.get(id) || (id === 'campaign' && views.get('central'));
  if (v && !v.button.hidden) showView(v.id);
}

export function refreshOpen() {
  views.get(open)?.refresh?.();
}
