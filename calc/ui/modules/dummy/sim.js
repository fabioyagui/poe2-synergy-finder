// A simulação do dummy, sem tela: sorteia cada golpe dentro das faixas que o motor calculou. Nada aqui calcula dano novo.
// O motor entrega, por mão e por tipo, a faixa do hit e do crítico já com as defesas do alvo, a chance de crítico e de
// acerto, a velocidade e o DPS dos ailments. A média longa da simulação é o CombinedDPS dele (prova: check.mjs).
//
// Estados do alvo (Fully Broken Armour, Intimidated...): a luta sabe quem os aplica e quando acabam. Quanto cada um vale
// é conta do motor: quando o conjunto ativo muda, `restate` devolve os atacantes medidos com aquele conjunto.
export const TYPES = ['Physical', 'Fire', 'Cold', 'Lightning', 'Chaos'];
const AILMENTS = [['Ignite', 'Fire'], ['Bleed', 'Physical'], ['Poison', 'Chaos']];
const MAX_UNITS = 12;
const MAX_HITS = 10;
/** Quanto dura cada estado, em segundos, quando a skill não diz (textos do jogo 1.0; Dazed: ConfigOptions.lua do PoB). */
export const DURATION = { armour: 15, sundered: 15, intimidated: 4, maimed: 4, blinded: 4, dazed: 8, crushed: 4 };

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
  const { use, cooldown } = timing(out);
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
  return { id, name, dps, combined: dps + dot, speed, hands, hits: dps > 0 && speed > 0 && mean > 0, together, repeat, scale: repeat ? ratio / repeat : 0, dots, count: Math.max(1, Math.round(out.PackCount || 1)),
    use, cooldown, lasts: out.Duration || 0, breaks: out.ArmourBreakPerHit || 0 };
}

/** Que parte do dano de `a` sobraria em `b` (o mesmo atacante sem um estado), com a mesma rolagem: por tipo de hit ou por DoT. */
export function kept(a, b, { type, crit, dot }) {
  if (!b) return 0;
  const size = dot ? (x) => x.dots.find((d) => d.name === dot)?.dps || 0
    : (x) => x.scale * x.hands.reduce((s, hand) => s + hand.types.filter((r) => r.type === type).reduce((q, r) => q + (crit ? r.critMin + r.critMax : r.min + r.max), 0), 0) / Math.max(1, x.hands.length);
  const was = size(a);
  return was > 0 ? size(b) / was : 1;
}

/** Quanto o personagem fica preso num uso e quanto a skill leva para voltar. Speed de skill com recarga é a da recarga. */
export function timing(out) {
  const cooldown = out.Cooldown || 0;
  const each = out.Speed > 0 ? 1 / out.Speed : 0;
  const limited = cooldown > 0 && each >= cooldown * 0.999;
  return { cooldown, use: out.WarcryCastTime || (limited || !each ? Math.min(each || 1, 1) : each) };
}

/**
 * `attackers`: quem bate sozinho. `actions`: a barra, na ordem dos slots: { id, name, a, use, cooldown, effects, auto },
 * com `a` = attacker ou null (skill que só aplica estado). O personagem faz uma coisa por vez: a skill principal dele
 * (id 'player') preenche o tempo que as ações deixam. Um efeito é { state, seconds?, chance?, percent?, type? }.
 * `random()` em [0, 1); trocável para o teste repetir a mesma sequência.
 */
export class Fight {
  constructor(attackers, { life = Infinity, random = Math.random, actions = [], armour = 0, effects = {}, restate = null } = {}) {
    Object.assign(this, { random, life, armour, restate });
    const unit = (a, more) => ({ a, weight: 1, next: 0, hand: 0, until: 0, effects: effects[a?.id] || [], ...more });
    this.actions = actions.map((x) => unit(x.a, { ...x, player: true, held: false, queue: false, ready: 0, uses: 0 }));
    this.units = [...this.actions, ...attackers.flatMap((a) => {
      if (a.id === 'player') return [unit(a, { player: true, main: true, auto: true, use: a.use, cooldown: a.cooldown, ready: 0 })];
      const n = Math.min(MAX_UNITS, a.count);
      return Array.from({ length: n }, (_, i) => unit(a, { weight: a.count / n, slot: i / n }));
    })];
    this.reset();
  }

