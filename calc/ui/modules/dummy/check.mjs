// Prova da simulação: a média longa tem de ser o CombinedDPS do motor. Uso: node ui/modules/dummy/check.mjs saidas.json
// (saidas.json: { nome: resultado do motor }). Sem arquivo, usa só os casos escritos aqui.
import { readFileSync } from 'node:fs';
import { attacker, Fight } from './sim.js';

let seed = 7;
const random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const hand = (p, type, lo, hi) => ({ [`${p}${type}Min`]: lo, [`${p}${type}Max`]: hi, [`${p}${type}CritMin`]: lo * 2, [`${p}${type}CritMax`]: hi * 2 });
const own = {
  'duas maos juntas': { ...hand('MainHand.', 'Cold', 10, 30), ...hand('OffHand.', 'Cold', 20, 40), CritChance: 0, HitChance: 100, Speed: 2, TotalDPS: 100, CombinedDPS: 100 },
  'maos alternadas': { ...hand('MainHand.', 'Cold', 10, 30), ...hand('OffHand.', 'Cold', 20, 40), CritChance: 0, HitChance: 100, Speed: 2, TotalDPS: 50, CombinedDPS: 50 },
  'tres hits por uso': { ...hand('', 'Fire', 10, 30), CritChance: 50, HitChance: 50, Speed: 1, TotalDPS: 45, CombinedDPS: 45 },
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
process.exitCode = bad ? 1 : 0;
