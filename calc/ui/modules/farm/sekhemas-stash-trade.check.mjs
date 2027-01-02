// node calc/ui/modules/farm/sekhemas-stash-trade.check.mjs — no network access.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildIndex } from '../../js/trade.js';
import { tradeUrl } from './breach-trade.js';
import { presets, setup, optionsFor } from './sekhemas-stash.js';
import { tradeChoices } from './sekhemas-stash-trade.js';
import { RELIC_MODS } from './sekhemas-trade.js';

globalThis.fetch = () => assert.fail('Unexpected request');
const local = new URL('../../data/index/trade.json', import.meta.url);
const backup = new URL('../../../gamedata/trade.json', import.meta.url);
const index = buildIndex(JSON.parse(readFileSync(existsSync(local) ? local : backup, 'utf8')));
const choices = s => tradeChoices(index, s);
const query = s => choices(s)[0].query;
const types = s => choices(s).map(c => c.type);
const stats = s => query(s).stats.flatMap(g => g.filters);
const find = (kind, key) => setup(presets[kind].find(p => !p.screen && p.values[key]));
const [league] = index.leagues;
assert.ok(league);

let links = 0;
for (const preset of Object.values(presets).flat()) {
  const state = setup(preset);
  assert.ok(choices(state).length);
  for (const choice of choices(state)) {
    const url = new URL(await tradeUrl(league, choice.query));
    assert.equal(url.origin, 'https://pathofexile2.com');
    const parts = url.pathname.split('/');
    assert.deepEqual(parts.slice(0, -1), ['', 'trade', 'search', 'poe2', encodeURIComponent(league)]);
    const decoded = JSON.parse(gunzipSync(Buffer.from(parts.at(-1), 'base64url')));
    assert.deepEqual(decoded, choice.query);
    assert.equal(decoded.status.option, 'securable');
    assert.equal(decoded.type || '', choice.type);
    if (preset.category !== 'barya') assert.ok(decoded.stats.some(group => group.filters.length));
    links++;
  }
}

// Keep all variants of one stat in a single group, never count two hits
// on the first modifier in place of a missing second modifier.
const emerald = find('jewels', 'hits');
assert.equal(query(emerald).type, 'Emerald');
assert.equal(query(emerald).filters.type_filters.filters.category.option, 'jewel');
const ids = query(emerald).stats.filter(g => g.type === 'count');
assert.equal(ids.length, 2);
assert.ok(ids.every(g => g.value.min === 1));
assert.ok(ids[0].filters.every(f => f.id.endsWith('.stat_1852872083') && f.value.min === 15));
assert.ok(ids[1].filters.every(f => f.id.endsWith('.stat_681332047') && f.value.min === 4));
emerald.any = true;
assert.equal(query(emerald).stats.filter(g => g.type === 'count').length, 1);
emerald.mods[0].enabled = false;
emerald.mods[1].value = 3;
assert.ok(stats(emerald).every(f => f.id.endsWith('.stat_681332047') && f.value.min === 3));
emerald.mods[1].enabled = false;
assert.throws(() => query(emerald), /empty/);
assert.ok(stats(find('jewels', 'gain')).some(f => f.id === 'explicit.stat_2709367754' && f.value.min === 1));
for (const [id, suffix] of [['large',2], ['medium',1]]) {
  const s = find('jewels', id);
  assert.ok(stats(s).some(f => f.id === 'explicit.stat_3891355829|' + suffix && !f.value));
  assert.ok(stats(s).every(f => !f.id.startsWith('crafted.')));
  s.base = 'Time-Lost Sapphire';
  assert.equal(query(s).type, s.base);
}
const jewelScan = setup(presets.jewels[0]);
assert.deepEqual(types(jewelScan), ['', 'Ruby', 'Emerald', 'Sapphire']);
assert.equal(stats(jewelScan).filter(f => f.id.startsWith('explicit.')).length, 3);
jewelScan.mods[1].enabled = false;
assert.deepEqual(types(jewelScan), ['', 'Ruby', 'Sapphire']);
assert.throws(() => tradeChoices({ ...index, byKey: new Map() }, jewelScan), /stat/);

const drops = find('relics', 'relics');
assert.deepEqual(types(drops), ['', 'Seal Relic', 'Urn Relic']);
assert.equal(query(drops).stats[0].type, 'and');
assert.equal(query(drops).filters.type_filters.filters.rarity.option, 'magic');
drops.base = 'Urn Relic';
drops.any = true;
assert.deepEqual(types(drops), ['Urn Relic']);
assert.equal(query(drops).stats[0].type, 'count');
assert.deepEqual(query(drops).stats[0].value, { min: 1 });
assert.deepEqual(types(find('relics', 'honour')), ['Seal Relic', 'Urn Relic']);
assert.deepEqual(stats(find('relics', 'merchant')), [
  { id: 'sanctum.stat_290775436' }, { id: 'sanctum.stat_3096446459', value: { max: -8 } },
]);
const scan = setup(presets.relics[0]);
scan.mods[0].enabled = scan.mods[1].enabled = false;
assert.ok(!types(scan).includes('Amphora Relic'));
scan.mods[2].value = 2;
assert.ok(types(scan).includes('Amphora Relic'));
assert.deepEqual(stats(scan), [{ id: 'sanctum.stat_386901949', value: { min: 2 } }]);

for (const m of RELIC_MODS) {
  const s = setup(presets.relics.find(p => p.base === m.bases[0]));
  const i = m.side === 'Prefix' ? 0 : 1;
  const mod = optionsFor(s.preset, i).find(o => o.id === m.id);
  s.mods[1-i].enabled = false;
  s.mods[i] = { ...mod, enabled: true, value: m.max };
  const [filter] = stats(s);
  assert.equal(filter.id, m.stat);
  assert.deepEqual(filter.value, m.min === m.max ? undefined : m.invert ? { max: -m.max } : { min: m.max });
}
const coin = setup(presets.barya[0]);
assert.equal(query(coin).type, 'Djinn Barya');
assert.deepEqual(query(coin).filters, { type_filters: { filters: { ilvl: { min: 84, max: 89 } } } });
coin.base = 'Test of Time Barya';
coin.field = 'Area Level';
coin.low = coin.high = 80;
assert.equal(query(coin).type, coin.base);
assert.deepEqual(query(coin).filters, { misc_filters: { filters: { area_level: { min: 80, max: 80 } } } });
coin.levelOnly = true;
assert.equal(query(coin).type, undefined);
coin.low = 81;
assert.throws(() => query(coin), /level/);
console.log('Stash Trade · %d links validated offline · %s', links, league);
