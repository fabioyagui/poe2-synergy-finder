// Farm > Extração. The host supplies its current price feed, currency controls and Trade link encoder.
import { h, fill } from '../../js/dom.js';
import { locale } from '../../js/i18n.js';
import { translator, style, load, store } from './common.js';
import { catalog, signatures, estimate, recipes, search, combinedSearch, priceGroups, restoreChoice, settlement } from './extraction-combos.js';

import { divineEquivalent } from './exchange-order.js';
import { hintFor, closeHint } from './extraction-effects.js';
import { resaleWatch } from './extraction-watch.js';

style('extraction-panel.css');
const t = await translator('extraction-panel');
const fmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
const chaos = (x, rate) => {
  const div = divineEquivalent(x, rate);
  return fmt.format(x) + ' chaos' + (div == null ? '' : ' · ≈' + fmt.format(div) + ' div');
};
// Settlements already carry the unrounded Divine amounts. Show both units even on small deals.
export function extractionResult(div, rate, { signed = false, extra = '', tag, coin } = {}) {
  if (!Number.isFinite(div)) return '—';
  const sign = signed && div > 0 ? '+' : '';
  const amount = sign + fmt.format(div) + ' div';
  const primary = (...parts) => tag ? h(tag, {}, ...parts) : parts;
  if (!(rate > 0 && Number.isFinite(rate))) return primary(amount);
  const value = sign + fmt.format(div / rate);
  return [coin ? primary(value, coin) : primary(value + ' chaos'), h('small', {}, '≈' + amount + extra)];
}
const choice = restoreChoice(load('extraction-combos', {}));
// Keep the typed offers across price refreshes, but always convert at the current rates.
const offers = new Map();
const select = (label, choices, value, change) => h('select', { 'aria-label': label, onchange: e => change(e.target.value) },
  choices.map(([id, text]) => h('option', { value: id, selected: value === id }, text)));
const amounts = names => [...new Set(names)].map(n => [n, names.filter(x => x === n).length]);
const title = names => amounts(names).map(([n, k]) => (k > 1 ? k + ' × ' : '') + n).join(' + ');
export const readExtras = () => [...new Set([...choice.names.filter(Boolean), ...recipes.flat()])];

export function augmentHint(el, name, picture, price, count = 1, directDiv) {
  const quotes = [price > 0 ? fmt.format(price) + ' chaos' : '', directDiv > 0 ? fmt.format(directDiv) + ' div' : ''];
  return hintFor(el, name, count, t, picture, quotes.filter(Boolean).join(' · '));
}

function offerFields(names, forecast, config, editing) {
  const key = JSON.stringify([...names].sort());
  const offer = offers.get(key) ?? { buy: { amount: '', unit: 'chaos' }, sale: { amount: '', unit: 'chaos' }, orb: { amount: '', unit: 'chaos' } };
  const label = title(names), total = h('div', { class: 'ax-total' });
  const gain = h('div', { class: 'ax-gain', 'aria-live': 'polite' });
  const units = [['ex', 'Exalt'], ['chaos', 'Chaos'], ['div', 'Divine']];
  const field = (id, prompt, currency) => {
    const data = offer[id];
    const input = h('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', placeholder: t('Valor'),
      'aria-label': t(prompt, label), value: data.amount, oninput: e => change({ amount: e.target.value }) });
    function change(values) {
      editing?.();
      Object.assign(data, values);
      offers.set(key, offer);
      calculate();
    }
    const picker = select(t(currency, label), units, data.unit, unit => change({ unit }));
    return { input, el: h('div', { class: 'ax-offer' }, input, picker) };
  };
  const buy = field('buy', 'Preço de compra de {0}', 'Moeda de {0}');
  const sale = field('sale', 'Venda total de {0}', 'Moeda da venda de {0}');
  const orb = field('orb', 'Preço do extrator de {0}', 'Moeda do extrator de {0}');
  const orbNote = h('small', {});
  const room = config.tool === 'room';
  const errors = { purchase: t('Informe a compra'), invalid: t('Confira valor e câmbio'), empty: t('Digite o preço'), missing: t('Informe a venda') };
  function calculate() {
    const perDiv = offer.orb.unit === 'chaos' ? 1 / config.chaosDiv : offer.orb.unit === 'ex' ? config.rate : 1;
    const auto = config.cost * perDiv;
    orb.input.placeholder = auto > 0 && Number.isFinite(auto) ? fmt.format(auto) : '—';
    fill(orbNote, offer.orb.amount.trim() ? t('Pago') : config.origin?.('Orb of Extraction') ?? t('Cotação'));
    const m = settlement(offer, forecast, config);
    if (m.error) {
      fill(total, '—');
      fill(gain, h('small', {}, errors[m.error]));
      return;
    }
    const tone = m.profit <= 0 ? 'is-down' : !m.sold && m.profit < m.revenue * config.margin / 100 - 1e-8 ? 'ax-low' : 'is-up';
    const status = m.sold ? (m.auto ? t('Venda · Orb cotado') : t('Resultado real')) :
      m.atCap ? t('No teto') : tone === 'ax-low' ? t('Abaixo da meta') : t('Estimativa');
    fill(total, extractionResult(m.spend, config.chaosDiv), m.atCap ? h('small', {}, t('No teto')) : null);
    const reference = !m.sold && names.some(n => config.origin?.(n) === 'poe.ninja');
    fill(gain, h('strong', { class: reference && m.profit > 0 ? 'ax-low' : tone },
      extractionResult(m.profit, config.chaosDiv, { signed: true })), h('small', {}, reference ? t('Estimativa') + ' · poe.ninja' : status));
  }
  calculate();
  return { buy: buy.el, sale: sale.el, orb: room ? h('span', {}, t('Sala grátis')) : h('div', { class: 'ax-orb' }, orb.el, orbNote), total, gain };
}

