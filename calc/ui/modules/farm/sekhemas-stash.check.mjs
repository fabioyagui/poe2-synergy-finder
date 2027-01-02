// node calc/ui/modules/farm/sekhemas-stash.check.mjs
import assert from 'node:assert/strict';
import { LIMIT, presets, setup, compile, inspectItem, optionsFor, describe, range } from './sekhemas-stash.js';
import { RELIC_BASES, RELIC_MODS } from './sekhemas-trade.js';

const matches = (s, item) => !inspectItem(item, compile(s)).missing.length;
const barya = setup(presets.barya[0]);
assert.equal(compile(barya).query, '"barya" "item level: 8[4-9]"');
const coin = 'Item Class: Trial Coins\r\nDjinn Barya\r\n--------\r\nArea Level: 80\r\nItem Level: 84\r\n';
assert.ok(matches(barya, coin));
assert.deepEqual(inspectItem(coin, compile(barya)).levels, ['Item Level: 84', 'Area Level: 80']);
assert.ok(!matches(barya, coin.replace('84', '83').replace('80', '84')));
assert.ok(!matches(barya, coin.replace('Djinn Barya', 'Seal Relic')));
assert.ok(!matches(barya, 'Djinn Barya\nArea Level: 84'));
assert.ok(matches({ ...barya, field: 'Area Level', low: 80, high: 80 }, coin));
assert.equal(compile({ ...barya, high: 84 }).query, '"barya" "item level: 84"');
assert.equal(compile({ ...barya, high: 84, levelOnly: true }).query, '"item level: 84"');
assert.ok(matches({ ...barya, levelOnly: true }, 'Item Level: 86'));
assert.ok(!matches({ ...barya, levelOnly: true }, 'Area Level: 86'));
assert.throws(() => compile({ ...barya, high: 83 }), /level/);
assert.throws(() => compile({ ...barya, field: '.*' }), /field/);
assert.throws(() => compile({ ...barya, base: '.*' }), /base/);
assert.throws(() => range(0, 84), /level/);
assert.throws(() => range(84.1, 85), /level/);
for (let lo = 1; lo <= 100; lo++) for (let hi = lo; hi <= 100; hi++) {
  const re = new RegExp('^' + range(lo, hi));
  for (let n = 1; n <= 100; n++) assert.equal(re.test(String(n)), n >= lo && n <= hi);
}

