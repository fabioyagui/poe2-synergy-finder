import assert from 'node:assert/strict';
import { exchangeChecklist } from './exchange-order.js';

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
console.log('Exchange checklist OK');
