// O personagem apanhando, sem tela. O motor entrega defesas e reservas; aqui um golpe passa por elas com as mesmas fórmulas
// de crates/calc-defence (taken.rs: hit recebido; ehp.rs: `reduce_pools`). Prova contra o motor: node check.mjs --aguentar.
import { TYPES } from './sim.js';

const ELEMENTAL = new Set(['Fire', 'Cold', 'Lightning']);
/** A ordem em que o motor desconta os tipos: das proteções para as reservas ele percorre a lista ao contrário. */
const ORDER = ['Physical', 'Lightning', 'Cold', 'Fire', 'Chaos'];
const ARMOUR_RATIO = 10; // data.misc.ArmourRatio do PoB
export const KINDS = ['Average', 'Melee', 'Projectile', 'Spell', 'SpellProjectile'];
const each = (f) => Object.fromEntries(ORDER.map((x) => [x, f(x)]));
export const none = () => each(() => 0);

/** O que um corpo (jogador ou minion) tem de defesa. null = o motor não deu Life ou dano recebido para ele. */
export function defences(out, { kind = 'Average', shift = null } = {}) {
  if (!(out.LifeRecoverable > 0 || out.Life > 0) || out.PhysicalMaximumHitTaken === undefined) return null;
  const n = (k, other = 0) => out[k] ?? other;
  const block = { Average: 'EffectiveAverageBlockChance', Melee: 'EffectiveBlockChance', Projectile: 'EffectiveProjectileBlockChance', Spell: 'EffectiveSpellBlockChance', SpellProjectile: 'EffectiveSpellProjectileBlockChance' }[kind];
  const prevented = n('preventedLifeLoss');
  const lost = n('LifeLossLostOverTime') + n('LifeBelowHalfLossLostOverTime');
  const extra = /Projectile/.test(kind) ? n('AvoidProjectilesChance') : kind === 'Average' ? n('AvoidProjectilesChance') / 2 : 0;
  const specific = ORDER.some((x) => n(`Avoid${x}DamageChance`) > 0);
  const deflect = n('DeflectChance');
  const es = n('EnergyShieldRecoveryCap');
  const crit = Math.min(100, n('EnemyCritChance'));
  const recoup = (res) => ({ all: n(`${res}Recoup`) / 100, typed: each((x) => n(`${x}${res}Recoup`) / 100),
    seconds: n(`Total${res}RecoupRecovery`) > 0 && !n(`Total${res}PseudoRecoup`) ? out[`Total${res}RecoupRecovery`] / (out[`${res}RecoupRecoveryMax`] || Infinity) || 8 : 8 });
  return {
    life: n('LifeRecoverable', out.Life), lifeMax: out.Life, mana: Math.max(0, n('ManaUnreserved')), es, ward: n('Ward'),
    shift: shift || each((from) => each((to) => (from === to ? 1 : 0))),
    armour: each((x) => n(`${x}EffectiveAppliedArmour`)), reduction: each((x) => n(`Base${x}DamageReductionWhenHit`)), overwhelm: each((x) => n(`${x}EnemyOverwhelm`)),
    cap: each((x) => n(`${x}DamageReductionMax`, 90)), resist: each((x) => n(`${x}ResistTakenHitMulti`, 1)), flat: each((x) => n(`${x}takenFlat`)), after: each((x) => n(`${x}AfterReductionTakenHitMulti`, 1)),
    enemy: each((x) => n(`${x}EnemyDamageMult`, 1)),
    // `EnemyCritEffect` é a média do crítico; o golpe sorteado precisa do valor cheio.
    crit: crit / 100, critMore: crit > 0 ? 1 + (n('EnemyCritEffect', 1) - 1) * 100 / crit : 1,
    miss: Math.min(1, n('ConfiguredNotHitChance') / 100), evade: n('ConfiguredEvadeChance') / 100, block: Math.min(1, n(block) / 100), blocked: n('BlockEffect', 100) / 100,
    // Com 100% de chance o motor já põe o Deflect no multiplicador.
    deflect: deflect < 100 ? deflect / 100 : 0, deflected: n('DeflectEffect') / 100,
    avoid: each((x) => (specific ? Math.min(75, n(`Avoid${x}DamageChance`) + extra) / 100 : 0)),
    bypass: each((x) => n(`${x}EnergyShieldBypass`) / 100), mom: each((x) => Math.min(100, n('sharedMindOverMatter') + n(`${x}MindOverMatter`)) / 100),
    prevented: prevented / 100, belowHalf: prevented < 100 ? n('preventedLifeLossBelowHalf') / (100 - prevented) : 0,
    lossLater: lost > 0 ? n('LifeLossLostMax') * 4 / lost : 0,
    // Chaos gasta o Energy Shield em dobro, salvo a flag que tira isso: lê-se da reserva que o motor somou.
    chaosDouble: !(es > 0 && Math.abs(n('ChaosTotalPool') - n('ChaosManaEffectiveLife') - n('Ward') - es) < 1),
    guard: { shared: [n('sharedGuardAbsorbRate') / 100, n('sharedGuardAbsorb')], ...each((x) => [n(`${x}GuardAbsorbRate`) / 100, n(`${x}GuardAbsorb`)]) },
    aegis: { shared: n('sharedAegis'), elemental: n('sharedElementalAegis'), ...each((x) => n(`${x}Aegis`)) },
    ally: [n('FrostShieldLife'), n('FrostShieldDamageMitigation') / 100],
    regen: { life: n('LifeRegenRecovery'), mana: n('ManaRegenRecovery'), es: n('EnergyShieldRegenRecovery') },
    recharge: n('EnergyShieldRecharge'), lifeRecharge: n('LifeRecharge'), delay: n('EnergyShieldRechargeDelay', 4),
    leech: { life: n('LifeLeechGainRate'), mana: n('ManaLeechGainRate'), es: n('EnergyShieldLeechGainRate') },
    recoup: { life: recoup('Life'), mana: recoup('Mana'), es: recoup('EnergyShield') },
  };
}

