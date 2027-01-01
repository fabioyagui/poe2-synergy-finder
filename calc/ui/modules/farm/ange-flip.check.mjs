// Apenas leituras fictícias. node ange-flip.check.mjs
import assert from 'node:assert/strict';
import { quote, fxQuote, routes, guide, simulate, equivalent } from './ange-flip-math.js';

const now = 1_800_000_000, options = { now, ttl: 300 };
const quoteAt = (price, stock = 10000, age = 0) => ({ price, at: now - age, bookAt: now - age, book: [[price, stock]] });
const pair = (buy, sell) => ({ buy: quoteAt(buy), sell: quoteAt(sell) });
const quotes = {
  'Chaos Orb': { div: pair(.0625, .05) },
  'Exalted Orb': { div: pair(.0025, .002), chaos: pair(.1, .05) },
  Fossil: { div: pair(3, 2), chaos: pair(25, 20), ex: pair(500, 400) },
};
const before = structuredClone(quotes);
const all = routes(quotes, options);
assert.deepEqual(quotes, before);
assert.equal(all.length, 6);
assert.ok(all.every(r => r.name === 'Fossil' && r.stock === 'ok' && r.age === 0));
assert.deepEqual(Object.fromEntries(all.map(r => [r.from + '/' + r.to, [r.cost, r.sale, r.fx, r.returned, r.profit]])), {
  'div/chaos': [3, 20, .05, 1, -2], 'chaos/div': [25, 2, 16, 32, 7],
  'div/ex': [3, 400, .002, 0, -3], 'ex/div': [500, 2, 400, 800, 300],
  'chaos/ex': [25, 400, .05, 20, -5], 'ex/chaos': [500, 20, 10, 200, -300],
});
assert.equal(all[0].roi, 60);
assert.equal(fxQuote(quotes, 'ex', 'div', options).stock, 25);
for (const currency of ['ex', 'other']) assert.equal(fxQuote(quotes, 'ex', currency, options), null);
for (const quantity of [0, -1, 1.1, NaN, Infinity, '2', Number.MAX_SAFE_INTEGER]) {
  assert.deepEqual(routes(quotes, { ...options, quantity }), []);
}
assert.deepEqual(routes(undefined, options), []);
assert.deepEqual(routes({ Fossil: quotes.Fossil, 'Exalted Orb': quotes['Exalted Orb'] }, options)
  .filter(r => r.from !== 'ex' && r.to !== 'ex'), []); // jamais triangular por uma moeda não selecionada

const input = () => ({
  'Chaos Orb': { div: { sell: quoteAt(.05, 120, 15) } },
  Rune: { div: { buy: quoteAt(.5, 10, 30) }, chaos: { sell: quoteAt(12, 10, 50) } },
});
const lot = (data, quantity = 10) => routes(data, { ...options, quantity })[0];
const single = lot(input(), 1), ten = lot(input());
assert.equal(single.profit, -1);
assert.equal(single.minQuantity, 10);
assert.equal(ten.profit, 1);
assert.equal(ten.roi, 20);
assert.equal(ten.age, 50);
assert.ok(Math.abs(single.theoreticalRoi - 20) < 1e-10);
assert.deepEqual(ten.stockLegs, ['ok', 'ok', 'ok']);
assert.equal(lot(input(), 11).stock, 'short');
for (const leg of [d => d.Rune.div.buy, d => d.Rune.chaos.sell, d => d['Chaos Orb'].div.sell]) {
  for (const bad of [{none:true}, {far:true}, {at:now - 301}, {at:now + 60}, {price:0}, {price:null}, {price:'1'}, {price:-2}, {price:Infinity}]) {
    const data = input();
    Object.assign(leg(data), bad);
    assert.equal(lot(data), undefined);
  }
  for (const change of [{book:undefined}, {book:[[12, null]]}, {bookAt:now - 301}, {book:[[99, 50]]}]) {
    const data = input();
    Object.assign(leg(data), change);
    assert.equal(lot(data).stock, 'unknown');
  }
  const thin = input();
  leg(thin).book[0][1]--;
  leg(thin).book.push([leg(thin).price, 999]);
  assert.equal(lot(thin).stock, 'short'); // não presume liquidez além do topo
  assert.equal(lot(thin).minQuantity, null);
}
const reverse = { 'Chaos Orb': { div: { buy: quoteAt(1 / 30, 29) } },
  Insignia: { chaos:{buy:quoteAt(29)}, div:{sell:quoteAt(1)} } };
assert.equal(lot(reverse, 1).returned, 30);
assert.equal(lot(reverse, 1).stock, 'short'); // o estoque do câmbio está em Chaos
reverse['Chaos Orb'].div.buy.book[0][1] = 30;
assert.equal(lot(reverse, 1).stock, 'ok');
assert.equal(lot(reverse, 1).profit, 1);
const crossed = input();
crossed.Rune.div.sell = quoteAt(.6);
assert.equal(quote(crossed, 'Rune', 'div', 'buy', options), null);
assert.equal(lot(crossed), undefined);
crossed.Rune.div.sell.at = now - 301;
assert.equal(lot(crossed).profit, 1);
crossed['Chaos Orb'].div.buy = quoteAt(.04);
assert.equal(lot(crossed), undefined);
const decimal = input();
decimal.Rune.div.buy = quoteAt(.14);
decimal.Rune.chaos.sell = quoteAt(.29);
assert.equal(lot(decimal, 100).cost, 14);
assert.equal(lot(decimal, 100).sale, 29);
assert.equal(equivalent(quotes, 20, 'chaos', 'div', options), 1);
assert.equal(equivalent(quotes, -16, 'chaos', 'div', options), -1);
assert.equal(equivalent({}, 10, 'div', 'div', options), 10);
assert.equal(equivalent(input(), 10, 'div', 'ex', options), null);
assert.equal(simulate(15, 1, 18, 2).profit, 6);
assert.equal(simulate(0, 1, 18, 1), null);
const older = input();
older.Rune.div.buy.bookAt = now - 200;
assert.equal(lot(older).age, 200);
for (const r of all) {
  const plan = guide(quotes, r, options);
  assert.equal(plan.length, 6);
  assert.equal(new Set(plan.map(p => [p.want, p.have].sort().join('|'))).size, 6);
  assert.ok(plan.every(p => p.q && p.reverse));
  assert.deepEqual(plan.slice(0, 3).map(p => p.q.price), [r.buy, r.sell, r.fx]);
}
console.log('Ange flip OK');
