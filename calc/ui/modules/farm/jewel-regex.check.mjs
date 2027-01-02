// Offline stash semantics. Run with node jewel-regex.check.mjs.
import assert from 'node:assert/strict';
import {jewelExamples, jewelFilter, jewelGroups, pairScreen} from './jewel-regex.js';

const matches = (query, lines) => {
  assert.ok(query && query.length <= 250);
  const blocks = [...query.matchAll(/"(!?)([^"]+)"/g)];
  assert.equal(blocks.map(b => b[0]).join(' '), query);
  return blocks.every(([,neg,pattern]) => lines.some(s => new RegExp(pattern, 'i').test(s)) === !neg);
};
const roll = m => m.replaceAll('#','7');
const scan = pairScreen(jewelExamples);
assert.equal(scan.pairs.length, 3);
assert.equal(pairScreen([]), null);
const pairs = jewelExamples.flatMap(card => card.mods.slice(0,2).map(roll));
const bases = jewelExamples.map(c => c.base);
for (let mask = 0; mask < 64; mask++) {
  const lines = pairs.filter((m, n) => mask & (1 << n));
  const completePair = [3,12,48].some(pair => (mask & pair) === pair);
  assert.equal(matches(scan.text, [...bases,...lines]), completePair, 'pair mask ' + mask);
  assert.equal(matches(scan.text, ['Time-Lost Ruby',...lines]), false);
  assert.equal(matches(scan.text, ['Ring',...lines]), false);
}
for (const c of jewelExamples) {
  const exact = jewelFilter(c), lines = c.mods.map(roll);
  assert.equal(matches(exact, [c.base,...lines]), true);
  assert.equal(matches(exact, ['Time-Lost ' + c.base,...lines]), false);
  assert.equal(matches(exact, lines), false);
  lines.forEach((m,n) => assert.equal(matches(exact,[c.base,...lines.filter(x=>x!==m)]),false));
  const one = pairScreen([c]);
  assert.equal(matches(one.text,[c.base,...lines.slice(0,2)]),true);
  assert.equal(matches(one.text,['Other',...lines.slice(0,2)]),false);
}
const ruby = jewelExamples[1].mods.map(roll);
const sample = (extra,div,account,base='Ruby',frame=2) =>
  ({i:{kind:'Jewel',base,frame,mods:[...ruby,extra]},div,account});
const data = [
  sample('9% increased Area of Effect',60,'a'),
  sample('2% increased Strength',40,'b'),
  sample('3% increased Strength',28,'b','Sapphire'),
  sample('2% increased Strength',999,'c','Ruby',3),
  sample('2% increased Strength',null,'d'),
  sample('2% increased Strength',0,'e')
];
const {cards,shops,count} = jewelGroups(data);
assert.deepEqual([count,shops,cards.length],[3,2,2]);
assert.deepEqual(cards.map(c=>[c.base,c.count,c.shops,c.med,c.mods.length]),[['Ruby',2,2,50,3],['Sapphire',1,1,28,4]]);
assert.ok(!cards[0].mods.includes('#% increased Strength'));
assert.deepEqual(jewelGroups([]),{cards:[],count:0,shops:0});
assert.equal(jewelFilter({base:'Ruby',mods:['# '+ 'a'.repeat(250)]}), null);
assert.equal(jewelFilter({base:'Ruby',mods:['# to Rage','# to Rage']}),null);
assert.equal(matches(jewelFilter({base:'Time-Lost Ruby',mods:['#% increased Damage (Local)']}),['Time-Lost Ruby','5% increased Damage (Local)']),true);
console.log('Jewel regex OK · 64 pair masks, 3 detailed filters, sample grouping and limits');
