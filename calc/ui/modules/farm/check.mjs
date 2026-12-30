// Prova da conta da sessão e das traduções. Uso: node ui/modules/farm/check.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import * as m from './session-math.js';

assert.deepEqual(['1,5', '1.5', ' 12 ', '', 'x', '-3', '.5', '1.2.3'].map(m.number), [1.5, 1.5, 12, null, null, null, 0.5, null]);
const s = { id: 'a', strategy: ' Breach ', league: 'L', build: 'B', coin: 'chaos', rates: { chaos: 10, ex: 200 }, ran: 60000, since: null, marks: [20000, 60000], entries: [
  { kind: 'cost', name: 'Waystone', qty: 1, price: 3, coin: 'chaos', each: true },
  { kind: 'loot', name: 'Divine Orb', qty: 2, price: 1, coin: 'div' },
  { kind: 'loot', name: 'Exalted Orb', qty: 40, price: 1, coin: 'ex' },
  { kind: 'loot', name: 'Raro', qty: 1, price: 5, coin: 'div', stuck: true },
  { kind: 'loot', name: 'Sem preço', qty: 1, price: null, coin: 'div' }] };
const sum = m.totals(s);
assert.deepEqual([sum.cost, sum.revenue, sum.stuck, sum.profit, sum.unpriced.length], [6, 22, 50, 16, 1]);
assert.equal(m.convert(1, 'div', 'ex', {}), null);
assert.equal(m.convert(5, 'ex', 'chaos', { chaos: 10, ex: 50 }), 1);
assert.equal(m.elapsed(s, 999), 60000);
assert.equal(m.elapsed({ ran: 1000, since: 5000 }, 8000), 4000);
assert.deepEqual(m.rounds(s), [20000, 40000]);
assert.equal(m.perHour(10, 1800000), 20);
assert.equal(m.perHour(10, 0), null);
assert.deepEqual([m.median([]), m.median([3, 1, 2]), m.median([4, 1])], [null, 2, 2.5]);
const done = m.finish(s, { minutes: 30, source: 'poe.ninja', notes: 'a|b', date: '2026-01-02' });
assert.equal(done.perHour, 32);
assert.ok(m.valid(done) && !m.valid({ id: 'x' }) && !m.valid({ ...done, coin: 'x' }) && !m.valid({ ...done, minutes: null }));
assert.equal(m.toFinder([done]), '| 2026-01-02 | L | Breach | B | 30 min | 2 | 6 chaos | 22 chaos | 32.00 chaos/h | poe.ninja | a/b |');
assert.equal(m.merge([done], [{ ...done, notes: 'novo' }, { ...done, id: 'b' }]).length, 2);

// Todo t('...') das partes tem tradução em inglês.
for (const [file, part] of [['index.js', 'farm'], ['session.js', 'session'], ['strategies.js', 'strategies'], ['prices.js', 'prices'], ['coins.js', 'coins'], ['breach.js', 'breach'], ['breach-presets.js', 'breach'], ['breach-log.js', 'breach'], ['breach-maps.js', 'breach'], ['breach-setups.js', 'breach']]) {
  const read = (n) => { try { return readFileSync(new URL(n, import.meta.url), 'utf8'); } catch { return null; } };
  const code = read(file), dict = JSON.parse(read(`${part}.en.json`) || '{}');
  if (!code) { console.log(`${file}: ausente`); continue; }
  const missing = [...code.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map((x) => x[1].replace(/\\'/g, "'")).filter((k) => dict[k] === undefined);
  assert.deepEqual([...new Set(missing)], [], `${file} sem tradução`);
}
console.log('ok');
