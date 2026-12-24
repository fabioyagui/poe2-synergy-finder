// Prova da simulação: a média longa tem de ser o CombinedDPS do motor. Uso: node ui/modules/dummy/check.mjs saidas.json
// (saidas.json: { nome: resultado do motor }). Sem arquivo, usa só os casos escritos aqui.
// Aguentar: node ui/modules/dummy/check.mjs --aguentar build.json outra.xml ... (na pasta calc; roda o calc-cli, só leitura).
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { attacker, Fight, kept } from './sim.js';
import { absorb, defences, engineHit, full, hitsToDie, largest, shifts, Siege, survive, taken, TYPES } from './guard.js';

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
const guarding = process.argv[2] === '--aguentar';
if (process.argv[2] && !guarding) {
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

// ---------- Aguentar ----------
const near = (a, b, rel, abs = 0) => (a === b) || Math.abs(a - b) <= Math.max(abs, Math.abs(b) * rel);
const cli = (args, input) => {
  const r = spawnSync('target/release/calc-cli.exe', ['--data', 'gamedata/1.0', ...args], { input, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status) throw new Error(r.stderr);
  return JSON.parse(r.stdout);
};
/**
 * `numberOfHitsToDie` como o PoB (e o motor) a faz: em lotes de hits somados num só, com o mesmo `absorb`. O lote muda a
 * ordem em que Energy Shield e Mana acabam, então a conta dele se afasta um pouco da de um golpe por vez, que é a da luta.
 */
function inBatches(d, raw, slow, state = { cycles: 1, iterations: 0 }) {
  const mult = (1 - d.block * d.blocked) * (1 - d.deflect * d.deflected);
  const one = taken(d, raw, { whole: true }).amount;
  const hit = Object.fromEntries(Object.entries(one).map(([x, v]) => [x, v * mult * (1 - d.avoid[x]) * state.cycles]));
  const total = Object.values(hit).reduce((a, b) => a + b, 0);
  if (!(total > 0)) return Infinity;
  const p = full(d); if (state.cycles > 1) p.ward = 0;
  let hits = 0; let batch = 1; let ran = false; let over = 0;
  while (p.life > 0 && state.iterations < 50) {
    state.iterations += 1;
    over += absorb(d, p, Object.fromEntries(Object.entries(hit).map(([x, v]) => [x, v * batch]))).overkill;
    batch = 1;
    if (!ran && p.life > 0 && state.iterations < 50) {
      const speed = slow ? 4 : 8;
      const sub = { cycles: state.cycles * speed, iterations: state.iterations };
      batch = Math.max(1, (inBatches(d, raw, slow, sub) - 1) * speed - 1);
      state.iterations = sub.iterations; ran = true;
    }
    hits += batch;
  }
  return p.life === 0 && state.cycles === 1 ? hits - over / total : hits;
}
/** Um corpo contra o motor: maior golpe de cada tipo, o golpe recebido, hits até morrer e a média longa. */
function guardCheck(name, out, shift, kind) {
  const d = defences(out, { kind, shift });
  if (!d) { console.log(`--     ${name}: o motor não dá Life ou dano recebido`); return; }
  const max = TYPES.map((x) => [x, largest(d, { [x]: 1 }), out[`${x}MaximumHitTaken`]]);
  check(`${name}: maior golpe por tipo`, max.every(([, a, b]) => near(a, b, 0.002, 1.01)), max.map(([x, a, b]) => `${x} ${a.toFixed(1)}/${b}`).join(', '));
  const raw = engineHit(out);
  const got = taken(d, raw, { whole: true }).amount;
  check(`${name}: golpe recebido por tipo`, TYPES.every((x) => near(got[x], out[`${x}TakenHit`], 1e-6, 1e-6)), TYPES.map((x) => `${got[x].toFixed(2)}/${out[`${x}TakenHit`].toFixed(2)}`).join(', '));
  const hits = hitsToDie(d, raw); const want = out.NumberOfMitigatedDamagingHits ?? Infinity;
  const slow = out.anyRecoup > 0 || out.preventedLifeLossTotal > 0;
  const batches = inBatches(d, raw, slow);
  check(`${name}: golpes até morrer`, near(batches, want, 0.001, 0.01) && near(hits, want, 0.12, 0.01), `${batches.toFixed(3)} x ${want.toFixed(3)} em lotes, como o motor; ${hits.toFixed(3)} um a um`);
  // Média longa: com as chances sorteadas, o dano por golpe tem de ser o do motor. Reserva infinita para não morrer.
  const s = new Siege({ ...d, life: 1e15, lifeMax: 1e15 }, raw, { crit: false, random });
  s.step(40000);
  const exact = taken(d, raw).amount;
  const mean = TYPES.reduce((x, y) => x + out[`${y}TakenHit`] * (1 - d.avoid[y]), 0) * (1 - d.block * d.blocked) * (1 - d.deflect * d.deflected) * (1 - d.miss);
  const rounding = TYPES.reduce((x, y) => x + Math.abs(exact[y] - out[`${y}TakenHit`]), 0) / (TYPES.reduce((x, y) => x + out[`${y}TakenHit`], 0) || 1);
  check(`${name}: média longa por golpe`, near(s.damage / s.blows, mean, 0.03 + rounding), `${(s.damage / s.blows).toFixed(2)} x ${mean.toFixed(2)} (a % inteira da armadura do motor vale ${(rounding * 100).toFixed(2)}%)`);
}
for (const file of guarding ? process.argv.slice(3) : []) {
  const build = /\.xml$/i.test(file) ? cli(['--xml', file]).import.build : JSON.parse(readFileSync(file, 'utf8'));
  const run = (config) => { const r = cli(['--build', '-'], JSON.stringify({ ...build, config: { ...build.config, ...config } })); return [{ name: 'jogador', output: r.output }, ...r.minions]; };
  const label = file.split(/[\\/]/).pop();
  const turn = shifts((config) => run(config).map((x) => x.output));
  for (const [title, config, kind] of [['golpe do PoB', { enemyDamageType: 'Average' }, 'Average'], ['spell de Fire 4000', { enemyDamageType: 'Spell', enemyPhysicalDamage: 0, enemyLightningDamage: 0, enemyColdDamage: 0, enemyChaosDamage: 0, enemyFireDamage: 4000 }, 'Spell'],
    ['ataque Physical 800', { enemyDamageType: 'Melee', enemyPhysicalDamage: 800, enemyLightningDamage: 0, enemyColdDamage: 0, enemyChaosDamage: 0, enemyFireDamage: 0 }, 'Melee']]) {
    run(config).forEach((body, i) => { if (!i || title === 'golpe do PoB') guardCheck(`${label}, ${body.name}, ${title}`, body.output, turn[i], kind); });
  }
}
// Casos de mão, sem motor: 1000 de Life, Fire com 75% de resistência, armadura 10000 contra 1000 de Physical = 50%.
const bare = { Life: 1000, LifeRecoverable: 1000, PhysicalMaximumHitTaken: 1, PhysicalEffectiveAppliedArmour: 10000, FireResistTakenHitMulti: 0.25, EnergyShieldRecoveryCap: 200, EnergyShieldRecharge: 50, LifeRegenRecovery: 10 };
const body = defences(bare);
check('armadura no tamanho do golpe', near(taken(body, { Physical: 1000 }).amount.Physical, 500, 1e-9), taken(body, { Physical: 1000 }).amount.Physical);
check('Fire: 1200 de reserva com 75% de resistência', near(largest(body, { Fire: 1 }), 4800, 1e-6), largest(body, { Fire: 1 }));
check('Chaos gasta o Energy Shield em dobro', near(largest(body, { Chaos: 1 }), 1100, 1e-6), largest(body, { Chaos: 1 }));
const slow = new Siege(body, { Fire: 1200 }, { every: 10, random }); slow.step(10); const low = slow.pools.es; slow.step(3.9); const wait = slow.pools.es; slow.step(3);
check('recarga só começa depois da espera', low === 0 && wait === 0 && near(slow.pools.es, 145, 1e-6), `${low}, ${wait}, ${slow.pools.es}`);
check('regeneração', near(slow.pools.life, 1000 - 100 + 69, 1e-6), slow.pools.life);
const long = survive(body, { Fire: 2000 }, { every: 1, recover: false, random }, { lives: 5 });
check('vidas inteiras: 1200 / 500 = 3 golpes', long.blows === 3 && long.seconds === 3, `${long.blows} golpes, ${long.seconds} s`);
const luck = { ...body, miss: 0.3, crit: 0.2, critMore: 1.5 };
const heals = survive(luck, { Fire: 900 }, { every: 1 }); const bleeds = survive(luck, { Fire: 900 }, { every: 1, recover: false });
check('recuperar nunca encurta a vida', heals.blows >= bleeds.blows, `${heals.blows.toFixed(2)} x ${bleeds.blows.toFixed(2)}`);
check('golpe fraco não mata quem regenera', survive(body, { Fire: 30 }, { every: 1, random }, { lives: 2 }).safe === 1, 'não morre');

process.exitCode = bad ? 1 : 0;
