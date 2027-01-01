import assert from 'node:assert/strict';
import { checkSword, phases, expense } from './sword-plan.js';
import { readSword } from './sword-read.js';
const piece = [
  'Item Class: Two Hand Swords','Rarity: Rare','Test','Greatsword','--------',
  'Quality: +30%','Sockets: S S S','Item Level: 82','--------','Adds 42 to 80 Physical Damage (fractured)',
].join('\n');
const at = (text, flags) => checkSword({ ...readSword(text), ...flags }, text);
assert.equal(at(piece).next, 3);
assert.equal(at(piece).stop, 'unknown');
assert.equal(at(piece, {affixes:4}).stop, null);
assert.equal(at(piece + '\nCorrupted').stop, 'sealed');
assert.equal(at(piece.replace('82','81')).stop, 'level');
assert.equal(at(piece.replace('Greatsword', 'Quarterstaff')).stop, 'type');
assert.equal(at(piece.replace(' (fractured)','')).stop, 'four');
assert.equal(at(piece.replace('42 to 80','8 to 14')).stop, 'wrongFracture');
assert.equal(at(piece, {hybrid:true, affixes:4}).stop, 'protect');
assert.equal(at(piece, {pct:true}).next, 4);
assert.equal(at(piece, {pct:true, hybrid:true, magnitude:true}).stop, 'protect');
const prefix = {pct:true, hybrid:true};
const suffix = {speed:true,rage:true};
assert.equal(at(piece,prefix).next, 5);
assert.equal(at(piece,{...prefix,...suffix}).next, 6);
assert.equal(at(piece,{...prefix,...suffix,magnitude:true}).next, 7);
assert.equal(at(piece,{...prefix,...suffix,magnitude:true,affixes:7}).stop, 'slot');
assert.equal(phases[at(piece,{...prefix,...suffix,magnitude:true,melee:5}).next].key, 'finish');
assert.deepEqual(expense([{qty:2,unit:5},{qty:5,unit:1.5}], 15), {spent:17.5,left:-2.5});
assert.deepEqual(expense([],null), {spent:0,left:null});
console.log('ok · pontos de decisão e orçamento da Greatsword');
