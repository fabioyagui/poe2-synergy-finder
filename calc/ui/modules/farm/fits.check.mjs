// Prova da parte Minha build: vereditos, número que falta, minion, lucro e traduções. Uso: node ui/modules/farm/fits.check.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { CONTENT, judge } from '../../js/medal-rules.js';
import { MEDALS, measure, fit, mine, lines, hasMain, blocker, told } from './fits-rules.js';

const read = (n) => readFileSync(new URL(n, import.meta.url), 'utf8');
const { mechanics } = JSON.parse(read('data/mechanics.json'));
const by = Object.fromEntries(mechanics.map((m) => [m.id, m]));
const tables = { life: Array(100).fill(10000), damage: Array(100).fill(1000) };
const build = { level: 92, skills: [{ gems: [{ name: 'X' }] }], companions: [], main: { group: 1, part: 1 } };
const good = { Life: 5000, EnergyShield: 0, FireResist: 75, ColdResist: 75, LightningResist: 75, EvadeChance: 60, BlockChance: 20, LifeRegenRecovery: 300, EffectiveMovementSpeedMod: 1.3, CombinedDPS: 50000,
  PhysicalMaximumHitTaken: 30000, FireMaximumHitTaken: 30000, ColdMaximumHitTaken: 30000, LightningMaximumHitTaken: 30000 };
const without = (...names) => Object.fromEntries(Object.entries(good).filter(([k]) => !names.includes(k)));
const at = (player, minions = [], b = build) => measure(b, () => ({ player, minions }), tables);
const say = (id, ...args) => fit(by[id], at(...args));

// Toda mecânica tem leitura, e toda medalha citada existe.
for (const m of mechanics) assert.ok(m.group === 'mercado' || MEDALS[m.id], `${m.id} sem leitura`);
for (const id of Object.values(MEDALS).flat()) assert.ok(CONTENT.some((c) => c.id === id), `medalha ${id} não existe`);

// Os quatro vereditos.
assert.equal(say('breach', good).state, 'yes');
assert.deepEqual(say('breach', good).why.map((p) => p.id), ['hits', 'kill']);
const risk = say('breach', { ...good, FireResist: 65 });
assert.deepEqual([risk.state, risk.first.id], ['near', 'resist']);
const no = say('breach', { ...good, FireResist: 10, CombinedDPS: 100 });
assert.deepEqual([no.state, no.first.id, no.others.map((p) => p.id)], ['no', 'resist', ['kill']]);
assert.equal(say('incursion', good).state, 'unknown');
assert.equal(fit(by.exchange_flip, at(good)), null);
// Duas medalhas: vale a pior prova.
const boss = say('pinaculo', { ...good, CombinedDPS: 4000 }); // 2,5 s: quase em Citadels (2/4) e no Pinnacle (1,5/3,5)
assert.deepEqual([boss.state, boss.first.id, boss.first.content.id], ['near', 'kill', 'pinnacle']);

// Número que falta não é zero. E o que já reprova por outro número continua reprovado.
for (const [name, id] of [['FireResist', 'resist'], ['ColdMaximumHitTaken', 'hits'], ['CombinedDPS', 'kill'], ['LifeRegenRecovery', 'recovery']]) {
  const r = say('ritual', without(name));
  assert.deepEqual([r.state, r.first.id], ['unknown', id], name);
}
assert.equal(say('delirium', without('EffectiveMovementSpeedMod')).state, 'unknown');
assert.equal(say('sekhemas', without('EvadeChance')).state, 'unknown');
assert.equal(say('breach', { ...good, FireResist: null }).state, 'unknown');
assert.equal(say('breach', { ...without('FireResist'), CombinedDPS: 100 }).state, 'no');
assert.equal(say('breach', { ...good, CombinedDPS: 0 }).state, 'unknown'); // 0 de DPS sem dano por uso: o motor não mediu

