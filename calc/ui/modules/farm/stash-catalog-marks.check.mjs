import assert from 'node:assert/strict';
import { positions, painter } from './stash-catalog-marks.js';
const board = {grid:[21,160,33,33,24], floor:0,
  marks:[[1,0,0,1,1],[2,0,0,1,1],[3,1,0,1,1],[4,1,0,2,1],[5,23,23,1,1]]};
const state = {open:true,markers:true,board,rect:[-2560,-1417,2560,1369],session:'current',seq:5};
const rows = board.marks.map(([seq])=>({seq,session:state.session,visual:true,value:{priority:'high'}}));
const get = patch=>positions({...state,...patch},rows,e=>e);
assert.deepEqual(get({}).map(e=>[e.id,e.x,e.y,e.w]),[[5,780,919,33],[4,54,160,66],[2,21,160,33]]);
assert.deepEqual(get({markAfter:4}).map(e=>e.id),[5]);
for(const p of [{markers:false},{board:null},{open:false},{session:'previous'}]) assert.equal(get(p).length,0);
const masks = [];
let path;
const context = new Proxy({
  beginPath() { path = []; },
  rect(...bounds) { path.push(bounds); },
  fill(rule) { if (rule === 'evenodd') masks.push({color:this.fillStyle, path}); },
}, {get:(target,key)=>target[key] ?? (()=>{})});
const canvas = {getContext:()=>context}, legend = {};
const paint = painter(canvas,legend);
paint({...state,more:true},rows.slice(0,2),e=>e);
assert.match(legend.textContent,/1 marca .*linha 1, coluna 1/);
assert.equal(masks.length,0); // Still restoring the previous session.
paint(state,rows,e=>e);
assert.equal(canvas.width,2560);
assert.match(legend.textContent,/3 marcas .*linha 24, coluna 24/);
assert.deepEqual(masks,[{color:'rgba(0,0,0,0.22)',path:[
  [21,160,792,792],[780,919,33,33],[54,160,66,33],[21,160,33,33],
]}]);
const small = {...board,grid:[21.3,159.8,66.56,66.56,12],marks:[[5,0,0,1,1],[6,1,0,2,1]]};
paint({...state,board:small,seq:6},[...rows,{...rows[0],seq:6}],e=>e);
assert.deepEqual(masks[1].path,[[21,160,799,799],[88,160,133,66],[21,160,67,66]]);
for (const patch of [{markAfter:5},{board:null},{markers:false}]) {
  paint({...state,...patch},rows,e=>e);
  assert.ok(legend.hidden);
}
paint({...state,open:false},rows,e=>e);
assert.ok(legend.hidden && canvas.hidden);
assert.equal(masks.length,2);
console.log('OK: unread shading, position, DPI, duplicate cells, multi-cell footprint, focus and visibility');
