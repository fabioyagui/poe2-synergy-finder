// Prova da simulação: a média longa tem de ser o CombinedDPS do motor. Uso: node ui/modules/dummy/check.mjs saidas.json
// (saidas.json: { nome: resultado do motor }). Sem arquivo, usa só os casos escritos aqui.
import { readFileSync } from 'node:fs';
import { attacker, Fight, kept } from './sim.js';

let seed = 7;
const random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const hand = (p, type, lo, hi) => ({ [`${p}${type}Min`]: lo, [`${p}${type}Max`]: hi, [`${p}${type}CritMin`]: lo * 2, [`${p}${type}CritMax`]: hi * 2 });
const own = {
  'duas maos juntas': { ...hand('MainHand.', 'Cold', 10, 30), ...hand('OffHand.', 'Cold', 20, 40), CritChance: 0, HitChance: 100, Speed: 2, TotalDPS: 100, CombinedDPS: 100 },
  'maos alternadas': { ...hand('MainHand.', 'Cold', 10, 30), ...hand('OffHand.', 'Cold', 20, 40), CritChance: 0, HitChance: 100, Speed: 2, TotalDPS: 50, CombinedDPS: 50 },
  'tres hits por uso': { ...hand('', 'Fire', 10, 30), CritChance: 50, HitChance: 50, Speed: 1, TotalDPS: 45, CombinedDPS: 45 },
  'so dot': { Speed: 2, TotalDPS: 0, CombinedDPS: 40, Duration: 3 },
  'bando com ignite': { ...hand('', 'Fire', 10, 30), CritChance: 0, HitChance: 100, Speed: 1, TotalDPS: 20, CombinedDPS: 26, IgniteDPS: 6, IgniteDuration: 5, PackCount: 30 },
};
const cases = Object.entries(own).map(([n, o]) => [n, o]);
if (process.argv[2]) {
  for (const [n, r] of Object.entries(JSON.parse(readFileSync(process.argv[2], 'utf8')))) {
    cases.push([`${n}: jogador`, r.output || r.player]);
    for (const m of r.minions || []) cases.push([`${n}: ${m.name}`, m.output || m]);
  }
}
let bad = 0;
for (const [name, out] of cases) {
  const a = attacker('x', name, out);
  if (!a) { console.log(`--     ${name}: sem dano`); continue; }
  const f = new Fight([a], { random });
  for (let i = 0; i < 200; i++) f.step(200);
  const want = out.CombinedDPS * a.count;
  const off = f.dps / want - 1;
  if (Math.abs(off) > 0.01) bad += 1;
  console.log(`${Math.abs(off) > 0.01 ? 'DIFERE' : 'OK    '} ${name}: ${f.dps.toFixed(2)} x ${want.toFixed(2)} (${(off * 100).toFixed(2)}%), ${a.hands.length} mao(s)${a.together ? ' juntas' : ''}, ${a.repeat} hit(s), escala ${a.scale.toFixed(4)}`);
}
const k = new Fight([attacker('x', 'k', own['duas maos juntas'])], { life: 500, random });
for (let i = 0; i < 100; i++) k.step(10);
if (!k.deaths || k.killTimes.length !== k.deaths) { bad += 1; console.log('DIFERE morte'); }

// A barra: um golpe que quebra 60 de armadura num alvo com 100 e um minion que ganha 25% com ela quebrada.
const check = (name, ok, got) => { if (!ok) bad += 1; console.log(`${ok ? 'OK    ' : 'DIFERE'} ${name}: ${got}`); };
const plain = attacker('minion:0', 'Squire', { ...hand('', 'Physical', 100, 100), Speed: 1, TotalDPS: 100, CombinedDPS: 100 });
const buffed = attacker('minion:0', 'Squire', { ...hand('', 'Physical', 125, 125), Speed: 1, TotalDPS: 125, CombinedDPS: 125 });
const smash = { id: 'q', name: 'Q', a: attacker('q', 'Q', { ...hand('', 'Physical', 1, 1), Speed: 2, TotalDPS: 2, CombinedDPS: 2, ArmourBreakPerHit: 60 }), use: 0.5, cooldown: 0, effects: [{ state: 'armour' }] };
const cry = { id: 'w', name: 'W', a: null, use: 0.8, cooldown: 5, effects: [{ state: 'intimidated', seconds: 8 }] };
const seen = [];
const bar = (more = {}) => new Fight([plain], { random, armour: 100, actions: [{ ...smash, ...more }, cry], effects: { 'minion:0': [{ state: 'sundered' }] },
  restate: (on) => { seen.push(on.join('+')); return new Map([['minion:0', on.includes('armour') ? buffed : plain]]); } });
const f = bar();
f.step(0.1); f.press('q');
check('um golpe nao quebra tudo', !f.states.has('armour') && f.armourLeft === 40, `sobra ${f.armourLeft}`);
check('ocupado recusa outra acao', f.press('w') === null, 'press = null');
f.step(0.5);
check('o segundo golpe quebra', f.press('q').some((e) => e.state === 'armour') && f.states.has('armour'), f.active().join('+'));
const at = f.damage; f.step(5);
check('minion bate 25% mais com a armadura quebrada', Math.abs(f.damage - at - 625) < 1e-6, f.damage - at);
check('Sunder aplica Sundered Armour so depois da quebra', f.states.has('sundered'), f.active().join('+'));
check('o grito aplica sem golpe', f.press('w')?.some((e) => e.state === 'intimidated'), f.active().join('+'));
f.step(1); check('recarga recusa', f.press('w') === null, 'press = null');
f.step(20); check('os estados acabam', !f.states.size && f.armourLeft === 100, `${f.states.size} ativos, armadura ${f.armourLeft}`);
const always = bar({ auto: true }); always.step(1000);
check('acao automatica usa no ritmo dela', Math.abs(always.actions[0].uses - 2001) <= 1, `${always.actions[0].uses} usos em 1000 s`);
check('armadura fica quebrada', always.uptime.get('armour') > 990, `${always.uptime.get('armour').toFixed(1)} s`);
const you = attacker('player', 'P', { ...hand('', 'Fire', 10, 10), Speed: 4, TotalDPS: 40, CombinedDPS: 40 });
const both = new Fight([you], { random, actions: [{ ...cry, auto: true }] }); both.step(1000);
check('a skill principal espera a acao', Math.abs(both.dps / (40 * (1 - 0.8 / 5)) - 1) < 0.02, `${both.dps.toFixed(2)} DPS`);
const kinds = new Fight([you], { random }).step(5);
check('todo evento tem o que mostrar', kinds.length && kinds.every((e) => e.used || e.death || e.state || e.miss || e.parts), `${kinds.length} eventos`);
// Impacto de um debuff: o dano sob ele menos o mesmo golpe sem ele. `buffed` bate 25% a mais que `plain`.
const tally = new Fight([plain], { random, restate: () => Object.assign(new Map([['minion:0', buffed]]), { key: 'com' }) }); tally.step(50);
const booked = [...tally.tally.get('com').get('minion:0').hits].reduce((s, [type, v]) => s + v.reduce((x, y, crit) => x + y * (1 - kept(buffed, plain, { type, crit: Boolean(crit) })), 0), 0);
check('impacto = 20% do dano com 25% a mais', Math.abs(booked / tally.damage - 0.2) < 1e-9, (booked / tally.damage).toFixed(4));

process.exitCode = bad ? 1 : 0;
