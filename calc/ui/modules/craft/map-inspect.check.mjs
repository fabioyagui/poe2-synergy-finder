import assert from 'node:assert/strict';
import { inspectMap } from './map-inspect.js';

const item = (base, body, rarity = 'Rare') => [
  'Item Class: ' + (base.includes('Waystone') ? 'Waystones' : 'Tablets'),
  'Rarity: ' + rarity, ...(rarity === 'Rare' ? ['Doom Sanctum'] : []), base,
  '--------', ...body,
].join('\r\n');
const stone = item('Waystone (Tier 15)', [
  'Waystone Tier: 15', 'Pack Size: +20% (augmented)', 'Monster Effectiveness: +23% (augmented)',
  '--------', 'Monsters have 60% increased Stun Threshold', 'Monsters have 70% increased Ailment Threshold',
]);
const s = inspectMap('t15', stone);
assert.deepEqual([s.id, s.matches, s.tier, s.rarity, s.corrupted], ['t15', true, 15, 'rare', false]);
assert.deepEqual([s.packSize, s.effectiveness, s.target, s.usefulSuffix, s.affixes], [20, 23, true, true, null]);
assert.equal(inspectMap('t15', stone.replace('+20%', '+19%')).target, false);
assert.equal(inspectMap('t15', stone.replace('Effectiveness', 'Rarity')).target, null);
assert.equal(inspectMap('t15', stone.replace('Tier: 15', 'Tier: 16')).id, null);
const wrong = inspectMap('t15', stone.replaceAll('15', '16'));
assert.deepEqual([wrong.id, wrong.tier, wrong.matches, wrong.target], [null, 16, false, null]);
const magic = item('Teeming Waystone (Tier 15) of Flames', [
  '{ Implicit Modifier }', 'An implicit', '{ Prefix Modifier "Teeming" (Tier: 1) }',
  'A line', 'Another line of the same prefix', '{ Suffix Modifier "of Flames" }',
  'Area has patches of Ignited Ground',
], 'Magic');
const m = inspectMap('t15', magic);
assert.deepEqual([m.rarity, m.affixes, m.target, m.usefulSuffix], ['magic', 2, null, true]);
assert.equal(inspectMap('t15', magic.replace('Area has patches of Ignited Ground', '')).affixes, null);
assert.equal(inspectMap('t15', magic.replace('Prefix Modifier', 'Suffix Modifier')).affixes, null);
assert.equal(inspectMap('t15', magic.replace('Prefix Modifier', 'Prefix Mod')).affixes, null);
const six = item('Waystone (Tier 15)', ['Prefix', 'Suffix'].flatMap(side =>
  [1, 2, 3].flatMap(n => ['{ ' + side + ' Modifier "Test ' + n + '" }', 'Mod ' + n])));
assert.equal(inspectMap('t15', six).affixes, 6);

const extra = 'Unstable Breaches in Map spawn 2(1-2) additional Rare Monsters when Stabilised';
const hive = '50(30-60)% increased Quantity of Hiveblood found in Map';
const womb = '51% increased Quantity of Wombgifts found in Map';
const breach = (...mods) => inspectMap('breach', item('Breach Tablet', ['10 uses remaining', '--------', ...mods]));
const b = breach(extra, hive, '--------', 'Corrupted');
assert.deepEqual([b.uses, b.rares, b.hiveblood, b.wombgifts, b.target, b.corrupted], [10, 2, 50, null, true, true]);
assert.equal(breach(extra, womb).target, true);
assert.equal(breach(extra).target, null);
assert.equal(breach(hive).usefulSuffix, true);
assert.equal(breach(extra.replace('2(1-2)', 'an').replace('Monsters', 'Monster'), hive).target, false);
assert.equal(breach(extra, hive, hive.replace('50', '49')).hiveblood, null);
assert.equal(breach(extra, hive, 'Unidentified').target, null);
assert.equal(breach('50% increased Quantity of other items found in Map').usefulSuffix, null);

for (const [id, key, min, line] of [
  ['abyss', 'rares', 3, '# additional Rare Monsters are spawned from Abysses in Map'],
  ['ritual', 'rerolls', 2, 'Ritual Altars in Map allow rerolling Favours # additional times'],
  ['delirium', 'splinters', 25, '#% increased Stack size of Simulacrum Splinters found in Map'],
]) {
  const read = n => item('Teeming ' + id + ' Tablet of Haste', ['Uses Remaining: 8/10', line.replace('#', n)], 'Magic');
  const r = inspectMap(id, read(min));
  assert.deepEqual([r.id, r.uses, r[key], r.target, r.usefulSuffix], [id, 8, min, true, true]);
  assert.equal(inspectMap(id, read(min - 1)).target, false);
  const mismatch = inspectMap('breach', read(min));
  assert.deepEqual([mismatch.id, mismatch.matches, mismatch.target], [id, false, null]);
}
const plain = inspectMap('ritual', item('Ritual Tablet', ['10 uses remaining'], 'Normal'));
assert.deepEqual([plain.rarity, plain.affixes, plain.target], ['normal', null, null]);
assert.equal(inspectMap('breach', 'Item Class: Tablet\nRarity: Magic\nTeeming Breach Tablet\n10 uses remaining\n' + hive).usefulSuffix, true);
assert.equal(inspectMap('t15', 'Waystone (Tier 15)').corrupted, null);
for (const bad of [null, '', 'Corrupted rumour', stone + '\n' + stone, stone.replace('Waystones', 'Rings')]) {
  const r = inspectMap('t15', bad);
  assert.deepEqual([r.id, r.matches, r.target, r.affixes], [null, false, null, null]);
}
console.log('OK: leitura local de cinco bases, valores-limite, texto simples, avançado, parcial e incompatível.');
