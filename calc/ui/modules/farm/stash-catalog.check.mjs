import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {buildIndex} from '../../js/trade.js';
import {tradeUrl} from './breach-trade.js';
import {parseItem, describeItem, record, tradeQuery, attachSlots, groupLooseReads} from './stash-catalog.js';
import {positions} from './stash-catalog-marks.js';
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
{
  const items = [], seen = [];
  const scan = (id,x,slot,source='ocr',text=rare,session='live') =>
    record(items,{id,x,y:172,text,source,slot,pendingSlot:!slot},session);
  const one = [0,24,0,0,1,1], two = [0,24,1,0,1,1];
  const first = scan(1,22,one);
  assert.equal(scan(2,53,one,'copy').key,first.key);
  assert.notEqual(scan(3,55,two).key,first.key);
  const readAgain = scan(4,42,one,'ocr',rare.replace('17%','12%'));
  assert.equal(items.length,2);
  assert.equal(items.at(-1),readAgain);
  assert.equal(readAgain.source,'copy');
  assert.equal(readAgain.seq,4);
  assert.ok(readAgain.item.mods.some(line=>line.includes('17%')));
  scan(5,42,[4,24,0,0,1,1]);
  scan(6,42,one,'ocr',rare,'other');
  assert.equal(items.length,4);

  // During sync the text can precede the slot by one or more polls.
  items.length=0;
  scan(1,53); scan(2,55); scan(3,22,undefined,'copy');
  const map = new Map([[1,one],[2,two],[3,one]]);
  assert.equal(attachSlots(items,'live',map,(e,key)=>seen.push([e.key,key])),true);
  assert.deepEqual(seen,[['live/1','live/3']]);
  assert.deepEqual(items.map(e=>e.seq),[2,3]);
  assert.equal(attachSlots(items,'live',map),false);
  assert.equal(items.at(-1).source,'copy');

  const saved = [1,2,3].map(i=>({...first,key:'live/'+i,seq:undefined,slot:undefined}));
  assert.equal(attachSlots(saved,'live',map),true);
  assert.deepEqual(saved.map(e=>[e.key,e.seq]),[['live/2',2],['live/1',3]]);

  // A later complete outline joins partial readings. Another identical
  // relic next to it must retain its own identity.
  items.length=0;
  const wide=[0,24,0,0,2,1], neighbour=[0,24,2,0,2,1];
  scan(1,22,one,'copy',seal); scan(2,65,two,'ocr',seal);
  scan(3,93,neighbour,'ocr',seal);
  scan(4,57,wide,'ocr',seal); scan(5,53,one,'ocr',seal);
  assert.deepEqual(items.map(e=>e.key),['live/3','live/1']);
  assert.deepEqual(items.at(-1).slot,wide);
  assert.equal(items.at(-1).source,'copy');
  const board = {grid:[21,160,33,33,24],floor:0,marks:[[3,...neighbour.slice(2)],[5,...one.slice(2)]]};
  const boxes = positions({open:true,markers:true,session:'live',markAfter:4,board},items,e=>describeItem(e,index));
  assert.deepEqual(boxes.map(e=>[e.id,e.w,e.verified]),[[5,66,true]]);

  items.length=0;
  scan(1,900,undefined,'ocr',seal);
  scan(2,937,undefined,'ocr',seal.replace('Item Level: 81',''));
  scan(3,976,undefined,'ocr',seal.replace('19%', '18%'));
  scan(4,22,wide,'ocr',seal);
  assert.equal(groupLooseReads(items,'live',2),false);
  assert.equal(groupLooseReads(items,'live',4),true);
  assert.deepEqual(items.map(e=>e.seq),[2,3,4]);
  assert.equal(items[0].readings,2);
  assert.equal(items[0].item.ilvl,81);
  assert.equal(groupLooseReads(items,'live',4),false);
}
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
