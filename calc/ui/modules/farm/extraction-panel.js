// Farm > Extração. The host supplies its current price feed, currency controls and Trade link encoder.
import { h, fill } from '../../js/dom.js';
import { locale } from '../../js/i18n.js';
import { translator, style, load, store } from './common.js';
import { catalog, signatures, estimate, recipes, search, combinedSearch, bulkTargets, bulkSearch, targetKey, priceGroups, restoreChoice, settlement } from './extraction-combos.js';

import { hintFor, closeHint } from './extraction-effects.js';
import { resaleWatch } from './extraction-watch.js';

style('extraction-panel.css');
const t = await translator('extraction-panel');
const fmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
// Keep the original amount in Chaos. Equivalents use the direct FX quote,
// independently of the market used for a particular augment.
export function equivalentText(chaos, goal, signed = false) {
  if (!goal || goal.unit === 'chaos' || !Number.isFinite(chaos)) return '';
  if (!goal.perChaos) return '— ' + goal.unit;
  return '≈' + (signed && chaos > 0 ? '+' : '') + fmt.format(chaos * goal.perChaos) + ' ' + goal.unit;
}
export function extractionResult(div, rate, { goal, signed = false, extra = '', tag, coin } = {}) {
  if (!Number.isFinite(div)) return '—';
  const sign = signed && div > 0 ? '+' : '';
  const primary = (...parts) => tag ? h(tag, {}, ...parts) : parts;
  if (!(rate > 0 && Number.isFinite(rate))) return primary(sign + fmt.format(div) + ' div');
  const value = sign + fmt.format(div / rate);
  const note = [equivalentText(div / rate, goal, signed), extra].filter(Boolean).join(' · ');
  return [coin ? primary(value, coin) : primary(value + ' chaos'), note ? h('small', {}, note) : null];
}
const choice = restoreChoice(load('extraction-combos', {}));
const batchPrefs = { scope: 'singles', amount: '5', unit: 'div', includeCost: false, automatic: false, ...choice.batch };
let showBatchItems = false;
// Keep the typed offers across price refreshes, but always convert at the current rates.
const offers = new Map();
const select = (label, choices, value, change) => h('select', { 'aria-label': label, onchange: e => change(e.target.value) },
  choices.map(([id, text]) => h('option', { value: id, selected: value === id }, text)));
const goalUnits = [['chaos', 'Chaos'], ['div', 'Divine'], ['ex', 'Exalted']];
function goalControls(goal, save, editing) {
  const unit = goalUnits.find(([id]) => id === goal.unit)[1];
  const help = goal.needsAmount ? t('Digite um lucro maior que zero.') :
    !goal.perChaos ? t('Confira na Ange · I WANT {0} Orb · I HAVE Chaos Orb', unit)
    : goal.unit === 'chaos' ? t('Meta por peça em Chaos') : t('Ange · 1 {0} ≈ {1} chaos · válido por 1 h', unit, fmt.format(1 / goal.perChaos));
  const label = goal.fixed ? t('Lucro por peça') : t('Lucro mínimo');
  const minimum = h('input', { type: 'number', min: 0, step: 'any', inputMode: 'decimal', value: goal.minimum,
    'aria-label': label, oninput: () => editing?.(), onkeydown: e => { if (e.key === 'Enter') e.target.blur(); }, onchange: e => {
      const input = e.target;
      if (input.validity.badInput || !input.validity.valid) { input.value = goal.minimum; return; }
      save({ minimumProfit: input.valueAsNumber || 0 });
    } });
  // When clicking the checkbox right after typing, commit both changes in one render.
  const fixed = h('label', { class: 'ax-fixed', onmousedown: e => {
    if (document.activeElement === minimum) e.preventDefault();
  } }, h('input', { type: 'checkbox', checked: goal.fixed, onchange: e => {
    save({ fixedProfit: e.target.checked, minimumProfit: minimum.validity.valid ? minimum.valueAsNumber || 0 : goal.minimum });
  } }), t('Usar lucro fixo'));
  const hint = goal.fixed ? t('Teto do Trade = menor venda estimada − extração − lucro por peça. A margem percentual fica desligada.') :
    t('Combinações e candidatos usam a maior meta entre a margem e o mínimo. Zero mantém só a margem.');
  return h('div', { class: 'ax-goal' + (goal.fixed ? ' is-fixed' : '') },
    h('label', {}, t('Equivalente em'), select(t('Equivalente em'), goalUnits, goal.unit, profitUnit => save({ profitUnit }))),
    h('label', {}, label, h('span', {}, minimum, unit)), fixed,
    h('div', { role: 'status' }, h('strong', { class: !goal.perChaos || goal.needsAmount ? 'ax-warning' : '' }, help),
      h('small', {}, !goal.needsAmount && goal.minimumDiv === null ? t('Buscas com teto aguardam a cotação da Ange.') : hint)));
}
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
    const low = config.minimumDiv === null || m.profit < Math.max(m.sold ? 0 : m.revenue * config.margin / 100, config.minimumDiv ?? 0) - 1e-8;
    const tone = m.profit <= 0 ? 'is-down' : low ? 'ax-low' : 'is-up';
    const status = m.sold ? (m.auto ? t('Venda · Orb cotado') : t('Resultado real')) :
      m.atCap ? t('No teto') : tone === 'ax-low' ? t('Abaixo da meta') : t('Estimativa');
    fill(total, extractionResult(m.spend, config.chaosDiv, { goal: config.goal }), m.atCap ? h('small', {}, t('No teto')) : null);
    const reference = !m.sold && names.some(n => config.origin?.(n) === 'poe.ninja');
    fill(gain, h('strong', { class: reference && m.profit > 0 ? 'ax-low' : tone },
      extractionResult(m.profit, config.chaosDiv, { goal: config.goal, signed: true })), h('small', {}, reference ? t('Estimativa') + ' · poe.ninja' : status),
      low && m.profit > 0 && (m.sold || reference) ? h('small', {}, config.goal?.needsAmount ? t('Digite o lucro') : config.minimumDiv === null ? t('Falta câmbio') : t('Abaixo da meta')) : null);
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

