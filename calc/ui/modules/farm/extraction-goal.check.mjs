import assert from 'node:assert/strict';
import { extractionGoal, FX_TTL } from './extraction-goal.js';
import { estimate, purchaseCeiling, tradeLimit, catalog, search, combinedSearch, AZCAPA, IRON } from './extraction-combos.js';

const now = 1800000000;
const point = price => ({ price, at: now });
const flip = {
  'Chaos Orb': { div: { buy: point(1 / 18), sell: point(1 / 20) } },
  'Exalted Orb': { chaos: { buy: point(1 / 15), sell: point(1 / 16) }, div: { buy: point(1 / 321) } },
};
const read = (profitUnit, minimumProfit, data = flip) => extractionGoal({ profitUnit, minimumProfit }, data, .05, now);
assert.equal(read('div', 2).perChaos, .05);
assert.equal(read('chaos', 40).minimumDiv, 2);
assert.equal(read('ex', 600).perChaos, 15);
assert.equal(read('ex', 600).minimumDiv, 2);
assert.equal(read('ex', 600, {}).minimumDiv, null);
assert.equal(read('div', 0, {}).minimumDiv, 0);
for (const bad of [undefined, {none:true}, {far:true}, {at:now-FX_TTL-1}, {price:1}]) {
  const data = structuredClone(flip);
  if (!bad) delete data['Chaos Orb'].div.sell;
  else Object.assign(data['Chaos Orb'].div.sell, bad);
  assert.equal(read('div', 1, data).minimumDiv, null);
}
const settings = { margin: 20, cost: 2, rate: 300, only: false };
const pair = [AZCAPA, AZCAPA];
const calc = (goal, only = false) => estimate(pair, () => 3, { ...settings, minimumDiv: goal.minimumDiv, only });
assert.equal(calc(read('div', 0)).max, 840);
assert.equal(calc(read('div', 1)).max, 840);
assert.equal(calc(read('div', 2)).max, 600);
assert.equal(calc(read('ex', 600)).max, 600);
assert.equal(calc(read('chaos', 40), true).max, 2);
assert.equal(calc(read('div', 7)).max, 0);
assert.equal(calc(read('div', 1, {})).max, 0);
assert.equal(purchaseCeiling(6, 20, 2, null), 0);
assert.equal(purchaseCeiling(6, 20, 2, 2), 2);
const catalogRows = [AZCAPA, IRON].map((name, i) => ({ name, slots: [{slot:'weapon', id:'rune.stat_' + i, value:15}] }));
const parts = catalog(catalogRows);
const m = calc(read('div', 2));
assert.equal(search(parts, pair, settings, m.max).filters.trade_filters.filters.price.max, 600);
assert.equal(combinedSearch(parts, [{names:pair, m}, {names:[IRON, IRON], m:calc(read('div', 3))}], settings)
  .query.filters.trade_filters.filters.price.max, 300);
assert.equal(search(parts, pair, settings, calc(read('div', 1, {})).max), null);
// 520 chaos sale, 57 chaos extraction. A fixed 14 should allow 449 rather
// than preserving the 20% margin. The toggle must not overwrite the saved 20%.
const prefs = { profitUnit: 'chaos', minimumProfit: 14, margin: 20, fixedProfit: true };
const target = (overrides, rates = flip) => extractionGoal({ ...prefs, ...overrides }, rates, .05, now);
const priced = (sale, goal, only = false, fee = 57) =>
  estimate(pair, () => sale / 40, { ...settings, ...goal, only, cost: fee / 20 });
const fixed = target({});
assert.equal(fixed.margin, 0);
assert.equal(priced(520, fixed).max, 449 * 15);
assert.equal(priced(520, fixed, true).max, 22.45);
assert.equal(priced(520, fixed, false, 0).max, 506 * 15);
assert.equal(priced(520, target({ fixedProfit: false })).max, 359 * 15);
assert.equal(priced(520, target({ minimumProfit: 0 })).max, 0);
assert.equal(priced(71, fixed).max, 0);
assert.equal(priced(520, target({ profitUnit: 'div' }, {})).max, 0);
assert.equal(priced(520, target({ profitUnit: 'div', minimumProfit: 2 })).max, 423 * 15);
assert.equal(priced(520, target({ profitUnit: 'ex', minimumProfit: 210 })).max, 449 * 15);
assert.equal(search(parts, pair, settings, priced(520, fixed).max).filters.trade_filters.filters.price.max, 6735);
const grouped = combinedSearch(parts, [{ names: pair, m: priced(314, fixed) }, { names: [IRON, IRON], m: priced(329, fixed) }], settings);
assert.equal(grouped.query.filters.trade_filters.filters.price.max, 243 * 15);
for (const rate of [17.3, 300, 331, 337.2]) {
  for (const ticks of [1, 7, 119, 553, 8082]) assert.equal(tradeLimit(ticks / rate, { rate }).max, ticks);
  assert.equal(tradeLimit(77.999999 / rate, { rate }).max, 77);
}
console.log('Extraction goals OK');
