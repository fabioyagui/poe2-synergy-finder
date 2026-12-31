// Farm > Extração. The host supplies its current price feed, currency controls and Trade link encoder.
import { h, fill } from '../../js/dom.js';
import { locale } from '../../js/i18n.js';
import { translator, style, load, store } from './common.js';
import { AZCAPA, IRON, catalog, signatures, estimate, recipes, search, combinedSearch, restoreChoice, listingDiv } from './extraction-combos.js';

style('extraction-panel.css');
const t = await translator('extraction-panel');
const fmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
const div = x => fmt.format(x) + ' div';
const choice = restoreChoice(load('extraction-combos', {}));
// Keep the typed offers across price refreshes, but always convert at the current rates.
const offers = new Map();
const select = (label, choices, value, change) => h('select', { 'aria-label': label, onchange: e => change(e.target.value) },
  choices.map(([id, text]) => h('option', { value: id, selected: value === id }, text)));
const amounts = names => [...new Set(names)].map(n => [n, names.filter(x => x === n).length]);
const title = names => amounts(names).map(([n, k]) => (k > 1 ? k + ' × ' : '') + n).join(' + ');
export const readExtras = () => [...new Set([...choice.names.filter(Boolean), IRON, AZCAPA, 'Perfect Body Rune', 'Perfect Robust Rune'])];