function breakdown(fields) {
  const block = (label, value) => h('div', {}, h('span', { class: 'au-name' }, label), value);
  return h('div', { class: 'ax-breakdown' }, block(t('Compra'), fields.buy), block(t('Venda total'), fields.sale),
    block(t('Extração'), fields.orb), block(t('Custo total'), fields.total), block(t('Lucro'), fields.gain));
}

export function singleSale(item, config, editing) {
  const fields = offerFields([item.name], { sale: item.sale, cap: item.cap, max: item.cap }, config, editing);
  return h('div', { class: 'ax-single' }, breakdown(fields));
}

export function combinations({ list, settings, chart, priceOf, directDiv = () => null, cost, rate, open, picture, origin, changePrice, priceInput, seal, redraw, editing, market }) {
  closeHint();
  const hint = (el, name, count) => augmentHint(el, name, picture, priceOf(name) / config.chaosDiv, count, directDiv(name));
  const parts = catalog(list), config = { ...settings, cost, rate, origin, chaosDiv: priceOf('Chaos Orb'), corruption: choice.corruption, strict: choice.strict };
  const group = h('section', { class: 'au-groups ax-panel' });
  const update = fn => { fn(); store('extraction-combos', choice); redraw(); };
  const go = (names, max) => {
    const q = search(parts, names, config, max);
    const market = search(parts, names, config, null, { market: true });
    return h('div', { class: 'ax-links' },
      q ? open('is-main', t('Com teto'), q, t('Buscar {0}', title(names))) : h('small', {}, t('Fora da margem')),
      market ? open('', t('Sem teto'), market, t('Ver {0} sem teto', title(names))) : null);
  };
  const selectRecipe = names => update(() => { choice.size = 0; choice.names = [...names, ''].slice(0, 3); });
  const actions = h('div', { class: 'ax-controls' },
    h('div', { class: 'seg', role: 'group', 'aria-label': t('Combinações') },
      [[2, t('Duplas')], [3, t('Trios')], [0, t('Montar e calcular')]].map(([k, label]) =>
        h('button', { type: 'button', 'aria-pressed': String(choice.size === k), onclick: () => update(() => { choice.size = k; }) }, label))),
    select(t('Equipamentos'), [['wide', t('Incluir únicos e encaixes extras')], ['strict', t('Só não únicos com encaixes exatos')]],
      choice.strict ? 'strict' : 'wide', v => update(() => { choice.strict = v === 'strict'; })),
    select(t('Corrupção'), [['any', t('Com ou sem corrupção')], ['false', t('Sem corrupção')], ['true', t('Só corrompidos')]],
      choice.corruption, v => update(() => { choice.corruption = v; })));
  const priced = (names, offer) => config.tool === 'orb' && !(cost > 0) ? null : estimate(names, priceOf, config, offer);
  const asChaos = (value, equivalent = true) => config.chaosDiv > 0 && value != null ? chaos(value / config.chaosDiv, equivalent ? config.chaosDiv : null) : '—';
  const ceiling = m => m.max ? asChaos(config.only ? m.max : m.max / rate) : '—';
  function presetRow({ names, m }) {
    const fields = offerFields(names, m, config, editing);
    const field = (...nodes) => h('td', { class: 'ax-entry' }, h('div', {}, nodes));
    return h('tr', {},
      h('td', { class: 'au-in' }, amounts(names).map(([n, k]) =>
        h('div', { class: 'ax-recipe' }, hint(h('button', { type: 'button', class: 'ax-recipe', onclick: () => selectRecipe(names) },
          picture(n, 25), (k > 1 ? k + ' × ' : '') + n), n, k), chart?.(n),
        h('small', {}, asChaos(priceOf(n), false), ' · ', origin?.(n) ?? 'poe.ninja',
          directDiv(n) > 0 ? ' · ' + fmt.format(directDiv(n)) + ' div' : null)))),
      field(fields.buy), field(fields.sale, m ? h('small', {}, t('Estimativa · {0}', asChaos(m.sale))) : null),
      field(fields.orb),
      h('td', { class: 'is-cap' }, m?.max ? extractionResult(m.cap, config.chaosDiv, { tag: 'span', extra: config.only ? '' : ' · ' + fmt.format(m.max) + ' ex' }) : '—'),
      h('td', {}, fields.total), h('td', {}, fields.gain), h('td', {}, go(names, m?.max)));
  }
  const table = (heads, rows) => h('div', { class: 'au-scroll' }, h('table', {},
    h('thead', {}, h('tr', {}, heads.map(x => h('th', { scope: 'col' }, x)))), h('tbody', {}, rows)));
  function presets() {
    const rows = recipes.filter(names => names.length === choice.size && signatures(parts, names, config.piece).length)
      .map(names => ({ names, m: priced(names) }));
    if (!rows.length) return h('p', {}, t('Sem combinações prontas para essa peça e esses preços. Tente montar a sua.'));
    // Mixed recipes need distinct AND groups. Each still has its own links in the table.
    const repeated = rows.filter(r => new Set(r.names).size === 1 && r.m?.max > 0)
      .map(r => ({ ...r, sale: r.m.sale, cap: r.m.cap, source: origin?.(r.names[0]) }));
    const together = priceGroups(repeated, config.individual).filter(g => g.list.length > 1).map(({ list }) => {
      const batch = combinedSearch(parts, list, config);
      if (!batch) return null;
      const names = list.map(r => title(r.names)).join(' · ');
      return h('div', { class: 'ax-controls' },
        open('is-main', t('Buscar até {0}', ceiling(batch)), batch.query, t('Buscar {0}', names)),
        h('span', {}, names));
    });
    return [together, table([t('Augments no mesmo item'), t('Compra'), t('Venda total'), t('Extração'),
      t('Pague até'), t('Custo total'), t('Lucro'), t('Busca imediata')], rows.map(presetRow))];
  }

  function custom() {
    const names = choice.names.filter(Boolean);
    const choices = [...parts.keys()].sort();
    const pick = h('div', { class: 'ax-controls' }, choice.names.map((name, i) =>
      select(t('Encaixe {0}', i + 1), [...(i === 2 ? [['', t('Sem terceiro augment')]] : []), ...choices.map(n => [n, n])],
        name, v => update(() => { choice.names[i] = v; }))));
    if (!signatures(parts, names, config.piece).length) return [pick, h('p', { class: 'au-check' }, t('Sem efeito compatível para essa combinação. Confira a peça, os limites e os encaixes.'))];
    const m = priced(names);
    const result = h('div', { class: 'ax-result' },
      h('span', {}, t('Revenda estimada'), extractionResult(m?.sale, config.chaosDiv, { tag: 'strong' })),
      h('span', {}, t('Pague até'), m?.max ? extractionResult(m.cap, config.chaosDiv, { tag: 'strong' }) : '—'), go(names, m?.max));
    return [pick, h('div', { class: 'ax-controls' },
      amounts(names).map(([n, k]) => h('div', {}, hint(h('span', { class: 'au-name' }, k + ' × ' + n), n, k), chart?.(n),
        h('span', { class: 'au-money' }, picture(n, 26), priceInput(priceOf(n) == null ? null : priceOf(n) / config.chaosDiv, t('Venda unitária de {0}', n), v => changePrice(n, v)), 'chaos'), seal(n), directDiv(n) > 0 ? h('small', {}, fmt.format(directDiv(n)) + ' div') : null))),
      result, breakdown(offerFields(names, m, config, editing))];
  }
  fill(group, market?.league ? resaleWatch({ market, list, config, editing, picture, t }) : null,
    h('div', { class: 'ax-top' }, h('h3', {}, t('Combinações')), actions),
    h('p', {}, t('Valores em Chaos. Informe a compra e a venda total de uma peça. Confira as estimativas do poe.ninja na Ange antes de comprar. Passe o mouse no nome para ver os efeitos.')),
    choice.size ? presets() : custom(),
    h('p', { class: 'au-check' }, t('Sem teto inclui ofertas acima da margem. Confira cada encaixe e a taxa em ouro. Outras runas podem somar o mesmo efeito.')));
  return group;
}
