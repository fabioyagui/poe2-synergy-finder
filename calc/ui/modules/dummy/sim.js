// A simulação do dummy, sem tela: sorteia cada golpe dentro das faixas que o motor calculou. Nada aqui calcula dano novo.
// O motor entrega, por mão e por tipo, a faixa do hit e do crítico já com as defesas do alvo, a chance de crítico e de
// acerto, a velocidade e o DPS dos ailments. A média longa da simulação é o CombinedDPS dele (prova: check.mjs).
export const TYPES = ['Physical', 'Fire', 'Cold', 'Lightning', 'Chaos'];
const AILMENTS = [['Ignite', 'Fire'], ['Bleed', 'Physical'], ['Poison', 'Chaos']];
const MAX_UNITS = 12;
const MAX_HITS = 10;

function readHand(out, prefix) {
  const types = TYPES.map((type) => ({
    type, min: out[`${prefix}${type}Min`] || 0, max: out[`${prefix}${type}Max`] || 0,
    critMin: out[`${prefix}${type}CritMin`] || 0, critMax: out[`${prefix}${type}CritMax`] || 0,
  })).filter((r) => r.max > 0 || r.critMax > 0);
  if (!types.length) return null;
  const crit = Math.min(1, (out[`${prefix}CritChance`] ?? out.CritChance ?? 0) / 100);
  const hit = Math.min(1, (out[`${prefix}HitChance`] ?? out.HitChance ?? 100) / 100);
  const mean = hit * types.reduce((sum, r) => sum + ((r.min + r.max) / 2) * (1 - crit) + ((r.critMin + r.critMax) / 2) * crit, 0);
  return { types, crit, hit, mean };
}

/** Um atacante a partir da saída do motor (`output` do jogador ou de um minion); null se ele não dá hit nem DoT. */
export function attacker(id, name, out) {
  const dps = out.TotalDPS || 0;
  const dot = Math.max(0, (out.CombinedDPS || 0) - dps);
  const speed = out.Speed || 0;
  let hands = ['MainHand.', 'OffHand.'].map((p) => readHand(out, p)).filter(Boolean);
  if (!hands.length) hands = [readHand(out, '')].filter(Boolean);
  const mean = hands.reduce((s, x) => s + x.mean, 0);
  if (!(dps > 0 && speed > 0 && mean > 0) && !(dot > 0)) return null;

  // Quantos golpes de mão por uso: as duas armas juntas, uma de cada vez, ou vários hits. O que sobra vira escala,
  // para a média ser sempre a do motor.
  const perUse = speed > 0 ? dps / speed : 0;
  const together = hands.length > 1 && perUse > mean * 0.75;
  const single = together ? mean : mean / Math.max(1, hands.length);
  const ratio = single > 0 ? perUse / single : 0;
  const repeat = Math.min(MAX_HITS, Math.max(1, Math.round(ratio)));

  const named = AILMENTS.map(([a, type]) => ({ name: a, type, dps: out[`${a}DPS`] || 0, duration: out[`${a}Duration`] || 0 })).filter((a) => a.dps > 0);
  const sum = named.reduce((s, a) => s + a.dps, 0);
  // O motor decide quanto do DoT entra no CombinedDPS; aqui só se reparte esse total.
  const dots = dot > 0 ? (sum > 0 ? named.map((a) => ({ ...a, dps: (a.dps * dot) / sum })) : [{ name: 'DoT', type: 'Chaos', dps: dot, duration: 0 }]) : [];
  return { id, name, dps, combined: dps + dot, speed, hands, together, repeat, scale: repeat ? ratio / repeat : 0, dots, count: Math.max(1, Math.round(out.PackCount || 1)) };
}

/** `random()` em [0, 1); trocável para o teste repetir a mesma sequência. */
export class Fight {
  constructor(attackers, { life = Infinity, random = Math.random } = {}) {
    this.random = random;
    this.life = life;
    this.units = attackers.flatMap((a) => {
      const n = Math.min(MAX_UNITS, a.count);
      return Array.from({ length: n }, (_, i) => ({ a, weight: a.count / n, next: a.speed > 0 ? (i / n) / a.speed : Infinity, hand: 0, until: 0 }));
    });
    this.reset();
  }

  reset() {
    this.time = 0; this.damage = 0; this.hits = 0; this.crits = 0; this.misses = 0; this.best = null; this.deaths = 0;
    this.left = this.life; this.bySource = new Map(); this.byType = new Map(); this.killTimes = []; this.born = 0;
    for (const u of this.units) { const n = this.units.filter((x) => x.a === u.a); u.next = u.a.speed > 0 ? n.indexOf(u) / n.length / u.a.speed : Infinity; u.hand = 0; u.until = 0; }
  }

  get dps() { return this.time > 0 ? this.damage / this.time : 0; }

  take(u, type, amount, label) {
    this.damage += amount;
    const key = `${u.a.name}|${label}`;
    this.bySource.set(key, (this.bySource.get(key) || 0) + amount);
    this.byType.set(type, (this.byType.get(type) || 0) + amount);
    this.left -= amount;
  }

  /** Um uso da skill de `u`; devolve os golpes. */
  use(u) {
    const { a } = u;
    const hands = a.together ? a.hands : [a.hands[u.hand++ % Math.max(1, a.hands.length)]];
    const events = [];
    for (const hand of hands) {
      for (let n = 0; hand && n < a.repeat; n++) {
        if (this.random() >= hand.hit) { this.misses += 1; events.push({ miss: true, name: a.name }); continue; }
        const crit = this.random() < hand.crit;
        const parts = hand.types.map((r) => {
          const [lo, hi] = crit ? [r.critMin, r.critMax] : [r.min, r.max];
          return { type: r.type, amount: (lo + (hi - lo) * this.random()) * a.scale * u.weight };
        });
        const total = parts.reduce((s, p) => s + p.amount, 0);
        for (const p of parts) this.take(u, p.type, p.amount, 'Hit');
        this.hits += 1;
        if (crit) this.crits += 1;
        if (!this.best || total > this.best.total) this.best = { total, crit, name: a.name, parts };
        events.push({ total, crit, parts, name: a.name });
      }
    }
    if (events.some((e) => !e.miss)) u.until = this.time + Math.max(...a.dots.map((d) => d.duration || 1 / a.speed), 0);
    return events;
  }

  /** Avança `dt` segundos; devolve os golpes dados, na ordem. */
  step(dt) {
    const end = this.time + dt;
    const events = [];
    for (;;) {
      let u = null;
      for (const x of this.units) if (!u || x.next < u.next) u = x;
      const at = u && u.next <= end ? Math.max(this.time, u.next) : end;
      this.burn(at - this.time);
      this.time = at;
      if (this.left <= 0) events.push(this.die());
      if (!u || u.next > end) break;
      events.push(...this.use(u));
      u.next += 1 / u.a.speed;
      if (this.left <= 0) events.push(this.die());
    }
    return events;
  }

  burn(dt) {
    if (dt <= 0) return;
    for (const u of this.units) {
      for (const d of u.a.dots) {
        const on = u.a.speed > 0 ? Math.min(dt, Math.max(0, u.until - this.time)) : dt;
        if (on > 0) this.take(u, d.type, d.dps * u.weight * on, d.name);
      }
    }
  }

  die() {
    this.deaths += 1;
    this.killTimes.push(this.time - this.born);
    this.born = this.time;
    this.left = this.life;
    for (const u of this.units) u.until = 0; // o próximo alvo chega sem ailment
    return { death: true };
  }
}