/** Quanto do dano de cada tipo vira outro ("taken as"), medido com sondas: `probe({ enemy<Tipo>Damage })` devolve as saídas dos corpos. */
export function shifts(probe) {
  const config = (one) => Object.fromEntries(ORDER.map((x) => [`enemy${x}Damage`, x === one ? 1000 : 0]));
  const zero = probe(config(null));
  const runs = each((from) => probe(config(from)));
  return zero.map((none0, i) => each((from) => {
    const inn = (runs[from][i][`${from}EnemyDamage`] || 0) - (none0[`${from}EnemyDamage`] || 0);
    return each((to) => (inn > 0 ? Math.max(0, ((runs[from][i][`${to}TakenDamage`] || 0) - (none0[`${to}TakenDamage`] || 0)) / inn) : from === to ? 1 : 0));
  }));
}

/** O golpe do motor (média com o crítico dele dentro), por tipo. */
export const engineHit = (out) => each((x) => out[`${x}EnemyDamage`] || 0);

/**
 * Um golpe passando por armadura, resistência e o resto. `whole`: arredonda a redução da armadura para % inteira, como o
 * motor faz em `<Tipo>TakenHit`; no dano máximo ele não arredonda, e a luta também não.
 */
export function taken(d, raw, { whole = false } = {}) {
  const amount = none();
  const stopped = { armour: 0, resist: 0, other: 0 };
  for (const to of ORDER) {
    const inn = ORDER.reduce((s, from) => s + (raw[from] || 0) * d.shift[from][to], 0);
    if (!(inn > 0) && !(d.flat[to] > 0)) continue;
    const a = d.armour[to];
    let dr = !a ? 0 : a < 0 ? (100 * a) / (-a + inn * ARMOUR_RATIO) : (100 * a) / (a + inn * ARMOUR_RATIO);
    if (whole) dr = Math.round(dr);
    dr = Math.max(0, Math.min(d.cap[to], Math.min(d.cap[to], dr + d.reduction[to]) - d.overwhelm[to])) / 100;
    const out = Math.max(0, inn * (1 - dr) * d.resist[to] + d.flat[to]) * d.after[to];
    amount[to] = out;
    stopped.armour += inn * dr;
    stopped.resist += inn * (1 - dr) * (1 - d.resist[to]);
    stopped.other += inn * (1 - dr) * d.resist[to] - out;
  }
  return { amount, stopped };
}

