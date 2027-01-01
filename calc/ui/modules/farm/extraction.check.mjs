// node calc/ui/modules/farm/extraction.check.mjs
import assert from 'node:assert/strict';
import { bulkTargets, bulkSearch, targetKey } from './extraction-combos.js';
import { existsSync, readFileSync } from 'node:fs';
import { AZCAPA, IRON, catalog, estimate, recipes, search, signatures, combinedSearch, priceGroups, restoreChoice, listingDiv, settlement, augmentLines } from './extraction-combos.js';

const file = path => new URL(path, import.meta.url);
const range = (cap, sale = 25, source = 'Ange') => ({ cap, sale, source });
const ranges = (rows, individual) => priceGroups(rows, individual).map(g => [g.list.length, g.cap]);
const repriced = [range(9), range(10), range(8.5)];
assert.deepEqual(ranges(repriced), [[2, 9], [1, 8.5]]);
repriced[0] = range(20, 35);
assert.deepEqual(ranges(repriced), [[1, 20], [1, 10], [1, 8.5]]);
assert.deepEqual(ranges([range(10), range(10, 25, 'poe.ninja'), range(10, 20)]), [[1, 10], [1, 10], [1, 10]]);
assert.deepEqual(ranges([range(20), range(19)], true), [[1, 20], [1, 19]]);
assert.deepEqual(ranges([range(0), range(10, NaN), range(4, 0)]), []);
assert.deepEqual(ranges(Array.from({ length: 5 }, () => range(5))), [[4, 5], [1, 5]]);
const data = path => JSON.parse(readFileSync(file(path), 'utf8'));
const record = (name, slot, id, value) => ({ name, slots: [{ slot, id: 'rune.stat_' + id, value, text: '' }] });
const dex = 'Perfect Adept Rune';
const parts = catalog([record(IRON, 'armour', 3523867985, 20), record(AZCAPA, 'weapon', 3981240776, 15),
  record(dex, 'armour', 3261801346, 15), { ...record('Bound', 'weapon', 70, 50), bound: true },
  record('Limited', 'helmet', 50, 1), record('Ambiguous', 'armour', 3261801346, 12)]);
const pair = [AZCAPA, AZCAPA], mixed = [IRON, AZCAPA], triple = [IRON, IRON, dex];
const tecrod = "Tecrod's Gaze", rebirth = 'Perfect Rebirth Rune';
const safeParts = catalog([{ name: tecrod, slots: [record(tecrod, 'body armour', 836936635, 1.5),
  record(tecrod, 'gloves', 310945763, 25), record(tecrod, 'boots', 649025131, 10)].flatMap(a => a.slots) },
  record(rebirth, 'armour', 836936635, 0.5), record(IRON, 'armour', 3523867985, 20)]);
assert.equal(search(safeParts, [tecrod, IRON], { piece: 'body armour' }, 50), null);
assert.equal(search(safeParts, [tecrod, IRON], { piece: 'body armour' }, null, { market: true }), null);
assert.deepEqual(search(safeParts, [tecrod, IRON], {}, 50).stats[0].filters.map(f => f.id).sort(),
  ['rune.stat_310945763', 'rune.stat_649025131']);
