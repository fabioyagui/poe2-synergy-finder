import assert from 'node:assert/strict';
import { lot, recipe, quotes, number, products } from './map-lot.js';

const rates = quotes({ rates: { chaos: [17, 20], ex: [400] }, items: [
  { name: 'Orb of Alchemy', line: [.01] }, { name: 'Regal Orb', line: [.02] },
] });
assert.deepEqual(rates, { div: 20, ex: .05, alch: .2, regal: .4 });
assert.equal(number('0,25'), .25);
for (const v of [NaN, -1, '1,2.3', '', null, '  ', '1e300', false]) assert.equal(number(v), null);
const sample = { count: 10, base: 2, hits: 3, price: 10, goal: 5, sold: 1, received: 10 };
const t = (p = {}) => lot('t15', false, { ...sample, ...p }, rates);
assert.equal(t().cost, 23);
assert.equal(t().profit, 7);
assert.equal(t().needed, 3);
assert.equal(t().cap, 2.2);
assert.equal(t().floor, 28 / 3);
assert.equal(t().balance, -13);
assert.equal(t().left, 9);
assert.equal(t({hits:0}).profit, -23);
assert.equal(t({hits:0}).floor, null);
assert.equal(t({hits:1}).targetMet, false);
assert.equal(t({goal:9}).needed, 4);
assert.equal(t({price:1}).needed, 28);
assert.equal(t({qty_ex:12,qty_chaos:1,extra:4}).cost, 27.6);
assert.equal(t({base:40,baseUnit:'ex',price:'0,5',priceUnit:'div'}).profit, 7);
assert.equal(t({received:2, receivedUnit:'div',div:19}).balance, 15);
assert.equal(t({sold:0,received:''}).balance, -23);
assert.equal(t({price:'',hits:''}).balance, -13);
assert.equal(t({sold:11}).realError, true);
assert.equal(t({sold:1,received:''}).realError, true);
assert.equal(t({sold:0,received:5}).realError, true);
assert.equal(t({qty_ex:'3.5'}).error, 'quantity');
assert.equal(t({count:'0'}).error, 'count');
assert.equal(t({hits:11}).error, 'hits');
assert.equal(t({base:''}).profit, undefined);
assert.equal(t({price:''}).needed, undefined);
assert.equal(t({alch:0}).error, 'quote');
assert.equal(lot('t15', true, sample, rates).cost, 25.5);
assert.equal(lot('breach', false, sample, rates).cost, 22);
assert.equal(lot('ritual', true, sample, rates).cost, 24.5);
assert.equal(lot('t15', false, sample).error, 'quote');
assert.equal(lot('t15', false, {...sample,alch:1,ex:.1}).cost, 32);
assert.equal(lot('breach', false, {...sample,alch:.1,base:0}).cost, 1);
assert.equal(lot('t15', false, {...sample,baseUnit:'div',ex:1,alch:1}).error, 'base');
for (const id of Object.keys(products)) for (const magic of [true, false]) {
  const initial = magic ? 2 : 0;
  const r = recipe(id, magic);
  assert.equal(initial + (r.regal || 0) + 4 * (r.alch || 0) + (r.ex || 0), id === 't15' ? 6 : 4);
}
console.log('ok · receitas, custos, limites, cenários e saldo de vendas');