  reset() {
    this.time = 0; this.damage = 0; this.hits = 0; this.crits = 0; this.misses = 0; this.best = null; this.deaths = 0;
    this.left = this.life; this.bySource = new Map(); this.byType = new Map(); this.killTimes = []; this.born = 0;
    this.tally = new Map();
    this.busy = 0; this.states = new Map(); this.armourLeft = this.armour; this.uptime = new Map();
    for (const u of this.units) { u.next = u.a?.speed > 0 ? (u.slot || 0) / u.a.speed : Infinity; u.hand = 0; u.until = 0; u.ready = 0; u.uses = 0; }
    this.changed();
  }

  get dps() { return this.time > 0 ? this.damage / this.time : 0; }

  // ---------- estados do alvo ----------

  /** Os estados ativos, em ordem: a chave que `restate` recebe. */
  active() { return [...this.states.keys()].sort(); }

  changed() {
    const list = this.restate?.(this.active());
    // Sob qual conjunto de estados o dano saiu: é o que permite dizer depois quanto cada um acrescentou.
    this.mark = list?.key ?? this.active().join('+');
    if (!list) return;
    for (const u of this.units) { const now = list.get(u.id || u.a?.id); if (now) u.a = now; }
  }

  put(state, seconds) {
    const fresh = !this.states.has(state);
    this.states.set(state, Math.max(this.states.get(state) || 0, this.time + seconds));
    if (fresh) this.changed();
  }

  expire() {
    let gone = false;
    for (const [state, until] of this.states) {
      if (until > this.time + 1e-9) continue;
      this.states.delete(state);
      if (state === 'armour') { this.armourLeft = this.armour; this.states.delete('sundered'); }
      gone = true;
    }
    if (gone) this.changed();
  }

  /** O que um golpe que acertou (ou um grito, sem `parts`) faz no alvo. Devolve os estados que entraram agora. */
  affect(u, parts) {
    const began = [];
    const add = (state, seconds) => { if (!this.states.has(state)) began.push(state); this.put(state, seconds || DURATION[state] || 4); };
    // Lido antes de quebrar: Sunder só aplica Sundered Armour em quem já estava com a armadura toda quebrada.
    const broken = this.states.has('armour');
    for (const e of u.effects || []) {
      if (e.state === 'armour') continue;
      if (e.state === 'sundered' && !e.full && !broken) continue;
      if (e.chance < 100 && this.random() * 100 >= e.chance) continue;
      add(e.state, e.seconds);
    }
    const breaking = (u.effects || []).filter((e) => e.state === 'armour');
    if (breaking.some((e) => e.full)) add('armour', breaking[0].seconds);
    else if (breaking.length && parts) {
      let amount = 0;
      for (const e of breaking) amount += e.percent ? (parts.find((p) => p.type === e.type)?.amount || 0) * e.percent / 100 : (u.a?.breaks || 0);
      amount *= breaking[0].more || 1;
      if (amount > 0) {
        this.armourLeft = Math.max(0, this.armourLeft - amount);
        if (this.armourLeft <= 0) add('armour', breaking[0].seconds);
      }
    }
    return began;
  }

  // ---------- as ações do personagem ----------

  /** Aperta uma ação. Devolve os golpes, ou null se o personagem está ocupado ou a skill em recarga. */
  press(id) {
    const u = this.actions.find((x) => x.id === id);
    if (!u || this.time < this.busy - 1e-9 || this.time < u.ready - 1e-9) return null;
    return this.perform(u);
  }

  /** Tecla ou clique: usa agora ou, se falta pouco, assim que der (como no jogo). false = recarga longa. */
  ask(id) {
    const u = this.actions.find((x) => x.id === id);
    if (!u || Math.max(u.ready, this.busy) - this.time > 1) return false;
    u.queue = true;
    return true;
  }

  perform(u) {
    this.busy = this.time + u.use;
    u.queue = false;
    u.ready = this.time + Math.max(u.use, u.cooldown || 0);
    u.uses = (u.uses || 0) + 1;
    const events = u.a ? this.use(u) : [];
    if (!u.a?.hits) for (const state of this.affect(u, null)) events.push({ state });
    if (u.a && !u.a.hits) u.until = this.time + Math.max(u.a.lasts, u.use);
    return events;
  }

  /** Quando `u` age de novo: o personagem espera ficar livre; os outros têm o próprio relógio. */
  due(u) {
    if (!u.player) return u.next;
    return u.auto || u.held || u.queue ? Math.max(u.ready, this.busy, this.time) : Infinity;
  }

  // ---------- os golpes ----------