/** Reservas cheias. */
export const full = (d) => ({ life: d.life, mana: d.mana, es: d.es, ward: d.ward, ally: d.ally[0],
  guard: Object.fromEntries(Object.entries(d.guard).map(([k, v]) => [k, v[1]])), aegis: { ...d.aegis } });

const lifePool = (d, life) => {
  const half = d.lifeMax / 2;
  return Math.max(0, life - half) / (1 - d.prevented) + Math.min(life, half) / (1 - d.belowHalf) / (1 - d.prevented);
};

/** Tira `amount` das reservas `p` (mudando `p`), na ordem do motor. Devolve o que cada uma levou e o que sobrou de dano. */
export function absorb(d, p, amount) {
  const used = { life: 0, mana: 0, es: 0, ward: 0, guard: 0, ally: 0, later: 0 };
  let overkill = 0;
  const rest = none();
  for (const x of ORDER) {
    let rem = amount[x];
    const take = (v, who) => { rem -= v; used[who] += v; return v; };
    if (p.ally > 0) p.ally -= take(Math.min(rem * d.ally[1], p.ally), 'ally');
    for (const k of [x, ELEMENTAL.has(x) ? 'elemental' : null, 'shared']) if (k && p.aegis[k] > 0) p.aegis[k] -= take(Math.min(rem, p.aegis[k]), 'guard');
    for (const k of [x, 'shared']) if (p.guard[k] > 0) p.guard[k] -= take(Math.min(rem * d.guard[k][0], p.guard[k]), 'guard');
    rest[x] = rem;
  }
  for (const x of [...ORDER].reverse()) {
    let rem = rest[x];
    if (!(rem > 0)) continue;
    const cost = x === 'Chaos' && d.chaosDouble ? 2 : 1;
    const life = lifePool(d, p.life);
    const share = d.mom[x];
    const manaPool = share < 1 ? Math.min(life / (1 - share) - life, p.mana) : p.mana;
    const by = d.bypass[x];
    if (p.es > 0 && by < 1) {
      const pool = by > 0 ? Math.min((manaPool + life) / by * cost - (manaPool + life), p.es) : p.es;
      const v = Math.min(rem * (1 - by), pool / cost);
      p.es -= v * cost; used.es += v; rem -= v;
    }
    if (share > 0 && p.mana > 0) { const v = Math.min(rem * share, manaPool); p.mana -= v; used.mana += v; rem -= v; }
    if (d.prevented > 0 || d.belowHalf > 0) {
      const half = d.lifeMax / 2;
      const can = lifePool(d, p.life);
      if (can < rem) { overkill += rem - can; rem = can; }
      const above = Math.min(rem, Math.max(0, p.life - half) / (1 - d.prevented));
      const below = rem - above;
      const lose = above * (1 - d.prevented) + below * (1 - d.prevented) * (1 - d.belowHalf);
      used.later += rem - lose; rem = lose;
    }
    if (p.life > 0) {
      let v = Math.min(rem, Math.max(0, p.life - 1)); p.life -= v; used.life += v; rem -= v;
      if (p.ward > 0) { v = Math.min(rem, p.ward); p.ward -= v; used.ward += v; rem -= v; }
      v = Math.min(rem, p.life); p.life -= v; used.life += v; rem -= v;
    }
    overkill += rem;
  }
  if (p.life < 1e-6) p.life = 0;
  return { used, overkill };
}