export function combinations({ list, settings, priceOf, cost, rate, open, picture, changePrice, priceInput, seal, redraw, editing }) {
  const parts = catalog(list), config = { ...settings, cost, rate, corruption: choice.corruption, strict: choice.strict };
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
  const ceiling = m => m.max ? (config.only ? div(m.max) : fmt.format(m.max) + ' ex') : '—';
  function offerField(names, render) {
    const key = JSON.stringify([...names].sort());
    const offer = offers.get(key) ?? { amount: '', unit: 'chaos' };
    function calculate() {
      const paid = listingDiv(offer, rate, priceOf('Chaos Orb'));
      const m = priced(names, paid);
      const atCap = paid === undefined;
      const show = m && (!atCap || m.max);
      const tone = !show ? '' : m.profit <= 0 ? 'is-down' : !m.max || paid > m.cap ? 'ax-low' : 'is-up';
      render({ m, atCap, tone, spend: show ? div(m.spend) : '—',
        profit: show ? (m.profit > 0 ? '+' : '') + div(m.profit) : '—' });
    }
    function enter(change) {
      editing?.();
      Object.assign(offer, change);
      offers.set(key, offer);
      calculate();
    }
    calculate();
    return h('div', { class: 'ax-offer' },
      h('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', placeholder: t('Valor'),
        'aria-label': t('Preço de compra de {0}', title(names)), value: offer.amount,
        oninput: e => enter({ amount: e.target.value }) }),
      select(t('Moeda de {0}', title(names)), [['ex', 'Exalt'], ['chaos', 'Chaos'], ['div', 'Divine']],
        offer.unit, unit => enter({ unit })));
  }
  function presetRow({ names, m }) {
    const total = h('td', {}), gain = h('td', { class: 'is-gain', 'aria-live': 'polite' });
    const field = offerField(names, ({ m: quote, atCap, spend, profit, tone }) => {
      fill(total, spend);
      fill(gain, h('span', { class: tone }, profit), h('small', {},
        !quote ? t('Confira valor e câmbio') : atCap ? (quote.max ? t('No teto') : t('Digite o preço')) :
        tone === 'ax-low' ? t('Abaixo da meta') : quote.profit < 0 ? t('Prejuízo') : quote.profit === 0 ? t('Empate') : t('Na meta')));
    });
    return h('tr', {},
      h('td', { class: 'au-in' }, h('button', { type: 'button', class: 'ax-recipe', title: t('Montar e calcular'), onclick: () => selectRecipe(names) },
        amounts(names).map(([n, k]) => h('span', {}, picture(n, 25), k > 1 ? k + ' × ' : '', n)))),
      h('td', {}, field), h('td', {}, div(m.sale)), h('td', {}, div(cost)),
      h('td', { class: 'is-cap' }, h('span', {}, ceiling(m)), !config.only && m.max ? h('small', {}, div(m.cap)) : null),
      total, gain, h('td', {}, go(names, m.max)));
  }
  const table = (heads, rows) => h('div', { class: 'au-scroll' }, h('table', {},
    h('thead', {}, h('tr', {}, heads.map(x => h('th', { scope: 'col' }, x)))), h('tbody', {}, rows)));
  function presets() {
    const rows = recipes.filter(names => names.length === choice.size && signatures(parts, names, config.piece).length)
      .map(names => ({ names, m: priced(names) })).filter(x => x.m);
    if (!rows.length) return h('p', {}, t('Sem combinações prontas para essa peça e esses preços. Tente montar a sua.'));
    const batch = combinedSearch(parts, rows, config);
    const market = combinedSearch(parts, rows, config, { market: true });
    const together = market ? h('div', { class: 'ax-controls' },
      batch ? open('is-main', t('Buscar {0} combinações', batch.count), batch.query) : null,
      open('', t('Ver {0} sem teto', market.count), market.query),
      batch ? h('span', {}, t('Só augments repetidos. O menor teto vale para todos ({0}).', ceiling(batch))) : null) : null;
    return [together, table([t('Augments no mesmo item'), t('Preço do anúncio'), t('Revenda estimada'), t('Extração'),
      t('Pague até'), t('Custo total'), t('Lucro estimado'), t('Busca imediata')], rows.map(presetRow))];
  }

  function custom() {
    const names = choice.names.filter(Boolean);
    const choices = [...parts.keys()].sort();
    const pick = h('div', { class: 'ax-controls' }, choice.names.map((name, i) =>
      select(t('Encaixe {0}', i + 1), [...(i === 2 ? [['', t('Sem terceiro augment')]] : []), ...choices.map(n => [n, n])],
        name, v => update(() => { choice.names[i] = v; }))));
    if (!signatures(parts, names, config.piece).length) return [pick, h('p', { class: 'au-check' }, t('Sem efeito compatível para essa combinação. Confira a peça, os limites e os encaixes.'))];
    const result = h('div', { class: 'ax-result', 'aria-live': 'polite' });
    const field = offerField(names, ({ m, atCap, tone, spend, profit }) => {
      if (!m) return fill(result, t('Confira os preços das moedas e dos augments.'));
      fill(result, h('span', {}, t('Revenda estimada'), h('strong', {}, div(m.sale))),
        h('span', {}, t('Pague até'), h('strong', {}, ceiling(m))),
        h('span', {}, t('Custo do item + extração'), h('strong', {}, spend)),
        h('span', {}, atCap ? t('Lucro no teto') : t('Lucro estimado'), h('strong', { class: tone }, profit)), go(names, m.max));
    });
    return [pick, h('div', { class: 'ax-controls' },
      amounts(names).map(([n, k]) => h('label', {}, h('span', { class: 'au-name' }, k + ' × ' + n),
        h('span', { class: 'au-money' }, picture(n, 26), priceInput(priceOf(n) ?? 0, t('Venda unitária de {0}', n), v => changePrice(n, v)), 'div'), seal(n))),
      h('div', {}, h('span', { class: 'au-name' }, t('Preço do anúncio')), field)), result];
  }
  fill(group, h('div', { class: 'ax-top' }, h('h3', {}, t('Combinações')), actions),
    h('p', {}, t('Digite o preço do item ou deixe em branco para simular o teto. O custo total inclui a extração. A revenda soma o valor dos augments.')),
    choice.size ? presets() : custom(),
    h('p', { class: 'au-check' }, t('Sem teto inclui ofertas acima da margem. Confira cada encaixe e a taxa em ouro. Outras runas podem somar o mesmo efeito.')));
  return group;
}
