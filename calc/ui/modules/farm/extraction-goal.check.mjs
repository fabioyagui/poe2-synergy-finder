import assert from 'node:assert/strict';
import { extractionGoal, FX_TTL } from './extraction-goal.js';
import { estimate, purchaseCeiling, catalog, search, combinedSearch, AZCAPA, IRON } from './extraction-combos.js';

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
console.log('Extraction goals OK');