/** O maior golpe com a proporção `mix` que não mata com tudo cheio (sem evadir nem bloquear), já no dano de antes do multiplicador do inimigo. */
export function largest(d, mix) {
  const total = ORDER.reduce((s, x) => s + (mix[x] || 0), 0);
  if (!(total > 0)) return 0;
  const dies = (size) => { const p = full(d); absorb(d, p, taken(d, each((x) => (size * (mix[x] || 0)) / total * d.enemy[x])).amount); return p.life <= 0; };
  let hi = 1;
  while (!dies(hi)) { hi *= 2; if (hi > 1e9) return Infinity; }
  let lo = hi / 2;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (dies(mid)) hi = mid; else lo = mid; }
  return lo;
}

/** Hits até morrer sem recuperação, com chances viradas em média: a conta de `NumberOfMitigatedDamagingHits` do motor. */
export function hitsToDie(d, raw, most = 100000) {
  const one = taken(d, raw, { whole: true }).amount;
  const mult = (1 - d.block * d.blocked) * (1 - d.deflect * d.deflected);
  const amount = each((x) => one[x] * mult * (1 - d.avoid[x]));
  const total = ORDER.reduce((s, x) => s + amount[x], 0);
  if (!(total > 0)) return Infinity;
  const p = full(d);
  for (let n = 1; n <= most; n++) { const { overkill } = absorb(d, p, amount); if (p.life <= 0) return n - overkill / total; }
  return Infinity;
}

/**
 * A luta: um golpe a cada `every` segundos. `raw`: o golpe sem crítico, por tipo; `spread`: a variação da rolagem (0.2 =
 * ±20%). `leech`: o personagem está batendo ao mesmo tempo. `random()` trocável, para o teste repetir a sequência.
 */
export class Siege {
  constructor(d, raw, { every = 1, spread = 0, crit = true, recover = true, leech = false, random = Math.random } = {}) {
    Object.assign(this, { d, raw, every, spread, useCrit: crit, recover, leech, random });
    this.reset();
  }

  reset() {
    this.time = 0; this.blows = 0; this.landed = 0; this.damage = 0; this.incoming = 0; this.next = this.every; this.worst = null;
    this.tally = { evade: 0, block: 0, deflect: 0, avoid: 0, armour: 0, resist: 0, other: 0 };
    this.counts = { evade: 0, block: 0, deflect: 0, crit: 0 };
    this.used = { life: 0, mana: 0, es: 0, ward: 0, guard: 0, ally: 0, later: 0 };
    this.byType = none(); this.healed = { life: 0, mana: 0, es: 0 };
    this.lives = []; this.born = 0; this.bornBlows = 0; this.dead = false;
    this.fresh();
  }

  fresh() { this.pools = full(this.d); this.streams = []; this.hurt = -Infinity; }

  /** Depois da morte: o próximo começa inteiro. */
  revive() { this.dead = false; this.born = this.time; this.bornBlows = this.blows; this.next = this.time + this.every; this.fresh(); }

  heal(dt) {
    if (!(dt > 0) || !this.recover) return;
    const { d, pools: p } = this;
    const gain = { life: d.regen.life * dt, mana: d.regen.mana * dt, es: d.regen.es * dt };
    const on = Math.max(0, Math.min(dt, this.time + dt - Math.max(this.time, this.hurt + d.delay)));
    gain.es += d.recharge * on; gain.life += d.lifeRecharge * on;
    if (this.leech) for (const k of ['life', 'mana', 'es']) gain[k] += d.leech[k] * dt;
    for (const s of this.streams) { const t = Math.min(dt, s.left); gain[s.to] += s.rate * t; s.left -= t; }
    this.streams = this.streams.filter((s) => s.left > 1e-9);
    for (const k of ['life', 'mana', 'es']) {
      const cap = Math.max(d[k], p[k]);
      const now = Math.max(0, Math.min(cap, p[k] + gain[k]));
      this.healed[k] += Math.max(0, now - p[k]); p[k] = now;
    }
  }

