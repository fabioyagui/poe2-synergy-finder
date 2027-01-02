// node calc/ui/modules/farm/stash-catalog-value.check.mjs
import assert from 'node:assert/strict';
import { marketIndex, evaluate, related } from './stash-catalog-value.js';

const now = 1800000000000, day = 86400000;
const mods = ['+2 to Maximum Rage', '16% increased Critical Damage Bonus'];
const gem = { kind: 'jewel', base: 'Ruby', rarity: 'Rare', identified: true, mods };
const simple = (x, lines) => evaluate({ ...gem, ...x, mods: lines });
assert.equal(simple({}, mods).priority, 'high');
assert.deepEqual(simple({}, mods).reasons, mods);
assert.equal(simple({}, [mods[0], mods[0]]).priority, 'check');
assert.equal(simple({}, ['+3 to Maximum Rage']).priority, 'check');
assert.equal(simple({}, ['+1 to Maximum Rage']).priority, 'low');
assert.equal(simple({ base: 'Time-Lost Diamond' }, []).priority, 'check');
assert.equal(simple({ identified: false }, []).priority, 'check');
assert.equal(simple({ base: 'Sapphire' }, ['Minions deal 17% increased Damage', 'Minions have 4% increased Attack and Cast Speed']).priority, 'high');
assert.equal(simple({}, ['12% increased Totem Life', '12% increased Totem Placement Speed']).priority, 'high');
assert.equal(simple({ kind: 'other' }, mods).priority, 'low');
assert.equal(simple({ kind: 'other', rarity: 'Unique' }, mods).priority, 'check');
const relic = { kind: 'relic', rarity: 'Magic', base: 'Seal Relic' };
const pair = ['+20% to Honour Resistance', '7% increased Movement Speed'];
assert.equal(simple(relic, pair).priority, 'high');
assert.equal(simple({ ...relic, base: 'Amphora Relic' }, [pair[0]]).priority, 'low');
assert.equal(simple({ ...relic, base: 'Amphora Relic' }, ['The Merchant has an additional Choice']).priority, 'check');
assert.equal(simple(relic, ['15% increased quantity of Relics dropped by Monsters']).priority, 'low');
assert.equal(simple(relic, ['16% increased quantity of Relics dropped by Monsters']).priority, 'check');
assert.equal(simple({ kind: 'barya', ilvl: 84 }, []).priority, 'check');
assert.equal(simple({ kind: 'barya', area: 80 }, []).priority, 'check');
assert.equal(simple({ kind: 'barya', area: 60, ilvl: 75 }, []).priority, 'low');

const row = (amount, patch) => ({ name: 'Test ' + amount, frame: 2, base: 'Ruby', mods, ilvl: 81, price: { currency: 'divine', amount }, ...patch });
const items = {
  a: row(5, { old: [{ amount: 10 }] }), b: row(12, { mods: ['18% increased Critical Damage Bonus', mods[0]] }),
  c: row(9), d: row(1), relisted: row(5, { mods: [...mods].reverse() }), wrong: row(2, { base: 'Emerald' }),
  magic: row(3, { frame: 1 }), over: row(55, { mods: [mods[0], '24% increased Critical Damage Bonus'] }),
  weak: row(4, { mods: ['+1 to Maximum Rage', mods[1]] }), extra: row(18, { mods: [...mods, '10% increased Melee Damage'] }),
  other: row(27, { price: { currency: 'chaos', amount: 27 } }), hidden: row(45), unobserved: row(33),
  solo: row(72, { mods: [mods[0]] }), bad: row(NaN), expensive: row(20, { frame: 3 }),
  seal: row(15, { frame: 1, base: 'Hasted Seal Relic of Merit', mods: pair }),
};
const reads = [
  { at: (now - 5 * day) / 1000, items: ['a', 'b'] },
  { at: now - day, items: Object.keys(items).filter(k => !['hidden', 'unobserved', 'd', 'b'].includes(k)) },
  { at: now, account: 'hidden', items: ['hidden'] },
];
const data = { items, reads, shops: [{ account: 'hidden', hidden: true }] };
const index = marketIndex(data, now);
assert.equal(related(gem,index).best,2);
assert.equal(related({ ...gem,mods:[mods[0]] }, index),null);
assert.equal(related({ ...gem,base:'Time-Lost Ruby' }, index),null);
assert.equal(related(gem,marketIndex(data, now + day * 31)),null);
assert.deepEqual(evaluate(gem, index), { priority: 'high', reasons: mods, count: 3, min: 5, max: 12, median: 9, ageDays: 5 });
assert.equal(evaluate({ ...gem, mods: [mods[0]] }, index).count, 0);
assert.equal(evaluate({ ...gem, identified: false }, index).count, 0);
assert.equal(evaluate({ ...gem, kind: 'other' }, index).count, 0);
assert.equal(evaluate({ ...gem, mods: ['+2(1-2) to Maximum Rage', mods[1] + ' (fractured)'] }, index).count, 3);
assert.equal(evaluate({ ...relic, identified: true, mods: pair }, index).count, 1);
assert.equal(evaluate({ ...relic, identified: true, mods: pair }, index).min, null);
assert.equal(evaluate(gem, marketIndex(data, now + day * 31)).median, null);
assert.equal(evaluate(gem, marketIndex(null)).count, 0);
assert.equal(evaluate(gem, marketIndex({ ...data, reads: [...reads, { at: now, items: ['d'] }] }, now)).median, 7);
console.log('ok: local catalog priorities and comparable Divine listings');
