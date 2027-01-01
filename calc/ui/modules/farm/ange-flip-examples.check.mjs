// Teste local: node ange-flip-examples.check.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { historicalRows, filterExamples, manualReason } from './ange-flip-examples.js';

const expected = [
  ['Omen of Whittling', 'ex', 'div', '6cgKSVaRrjo', 17],
  ['Omen of Sinistral Annulment', 'ex', 'div', 'LkaAjIIEiZM', 99],
  ['Fracturing Orb', 'chaos', 'div', '-KpJ5OhabLI', 1939],
  ['Ancient Rib', 'ex', 'div', '8egGgUUXRkg', 33],
  ['Ancient Collarbone', 'ex', 'div', 'LkaAjIIEiZM', 73],
  ['Soul Core of Jiquani', 'ex', 'chaos', 'mISyjMulAzg', 110],
  ['Soul Core of Azcapa', 'ex', 'div', 'hGh-bkyFBMU', null],
  ['Neural Catalyst', 'ex', 'div', 'J7vyCPwjKFs', null],
  ['Omen of Sinistral Exaltation', 'ex', 'div', 'J7vyCPwjKFs', null],
  ['Soul Core of Tacati', 'ex', 'chaos', 'mISyjMulAzg', 60],
  ["Gemcutter's Prism", 'ex', 'chaos', 'C_IOUIRO2nw', 305],
  ['Omen of the Ancients', 'ex', 'div', 'LkaAjIIEiZM', 48],
  ["Hedgewitch Assandra's Rune of Wisdom", 'ann', 'div', '8egGgUUXRkg', 110],
  ['Uncut Skill Gem (Level 5)', 'ex', 'chaos', 'JCb7piBSUyI', 567],
  ['Greater Essence of the Body', 'ex', 'div', 'h9b25kPm3sQ', 1112],
];

const catalog = expected.map(([name]) => name);
const prices = { items: catalog.map((name, i) => ({ name, vol: [99, 1, 2, 3, 5, 8, 13, i] })) };
const rows = historicalRows(prices);
assert.equal(rows.length, 15);
assert.deepEqual(rows.map(r => [r.name, r.from, r.to, r.video, r.seconds]), expected);
for (const [i, row] of rows.entries()) {
  const { name, href, video, seconds, note, evidence, volume, series } = row;
  assert.equal(href, 'https://www.youtube.com/watch?v=' + video + (seconds == null ? '' : '&t=' + seconds + 's'));
  assert.deepEqual(series, prices.items[i].vol.slice(-7));
  assert.equal(volume, i);
  for (const pair of [note, evidence]) {
    assert.equal(pair.length, 2);
    assert.ok(pair.every(text => text.trim().length > 0));
    assert.notEqual(pair[0], pair[1]);
  }
  assert.equal(manualReason(row, catalog), i === 12 ? 'currency' : i === 13 ? 'level' : '', name);
}
assert.deepEqual(rows.flatMap(r => r.extra ? [r.extra.href] : []), [
  'https://www.youtube.com/watch?v=C_IOUIRO2nw&t=167s', 'https://mobalytics.gg/poe-2/guides/currency-flipping'
]);
assert.equal(manualReason(rows[0], catalog.slice(1)), 'catalog');
assert.equal(manualReason({ ...rows[0], to: 'ann' }, catalog), 'currency');
assert.equal(filterExamples(rows, { from: 'ex' }).length, 13);
assert.equal(filterExamples(rows, { from: 'ex', to: 'chaos' }).length, 4);
assert.equal(filterExamples(rows, { search: 'soul hungry_boots' }).length, 2);
assert.equal(filterExamples(rows, { search: 'ASSÁNDRAS', from: 'ann' })[0].name, catalog[12]);
assert.equal(filterExamples(rows, { from: 'ann', to: 'chaos' }).length, 0);
assert.equal(filterExamples(rows)[0].name, catalog.at(-1));
assert.equal(filterExamples(rows, { sort: 'asc' })[0].name, catalog[0]);
assert.equal(filterExamples(rows, { sort: 'name' })[0].name, 'Ancient Collarbone');
const missing = historicalRows({ items: prices.items.slice(1) });
assert.equal(missing.length, 15);
assert.equal(missing[0].volume, null);
assert.equal(filterExamples(missing, { sort: 'asc' }).at(-1).name, catalog[0]);
assert.ok(historicalRows({}).every(r => r.volume === null));

// Na árvore completa, conferir também os arquivos locais que a interface já carrega.
const art = new URL('../exchange/art/index.json', import.meta.url);
if (existsSync(art)) {
  const icons = JSON.parse(readFileSync(art, 'utf8'));
  for (const name of [...catalog, 'Chaos Orb', 'Exalted Orb', 'Divine Orb', 'Orb of Annulment']) {
    assert.ok(icons[name] && existsSync(new URL(icons[name], art)), name);
  }
}
console.log('Ange: 15 rotas, idiomas, links, moedas, filtros e casos manuais verificados.');
