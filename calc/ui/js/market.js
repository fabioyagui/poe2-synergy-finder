// Janela "Buscar no mercado": escolhe quais linhas do item entram na busca e abre o site com ela pronta.
import { h, fill, $, num } from './dom.js';
import { t } from './i18n.js';
import { hooks, state } from './state.js';
import { withSockets } from './sockets.js';
import * as engineHost from './engine.js';
import { LISTED, CURRENCIES, buildIndex, buildQuery, linkOf, matchItem, matchLine, categoryOf, propsOf, isLocal, bounds } from './trade.js';

const STORE = 'calc-ui:league'; // só a league é lembrada: o tipo de venda sempre abre em compra imediata
let index = null;
let form = null;
let job = 0;

function savedLeague() {
  let saved = null;
  try { saved = localStorage.getItem(STORE); } catch { /* sem armazenamento: a league atual */ }
  return index.leagues.includes(saved) ? saved : index.leagues[0];
}

function row(match, line, on, pct) {
  return { match, line, on, ...bounds(match, pct) };
}

function setup(r, title) {
  const rarity = r.rarity.toLowerCase();
  const unique = rarity === 'unique' || rarity === 'relic';
  const rows = matchItem(index, r.lines.filter((l) => l.kind !== 'Rune'));
  const pct = 90;
  const props = propsOf(r).map((p) => ({ ...p, max: undefined, min: p.value, on: false }));
  const plain = rarity === 'normal' || !rows.some((x) => x.match);
  form = {
    title, unique, r, pct, league: savedLeague(), status: LISTED[0][0], base: plain, category: categoryOf(r.base), wide: false, need: 0,
    level: Math.max(1, state.build.level), useLevel: true, corrupted: '', price: '', currency: 'divine', copied: false,
    props, rows: rows.filter((x) => x.match).map((x) => row(x.match, x.line, !unique && x.kind === 'Explicit' && !isLocal(r, x.line), pct)),
    missing: rows.filter((x) => !x.match).map((x) => x.line),
  };
  // Numa arma ou armadura rara o que se compara é o total, não cada linha local.
  if (!unique && !plain) for (const p of props) p.on = ['pdps', 'edps', 'ar', 'ev', 'es', 'ward'].includes(p.id);
  scale(pct);
}

function scale(pct) {
  form.pct = pct;
  for (const x of form.rows) Object.assign(x, { min: undefined, max: undefined }, bounds(x.match, pct));
  for (const p of form.props) p.min = p.id === 'rune_sockets' ? p.value : Number((p.value * pct / 100).toFixed(p.value % 1 ? 1 : 0));
}

function query() {
  const f = form;
  return buildQuery(index, {
    status: f.status, name: f.unique ? f.r.name : null, type: f.unique || f.base ? f.r.base.name : null, category: f.unique ? null : f.category,
    props: f.props.filter((p) => p.on), lines: f.rows.filter((x) => x.on), need: f.need, wide: f.wide,
    level: f.useLevel ? f.level : 0, corrupted: f.corrupted, price: { max: Number(f.price), currency: f.currency },
  });
}

async function link() {
  const mine = ++job;
  const url = await linkOf(form.league, query());
  if (mine !== job) return;
  $('marketOpen').href = url;
  $('marketUrl').value = url;
}

function change(redraw = false) {
  form.copied = false;
  if (redraw) draw();
  link();
}

const limit = (x, key, label) => h('input', {
  type: 'number', step: 'any', class: 'mk-num', value: x[key] ?? '', placeholder: key, 'aria-label': `${key} · ${label}`, disabled: !x.on,
  oninput: (e) => { x[key] = e.target.value === '' ? undefined : Number(e.target.value); change(); },
});

const line = (x, label, value, extra) => h('li', { class: x.on ? '' : 'is-off' },
  h('label', { class: 'mk-pick' }, h('input', { type: 'checkbox', checked: x.on, onchange: (e) => { x.on = e.target.checked; change(true); } }),
    h('span', {}, label, value ? h('small', {}, value) : null)),
  extra === false ? null : limit(x, 'min', label), extra === false ? null : limit(x, 'max', label));

const select = (label, value, options, set) => h('label', { class: 'field' }, h('span', {}, label),
  h('select', { onchange: (e) => { set(e.target.value); change(true); } }, options.map(([v, name]) => h('option', { value: v, selected: v === value }, name))));

