// node calc/ui/modules/farm/sekhemas-trade.check.mjs — sem requisições.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fromAltar } from './sekhemas-trade.js';
import { BARYA_BASES, BARYA_MODS, RELIC_BASES, RELIC_MODS, sekhemasQuery, sekhemasTrade } from './sekhemas-trade.js';

const read = url => JSON.parse(readFileSync(url, 'utf8'));
const liveIndex = new URL('../../data/index/trade.json', import.meta.url);
const fallback = new URL('../../../gamedata/trade.json', import.meta.url);
const [league] = read(existsSync(liveIndex) ? liveIndex : fallback).leagues;
assert.ok(league);
globalThis.fetch = () => assert.fail('Consulta de rede durante geração de link.');
let count = 0;
async function decode(options, name = league) {
  const url = new URL(await sekhemasTrade(name, options));
  assert.equal(url.origin, 'https://pathofexile2.com');
  assert.equal(url.search + url.hash, '');
  const path = url.pathname.split('/');
  assert.deepEqual(path.slice(0, -1), ['', 'trade', 'search', 'poe2', encodeURIComponent(name)]);
  const payload = path.at(-1);
  assert.match(payload, /^[a-zA-Z0-9_-]+$/);
  const query = JSON.parse(gunzipSync(Buffer.from(payload, 'base64url')));
  assert.equal(query.type, options.base);
  assert.deepEqual(query.status, { option: 'securable' });
  assert.equal(query.stats.length, 1);
  assert.equal(query.stats[0].type, 'and');
  count++;
  return query;
}

assert.equal(RELIC_BASES.length, 7);
assert.deepEqual(fromAltar('Seal Relic', ['19% INCREASED QUANTITY OF RELICS DROPPED BY MONSTERS', '7% increased Movement Speed']),
  { relics:19, speed:7 });
assert.deepEqual(fromAltar('Seal Relic', ['+19% to Honour Resistance', 'Gain 55 Sacred Water at the start of the Trial']),
  { resistance:19, startWater:55 });
assert.deepEqual(fromAltar('Seal Relic', ['+38% to Honour Resistance','The Merchant has an additional Choice']), {});
assert.deepEqual(fromAltar('Tapestry Relic', ['+38% to Honour Resistance','The Merchant has an additional Choice']),
  { resistance:38, merchant:1 });
assert.equal(BARYA_BASES.length, 5);
assert.equal(new Set(RELIC_MODS.map(m => m.stat)).size, 35);
assert.equal(new Set(BARYA_MODS.map(m => m.stat)).size, 90);
for (const base of RELIC_BASES) {
  const mods = RELIC_MODS.filter(m => m.bases.includes(base));
  assert.equal(new Set(mods.map(m => m.id)).size, mods.length);
  for (const m of mods) {
    const query = await decode({ base, mods: { [m.id]: m.max } });
    assert.deepEqual(query.filters, { type_filters: { filters: { rarity: { option: 'magic' } } } });
    const filter = { id: m.stat };
    if (m.min !== m.max) filter.value = m.invert ? { max: -m.max } : { min: m.max };
    assert.deepEqual(query.stats[0].filters, [filter]);
    assert.throws(() => sekhemasQuery({ base, mods: { [m.id]: m.max + m.step } }));
  }
}
const seal = await decode({ base: 'Seal Relic', mods: { speed: 7, keys: 21 } });
assert.deepEqual(seal.stats[0].filters, [
  { id: 'sanctum.stat_1416455556', value: { min: 7 } },
  { id: 'sanctum.stat_729354668', value: { min: 21 } },
]);
const merchant = await decode({ base: 'Tapestry Relic', mods: { merchant: 1, discount: 8 } });
assert.deepEqual(merchant.stats[0].filters, [
  { id: 'sanctum.stat_290775436' }, { id: 'sanctum.stat_3096446459', value: { max: -8 } },
]);
const coin = { base: 'Djinn Barya' };
for (const [i, area_level] of [{ min: 1, max: 44 }, { min: 45, max: 59 }, { min: 60, max: 74 }, { min: 75 }].entries()) {
  const query = await decode({ ...coin, trials: i + 1 });
  assert.deepEqual(query.filters, { misc_filters: { filters: { area_level } } });
  assert.deepEqual(query.stats[0].filters, []);
}
assert.deepEqual((await decode({ ...coin, trials: 4, level: 80 })).filters.misc_filters.filters.area_level, { min: 80 });
assert.equal((await decode(coin, 'A/B & C')).filters, undefined);
for (const base of BARYA_BASES.slice(1)) {
  for (const m of BARYA_MODS) {
    const query = await decode({ base, mods: { [m.id]: 1 } });
    assert.deepEqual(query.stats[0].filters, [{ id: m.stat }]);
  }
}
const saved = await decode({ base: 'Test of Time Barya', level: 75, mods: { 'Sacred Mirror': 1, 'Silver Tongue': 1 } });
assert.deepEqual(saved.stats[0].filters, [{ id: 'sanctum.sanctum_effect_27130' }, { id: 'sanctum.sanctum_effect_24536' }]);
for (const bad of [
  { base: "Balbala's Barya" }, { ...coin, trials: 5 }, { ...coin, trials: 3, level: 75 }, { ...coin, level: -1 },
  { ...coin, mods: { 'Hare Foot': 1 } }, { base: 'Test of Time Barya', trials: 4 },
  { base: 'Urn Relic', mods: { keys: 20, relics: 16 } }, { base: 'Seal Relic', mods: { honour: 31 } },
  { base: 'Seal Relic', mods: { roll: 0.35 } }, { base: 'Seal Relic', mods: { rooms: 2 } },
  { base: 'Seal Relic', mods: { bad: 1 } }, { base: 'Vase Relic', level: 80 },
]) await assert.rejects(() => sekhemasTrade(league, bad), RangeError);
await assert.rejects(() => sekhemasTrade('', coin), RangeError);

// O índice bruto é opcional em checkouts limpos. Neste PC ele permite
// conferir todos os nomes dos efeitos e os IDs do grupo Sanctum.
const raw = new URL('../../../../data/trade/stats-poe2.json', import.meta.url);
if (existsSync(raw)) {
  const entries = read(raw).result.find(g => g.id === 'sanctum').entries;
  const byId = new Map(entries.map(e => [e.id, e.text]));
  for (const m of RELIC_MODS) assert.ok(byId.has(m.stat), m.id);
  for (const m of BARYA_MODS) assert.equal(byId.get(m.stat), 'Has ' + m.id);
}
console.log('Sekhemas · ' + count + ' links validados offline · ' + league);
