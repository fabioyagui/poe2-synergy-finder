import assert from 'node:assert/strict';
import { exchangeChecklist, exchangeNames, chaosRow, exchangeQuote, divineEquivalent, CHECKLIST_LIMIT, ASSAULT } from './exchange-order.js';

// Os 24 favoritos com Divine dos dois prints, sem repetir o trecho em comum.
const favorites = [
  "Amanamu's Gaze",
  "Carved Majesty",
  "Chaos Orb",
  "Emergent Possibility",
  "Emergent Protection",
  "Emergent Vigour",
  "Exalted Orb",
  "Greater Rune of Alacrity",
  "Guatelitzi's Thesis",
  "Idol of Greust",
  "Idol of Ralakesh",
  "Jiquani's Soul Core of Quaking",
  "Jiquani's Soul Core of Severing",
  "Jiquani's Thesis",
  "Opiloti's Soul Core of Assault",
  "Perfect Body Rune",
  "Perfect Iron Rune",
  "Perfect Robust Rune",
  "Quipolatl's Thesis",
  "Soul Core of Azcapa",
  "Tecrod's Gaze",
  "Tzamoto's Soul Core of Ferocity",
  "Ulaman's Gaze",
  "Orb of Extraction",
];
const rows = favorites.map(name => ({ name, done: false })).reverse();
const before = rows.slice();
for (let i = 0; i <= rows.length; i++) {
  const { ordered, next, remaining } = exchangeChecklist(rows);
  assert.deepEqual(ordered.map(row => row.name), favorites);
  assert.equal(next, ordered[i]);
  assert.equal(remaining, rows.length - i);
  assert.deepEqual(rows, before);
  if (next) next.done = true;
}
const extra = { name: 'Perfect Resolve Rune' };
const partial = exchangeChecklist([rows[0], extra, { name: 'Chaos Orb', done: true }, { name: 'Ulaman’s Gaze' }]);
assert.deepEqual(partial.ordered.map(r => r.name), ['Chaos Orb', extra.name, 'Ulaman’s Gaze', 'Orb of Extraction']);
assert.equal(partial.next, extra);
assert.deepEqual(exchangeChecklist([]), { ordered: [], next: undefined, remaining: 0 });
const adept = 'Perfect Adept Rune';
const names = exchangeNames([adept, adept, 'Perfect Iron Rune'], [...favorites, 'Divine Orb', 'Extra 1', 'Extra 2', 'Extra 3']);
assert.ok(names.includes(adept) && names.length <= CHECKLIST_LIMIT && names.length === new Set(names).size);
assert.ok(!names.some(n => ['Exalted Orb', 'Divine Orb', 'Chaos Orb'].includes(n)));
assert.deepEqual(exchangeNames([adept], [], false), [adept]);
const priority = Array.from({length: 9}, (_, i) => 'Rune ' + i);
const more = Array.from({length: 40}, (_, i) => 'Augment ' + i);
const formerCutoff = exchangeNames(priority, [...more.slice(0, 14), ASSAULT, ...more.slice(14, 16)]);
assert.equal(formerCutoff.length, 27);
assert.ok(formerCutoff.includes(ASSAULT));
const full = exchangeNames(priority, [...more, ASSAULT]);
assert.equal(full.length, 32);
assert.ok(full.includes(ASSAULT) && priority.every(n => full.includes(n)));
assert.equal(divineEquivalent(102, 1 / 18), null);
assert.equal(divineEquivalent(500, 1 / 18), null);
assert.equal(divineEquivalent(501, 1 / 18), 27.83);
assert.equal(divineEquivalent(900, 1 / 18), 50);
assert.equal(divineEquivalent(900, null), null);
assert.equal(divineEquivalent(-540, 1 / 18), -30);
const sell = { unit: 'chaos', chaos: 35, div: 1.75 }, buy = { unit: 'chaos', chaos: 45, div: 2.25 };
const quote = (sides, name = adept) => exchangeQuote(name, sides, buy, 2.57);
assert.deepEqual(quote({ sell, buy }), { value: 1.75, source: 'sell' });
assert.equal(quote({ sell, buy }, 'Orb of Extraction').value, 2.25);
assert.equal(quote({ buy }).value, null);
assert.equal(quote({ sell }, 'Orb of Extraction').value, null);
assert.equal(quote({ sell: { none: true }, buy }).value, null);
assert.equal(exchangeQuote(adept, null, null, 2.57).source, 'reference');
const raw = { ref: 2.57, div: 1.75, sides: { sell: { div: 1.75, chaos: 35, book: [[1.75, 2]] } } };
const converted = chaosRow(raw, .05);
assert.equal(converted.div, 35);
assert.equal(converted.sides.sell.div, 35);
assert.deepEqual(converted.sides.sell.book, [[35, 2]]);
assert.deepEqual(raw.sides.sell.book, [[1.75, 2]]);
assert.equal(chaosRow(raw, 0).div, null);
const ferocity = "Tzamoto's Soul Core of Ferocity";
const divine = { sell: { div: 6, at: 10 } };
assert.equal(exchangeQuote(ferocity, null, divine, 4).value, null);
assert.equal(exchangeQuote(ferocity, divine, null, 4).value, null);
assert.equal(exchangeQuote('Orb of Extraction', null, { buy: { div: 3 } }, 4).value, null);
assert.equal(exchangeQuote(ferocity, { sell }, divine, 4).value, 1.75);
const pending = chaosRow({ name: ferocity, done: true, div: 6, sides: divine, divine }, .05);
assert.equal(pending.done, false);
assert.equal(pending.div, null);
assert.deepEqual(pending.sides, {});
assert.equal(pending.divine.sell.div, 6);
const two = chaosRow({ name: ferocity, done: true, sides: { sell }, divine }, .05);
assert.equal(two.div, 35);
assert.equal(two.divine.sell.div, 6);
console.log('Exchange checklist OK');