export function combinations({ list, settings, goal, saveGoal, chart, priceOf, directDiv = () => null, cost, rate, open, picture, origin, changePrice, priceInput, seal, redraw, editing, market, selection = {} }) {
  closeHint();
  const hint = (el, name, count) => augmentHint(el, name, picture, priceOf(name) / config.chaosDiv, count, directDiv(name));
  const parts = catalog(list), config = { ...settings, goal, margin: goal?.margin ?? settings.margin, minimumDiv: goal?.minimumDiv, cost, rate, origin, chaosDiv: priceOf('Chaos Orb'), corruption: choice.corruption, strict: choice.strict };
  const group = h('section', { class: 'au-groups ax-panel' });
  const update = fn => { fn(); store('extraction-combos', choice); redraw(); };
  const go = (names, max) => {
    const q = search(parts, names, config, max);
    const market = search(parts, names, config, null, { market: true });
    return h('div', { class: 'ax-links' },
      q ? open('is-main', t('Com teto'), q, t('Buscar {0}', title(names))) : h('small', {}, goal?.needsAmount ? t('Digite o lucro') : config.minimumDiv === null ? t('Falta câmbio') : goal?.fixed ? t('Abaixo da meta') : t('Fora da margem')),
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
  const asChaos = (value, equivalent = true) => {
    if (!(config.chaosDiv > 0) || value == null) return '—';
    const amount = value / config.chaosDiv;
    return [fmt.format(amount) + ' chaos', equivalent && equivalentText(amount, goal)].filter(Boolean).join(' · ');
  };
  const ceiling = m => m.max ? asChaos(config.only ? m.max : m.max / rate) : '—';
  function oneSearch() {
    const scopes = [['singles', t('Todos os avulsos')], ['top', t('Os 8 mais caros')], ['2', t('Duplas')], ['3', t('Trios')]];
    if (!config.strict) scopes.push(['all', t('Avulsos, duplas e trios')]);
    const scope = config.strict && batchPrefs.scope === 'all' ? 'singles' : batchPrefs.scope;
    const targets = bulkTargets(list, parts, priceOf, config, scope, market?.cap);
    const save = changes => {
      choice.batch = Object.assign(batchPrefs, changes);
      store('extraction-combos', choice);
    };
    const preview = h('div', { class: 'ax-bulk-preview' });
    const items = h('div', { class: 'ax-bulk-items' });
    const excluded = new Set(Array.isArray(batchPrefs.excluded) ? batchPrefs.excluded : []);
    const controls = new Map();
    let available = new Set(), skippedKeys = new Set();
    function change(keys, include) {
      for (const key of keys) {
        if (include) excluded.delete(key);
        else excluded.add(key);
      }
      save({ excluded: [...excluded] });
      refresh();
    }
    function syncCheck(input, key) {
      input.disabled = !available.has(key);
      input.checked = !input.disabled && !excluded.has(key);
      input.indeterminate = skippedKeys.has(key);
      input.title = input.disabled ? t('Fora da seleção para este teto ou filtro.') :
        input.indeterminate ? t('Fora do link pelo limite de filtros.') : input.getAttribute('aria-label');
    }
    function checkbox(names) {
      const key = targetKey(names);
      const input = h('input', { type: 'checkbox', class: 'ax-pick', 'aria-label': t('Incluir {0} na busca única', title(names)),
        onchange: e => change([key], e.target.checked) });
      if (!controls.has(key)) controls.set(key, []);
      controls.get(key).push(input);
      syncCheck(input, key);
      return input;
    }
    // The candidate table can mount a second checkbox for each single augment.
    // Its own price groups and links stay independent of the one-tab search.
    if (['singles', 'top', 'all'].includes(scope)) {
      selection.check = name => checkbox([name]);
      selection.note = t('As caixas alteram só a busca única. Os botões de cada linha continuam independentes.');
    }
    const cells = new Map(targets.map(row => [row, h('label', {}, checkbox(row.names), picture(row.names[0], 21),
      h('span', {}, title(row.names)), h('small', {}, asChaos(row.m.sale, false),
        h('span', {}, [...new Set(row.names.map(n => origin?.(n) || 'poe.ninja'))].join(' · '))))]));
    const markAll = h('button', { type: 'button', onclick: () => change(available, true) }, t('Marcar todos'));
    const clearAll = h('button', { type: 'button', onclick: () => change(available, false) }, t('Desmarcar todos'));
    const summary = h('summary', {});
    const details = h('details', { open: showBatchItems, ontoggle: e => {
      if (e.target.isConnected) showBatchItems = e.target.open;
    } }, summary, h('div', { class: 'ax-pick-tools' }, markAll, clearAll,
      h('small', {}, t('O lucro desconta a peça e uma extração. Em duplas e trios, soma as vendas.'))), items);
    function refresh() {
      const result = bulkSearch(targets, config, batchPrefs.automatic ? null :
        { ...batchPrefs, includeCost: batchPrefs.includeCost && config.tool === 'orb' }, excluded);
      const eligible = result?.eligible ?? [];
      const next = new Set(eligible.map(r => targetKey(r.names)));
      if (next.size !== available.size || [...next].some(k => !available.has(k))) fill(items, eligible.map(r => cells.get(r)));
      available = next;
      skippedKeys = new Set(result?.skipped.map(r => targetKey(r.names)));
      for (const [key, inputs] of controls) for (const input of inputs) syncCheck(input, key);
      details.hidden = !result;
      if (!result) {
        const reason = goal?.needsAmount ? t('Digite um lucro maior que zero.') : config.minimumDiv === null ? t('Falta câmbio')
          : config.tool === 'orb' && !(cost > 0) ? t('Confira o preço do extrator.')
          : !batchPrefs.automatic && !batchPrefs.amount ? t('Digite o orçamento.')
          : t('Nenhum alvo cobre a meta nesse teto. Confira o valor e os filtros.');
        fill(preview, h('span', { role: 'status' }, reason));
        return;
      }
      const { used, skipped, cap, max, query } = result;
      fill(summary, t('Escolher alvos · {0} de {1} na busca', used.length, eligible.length));
      markAll.disabled = used.length + skipped.length === eligible.length;
      clearAll.disabled = !used.length;
      if (!query) {
        fill(preview, h('span', { role: 'status' }, t('Marque pelo menos um alvo para gerar o link.')));
        return;
      }
      const limit = config.only ? fmt.format(max) + ' div' : fmt.format(max) + ' ex (' + fmt.format(cap) + ' div)';
      const sale = Math.min(...used.map(r => r.m.sale));
      fill(preview, h('div', { role: 'status' },
        h('strong', {}, t('Teto no Trade · {0}', limit)),
        h('small', {}, t('Com extração · {0}', asChaos(cap + cost))),
        h('small', {}, t('Lucro estimado a partir de {0}', asChaos(sale - cap - cost)))),
        open('is-main', t('Buscar no Trade'), query, t('Buscar em uma aba até {0}', limit)));
      if (skipped.length) preview.append(h('small', { class: 'ax-bulk-note' },
        t('Ficaram fora para reduzir os filtros. Use as buscas individuais para {0}.', skipped.map(r => title(r.names)).join(' · '))));
    }
    const amount = h('input', { type: 'text', inputMode: 'decimal', value: batchPrefs.amount, disabled: batchPrefs.automatic,
      'aria-label': t('Orçamento'), oninput: e => { editing?.(); save({ amount: e.target.value.trim() }); refresh(); } });
    const unit = select(t('Moeda do orçamento'), goalUnits, batchPrefs.unit, unit => { save({ unit }); refresh(); });
    unit.disabled = batchPrefs.automatic;
    const toggle = (key, text) => h('label', { class: 'ax-bulk-toggle' }, h('input', {
      type: 'checkbox', checked: batchPrefs[key], onchange: e => { save({ [key]: e.target.checked }); redraw(); }
    }), text);
    refresh();
    return h('section', { class: 'ax-bulk' },
      h('div', { class: 'ax-bulk-main' },
        h('div', { class: 'ax-bulk-mode' }, h('h3', {}, t('Busca única no Trade')),
          select(t('Incluir na busca'), scopes, scope, scope => { save({ scope }); redraw(); })),
        h('div', { class: 'ax-bulk-price' }, h('span', {}, batchPrefs.includeCost && config.tool === 'orb'
          ? t('Orçamento total') : t('Máximo por peça')), h('div', {}, amount, unit)),
        h('div', { class: 'ax-bulk-options' },
          toggle('automatic', t('Usar o menor teto da lista')),
          !batchPrefs.automatic && config.tool === 'orb' ? toggle('includeCost', t('Incluir extrator no orçamento')) : null),
        preview),
      h('div', { class: 'ax-bulk-bottom' }, details,
        h('small', {}, t('Basta uma das opções. Confira os nomes e as quantidades nos encaixes antes de comprar.'))));
  }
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
      h('td', { class: 'is-cap' }, m?.max ? extractionResult(m.cap, config.chaosDiv, { goal, tag: 'span', extra: config.only ? '' : fmt.format(m.max) + ' ex · Trade' }) : '—'),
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
      h('span', {}, t('Revenda estimada'), extractionResult(m?.sale, config.chaosDiv, { goal, tag: 'strong' })),
      h('span', {}, t('Pague até'), m?.max ? extractionResult(m.cap, config.chaosDiv, { goal, tag: 'strong' }) : '—'), go(names, m?.max));
    return [pick, h('div', { class: 'ax-controls' },
      amounts(names).map(([n, k]) => h('div', {}, hint(h('span', { class: 'au-name' }, k + ' × ' + n), n, k), chart?.(n),
        h('span', { class: 'au-money' }, picture(n, 26), priceInput(priceOf(n) == null ? null : priceOf(n) / config.chaosDiv, t('Venda unitária de {0}', n), v => changePrice(n, v)), 'chaos'), seal(n), directDiv(n) > 0 ? h('small', {}, fmt.format(directDiv(n)) + ' div') : null))),
      result, breakdown(offerFields(names, m, config, editing))];
  }
  fill(group, market?.league ? resaleWatch({ market, list, config, editing, picture, t }) : null,
    goal && saveGoal ? goalControls(goal, saveGoal, editing) : null,
    oneSearch(),
    h('div', { class: 'ax-top' }, h('h3', {}, t('Combinações')), actions),
    h('p', {}, t('Valores em Chaos. Informe a compra e a venda total de uma peça. Confira as estimativas do poe.ninja na Ange antes de comprar. Passe o mouse no nome para ver os efeitos.')),
    choice.size ? presets() : custom(),
    h('p', { class: 'au-check' }, t('Sem teto inclui ofertas acima da margem. Confira cada encaixe e a taxa em ouro. Outras runas podem somar o mesmo efeito.')));
  return group;
}