const gems = setup(presets.jewels[0]);
assert.ok(matches(gems, 'Ruby\n+2 to Maximum Rage'));
assert.ok(matches(gems, 'Sapphire\nMinions deal 12% increased Damage'));
assert.ok(matches(gems, 'Emerald\n17% increased Damage with Hits against Rare and Unique Enemies'));
assert.ok(!matches(gems, 'Sapphire\nMinions deal 9% increased Damage'));
const allRelics = setup(presets.relics[0]);
assert.ok(matches(allRelics, 'Seal Relic\n17% increased quantity of Relics dropped by Monsters'));
assert.ok(matches(allRelics, 'Tapestry Relic\nThe Merchant has an additional Choice'));
assert.ok(matches(allRelics, 'Incense Relic\n3 additional Rooms are revealed on the Trial Map'));
assert.ok(!matches(allRelics, 'Incense Relic\n2 additional Rooms are revealed on the Trial Map'));
const ruby = setup(presets.jewels.find(p => p.values.rage && p.values.crit));
const enhanced = 'Rarity: Rare\nRuby\n+3 to Maximum Rage\n18(12-18)% increased Critical Damage Bonus';
assert.ok(matches(ruby, enhanced));
assert.ok(!matches(ruby, enhanced.replace('Ruby', 'Time-Lost Ruby')));
assert.ok(!matches(ruby, enhanced.replace('18(', '15(')));
assert.ok(!matches(ruby, enhanced.replace('18(', 'Minions have 18(')));
assert.ok(!matches(ruby, 'Ruby\n+2 to Maximum Rage'));
assert.ok(matches({ ...ruby, any: true }, 'Ruby\n+2 to Maximum Rage'));
assert.ok(!matches({ ...ruby, any: true }, 'Sapphire\n18% increased Critical Damage Bonus'));
assert.ok(matches(setup(presets.jewels.find(p => p.values.prefix)), 'Ruby\n+3 to Maximum Rage\n51% increased Effect of Prefixes'));
const projectile = setup(presets.jewels.find(p => p.values.projectile));
assert.ok(!matches(projectile, 'Emerald\n2% increased Movement Speed\n12% increased Projectile Damage if you have dealt a Melee Hit'));
const hits = setup(presets.jewels.find(p => p.values.hits && p.values.attack));
assert.ok(matches(hits, 'Emerald\n17% increased Damage with Hits against Rare and Unique Enemies\n4% increased Attack Speed'));
const lost = setup(presets.jewels.find(p => p.values.small));
assert.ok(!matches(lost, 'Time-Lost Ruby\nUpgrades Radius to Medium\n25% reduced Effect of Small Passive Skills in Radius'));
const seal = setup(presets.relics.find(p => p.values.speed && p.values.relics));
const drops = 'Urn Relic\n7% increased Movement Speed\n19% increased quantity of Relics dropped by Monsters';
assert.ok(matches(seal, drops));
assert.ok(!matches({ ...seal, base: 'Seal Relic' }, drops));
assert.ok(!matches(seal, drops.replace('19%', '15%')));
assert.ok(!matches(seal, drops.replace('Relics', 'Keys')));
seal.mods[0].enabled = false;
assert.ok(matches(seal, drops.replace('7%', '4%')));
seal.mods[1].enabled = false;
assert.throws(() => compile(seal), /empty/);
seal.mods[1].enabled = true;
seal.mods[1].value = NaN;
assert.throws(() => compile(seal), /mod/);

const seen = new Set();
let count = 0;
for (const p of [...presets.jewels, ...presets.relics]) {
  const state = setup(p);
  assert.ok(matches(state, [p.bases[0], ...state.mods.map(describe)].join('\n')));
  if (p.screen) {
    for (const m of state.mods) m.value = m.max;
    assert.ok(compile(state).query.length <= LIMIT);
    continue;
  }
  for (const first of optionsFor(p, 0)) for (const second of optionsFor(p, 1)) {
    for (const edge of ['min','max']) {
      state.mods = [first, second].map(m => ({ ...m, enabled: true, value: m[edge] }));
      const { query } = compile(state);
      assert.ok(query.length <= LIMIT && !/undefined|NaN|#/.test(query));
      for (const base of p.bases) {
        if (p.category === 'relics') seen.add(base);
        const example = [base, ...state.mods.map(describe)].join('\n');
        assert.ok(matches(state, example), example);
        assert.ok(matches({ ...state, any: true }, base + '\n' + describe(state.mods[1])));
        count++;
      }
    }
  }
}
assert.equal(seen.size, RELIC_BASES.length);
for (const m of RELIC_MODS) {
  const p = presets.relics.find(p => p.base === m.bases[0]);
  assert.ok(optionsFor(p, Number(m.side === 'Suffix')).some(a => a.id === m.id));
}
const medium = setup(presets.relics.find(p => p.values.bossTaken));
medium.mods[1].value = 1;
assert.ok(matches(medium, 'Tapestry Relic\nBosses take 25% increased Damage\nAn additional Room is revealed on the Trial Map'));
assert.ok(matches(medium, 'Amphora Relic\nBosses take 25% increased Damage\n2 additional Rooms are revealed on the Trial Map'));
const roll = optionsFor(seal.preset, 1).find(m => m.id === 'roll');
const dodge = { ...seal, mods: [{ ...roll, enabled: true, value: 0.5 }] };
assert.ok(matches(dodge, 'Seal Relic\n+0.6 metre to Dodge Roll distance'));
assert.ok(!matches(dodge, 'Seal Relic\n+0.4 metre to Dodge Roll distance'));
console.log('Stash · 5050 level ranges · %d item cases · all presets passed offline', count);