assert.equal(search(safeParts, [rebirth, rebirth, rebirth], {}, 50).stats[0].filters[0].value.min, 1.5);
const price = n => ({ [IRON]: 1.99, [AZCAPA]: 2.25, [dex]: 2.57 })[n];
const settings = { rate: 318.9, cost: 3.2, margin: 20, only: false };
{
  const list = [record('A', 'helmet', 10, 1), record('B', 'tower shield', 11, 10),
    record('Below', 'boots', 12, 1), { ...record('Locked', 'helmet', 13, 1), bound: true },
    record('Tecrod', 'body armour', 836936635, 1.5)];
  const config = { cost: 55 / 20, margin: 0, minimumDiv: 15 / 20, rate: 300, chaosDiv: 1 / 20, tool: 'orb', corruption: 'true' };
  const quotes = { A: 200, B: 170, Below: 169, Locked: 500, Tecrod: 500 };
  const bid = { amount: '5', unit: 'div' };
  const find = (opts, b = bid) => bulkSearch(bulkTargets(list, catalog(list), n => quotes[n] / 20, opts, 'singles'), opts, b);
  const batch = find(config);
  const skipB = new Set([targetKey(['B'])]);
  const justA = bulkSearch(batch.eligible, config, bid, skipB);
  assert.equal(justA.used.length, 1);
  assert.equal(justA.eligible.length, 2);
  assert.deepEqual(justA.query.stats[0].filters.map(f => f.id), ['rune.stat_10']);
  assert.equal(justA.max, batch.max);
  assert.ok(bulkSearch(batch.eligible, config, null, skipB).max > batch.max);
  const none = bulkSearch(batch.eligible, config, bid, new Set(batch.eligible.map(row => targetKey(row.names))));
  assert.equal(none.query, null);
  assert.equal(none.eligible.length, 2);
  assert.deepEqual(none.used, []);
  assert.equal(targetKey(['A', 'B']), targetKey(['B', 'A']));
  assert.notEqual(targetKey(['A', 'A']), targetKey(['A']));
  assert.equal(bulkSearch(batch.eligible, config, bid, new Set([targetKey(['A', 'B'])])).used.length, 2);
  assert.deepEqual(batch.used.map(r => r.names[0]), ['A', 'B']);
  assert.equal(batch.query.stats[0].filters.length, 2);
  assert.equal(batch.query.stats[0].value.min, 1);
  assert.equal(batch.query.stats[1].type, 'not');
  assert.equal(batch.query.filters.misc_filters.filters.corrupted.option, 'true');
  assert.deepEqual(batch.query.filters.trade_filters.filters.price, { max: 1500 });
  assert.deepEqual(find({ ...config, only: true }).query.filters.trade_filters.filters.price, { max: 5, option: 'divine' });
  assert.equal(find({ ...config, piece: 'helmet' }).used.length, 1);
  assert.equal(find({ ...config, margin: 20 }).used.length, 1);
  assert.equal(find(config, { amount: '100', unit: 'chaos' }).max, 1500);
  assert.equal(find(config, { amount: '1500', unit: 'ex' }).max, 1500);
  assert.equal(find({ ...config, rate: 331 }, { amount: '1', unit: 'ex' }).max, 1);
  const inclusive = find(config, { ...bid, includeCost: true });
  assert.equal(inclusive.max, 675);
  assert.equal(inclusive.used.length, 3);
  assert.equal(find(config, { ...bid, amount: '4,95' }).max, 1485);
  for (const amount of ['', '0', '-1', '1e3', '1000']) assert.equal(find(config, { ...bid, amount }), null);
  assert.equal(find(config, { ...bid, amount: '2', includeCost: true }), null);
  for (const extra of [{ minimumDiv: null }, { cost: 0 }, { rate: null }]) assert.equal(find({ ...config, ...extra }), null);
  assert.equal(find(config, null).max, 1485);
  const runs = bulkTargets([], parts, () => 5, config, '2');
  const mixedBatch = bulkSearch(runs, config, bid);
  const accepts = effects => mixedBatch.query.stats.filter(g => g.type === 'count')
    .every(g => g.filters.some(f => effects.some(e => f.id === e.id && f.value.min === e.value.min)));
  for (const row of runs) for (const signature of signatures(parts, row.names)) assert.ok(accepts(signature));
  const ab = signatures(parts, mixed)[0];
  assert.ok(!accepts([ab[0]]) && !accepts([ab[1]]));
  assert.ok(accepts(ab));
  // Two mixed recipes cannot be satisfied by one effect of each.
  const duo = (a, b) => ({ names: [a, b], m: { max: 51 }, clauses: [[{ id: a }], [{ id: b }]] });
  const or = bulkSearch([duo('a', 'b'), duo('c', 'd')], config);
  const match = ids => or.query.stats.filter(g => g.type === 'count').every(g => g.filters.some(f => ids.includes(f.id)));
  for (const ids of ['ab', 'cd', 'abc']) assert.ok(match(ids));
  for (const ids of ['a', 'ac', 'ad', 'bc', 'bd']) assert.ok(!match(ids));
  const many = bulkSearch(Array.from({ length: 10 }, (_, i) => duo('a' + i, 'b' + i)), config);
  assert.ok(many.skipped.length && many.skipped.length + many.used.length === 10);
  assert.ok(many.query.stats.flatMap(g => g.filters).length <= 100);
  assert.equal(bulkSearch([...runs, ...batch.used], { ...config, strict: true }, bid), null);
  assert.equal(bulkSearch(runs, { ...config, strict: true }, bid).query.filters.equipment_filters.filters.total_augment_sockets.max, 2);
  const large = Array.from({ length: 10 }, (_, i) => record('S' + i, 'helmet', i, 5));
  assert.equal(bulkTargets(large, catalog(large), () => 50, config, 'top').length, 8);
}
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
for (const path of ['extraction-panel.js', 'extraction-effects.js', 'extraction-watch.js'])
  for (const [, k] of readFileSync(file(path), 'utf8').matchAll(/\bt\('([^']+)'/g)) assert.ok(dict[k], k);
const entry = (amount = '', unit = 'chaos') => ({ amount, unit });
const deal = { buy: entry('4'), sale: entry('86'), orb: entry('', 'div') };
const conf = { cost: 3.47, rate: 320, chaosDiv: 0.054855, tool: 'orb' };
const trade = (edits = {}, config = conf) => settlement({ ...deal, ...edits }, calc(pair), config);
assert.equal(trade().profit, 1.02811);
assert.equal(trade().spend, 3.68942);
assert.equal(trade().chaos.toFixed(2), '18.74');
assert.ok(trade().sold && trade().auto);
assert.equal(trade({ orb: entry('63') }).chaos, 19);
assert.equal(trade({ orb: entry('0') }).chaos, 82);
assert.equal(trade({ orb: entry('63') }, { ...conf, tool: 'room' }).chaos, 82);
assert.equal(trade({ sale: entry('0') }).profit, -3.68942);
assert.equal(trade({ buy: entry() }).error, 'purchase');
assert.equal(trade({ orb: entry('bad') }).error, 'invalid');
assert.equal(trade({ sale: entry('bad') }).error, 'invalid');
assert.equal(trade({ sale: entry() }).revenue, calc(pair).sale);
assert.equal(trade({ buy: entry('160', 'ex'), sale: entry('5', 'div'), orb: entry('3,1', 'div') }).profit, 1.4);
assert.equal(settlement(deal, null, conf).profit, 1.02811);
const testSlots = { armour: { l: ['+15 to Dexterity'], b: ['+20 to maximum Life'] }, caster: { l: ['+15 to Dexterity'] }, wand: { b: ['+80 to Evasion Rating'] } };
assert.deepEqual(augmentLines(testSlots, 2).map(r => [r.bonded, r.total]), [[false, '+30 to Dexterity'], [true, '+40 to maximum Life'], [true, '+160 to Evasion Rating']]);
assert.deepEqual(augmentLines(testSlots)[0].slots, ['Armour', 'Wand / Staff']);
if (existsSync(file('../../data/index/gear.json'))) {
  const gear = new Map(data('../../data/index/gear.json').runes.map(x => [x.n, x.s]));
  for (const n of new Set(recipes.flat())) assert.ok(augmentLines(gear.get(n)).length, n);
  assert.ok(augmentLines(gear.get(AZCAPA), 2).some(l => l.total === '+30 to Spirit'));
  assert.ok(augmentLines(gear.get(IRON), 2).some(l => l.bonded && l.total === '+40 to maximum Mana'));
}
if (existsSync(file('data/augments.json'))) {
  const actual = catalog(data('data/augments.json'));
  for (const names of recipes) assert.ok(signatures(actual, names).length, names.join(' + '));
  assert.ok(!actual.has('Raven-Touched Shard'));
  assert.ok(signatures(actual, [IRON, IRON]).some(group => group[0].value.min === 120));
}
// One Orb and one purchase per pair. No separate in-game Divine quote per rune.
const fx = 1 / 18.2;
const actual = { ...conf, chaosDiv: fx, cost: 54.6 * fx };
const adeptPair = Array(2).fill('Perfect Adept Rune');
const pricedPair = estimate(adeptPair, () => 35 * fx, { ...actual, margin: 20 });
const purchase = { buy: entry('1', 'div'), sale: entry(), orb: entry() };
const projection = settlement(purchase, pricedPair, actual);
assert.equal(projection.chaos.toFixed(2), '-2.80');
assert.equal((4 * projection.chaos).toFixed(2), '-11.20');
assert.equal(settlement({ ...purchase, sale: entry('70') }, pricedPair, actual).chaos, projection.chaos);
console.log('Extraction combinations OK');
