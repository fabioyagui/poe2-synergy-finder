import assert from 'node:assert/strict';
import { readSword } from './sword-read.js';

const sword = (...body) => [
  'Item Class: Two Hand Swords', 'Rarity: Rare', 'Glyph Impaler', 'Greatsword', '--------',
  'Two Hand Sword', 'Quality: +20% (augmented)', 'Physical Damage: 184-468 (augmented)',
  '--------', 'Requirements:', 'Level: 73', '--------', 'Sockets: S S S', '--------',
  'Item Level: 82', '--------', '25% increased Melee Strike Range with this weapon (implicit)',
  '--------', ...body,
].join('\r\n');
const flat = 'Adds 50 to 80 Physical Damage';
const low = 'Adds 27 to 46 Physical Damage';
const shared = 'Adds 34 to 58 Physical Damage';
const melee = '+5 to Level of all Melee Skills';
const magnitude = '15% increased Explicit Physical Modifier magnitudes';
const simple = readSword(sword(flat + ' (fractured)', '245% increased Physical Damage', '+175 to Accuracy Rating',
  '+13 to Maximum Rage', '26% increased Attack Speed', melee));
assert.deepEqual(simple, {
  sword: true, sealed: false, quality: 20, sockets: 3, level: 82, affixes: null,
  flat: true, fractured: true, pct: null, hybrid: null, rage: true, speed: true,
  melee: 5, magnitude: null, desecrated: null,
});
for (const [line, expected] of [[low, false], [shared, null], ['Adds 41 to 69 Physical Damage', null],
  ['Adds 42 to 69 Physical Damage', true], ['Adds 41 to 70 Physical Damage', true],
  ['Adds 10 to 86 Physical Damage', null], ['Adds 34 to 99 Physical Damage', null]]) {
  assert.equal(readSword(sword(line)).flat, expected, line);
}
const advanced = sword(
  '{ Fractured Prefix Modifier "Flaring" (Tier: 1) — Physical, Attack }',
  'Adds 34(34-51) to 58(58-86) Physical Damage',
  '{ Prefix Modifier "Merciless" (Tier: 1) }', '170(170-179)% increased Physical Damage',
  '{ Prefix Modifier "Dictator\'s" (Tier: 1) }', '76(75-79)% increased Physical Damage', '+185(175-200) to Accuracy Rating',
  '{ Suffix Modifier "of Berserking" (Tier: 1) }', '+18(13-18) to Maximum Rage',
  '{ Suffix Modifier "of Celebration" (Tier: 1) }', '28(26-28)% increased Attack Speed',
  '{ Suffix Modifier "of War" (Tier: 1) }', melee,
);
assert.deepEqual(readSword(advanced), { ...simple, pct: true, hybrid: true, affixes: 6 });
const mod = (...s) => readSword(sword(...s));
assert.equal(mod('{ Prefix Modifier "Tempered" (Tier: 2) }', shared).flat, false);
assert.equal(mod('{ Suffix Modifier "of Raging" (Tier: 2) }', '+12 to Maximum Rage').rage, false);
assert.equal(mod('{ Prefix Modifier "Vorana\'s" (Tier: 1) }', '+12 to Maximum Rage').rage, null);
assert.equal(mod('25% increased Attack Speed').speed, false);
assert.equal(mod('18% increased Attack Speed while on Full Life').speed, null);
assert.equal(mod('{ Prefix Modifier "Tyrannical" (Tier: 2) }', '169% increased Physical Damage').pct, false);
assert.equal(mod('{ Prefix Modifier "Emperor\'s" (Tier: 2) }', '74% increased Physical Damage', '+174 to Accuracy Rating').hybrid, false);
assert.equal(mod('{ Prefix Modifier "Dictator\'s" (Tier: 1) }', '79% increased Physical Damage').pct, null);
assert.equal(mod('{ Prefix Modifier "Merciless" (Tier: 1) }', '245% increased Physical Damage').pct, null);
assert.equal(mod('175% increased Physical Damage', '+189 to Accuracy Rating').pct, null);
assert.equal(mod('{ Suffix Modifier "of War" (Tier: 1) }', melee, '{ Prefix Modifier }').affixes, null);
assert.equal(mod('Fractured Item', flat, '+22 to Strength (fractured)').fractured, null);
assert.equal(mod('{ Fractured Prefix Modifier "Merciless" (Tier: 1) }', '171% increased Physical Damage',
  '{ Prefix Modifier "Flaring" (Tier: 1) }', flat).fractured, null);
assert.equal(mod('{ Fractured Prefix Modifier "Merciless" (Tier: 1) }', '171% increased Physical Damage', flat).fractured, null);
assert.equal(mod(flat, '{ Prefix Modifier "Merciless" (Tier: 1) }', '171% increased Physical Damage').affixes, null);
assert.equal(mod('{ Prefix Modifier "Merciless" (Tier: 1) }', '295% increased Physical Damage', magnitude).pct, null);
assert.equal(mod('Desecrated Suffix').desecrated, true);
assert.equal(mod('{ Desecrated Suffix Modifier "of X" }', '+12 to Strength').desecrated, true);
assert.equal(mod('+12 to Strength (desecrated)').desecrated, true);
assert.equal(mod(flat + ' (rune)', '26% increased Attack Speed (implicit)', melee + ' (enchant)').flat, null);
assert.equal(mod('{ Rune Modifier }', flat, '26% increased Attack Speed', melee).speed, null);
assert.equal(mod(melee + ' (rune)').melee, null);
assert.equal(mod('+4 to Level of all Melee Skills').melee, 4);
assert.equal(mod('15% increased Magnitude of Explicit Physical Modifiers').magnitude, true);
assert.equal(mod('15% increased Explicit Fire Modifier magnitudes').magnitude, null);
assert.equal(mod('Adds 42 to 70 Physical Damage', magnitude).flat, null);
assert.equal(mod('28% increased Attack Speed', magnitude).speed, true);
assert.equal(mod('{ Prefix Modifier "Flaring" (Tier: 1) }', 'Adds 58 to 98 Physical Damage',
  '{ Suffix Modifier "of Destruction" (Tier: 1) }', magnitude).flat, true);
assert.equal(readSword(sword(flat).replace('Item Level: 82', 'Item Level: 74')).flat, null);
for (const status of ['Twice Corrupted', 'Corrupted', 'Mirrored', 'Sanctified']) assert.equal(mod(status).sealed, true);
assert.equal(mod('Unidentified', flat).flat, null);
const magic = 'Item Class: Two Hand Sword\nRarity: Magic\nFlaring Greatsword of War\n--------\n' + flat;
assert.equal(readSword(magic).sword, true);
assert.equal(readSword(magic).sockets, null);
assert.equal(readSword(magic).quality, null);
assert.equal(readSword('Rarity: Normal\nSuperior Greatsword\n--------\nItem Level: 82').sword, true);
for (const wrong of [null, '', 'Greatsword', sword().replace('Two Hand Swords', 'One Hand Swords'),
  sword().replace('Greatsword', 'Iron Greatsword'), magic.replace('Flaring', 'Ultra'),
  sword().replace('Rare', 'Unique'), sword() + '\n' + sword(), sword().replace('Greatsword', 'Dread Longsword')]) {
  assert.equal(readSword(wrong).sword, false);
}
console.log('OK: Greatsword, texto inglês simples e avançado, tiers, fraturas, magnitude e leituras ambíguas.');