// Minion: o dano dele entra; sem o número, não dá para dizer; Squire sem arma também não.
const own = without('CombinedDPS');
assert.equal(say('breach', own, [{ name: 'Squire', output: { PackTotalDPS: 50000 } }]).state, 'yes');
assert.equal(say('breach', { ...good, CombinedDPS: 100 }, [{ name: 'Squire', output: {} }]).state, 'unknown');
assert.equal(say('breach', good, [{ name: 'Squire', output: {} }]).state, 'yes'); // a skill sozinha já passa
const bare = { ...build, companions: [{ skill: 'Summon Squire', items: [] }] };
assert.equal(say('breach', { ...good, CombinedDPS: 100 }, [], bare).state, 'unknown');

// Com todos os números, o veredito é o da medalha.
for (const player of [good, { ...good, FireResist: 65 }, { ...good, CombinedDPS: 100 }]) {
  const run = () => ({ player, minions: [] }), mineAll = measure(build, run, tables);
  for (const m of judge(build, run, tables)) if (mineAll.has(m.content.id)) assert.equal(mineAll.get(m.content.id).state, m.state, m.content.id);
}

// Sessões e estratégias.
const plans = [{ id: '1', name: 'Hives', state: 'medida', mechanics: ['breach'] }, { id: '2', name: 'Velha', state: 'descartada', mechanics: ['breach'] }];
const ses = (strategy, perHour, more = {}) => ({ strategy, perHour, league: 'B', coin: 'div', date: '2026-12-20', rates: {}, ...more });
const m = mine(by.breach, plans, [ses('hives', 1), ses('Hives', 3), ses('Hives', 99, { league: 'A', date: '2026-01-01' }), ses('Hives', null)]);
assert.deepEqual([m.strategies.length, m.best.median, m.best.n, m.best.league], [1, 2, 2, 'B']);
assert.equal(mine(by.ritual, plans, [ses('Ritual em mapa T15', 1)]).best.n, 1);
assert.equal(mine(by.ritual, plans, [ses('Ritualista', 1)]).best, null);
const list = lines(mechanics, at(good), plans, [ses('Ritual', 20, { coin: 'chaos', rates: { chaos: 10 } }), ses('Abyss', 3), ses('Expedition', 500, { coin: 'ex' }), ses('Essences', -1)]);
assert.deepEqual(list.slice(0, 3).map((r) => r.id), ['abyss', 'ritual', 'expedition']); // div, chaos convertido, sem cotação
assert.equal(list.filter((r) => r.result?.state === 'yes').at(-1).id, 'essence'); // prejuízo medido fica por último
assert.equal(list.flatMap((r) => r.items).length, mechanics.length);
assert.equal(list.at(-1).result, null);

// O motivo comum é dito uma vez; a linha passa ao próximo.
const low = lines(mechanics, at({ ...good, FireResist: 10, CombinedDPS: 3000 }), [], []).filter((r) => r.result?.state === 'no'), common = blocker(low);
assert.deepEqual([common.proof.id, common.n], ['resist', low.length]);
const breach = told(low.find((r) => r.id === 'breach').result, common);
assert.deepEqual([breach.shared, breach.next.id], [true, 'kill']);
assert.equal(blocker(lines(mechanics, at(good), [], []).filter((r) => r.result?.state === 'yes')), null);

assert.deepEqual([hasMain(build), hasMain({ skills: [], companions: [] }), hasMain({ ...build, skills: [{ gems: [] }] }), hasMain({ ...bare, skills: [] })], [true, false, false, true]);

const dict = JSON.parse(read('fits.en.json')), code = read('fits.js');
const keys = [...code.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map((x) => x[1].replace(/\\'/g, "'"));
assert.deepEqual([...new Set(keys)].filter((k) => dict[k] === undefined), [], 'sem tradução');
assert.deepEqual(Object.keys(dict).filter((k) => k !== 'Minha build' && !keys.includes(k)), [], 'tradução sem uso');
console.log('ok');