  strike() {
    const { d } = this;
    const roll = (chance) => chance > 0 && this.random() < chance;
    this.blows += 1;
    const lucky = 1 + (this.spread ? this.spread * (this.random() * 2 - 1) : 0);
    const event = { time: this.time, blow: this.blows };
    const sum = (o) => ORDER.reduce((s, x) => s + o[x], 0);
    const base = each((x) => (this.raw[x] || 0) * lucky);
    if (roll(d.miss)) {
      // O que não acerta junta evade, dodge por chance e "avoid all": o motor dá o total e a parte do evade.
      this.incoming += sum(base); this.tally.evade += sum(base); this.counts.evade += 1;
      return { ...event, missed: true, raw: base, size: sum(base) };
    }
    const crit = this.useCrit && roll(d.crit);
    if (crit) this.counts.crit += 1;
    const raw = each((x) => base[x] * (crit ? d.critMore : 1));
    const size = sum(raw);
    this.landed += 1; this.incoming += size;
    const { amount, stopped } = taken(d, raw);
    let left = sum(amount);
    const cut = (part, f) => { for (const x of ORDER) amount[x] *= f(x); const now = sum(amount); stopped[part] = left - now; this.tally[part] += left - now; left = now; };
    const blocked = roll(d.block); const deflected = roll(d.deflect);
    if (blocked) { cut('block', () => 1 - d.blocked); this.counts.block += 1; }
    if (deflected && left > 0) { cut('deflect', () => 1 - d.deflected); this.counts.deflect += 1; }
    if (ORDER.some((x) => d.avoid[x] > 0) && left > 0) cut('avoid', (x) => (roll(d.avoid[x]) ? 0 : 1));
    for (const k of ['armour', 'resist', 'other']) this.tally[k] += stopped[k];
    const { used, overkill } = absorb(d, this.pools, amount);
    for (const k of Object.keys(used)) this.used[k] += used[k];
    for (const x of ORDER) this.byType[x] += amount[x];
    this.damage += left;
    if (left > 0) this.hurt = this.time;
    for (const to of ['life', 'mana', 'es']) {
      const r = d.recoup[to];
      const back = ORDER.reduce((s, x) => s + amount[x] * (r.all + r.typed[x]), 0);
      if (back > 0) this.streams.push({ to, rate: back / r.seconds, left: r.seconds });
    }
    if (used.later > 0 && d.lossLater > 0) this.streams.push({ to: 'life', rate: -used.later * d.lossLater / 4, left: 4 });
    const done = { ...event, raw, size, crit, blocked, deflected, amount, stopped, used, overkill, total: left, after: { life: this.pools.life, mana: this.pools.mana, es: this.pools.es } };
    if (!this.worst || left > this.worst.total) this.worst = done;
    return done;
  }

  die() {
    this.dead = true;
    this.lives.push({ seconds: this.time - this.born, blows: this.blows - this.bornBlows });
    return { death: true, time: this.time, ...this.lives[this.lives.length - 1] };
  }

  /** Avança `dt`; para na morte. */
  step(dt) {
    const end = this.time + dt;
    const events = [];
    while (!this.dead) {
      const at = Math.min(end, this.next);
      this.heal(at - this.time);
      this.time = at;
      if (this.pools.life <= 0) { events.push(this.die()); break; }
      if (this.next > end) break;
      this.next += this.every;
      events.push(this.strike());
      if (this.pools.life <= 0) events.push(this.die());
    }
    return events;
  }
}

/** Sorteio com semente: a vida número i tira os mesmos números com e sem recuperação, e a diferença entre as duas é só ela. */
function seeded(n) {
  let a = Math.imul(n + 1, 0x9e3779b1);
  return () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}

/** Média de muitas vidas: golpes e segundos até morrer. Vida que passa de `most` golpes conta como "não morre". */
export function survive(d, raw, options, { lives = 300, most = 600 } = {}) {
  const s = new Siege(d, raw, options);
  let safe = 0;
  for (let i = 0; i < lives; i++) {
    if (!options?.random) s.random = seeded(i);
    while (!s.dead && s.blows - s.bornBlows < most) s.step(s.every);
    if (!s.dead) safe += 1;
    s.revive();
  }
  const mean = (k) => (s.lives.length ? s.lives.reduce((a, b) => a + b[k], 0) / s.lives.length : Infinity);
  return { blows: mean('blows'), seconds: mean('seconds'), safe: safe / lives };
}

export { TYPES };
