// O que as partes da aba Farm dividem: tradução, moedas e o que cada uma guarda neste navegador.
import { h } from '../../js/dom.js';
import { lang } from '../../js/i18n.js';

export const HERE = new URL('.', import.meta.url);

/** Tradutor de uma parte: `<parte>.<idioma>.json`, com o texto em português como chave e {0}, {1} para os valores. */
export async function translator(part) {
  let dict = {};
  if (lang !== 'pt') dict = await fetch(new URL(`${part}.${lang}.json`, HERE)).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return (key, ...values) => (dict[key] ?? key).replace(/\{(\d+)\}/g, (_, i) => values[i] ?? '');
}

/** Folha de estilo de uma parte. */
export const style = (file) => document.head.append(h('link', { rel: 'stylesheet', href: new URL(file, HERE).href }));

export const COINS = { div: 'Divine Orb', chaos: 'Chaos Orb', ex: 'Exalted Orb' };

/** Lê e grava JSON em localStorage; sem armazenamento, devolve o reserva e a gravação diz que falhou. */
export function load(key, spare) {
  try { return JSON.parse(localStorage.getItem(`calc-ui:farm:${key}`)) ?? spare; } catch { return spare; }
}
export function store(key, value) {
  try { localStorage.setItem(`calc-ui:farm:${key}`, JSON.stringify(value)); return true; } catch { return false; }
}
