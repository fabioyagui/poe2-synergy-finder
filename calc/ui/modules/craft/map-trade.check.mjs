import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { mapTradeQuery } from './map-trade.js';

const types = { breach: 'Breach Tablet', delirium: 'Delirium Tablet', ritual: 'Ritual Tablet', abyss: 'Abyss Tablet' };
const mod = (id, min) => ({ id: 'explicit.stat_' + id, value: { min } });
const required = {
  breach: mod(3762913035, 2), delirium: mod(3836551197, 25),
  ritual: mod(120737942, 2), abyss: mod(243380454, 3),
};
const quantities = [mod(2778285247, 50), mod(472809816, 50)];
const uses = { id: 'pseudo.pseudo_number_of_uses_remaining', value: { min: 10 } };
const affixes = 'pseudo.pseudo_number_of_affix_mods';
const samples = [];

for (const id of ['t15', ...Object.keys(types)]) {
  for (const rarity of ['normal', 'magic', 'rare']) {
    const magic = rarity === 'magic', rare = rarity === 'rare';
    const q = mapTradeQuery(id, rare, { magic });
    samples.push(q);
    assert.equal(q.status.option, 'securable');
    assert.equal(q.filters.type_filters.filters.rarity.option, rarity);
    assert.equal(q.filters.misc_filters.filters.corrupted.option, 'false');
    if (rare) assert.deepEqual(mapTradeQuery(id, true, { magic: true }), q);

    const mandatory = magic ? [{ id: affixes, value: { min: 2 } }] : [];
    let either;
    if (id === 't15') {
      assert.equal(q.filters.type_filters.filters.category.option, 'map.waystone');
      const fields = { map_tier: { min: 15, max: 15 } };
      if (rare) {
        fields.map_packsize = { min: 20 };
        fields.map_magic_monsters = { min: 20 };
        mandatory.push({ id: affixes, value: { min: 6, max: 6 } });
      }
      assert.deepEqual(q.filters.map_filters.filters, fields);
      if (magic) either = [2570249991, 1629357380, 2549889921, 3376488707, 3477720557,
        2029171424, 4101943684, 133340941].map(n => ({ id: 'explicit.stat_' + n }));
    } else {
      assert.equal(q.type, types[id]);
      assert.equal(q.filters.map_filters, undefined);
      mandatory.push(uses);
      if (magic && id === 'breach') either = [required.breach, ...quantities];
      else if (magic || rare) {
        mandatory.push(required[id]);
        if (id === 'breach') either = quantities;
      }
    }
    const expected = [{ type: 'and', filters: mandatory }];
    if (either) expected.push({ type: 'count', value: { min: 1 }, filters: either });
    assert.deepEqual(q.stats, expected, id + ' ' + rarity);
  }
}
assert.throws(() => mapTradeQuery('__proto__', false), RangeError);
mapTradeQuery('breach', true).stats[1].filters.pop();
assert.deepEqual(mapTradeQuery('breach', true).stats[1].filters, quantities);
console.log('OK: 15 buscas de mapas e tablets (Normal, Magic, Rare).');

// Opcional: passe a pasta calc/ui para validar o índice e os links reais, sem rede.
if (process.argv[2]) {
  const ui = resolve(process.argv[2]);
  const { linkOf } = await import(pathToFileURL(resolve(ui, 'js/trade.js')));
  const index = JSON.parse(readFileSync(resolve(ui, 'data/index/trade.json'), 'utf8'));
  const ids = new Set(index.stats.filter(([, , groups]) => groups.includes('e')).map(([, id]) => 'explicit.' + id));
  for (const q of samples) {
    for (const { filters } of q.stats) {
      for (const { id } of filters) if (id.startsWith('explicit.')) assert.ok(ids.has(id), id);
    }
    const url = new URL(await linkOf('Test League', q));
    assert.equal(url.pathname.split('/').at(-2), 'Test%20League');
    const bytes = Buffer.from(url.pathname.split('/').at(-1), 'base64url');
    assert.deepEqual(JSON.parse(gunzipSync(bytes).toString()), q);
  }
  console.log('OK: IDs explícitos do índice local e 15 links compactados e decodificados offline.');
}
