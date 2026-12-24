// Idioma da página. A chave é o próprio texto em português: t`Fixe ${n} nós` procura "Fixe {0} nós" no dicionário
// `i18n/<idioma>.json`; sem tradução, sai em português. O dicionário carrega antes dos outros módulos (await no topo).
export const LANGS = [['pt', 'Português'], ['en', 'English']];
const LOCALES = { pt: 'pt-BR', en: 'en-US' };
const STORE = 'calc-ui:lang';

function choose() {
  let saved = null;
  try { saved = localStorage.getItem(STORE); } catch { /* sem armazenamento: vale o do navegador */ }
  if (LANGS.some(([id]) => id === saved)) return saved;
  for (const l of globalThis.navigator?.languages || []) {
    const id = l.slice(0, 2).toLowerCase();
    if (LANGS.some(([x]) => x === id)) return id;
  }
  return 'pt';
}

export const lang = choose();
export const locale = LOCALES[lang];
let dict = {};
if (lang !== 'pt') {
  try {
    const r = await fetch(`i18n/${lang}.json`);
    if (r.ok) dict = await r.json();
  } catch { /* sem o dicionário a página fica em português */ }
}

/** Os espaços das pontas ("· 3 livres", "{0} de ") ficam fora da chave e voltam na tradução. */
function look(key) {
  const [, before, body, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(key);
  const found = dict[body.replace(/\s+/g, ' ')];
  return found === undefined ? key : before + found + after;
}

/** Como tag (t`...${x}...`) ou como função (t('texto')). */
export function t(parts, ...values) {
  if (typeof parts === 'string') return look(parts);
  const key = parts.reduce((out, p, i) => out + (i ? `{${i - 1}}` : '') + p, '');
  return look(key).replace(/\{(\d+)\}/g, (_, i) => values[i] ?? '');
}

/** Traduz o que já veio escrito no HTML (textos e atributos). */
export function translatePage(root = document.body) {
  document.documentElement.lang = locale;
  if (lang === 'pt') return;
  document.title = look(document.title);
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walk.nextNode()) if (!/^(SCRIPT|STYLE)$/.test(walk.currentNode.parentNode.tagName)) nodes.push(walk.currentNode);
  for (const n of nodes) {
    const found = look(n.nodeValue);
    if (found !== n.nodeValue) n.nodeValue = found;
  }
  for (const el of root.querySelectorAll('[title],[placeholder],[aria-label]')) {
    for (const a of ['title', 'placeholder', 'aria-label']) {
      const v = el.getAttribute(a);
      if (v) el.setAttribute(a, look(v));
    }
  }
}

export function setLang(id) {
  try { localStorage.setItem(STORE, id); } catch { return; }
  location.reload(); // a build está guardada no navegador; volta igual
}
