// node calc/ui/modules/farm/extraction.check.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { AZCAPA, IRON, catalog, estimate, recipes, search, signatures, combinedSearch, restoreChoice, listingDiv } from './extraction-combos.js';

const file = path => new URL(path, import.meta.url);
const data = path => JSON.parse(readFileSync(file(path), 'utf8'));
const record = (name, slot, id, value) => ({ name, slots: [{ slot, id: 'rune.stat_' + id, value, text: '' }] });
const dex = 'Perfect Adept Rune';
const parts = catalog([record(IRON, 'armour', 3523867985, 20), record(AZCAPA, 'weapon', 3981240776, 15),
  record(dex, 'armour', 3261801346, 15), { ...record('Bound', 'weapon', 70, 50), bound: true },
  record('Limited', 'helmet', 50, 1), record('Ambiguous', 'armour', 3261801346, 12)]);
const pair = [AZCAPA, AZCAPA], mixed = [IRON, AZCAPA], triple = [IRON, IRON, dex];
const price = n => ({ [IRON]: 1.99, [AZCAPA]: 2.25, [dex]: 2.57 })[n];
const settings = { rate: 318.9, cost: 3.2, margin: 20, only: false };
const amount = (value, unit, rate = 320, chaos = 0.055) => listingDiv({ amount: value, unit }, rate, chaos);
assert.equal(amount('4', 'chaos'), 0.22);
assert.equal(amount('4', 'chaos', 320, 0.06), 0.24);
assert.equal(amount('80', 'ex'), 0.25);
assert.equal(amount('80', 'ex', 400), 0.2);
assert.equal(amount(' 0,25 ', 'div'), 0.25);
assert.equal(amount('.25', 'div'), 0.25);
assert.equal(amount('', 'div'), undefined);
assert.equal(amount('0', 'div'), 0);
for (const bad of [amount('-1', 'div'), amount('4', 'ex', 0), amount('2', 'chaos', 300, null), amount('abc', 'ex')]) {
  assert.equal(bad, null);
  assert.equal(estimate(pair, price, settings, bad), null);
}
assert.equal(estimate(pair, price, settings, amount('2', 'div')).profit, -0.7);
assert.equal(estimate(pair, price, { ...settings, cost: 0 }, amount('4', 'chaos')).spend, 0.22);
const calc = (n, opt = {}) => estimate(n, price, { ...settings, ...opt });
assert.equal(calc(pair).max, 127);
assert.equal(calc(pair).sale, 4.5);
assert.equal(calc(pair, { only: true }).max, 0.4);
assert.equal(calc(pair, { cost: 0, only: true }).max, 3.6);
assert.equal(calc(triple).sale, 6.55);
assert.equal(estimate(pair, price, settings, 4 * 0.0598).profit, 1.0608);
assert.equal(calc([IRON, IRON]).max, 0);
assert.equal(calc([IRON, IRON], { margin: 10 }).max, 121);
assert.equal(calc([IRON, 'unknown']), null);
assert.equal(calc(pair, { rate: 0 }), null);
assert.equal(search(parts, pair, settings, 0), null);
assert.equal(search(parts, mixed, { piece: 'boots' }, 90), null);
for (const combo of [['Bound', IRON], ['Limited', 'Limited'], [dex, 'Ambiguous'], [IRON], [...pair, ...pair]])
  assert.deepEqual(signatures(parts, combo), []);
const q = search(parts, pair, settings, 127);
const bundle = names => ({ names, m: calc(names) });
assert.equal(combinedSearch(parts, [pair, mixed, [IRON, IRON]].map(bundle), settings), null);
assert.equal(combinedSearch(parts, [pair, [IRON, IRON, IRON]].map(bundle), settings), null);
const batch = combinedSearch(parts, [pair, mixed, [dex, dex], [IRON, IRON]].map(bundle), settings);
assert.equal(batch.count, 2);
assert.equal(batch.query.filters.trade_filters.filters.price.max, 127);
assert.deepEqual(batch.query.stats[0].filters.map(f => f.id), ['rune.stat_3981240776', 'rune.stat_3261801346']);
assert.equal(batch.query.stats[0].value.min, 1);
assert.deepEqual(batch.query.stats[1], q.stats[1]);
assert.deepEqual(q.stats[0].filters, [{ id: 'rune.stat_3981240776', value: { min: 30, max: 30 } }]);
assert.deepEqual(q.filters.equipment_filters.filters.total_augment_sockets, { min: 2 });
assert.equal(q.filters.trade_filters.filters.price.max, 127);
assert.equal(q.filters.misc_filters, undefined);
assert.equal(q.filters.type_filters, undefined);
const strict = search(parts, pair, { ...settings, strict: true, corruption: 'false' }, 127);
assert.equal(strict.filters.misc_filters.filters.corrupted.option, 'false');
assert.equal(strict.filters.type_filters.filters.rarity.option, 'nonunique');
assert.deepEqual(strict.filters.equipment_filters.filters.total_augment_sockets, { min: 2, max: 2 });
const noCap = search(parts, pair, settings, 0, { market: true });
assert.equal(noCap.filters.trade_filters, undefined);
assert.deepEqual(noCap.stats, q.stats);
const all = combinedSearch(parts, [pair, mixed, [IRON, IRON]].map(bundle), settings, { market: true });
assert.equal(all.count, 2);
assert.equal(all.query.filters.trade_filters, undefined);
assert.equal(all.query.filters.misc_filters, undefined);
assert.deepEqual(search(parts, pair, { only: true }, null, { market: true }).filters.trade_filters.filters.price, { option: 'divine' });
const prior = restoreChoice({ names: mixed, size: 3, corruption: 'false' });
assert.equal(prior.corruption, 'any');
assert.equal(prior.size, 3);
assert.deepEqual(prior.names, mixed);
assert.equal(restoreChoice({ ...prior, corruption: 'false' }).corruption, 'false');
assert.equal(restoreChoice({ corruption: 'true' }).corruption, 'true');
assert.equal(q.status.option, 'securable');
assert.ok(q.stats.find(g => g.type === 'not').filters.some(f => f.id === 'explicit.stat_2081918629'));
const tr = search(parts, triple, { piece: 'body armour', corruption: 'true', only: true }, 1.25);
assert.equal(tr.filters.misc_filters.filters.corrupted.option, 'true');
assert.equal(tr.filters.type_filters.filters.category.option, 'armour.chest');
assert.equal(tr.filters.equipment_filters.filters.total_augment_sockets.min, 3);
assert.deepEqual(tr.filters.trade_filters.filters.price, { option: 'divine', max: 1.25 });
assert.deepEqual(tr.stats.filter(g => g.type === 'count').map(g => g.filters[0].value.min), [40, 15]);
assert.equal(search(parts, mixed, { corruption: 'any' }, 1).filters.misc_filters, undefined);
const dict = data('extraction-panel.en.json');
for (const [, k] of readFileSync(file('extraction-panel.js'), 'utf8').matchAll(/\bt\('([^']+)'/g)) assert.ok(dict[k], k);
if (existsSync(file('data/augments.json'))) {
  const actual = catalog(data('data/augments.json'));
  for (const names of recipes) assert.ok(signatures(actual, names).length, names.join(' + '));
  assert.ok(!actual.has('Raven-Touched Shard'));
  assert.ok(signatures(actual, [IRON, IRON]).some(group => group[0].value.min === 120));
}
console.log('Extraction combinations OK');