function addBox() {
  const list = h('div', { class: 'mk-found' });
  const input = h('input', { type: 'search', placeholder: t('Acrescentar uma linha: ex. movement speed'), 'aria-label': t('Acrescentar uma linha à busca'), autocomplete: 'off' });
  input.addEventListener('input', () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = !words.length ? [] : index.all.filter(([text, id, g]) => /[efdc]/.test(g) && !id.includes('|') && words.every((w) => text.toLowerCase().includes(w))).sort((a, b) => a[0].length - b[0].length).slice(0, 8);
    fill(list, hits.map(([text]) => h('button', { type: 'button', class: 'ghost', onclick: () => {
      const m = matchLine(index, text.replace(/\n/g, ' ').replace(/#/g, '1'), 'Explicit');
      if (!m) return;
      form.rows.push({ match: { ...m, value: m.value == null ? null : 0 }, line: null, on: true });
      change(true);
    } }, text)));
  });
  return h('div', { class: 'mk-add' }, input, list);
}

function draw() {
  const f = form;
  const on = f.rows.filter((x) => x.on).length;
  const old = $('marketBody').scrollTop;
  $('marketTitle').textContent = t`Buscar no mercado · ${f.title}`;
  const check = (label, key) => h('label', { class: 'cfg-check' }, h('input', { type: 'checkbox', checked: f[key], onchange: (e) => { f[key] = e.target.checked; change(true); } }), h('span', {}, label));
  fill($('marketBody'),
    h('div', { class: 'mk-top' },
      select('League', f.league, index.leagues.map((l) => [l, l]), (v) => { f.league = v; try { localStorage.setItem(STORE, v); } catch { /* só não lembra */ } }),
      select(t('Tipo de venda'), f.status, LISTED.map(([id, name], i) => [id, i ? name : `${name} (${t('compra imediata')})`]), (v) => { f.status = v; }),
      h('label', { class: 'field' }, h('span', {}, t('Preço máximo')), h('input', { type: 'number', min: 0, step: 'any', value: f.price, placeholder: t('qualquer'), oninput: (e) => { f.price = e.target.value; change(); } })),
      select(t('Moeda'), f.currency, CURRENCIES, (v) => { f.currency = v; })),
    f.unique
      ? h('p', { class: 'mk-name' }, h('strong', { class: 'r-unique' }, f.r.name), ` · ${f.r.base.name}`)
      : check(t`Só a base ${f.r.base.name}`, 'base'),
    f.props.length ? h('section', {}, h('h3', { class: 'eyebrow' }, t('Propriedades')), h('ul', { class: 'mk-lines' }, f.props.map((p) => line(p, p.label, t`no item: ${num(p.value)}`)))) : null,
    h('section', {}, h('div', { class: 'g-row' }, h('h3', { class: 'eyebrow' }, t('Linhas do item')),
      h('label', { class: 'mk-inline' }, t('Mínimo de'), h('select', { onchange: (e) => { scale(Number(e.target.value)); change(true); } }, [100, 95, 90, 80, 70, 50].map((n) => h('option', { value: n, selected: n === f.pct }, `${n}%`))), t('do valor')),
      on > 1 ? h('label', { class: 'mk-inline' }, t('Precisa ter'), h('select', { onchange: (e) => { f.need = Number(e.target.value); change(); } },
        h('option', { value: 0, selected: !f.need }, t('todas')), Array.from({ length: on - 1 }, (_, i) => on - 1 - i).map((n) => h('option', { value: n, selected: n === f.need }, t`${n} de ${on}`)))) : null),
    f.rows.length ? h('ul', { class: 'mk-lines' }, f.rows.map((x) => line(x, x.line || x.match.text, x.match.invert ? t`no site: ${x.match.text}` : null, x.match.value == null ? false : undefined))) : h('p', { class: 'hint' }, t('Nenhuma linha para filtrar; acrescente as que você quer.')),
    addBox(),
    f.missing.length ? h('p', { class: 'hint warn-text' }, t`Sem filtro no site: ${f.missing.join(' · ')}`) : null),
    h('details', { class: 'mk-more' }, h('summary', {}, t('Mais opções')),
      h('div', { class: 'mk-opts' },
        check(t`Só o que o nível ${f.level} usa`, 'useLevel'),
        check(t('Aceitar a mesma linha como Fractured, Desecrated ou Crafted'), 'wide'),
        select('Corrupted', f.corrupted, [['', 'Any'], ['false', t('No')], ['true', 'Yes']], (v) => { f.corrupted = v; }))),
    h('p', { class: 'hint' }, t`As runas do seu item ficam de fora da conta. League e filtros do site lidos em ${index.fetched}.`));
  $('marketBody').scrollTop = old;
  $('marketNote').textContent = f.copied ? t('Link copiado.') : '';
}

/** Abre a janela para um item (o texto dele). */
export async function openMarket(slot, text) {
  try {
    engineHost.need('items');
    if (!index) index = buildIndex(await engineHost.fetchIndex('trade'));
    const engine = hooks.engine();
    const read = (x) => JSON.parse(engine.inspect_item(slot, x, state.build.level));
    let r = read(text);
    if (r.sockets) r = read(withSockets(text, Array(r.sockets).fill(null)));
    setup(r, r.name || r.base.name);
    draw();
    await link();
    if (!$('marketDialog').open) $('marketDialog').showModal();
  } catch (e) {
    $('marketTitle').textContent = t('Buscar no mercado');
    fill($('marketBody'), h('p', { class: 'error-text' }, t`Não montei a busca: ${e.message || e}`));
    $('marketOpen').removeAttribute('href');
    if (!$('marketDialog').open) $('marketDialog').showModal();
  }
}

export function wire() {
  $('marketClose').addEventListener('click', () => $('marketDialog').close());
  $('marketCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('marketUrl').value); form.copied = true; $('marketNote').textContent = t('Link copiado.'); } catch {
      $('marketUrl').hidden = false; $('marketUrl').select(); $('marketNote').textContent = t('O navegador não deixou copiar sozinho: use Ctrl+C.');
    }
  });
}
