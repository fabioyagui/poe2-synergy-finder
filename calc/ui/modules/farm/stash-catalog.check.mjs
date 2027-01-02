import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {buildIndex} from '../../js/trade.js';
import {tradeUrl} from './breach-trade.js';
import {parseItem, describeItem, record, tradeQuery} from './stash-catalog.js';
import {searches, LIMIT} from './stash-catalog-regex.js';

const index = buildIndex({groups:{e:'explicit'},stats:[
  ['# to Maximum Rage','rage','e'],
  ['#% increased Critical Damage Bonus','crit','e'],
  ['#% increased Attack Speed (Local)','localAttack','e'],
  ['#% increased Attack Speed','attack','e'],
]});
const rare = 'Item Class: Jewels\r\nRarity: Rare\r\nDoom Spark\r\nRuby\r\n--------\r\nItem Level: 83\r\n--------\r\n+2(1-2) to Maximum Rage (fractured)\r\n17% increased Critical Damage Bonus\r\n4% increased Attack Speed\r\n--------\r\nPlace into a Jewel Socket';
const seal = 'Item Class: Relics\nRarity: Magic\nHasty Seal Relic of Insight\n--------\nItem Level: 81\n--------\n7% increased Movement Speed\n19% increased Quantity of Relics dropped by Monsters';
const barya = 'Rarity: Normal\nDjinn Barya\n--------\nArea Level: 80\nNumber of Trials: 4\n--------\nItem Level: 86';
const describe = (text,source='copy')=>describeItem({source,item:parseItem(text)},index);
assert.equal(parseItem('arbitrary text'),null);
assert.equal(parseItem(rare + '\n' + rare),null);
assert.equal(parseItem(rare.replace('Ruby','Ruby Ring')).kind,'other');
assert.equal(parseItem(rare.replace('Ruby','Time-Lost Ruby')).kind,'jewel');
const j = describe(rare);
assert.equal(j.value.priority,'high');
assert.equal(j.known,3);
assert.equal(j.rows[0].line,'+2 to Maximum Rage');
assert.equal(j.rows[0].mod.label,'Fúria máxima');
assert.equal(j.rows[2].mod.stat,'attack');
const ocr = describe(rare.replace('Bonus','Bonvs'),'ocr');
assert.ok(ocr.review);
assert.equal(ocr.rows[1].corrected,true);
assert.equal(ocr.rows[1].line,j.rows[1].line);
assert.equal(describe(rare.replace('Bonus','Bonvs')).known,2);
assert.equal(describe(rare.replace('17%','17'),'ocr').known,2);
assert.equal(describe(rare.replace('Damage Bonus','Damage\nBonus'),'ocr').known,3);
assert.equal(describe(rare.replace('17%','1?%'),'ocr').known,2);
const r = describe(seal), b = describe(barya);
assert.equal(r.item.base,'Seal Relic');
assert.equal(r.known,2);
assert.equal(r.rows[1].mod.id,'relics');
assert.equal(describe(seal.replace('19%','99%'),'ocr').known,1);
assert.equal(b.item.ilvl,86);
assert.equal(b.item.area,80);
assert.equal(b.item.trials,4);
const trade = async (e,rows=e.rows) => {
  const href = await tradeUrl('Test',tradeQuery(e,index,rows));
  return JSON.parse(gunzipSync(Buffer.from(href.split('/').at(-1),'base64url')));
};
assert.deepEqual((await trade(j,[j.rows[1]])).stats[0].filters,[{id:'explicit.crit',value:{min:17}}]);
assert.deepEqual((await trade(r)).stats[0].filters.map(f=>f.value.min),[7,19]);
assert.equal((await trade(b)).filters.misc_filters.filters.area_level.min,80);
const list = [];
const read=(id,x,source,text)=>record(list,{id,source,text,x,y:100},'tab');
const a=read(1,120,'ocr',rare.replace('Bonus','Bonvs'));
assert.equal(read(2,122,'copy',rare).key,a.key);
assert.equal(read(3,122,'ocr',rare).source,'copy');
assert.equal(list.length,1);
const second=read(4,156,'copy',rare.replace('17%','12%'));
assert.equal(list.length,2);
const filters=keys=>searches(list,new Set(keys));
const [precise]=filters([second.key]);
assert.ok(precise.query.includes('12%'));
assert.equal(precise.extras,0);
const same=read(5,192,'copy',rare);
assert.equal(filters([same.key])[0].extras,1);
const coin=read(6,330,'copy',barya);
const pair=filters([coin.key,same.key]);
assert.equal(pair.length,2);
assert.ok(pair.some(p=>p.query.includes('item level: 86') && p.query.includes('area level: 80')));
const magic=read(7,360,'copy',seal);
assert.ok(filters([magic.key,second.key]).some(p=>p.query.includes('hasty seal relic of insight')));
for (let i=0;i<571;i++) read(8+i,400+i*35,'copy',rare.replace('Doom Spark','Lucky Shard '+i));
const pages=filters(list.map(e=>e.key));
assert.ok(pages.length>2 && pages.every(p=>p.query.length<=LIMIT));
assert.equal(new Set(pages.flatMap(p=>p.keys)).size,576);
console.log('ok: translated rolls, local Trade filters, OCR correction, duplicate names, 576 items');
