// Ajudas pequenas de DOM e de formato. Sem framework: a página é pouca e os dados mandam nela.
import { locale } from './i18n.js';

/** Cria um elemento. `attrs`: atributos, `class`, `dataset`, `on<evento>`; filhos: nós, textos, listas, nulos. */
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

/** Troca os filhos de `el`, aceitando listas e nulos como `h`. */
export function fill(el, ...children) {
  el.replaceChildren(...children.flat(Infinity).filter((c) => c != null && c !== false));
}

export const $ = (id) => document.getElementById(id);

const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
const nfLong = new Intl.NumberFormat(locale, { maximumFractionDigits: 6 });

/** Número como a página mostra: até 2 casas; `long` para o detalhamento (até 6). */
export function num(v, long = false) {
  if (v == null || Number.isNaN(v)) return '—';
  const text = (long ? nfLong : nf).format(v);
  return text === '-0' ? '0' : text; // zero negativo do motor (ou arredondado) não é informação
}

/** Diferença com sinal ("+12", "−3,5"). */
export function signed(v, long = false) {
  const s = num(Math.abs(v), long);
  return v > 0 ? `+${s}` : v < 0 ? `−${s}` : s;
}

/** Diferença relativa em %, ou '' quando o "antes" é zero. */
export function pct(now, before) {
  if (!before) return '';
  return `${signed(((now - before) / Math.abs(before)) * 100)}%`;
}