  /** Os ailments com dano no alvo agora (Ignite, Bleed, Poison). */
  ails() {
    const found = new Set();
    for (const u of this.units) if (u.until > this.time) for (const d of u.a?.dots || []) if (d.duration) found.add(d.name);
    return [...found];
  }

  /** O dano de um atacante sob o conjunto de estados de agora: por tipo (normal e crítico) e por DoT. */
  book(a) {
    if (!this.tally.has(this.mark)) this.tally.set(this.mark, new Map());
    const byUnit = this.tally.get(this.mark);
    if (!byUnit.has(a.id)) byUnit.set(a.id, { hits: new Map(), dots: new Map() });
    return byUnit.get(a.id);
  }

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
    for (const hand of a.hits ? hands : []) {
      for (let n = 0; hand && n < a.repeat; n++) {
        if (this.random() >= hand.hit) { this.misses += 1; events.push({ miss: true, name: a.name }); continue; }
        const crit = this.random() < hand.crit;
        const parts = hand.types.map((r) => {
          const [lo, hi] = crit ? [r.critMin, r.critMax] : [r.min, r.max];
          return { type: r.type, amount: (lo + (hi - lo) * this.random()) * a.scale * u.weight };
        });
        const total = parts.reduce((s, p) => s + p.amount, 0);
        const event = { total, crit, parts, name: a.name, id: a.id, time: this.time, on: this.active(), ails: this.ails(), mark: this.mark };
        const { hits } = this.book(a);
        for (const p of parts) {
          this.take(u, p.type, p.amount, 'Hit');
          if (!hits.has(p.type)) hits.set(p.type, [0, 0]);
          hits.get(p.type)[crit ? 1 : 0] += p.amount;
        }
        this.hits += 1;
        if (crit) this.crits += 1;
        if (!this.best || total > this.best.total) this.best = { total, crit, name: a.name, parts };
        events.push(event);
        for (const state of this.affect(u, parts)) events.push({ state });
      }
    }
    // Ailment dura o que o motor diz; skill só de DoT (Tornado) dura a própria duração.
    if (!a.hits) u.until = this.time + Math.max(a.lasts, 1 / a.speed);
    else if (events.some((e) => !e.miss)) u.until = this.time + Math.max(...a.dots.map((d) => d.duration || 1 / a.speed), 0);
    return events;
  }

  /** Avança `dt` segundos; devolve os golpes dados, na ordem. */
  step(dt) {
    const end = this.time + dt;
    const events = [];
    for (;;) {
      let u = null;
      let when = Infinity;
      for (const x of this.units) { const at = this.due(x); if (at < when) { when = at; u = x; } }
      const lapse = Math.min(Infinity, ...this.states.values());
      const at = Math.min(end, Math.max(this.time, Math.min(when, lapse)));
      this.burn(at - this.time);
      this.time = at;
      if (this.left <= 0) events.push(this.die());
      if (lapse <= at) { this.expire(); continue; }
      if (!u || when > end) break;
      if (u.player) { if (u.id) events.push({ used: u.id }); events.push(...this.perform(u)); }
      else { events.push(...this.use(u)); u.next += 1 / u.a.speed; }
      if (this.left <= 0) events.push(this.die());
      if (at >= end && this.units.every((x) => this.due(x) > end)) break;
    }
    return events;
  }

  burn(dt) {
    if (dt <= 0) return;
    for (const state of this.states.keys()) this.uptime.set(state, (this.uptime.get(state) || 0) + dt);
    for (const u of this.units) {
      for (const d of u.a?.dots || []) {
        const on = u.a.speed > 0 || !u.main && u.player ? Math.min(dt, Math.max(0, u.until - this.time)) : dt;
        if (!(on > 0)) continue;
        this.take(u, d.type, d.dps * u.weight * on, d.name);
        const { dots } = this.book(u.a);
        dots.set(d.name, (dots.get(d.name) || 0) + d.dps * u.weight * on);
      }
    }
  }

  die() {
    this.deaths += 1;
    this.killTimes.push(this.time - this.born);
    this.born = this.time;
    this.left = this.life;
    // O próximo alvo chega inteiro: sem ailment, sem estado e com a armadura cheia.
    for (const u of this.units) u.until = 0;
    this.armourLeft = this.armour;
    if (this.states.size) { this.states.clear(); this.changed(); }
    return { death: true, time: this.time, took: this.killTimes[this.killTimes.length - 1] };
  }
}
