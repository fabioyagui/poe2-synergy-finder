// Farm > Extração. The host supplies its current price feed, currency controls and Trade link encoder.
import { h, fill } from '../../js/dom.js';
import { locale } from '../../js/i18n.js';
import { translator, style, load, store } from './common.js';
import { AZCAPA, IRON, catalog, signatures, estimate, recipes, search, combinedSearch } from './extraction-combos.js';

style('extraction-panel.css');
const t = await translator('extraction-panel');
const fmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
const div = x => fmt.format(x) + ' div';
const choice = { size: 2, corruption: 'false', names: [AZCAPA, AZCAPA, ''], ...load('extraction-combos', {}) };
let paid = '', unit = 'chaos';
const select = (label, choices, value, change) => h('select', { 'aria-label': label, onchange: e => change(e.target.value) },
  choices.map(([id, text]) => h('option', { value: id, selected: value === id }, text)));
const amounts = names => [...new Set(names)].map(n => [n, names.filter(x => x === n).length]);
const title = names => amounts(names).map(([n, k]) => (k > 1 ? k + ' × ' : '') + n).join(' + ');
export const readExtras = () => [...new Set([...choice.names.filter(Boolean), IRON, AZCAPA, 'Perfect Body Rune', 'Perfect Robust Rune'])];

export function combinations({ list, settings, priceOf, cost, rate, open, picture, changePrice, priceInput, seal, redraw, editing }) {
  const parts = catalog(list), config = { ...settings, cost, rate, corruption: choice.corruption };
  const group = h('section', { class: 'au-groups ax-panel' });
  const update = fn => { fn(); store('extraction-combos', choice); redraw(); };
  const go = (names, max) => {
    const q = search(parts, names, config, max);
    return q ? open('is-main', t('Buscar no trade'), q, t('Buscar {0}', title(names))) : h('small', {}, t('Fora da margem'));
  };
  const selectRecipe = names => update(() => { choice.size = 0; choice.names = [...names, ''].slice(0, 3); paid = ''; });
  const actions = h('div', { class: 'ax-controls' },
    h('div', { class: 'seg', role: 'group', 'aria-label': t('Combinações') },
      [[2, t('Duplas')], [3, t('Trios')], [0, t('Montar e calcular')]].map(([k, label]) =>
        h('button', { type: 'button', 'aria-pressed': String(choice.size === k), onclick: () => update(() => { choice.size = k; }) }, label))),
    select(t('Corrupção'), [['false', t('Sem corrupção')], ['true', t('Só corrompidos')], ['any', t('Com ou sem corrupção')]],
      choice.corruption, v => update(() => { choice.corruption = v; })));
  const priced = (names, offer) => config.tool === 'orb' && !(cost > 0) ? null : estimate(names, priceOf, config, offer);
  const ceiling = m => m.max ? (config.only ? div(m.max) : fmt.format(m.max) + ' ex') : '—';
  const table = (heads, rows) => h('div', { class: 'au-scroll' }, h('table', {},
    h('thead', {}, h('tr', {}, heads.map(x => h('th', { scope: 'col' }, x)))), h('tbody', {}, rows)));
  function presets() {
    const rows = recipes.filter(names => names.length === choice.size && signatures(parts, names, config.piece).length)
      .map(names => ({ names, m: priced(names) })).filter(x => x.m);
    if (!rows.length) return h('p', {}, t('Sem combinações prontas para essa peça e esses preços. Tente montar a sua.'));
    const batch = combinedSearch(parts, rows, config);
    const together = batch ? h('div', { class: 'ax-controls' },
      open('is-main', t('Buscar {0} combinações', batch.count), batch.query),
      h('span', {}, t('Só augments repetidos. O menor teto vale para todos ({0}).', ceiling(batch)))) : null;
    return [together, table([t('Augments no mesmo item'), t('Venda total'), t('Extração'), t('Pague até'), t('Lucro no teto'), t('Busca imediata')],
      rows.map(({ names, m }) => h('tr', {},
        h('td', { class: 'au-in' }, h('button', { type: 'button', class: 'ax-recipe', title: t('Montar e calcular'), onclick: () => selectRecipe(names) },
          amounts(names).map(([n, k]) => h('span', {}, picture(n, 25), k > 1 ? k + ' × ' : '', n)))),
        h('td', {}, div(m.sale)), h('td', {}, div(cost)),
        h('td', { class: 'is-cap' }, h('span', {}, ceiling(m)), !config.only && m.max ? h('small', {}, div(m.cap)) : null),
        h('td', { class: 'is-gain' }, m.max ? h('span', {}, '+' + div(m.profit)) : '—'),
        h('td', {}, go(names, m.max)))))];
  }

  function custom() {
    const names = choice.names.filter(Boolean);
    const choices = [...parts.keys()].sort();
    const pick = h('div', { class: 'ax-controls' }, choice.names.map((name, i) =>
      select(t('Encaixe {0}', i + 1), [...(i === 2 ? [['', t('Sem terceiro augment')]] : []), ...choices.map(n => [n, n])],
        name, v => update(() => { choice.names[i] = v; }))));
    if (!signatures(parts, names, config.piece).length) return [pick, h('p', { class: 'au-check' }, t('Sem efeito compatível para essa combinação. Confira a peça, os limites e os encaixes.'))];
    const result = h('div', { class: 'ax-result', 'aria-live': 'polite' });
    function calculate() {
      const price = Number(paid) * (unit === 'chaos' ? priceOf('Chaos Orb') : unit === 'ex' ? 1 / rate : 1);
      const m = priced(names, paid === '' ? undefined : price);
      if (!m || (paid !== '' && !(price > 0))) return fill(result, t('Confira os preços das moedas e dos augments.'));
      fill(result, h('span', {}, t('Venda total'), h('strong', {}, div(m.sale))),
        h('span', {}, t('Pague até'), h('strong', {}, ceiling(m))),
        h('span', {}, t('Custo com extração'), h('strong', {}, div(m.spend))),
        h('span', {}, paid === '' ? t('Lucro no teto') : t('Lucro estimado'),
          h('strong', { class: m.profit > 0 && m.max && (paid === '' || price <= m.cap) ? 'is-up' : 'is-down' },
            paid === '' && !m.max ? '—' : div(m.profit))), go(names, m.max));
    }
    calculate();
    return [pick, h('div', { class: 'ax-controls' },
      amounts(names).map(([n, k]) => h('label', {}, h('span', { class: 'au-name' }, k + ' × ' + n),
        h('span', { class: 'au-money' }, picture(n, 26), priceInput(priceOf(n) ?? 0, t('Venda unitária de {0}', n), v => changePrice(n, v)), 'div'), seal(n))),
      h('label', {}, h('span', { class: 'au-name' }, t('Preço do anúncio')),
        h('span', { class: 'au-money' }, h('input', { type: 'number', min: 0, step: 'any', placeholder: t('Teto'), value: paid,
          oninput: e => { editing?.(); paid = e.target.value; calculate(); } }),
        select(t('Moeda'), ['chaos', 'ex', 'div'].map(n => [n, n]), unit, v => { unit = v; calculate(); })))), result];
  }
  fill(group, h('div', { class: 'ax-top' }, h('h3', {}, t('Combinações')), actions),
    h('p', {}, t('Uma extração por item. Clique na combinação para simular o preço do anúncio. No trade, use Activate Live Search.')),
    choice.size ? presets() : custom(),
    h('p', { class: 'au-check' }, t('Confira cada encaixe. A busca exclui únicos e bônus de efeito conhecidos, mas o trade compara efeitos. Confirme a venda no jogo e a taxa em ouro.')));
  return group;
}
