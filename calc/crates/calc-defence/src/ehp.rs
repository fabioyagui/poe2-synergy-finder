//! Reservas contra hit, número de hits até morrer, EHP e dano máximo por tipo. Porta a segunda metade de
//! `calcs.buildDefenceEstimations` (PoB `Modules/CalcDefence.lua`, de "Life Recoverable" a "effective health pool
//! vs dots") e as funções `calcLifeHitPoolWithLossPrevention`, `calcs.reducePoolsByDamage`, `numberOfHitsToDie`,
//! `damageMitigationMultiplierForType` e `calcs.takenHitFromDamage` do mesmo arquivo.
//!
//! Também o recoup ao longo do tempo ("recoup"), o "degen" do Petrified Blood e a recuperação líquida do mesmo
//! trecho. Fora daqui (não escrito): PvP e degens.
use crate::block::{each_dmg, is_elemental};
use crate::db::{base, cfg_bool, cfg_num, flag, inc, max_mod, misc, over, round, val};
use crate::taken::{armour_reduction_f, category, ids as taken_ids, shift_table, Category};
use calc_core::{stat, ActorId, Env, ModKind, Module, StatId};
use std::sync::OnceLock;

struct Ids {
    bypass: [StatId; 5],
    mom_mod: [StatId; 5],
    guard_rate: [StatId; 5],
    guard_limit: [StatId; 5],
    aegis_value: [StatId; 5],
    o_mom: [StatId; 5],
    o_mana_life: [StatId; 5],
    o_mom_hit_pool: [StatId; 5],
    o_guard: [StatId; 5],
    o_aegis: [StatId; 5],
    o_aegis_display: [StatId; 5],
    o_total_pool: [StatId; 5],
    o_total_hit_pool: [StatId; 5],
    o_max_hit: [StatId; 5],
    o_dot_ehp: [StatId; 5],
    o_recoupable: [StatId; 5],
}

fn ids() -> &'static Ids {
    static IDS: OnceLock<Ids> = OnceLock::new();
    IDS.get_or_init(|| Ids {
        bypass: each_dmg(|d| format!("{d}EnergyShieldBypass")),
        mom_mod: each_dmg(|d| format!("{d}DamageTakenFromManaBeforeLife")),
        guard_rate: each_dmg(|d| format!("{d}GuardAbsorbRate")),
        guard_limit: each_dmg(|d| format!("{d}GuardAbsorbLimit")),
        aegis_value: each_dmg(|d| format!("{d}AegisValue")),
        o_mom: each_dmg(|d| format!("{d}MindOverMatter")),
        o_mana_life: each_dmg(|d| format!("{d}ManaEffectiveLife")),
        o_mom_hit_pool: each_dmg(|d| format!("{d}MoMHitPool")),
        o_guard: each_dmg(|d| format!("{d}GuardAbsorb")),
        o_aegis: each_dmg(|d| format!("{d}Aegis")),
        o_aegis_display: each_dmg(|d| format!("{d}AegisDisplay")),
        o_total_pool: each_dmg(|d| format!("{d}TotalPool")),
        o_total_hit_pool: each_dmg(|d| format!("{d}TotalHitPool")),
        o_max_hit: each_dmg(|d| format!("{d}MaximumHitTaken")),
        o_dot_ehp: each_dmg(|d| format!("{d}DotEHP")),
        o_recoupable: each_dmg(|d| format!("{d}RecoupableDamageTaken")),
    })
}

const ALLIES: usize = 6;

/// O que as funções de reserva leem de `output`/`modDB`.
struct Ctx {
    life_max: f64,
    life_recoverable: f64,
    mana_unreserved: f64,
    es_cap: f64,
    ward: f64,
    ward_applies: bool,
    prevented: f64,
    below_half: f64,
    prevented_below_half: f64,
    prevented_total: f64,
    bypass: [f64; 5],
    mom_shared: f64,
    mom: [f64; 5],
    eternal_life: bool,
    chaos_double_es: bool,
    aegis_shared: f64,
    aegis_elemental: f64,
    aegis: [f64; 5],
    guard_shared: f64,
    guard_shared_rate: f64,
    guard: [f64; 5],
    guard_rate: [f64; 5],
    /// (vida, fração desviada): frost shield, spectres, totens, totens de Vaal Rejuvenation, Sentinel of Radiance,
    /// companions. `None` = o PoB não cria a entrada.
    allies: [Option<(f64, f64)>; ALLIES],
    vaal_hits: f64,
    vaal_mitigation: f64,
    max_damage: f64,
    max_iterations: f64,
    speed_up: f64,
    // para `takenHitFromDamage`
    shift: [[f64; 5]; 5],
    flat: [f64; 5],
    applied_armour: [f64; 5],
    after_reduction: [f64; 5],
    resist_mult: [f64; 5],
    base_reduction: [f64; 5],
    overwhelm: [f64; 5],
    reduction_max: [f64; 5],
    armour_ratio: f64,
}

#[derive(Clone)]
struct Pools {
    allies: [f64; ALLIES],
    aegis_shared: f64,
    aegis_elemental: f64,
    aegis: [f64; 5],
    guard_shared: f64,
    guard: [f64; 5],
    ward: f64,
    energy_shield: f64,
    mana: f64,
    life: f64,
    overkill: f64,
    hit_pool_remaining: f64,
    /// `damageTakenThatCanBeRecouped`: dano que chegou ao jogador depois dos aliados, por tipo, somado hit a hit.
    recoupable: [f64; 5],
    /// `LifeLossLostOverTime` e `LifeBelowHalfLossLostOverTime`: perda de Life adiada.
    loss_over_time: f64,
    below_half_loss_over_time: f64,
}

impl Ctx {
    /// Reservas cheias, como `numberOfHitsToDie` e `reducePoolsByDamage(nil, ...)` as montam.
    fn pools(&self, ward: f64) -> Pools {
        let mut allies = [0.0; ALLIES];
        for (i, a) in self.allies.iter().enumerate() {
            allies[i] = a.map(|(life, _)| life).unwrap_or(0.0);
        }
        Pools {
            allies,
            aegis_shared: self.aegis_shared,
            aegis_elemental: self.aegis_elemental,
            aegis: self.aegis,
            guard_shared: self.guard_shared,
            guard: self.guard,
            ward,
            energy_shield: self.es_cap,
            mana: self.mana_unreserved,
            life: self.life_recoverable,
            overkill: 0.0,
            hit_pool_remaining: 0.0,
            recoupable: [0.0; 5],
            loss_over_time: 0.0,
            below_half_loss_over_time: 0.0,
        }
    }
}

/// `calcLifeHitPoolWithLossPrevention`.
fn life_hit_pool(life: f64, max_life: f64, prevented: f64, below_half: f64) -> f64 {
    let half = max_life * 0.5;
    let above = (life - half).max(0.0);
    above / (1.0 - prevented / 100.0) + life.min(half) / (1.0 - below_half / 100.0) / (1.0 - prevented / 100.0)
}

/// `calcs.reducePoolsByDamage`. `damage[i] = None` é o `nil` do PoB.
fn reduce_pools(c: &Ctx, mut p: Pools, damage: &[Option<f64>; 5]) -> Pools {
    let mut overkill = 0.0;
    let mut mom_remaining = f64::INFINITY;
    let mut es_remaining = f64::INFINITY;
    let mut before_es: [Option<f64>; 5] = [None; 5];
    for i in 0..5 {
        let Some(mut rem) = damage[i] else { continue };
        for (k, ally) in c.allies.iter().enumerate() {
            if let Some((_, percent)) = ally {
                if p.allies[k] > 0.0 {
                    let t = (rem * percent).min(p.allies[k]);
                    p.allies[k] -= t;
                    rem -= t;
                }
            }
        }
        // O que os aliados levaram antes não conta como dano que o jogador recebeu.
        p.recoupable[i] += rem;
        if p.aegis[i] > 0.0 {
            let t = rem.min(p.aegis[i]);
            p.aegis[i] -= t;
            rem -= t;
        }
        if is_elemental(i) && p.aegis_elemental > 0.0 {
            let t = rem.min(p.aegis_elemental);
            p.aegis_elemental -= t;
            rem -= t;
        }
        if p.aegis_shared > 0.0 {
            let t = rem.min(p.aegis_shared);
            p.aegis_shared -= t;
            rem -= t;
        }
        if p.guard[i] > 0.0 {
            let t = (rem * c.guard_rate[i] / 100.0).min(p.guard[i]);
            p.guard[i] -= t;
            rem -= t;
        }
        if p.guard_shared > 0.0 {
            let t = (rem * c.guard_shared_rate / 100.0).min(p.guard_shared);
            p.guard_shared -= t;
            rem -= t;
        }
        before_es[i] = if rem > 0.0 { Some(rem) } else { None };
    }

    for i in (0..5).rev() {
        let Some(mut rem) = before_es[i] else { continue };
        let es_mult = if i == 4 && c.chaos_double_es { 2.0 } else { 1.0 };
        let bypass = c.bypass[i] / 100.0;
        let life_pool = life_hit_pool(p.life, c.life_max, c.prevented, c.below_half);
        let mom_effect = (c.mom_shared + c.mom[i]).min(100.0) / 100.0;
        let mom_pool = if mom_effect < 1.0 { (life_pool / (1.0 - mom_effect) - life_pool).min(p.mana) } else { p.mana };
        if p.energy_shield > 0.0 && c.eternal_life {
            let t = rem.min(p.energy_shield / (1.0 - bypass) / es_mult);
            p.energy_shield -= t * (1.0 - bypass) * es_mult;
            es_remaining = es_remaining.min(p.energy_shield);
            rem -= t;
        } else if p.energy_shield > 0.0 && bypass < 1.0 {
            let pool = if bypass > 0.0 { ((mom_pool + life_pool) / bypass * es_mult - (mom_pool + life_pool)).min(p.energy_shield) } else { p.energy_shield };
            let t = (rem * (1.0 - bypass)).min(pool / es_mult);
            es_remaining = es_remaining.min(pool - t * es_mult);
            p.energy_shield -= t * es_mult;
            rem -= t;
        }
        if mom_effect > 0.0 && p.mana > 0.0 {
            let t = (rem * mom_effect).min(mom_pool);
            mom_remaining = mom_remaining.min(mom_pool - t);
            p.mana -= t;
            rem -= t;
        } else {
            mom_remaining = 0.0;
        }
        if c.prevented_total > 0.0 {
            let half = c.life_max * 0.5;
            let over_half = (p.life - half).max(0.0);
            let prevent = c.prevented / 100.0;
            let pool_above = over_half / (1.0 - prevent);
            let prevent_below = c.below_half / 100.0;
            let can_take = pool_above + p.life.min(half).max(0.0) / (1.0 - prevent_below) / (1.0 - c.prevented / 100.0);
            if can_take < rem {
                overkill += rem - can_take;
                rem = can_take;
            }
            if c.prevented_below_half != 0.0 {
                let split = rem.min(pool_above);
                let lost = split * (1.0 - prevent);
                rem -= split;
                p.loss_over_time += split * prevent;
                p.life -= lost;
                if p.life <= half {
                    let unspecific = rem * prevent;
                    p.loss_over_time += unspecific;
                    rem -= unspecific;
                    let specific = rem * prevent_below;
                    p.below_half_loss_over_time += specific;
                    rem -= specific;
                }
            } else {
                let t = rem * c.prevented / 100.0;
                p.loss_over_time += t;
                rem -= t;
            }
        }
        if p.life > 0.0 {
            let t = rem.min(p.life - 1.0);
            p.life -= t;
            rem -= t;
            if p.ward > 0.0 && c.ward_applies {
                let t = rem.min(p.ward);
                p.ward -= t;
                rem -= t;
            }
            if rem > 0.0 {
                let t = rem.min(p.life);
                p.life -= t;
                rem -= t;
            }
        }
        overkill += rem;
    }
    let remaining = life_hit_pool(p.life, c.life_max, c.prevented, c.below_half)
        + if mom_remaining.is_finite() { mom_remaining } else { 0.0 }
        + if es_remaining.is_finite() { es_remaining } else { 0.0 }
        + if c.ward_applies { p.ward } else { 0.0 };
    p.overkill = overkill;
    p.hit_pool_remaining = remaining.floor();
    p
}

#[derive(Clone, Default)]
struct DamageIn {
    damage: [f64; 5],
    cycles: f64,
    iterations: f64,
    cycles_ran: bool,
    limit_speedup: bool,
    gain: bool,
    life_when_hit: f64,
    mana_when_hit: f64,
    es_when_hit: f64,
    ward_when_hit: f64,
    /// `TrackRecoupable` e `TrackLifeLossOverTime`: só valem na chamada de fora (`cycles == 1`).
    track: bool,
    /// O que a chamada de fora acumulou (`output[<Tipo>RecoupableDamageTaken]`, `output.LifeLossLostOverTime`...).
    recoupable: [f64; 5],
    loss_over_time: f64,
    below_half_loss_over_time: f64,
}

/// `numberOfHitsToDie`: reduz as reservas hit a hit, com a aceleração recursiva do PoB.
fn hits_to_die(c: &Ctx, d: &mut DamageIn) -> f64 {
    if d.cycles == 0.0 {
        d.cycles = 1.0;
    }
    if d.damage.iter().sum::<f64>() == 0.0 {
        return f64::INFINITY;
    }
    let mut hits = 0.0;
    // Runic Ward só protege o primeiro hit: fora do lote.
    let mut pool = c.pools(if d.cycles > 1.0 { 0.0 } else { c.ward });
    let mut vaal_left = if d.cycles > 1.0 { 0.0 } else { c.vaal_hits };
    let mut multiplier = 1.0f64;
    let mut total = 0.0;
    while pool.life > 0.0 && d.iterations < c.max_iterations {
        d.iterations += 1.0;
        let mut damage: [Option<f64>; 5] = [None; 5];
        total = 0.0;
        let vaal = if vaal_left > 0.0 { 1.0 - c.vaal_mitigation * (vaal_left / multiplier).min(1.0) } else { 1.0 };
        vaal_left -= multiplier;
        for i in 0..5 {
            let v = d.damage[i];
            damage[i] = if v > 0.0 { Some(v * multiplier * vaal) } else { None };
            total += v;
        }
        if d.gain && (multiplier > 1.0 || d.cycles > 1.0) {
            let g = multiplier * d.cycles;
            pool.life = (pool.life + d.life_when_hit * (g - 1.0)).min(g * c.life_recoverable);
            pool.mana = (pool.mana + d.mana_when_hit * (g - 1.0)).min(g * c.mana_unreserved);
            pool.energy_shield = (pool.energy_shield + d.es_when_hit * (g - 1.0)).min(g * c.es_cap);
            pool.ward = (pool.ward + d.ward_when_hit * (g - 1.0)).min(g * c.ward);
        }
        pool = reduce_pools(c, pool, &damage);
        if pool.life > 0.0 && total >= c.max_damage {
            return f64::INFINITY;
        }
        if d.gain && pool.life > 0.0 {
            pool.life = (pool.life + d.life_when_hit).min(c.life_recoverable);
            pool.mana = (pool.mana + d.mana_when_hit).min(c.mana_unreserved);
            pool.energy_shield = (pool.energy_shield + d.es_when_hit).min(c.es_cap);
            pool.ward = (pool.ward + d.ward_when_hit).min(c.ward);
        }
        multiplier = 1.0;
        let speed_up = if d.limit_speedup { 4.0 } else { c.speed_up };
        if !d.cycles_ran && pool.life > 0.0 && d.iterations < c.max_iterations {
            let mut sub = DamageIn {
                damage: d.damage.map(|v| v * speed_up),
                cycles: d.cycles * speed_up,
                iterations: d.iterations,
                cycles_ran: false,
                limit_speedup: d.limit_speedup,
                gain: d.gain,
                life_when_hit: d.life_when_hit,
                mana_when_hit: d.mana_when_hit,
                es_when_hit: d.es_when_hit,
                ward_when_hit: d.ward_when_hit,
                ..Default::default()
            };
            multiplier = ((hits_to_die(c, &mut sub) - 1.0) * speed_up - 1.0).max(1.0);
            if multiplier == f64::INFINITY {
                return f64::INFINITY;
            }
            d.iterations = sub.iterations;
            d.cycles_ran = true;
        }
        hits += multiplier;
    }
    if d.track && d.cycles == 1.0 {
        for i in 0..5 {
            d.recoupable[i] += pool.recoupable[i];
        }
        d.loss_over_time += pool.loss_over_time;
        d.below_half_loss_over_time += pool.below_half_loss_over_time;
    }
    if pool.life == 0.0 && d.cycles == 1.0 {
        hits -= pool.overkill / total;
    }
    total = d.damage.iter().map(|v| v * hits).sum();
    if pool.life >= 0.0 && total >= c.max_damage {
        return f64::INFINITY;
    }
    if hits.is_nan() {
        return 0.0;
    }
    hits.max(0.0)
}

/// `calcs.takenHitFromDamage`: dano recebido por tipo a partir do dano bruto de um tipo.
fn taken_hit_from_damage(c: &Ctx, raw: f64, from: usize) -> [Option<f64>; 5] {
    let mut out = [None; 5];
    for to in 0..5 {
        let percent = c.shift[from][to];
        if percent > 0.0 || c.flat[to] != 0.0 {
            let converted = raw * percent / 100.0;
            // `damageMitigationMultiplierForType`
            let armour_dr = armour_reduction_f(c.applied_armour[to], converted, c.armour_ratio);
            let total_dr = c.reduction_max[from].min(armour_dr + c.base_reduction[to]);
            let dr_mult = 1.0 - c.reduction_max[from].min(total_dr - c.overwhelm[to]).max(0.0) / 100.0;
            let mitigation = c.resist_mult[to] * dr_mult;
            let reduced = round((converted * mitigation + c.flat[to]).max(0.0) * c.after_reduction[to]) * (1.0 - c.vaal_mitigation);
            if reduced > 0.0 || percent > 0.0 {
                out[to] = Some(reduced);
            }
        }
    }
    out
}

/// Soma a parte de `pool` que uma proteção de fração `rate` (em %) e tamanho `amount` cobre.
fn protect(pool: f64, amount: f64, rate: f64) -> f64 {
    let protected = amount / (rate / 100.0) * (1.0 - rate / 100.0);
    (pool - protected).max(0.0) + pool.min(protected) / (1.0 - rate / 100.0)
}

fn set_finite(env: &mut Env, a: ActorId, s: StatId, v: f64) {
    // Infinito e NaN não têm lugar no JSON: o campo fica sem valor.
    if v.is_finite() {
        env.set(a, s, v);
    }
}

pub struct Ehp;

impl Module for Ehp {
    fn name(&self) -> &'static str {
        "ehp"
    }
    fn reads(&self) -> &'static [&'static str] {
        &["Life", "LifeUnreserved", "ManaUnreserved", "EnergyShield", "EnergyShieldRecoveryCap", "Ward",
          "DeflectChance", "DeflectEffect", "BlockEffect", "EffectiveBlockChance", "EffectiveProjectileBlockChance",
          "EffectiveSpellBlockChance", "EffectiveSpellProjectileBlockChance", "EffectiveAverageBlockChance",
          "EffectiveSpellSuppressionChance", "SpellSuppressionEffect", "AvoidProjectilesChance",
          "AvoidPhysicalDamageChance", "AvoidLightningDamageChance", "AvoidColdDamageChance", "AvoidFireDamageChance", "AvoidChaosDamageChance",
          "anyRecoup", "ConfiguredNotHitChance", "totalEnemyDamageIn",
          "LifeRecoup", "ManaRecoup", "EnergyShieldRecoup", "LifeRecoveryRateMod", "ManaRecoveryRateMod", "EnergyShieldRecoveryRateMod",
          "PhysicalTakenDamage",
          "PhysicalDamageReductionMax", "LightningDamageReductionMax", "ColdDamageReductionMax", "FireDamageReductionMax", "ChaosDamageReductionMax",
          "BasePhysicalDamageReductionWhenHit", "BaseLightningDamageReductionWhenHit", "BaseColdDamageReductionWhenHit", "BaseFireDamageReductionWhenHit", "BaseChaosDamageReductionWhenHit",
          "PhysicalEnemyDamageMult", "LightningEnemyDamageMult", "ColdEnemyDamageMult", "FireEnemyDamageMult", "ChaosEnemyDamageMult",
          "PhysicalEnemyOverwhelm", "LightningEnemyOverwhelm", "ColdEnemyOverwhelm", "FireEnemyOverwhelm", "ChaosEnemyOverwhelm",
          "PhysicalTakenDotMult", "LightningTakenDotMult", "ColdTakenDotMult", "FireTakenDotMult", "ChaosTakenDotMult",
          "PhysicaltakenFlat", "LightningtakenFlat", "ColdtakenFlat", "FiretakenFlat", "ChaostakenFlat",
          "PhysicalDamageReduction", "LightningDamageReduction", "ColdDamageReduction", "FireDamageReduction", "ChaosDamageReduction",
          "PhysicalEffectiveAppliedArmour", "LightningEffectiveAppliedArmour", "ColdEffectiveAppliedArmour", "FireEffectiveAppliedArmour", "ChaosEffectiveAppliedArmour",
          "PhysicalResistTakenHitMulti", "LightningResistTakenHitMulti", "ColdResistTakenHitMulti", "FireResistTakenHitMulti", "ChaosResistTakenHitMulti",
          "PhysicalAfterReductionTakenHitMulti", "LightningAfterReductionTakenHitMulti", "ColdAfterReductionTakenHitMulti", "FireAfterReductionTakenHitMulti", "ChaosAfterReductionTakenHitMulti",
          "PhysicalTakenHit", "LightningTakenHit", "ColdTakenHit", "FireTakenHit", "ChaosTakenHit"]
    }
    fn writes(&self) -> &'static [&'static str] {
        &["LifeRecoverable", "preventedLifeLoss", "preventedLifeLossBelowHalf", "preventedLifeLossTotal", "LifeHitPool", "MinimumBypass",
          "sharedMindOverMatter", "sharedManaEffectiveLife", "sharedMoMHitPool", "sharedGuardAbsorbRate", "sharedGuardAbsorb",
          "sharedAegis", "sharedElementalAegis", "FrostShieldLife", "FrostShieldDamageMitigation", "enemySkillTime",
          "NumberOfDamagingHits", "ConfiguredDamageChance", "NumberOfMitigatedDamagingHits", "TotalNumberOfHits", "TotalEHP", "EHPSurvivalTime",
          "SecondMinimalMaximumHitTaken",
          "PhysicalEnergyShieldBypass", "LightningEnergyShieldBypass", "ColdEnergyShieldBypass", "FireEnergyShieldBypass", "ChaosEnergyShieldBypass",
          "PhysicalMindOverMatter", "LightningMindOverMatter", "ColdMindOverMatter", "FireMindOverMatter", "ChaosMindOverMatter",
          "PhysicalManaEffectiveLife", "LightningManaEffectiveLife", "ColdManaEffectiveLife", "FireManaEffectiveLife", "ChaosManaEffectiveLife",
          "PhysicalMoMHitPool", "LightningMoMHitPool", "ColdMoMHitPool", "FireMoMHitPool", "ChaosMoMHitPool",
          "PhysicalGuardAbsorbRate", "LightningGuardAbsorbRate", "ColdGuardAbsorbRate", "FireGuardAbsorbRate", "ChaosGuardAbsorbRate",
          "PhysicalGuardAbsorb", "LightningGuardAbsorb", "ColdGuardAbsorb", "FireGuardAbsorb", "ChaosGuardAbsorb",
          "PhysicalAegis", "LightningAegis", "ColdAegis", "FireAegis", "ChaosAegis",
          "LightningAegisDisplay", "ColdAegisDisplay", "FireAegisDisplay",
          "PhysicalTotalPool", "LightningTotalPool", "ColdTotalPool", "FireTotalPool", "ChaosTotalPool",
          "PhysicalTotalHitPool", "LightningTotalHitPool", "ColdTotalHitPool", "FireTotalHitPool", "ChaosTotalHitPool",
          "PhysicalMaximumHitTaken", "LightningMaximumHitTaken", "ColdMaximumHitTaken", "FireMaximumHitTaken", "ChaosMaximumHitTaken",
          "PhysicalDotEHP", "LightningDotEHP", "ColdDotEHP", "FireDotEHP", "ChaosDotEHP",
          "PhysicalRecoupableDamageTaken", "LightningRecoupableDamageTaken", "ColdRecoupableDamageTaken", "FireRecoupableDamageTaken", "ChaosRecoupableDamageTaken",
          "TotalLifeRecoupRecovery", "TotalManaRecoupRecovery", "TotalEnergyShieldRecoupRecovery",
          "TotalLifePseudoRecoup", "TotalManaPseudoRecoup", "TotalEnergyShieldPseudoRecoup",
          "LifeRecoupRecoveryMax", "ManaRecoupRecoveryMax", "EnergyShieldRecoupRecoveryMax",
          "LifeRecoupRecoveryAvg", "ManaRecoupRecoveryAvg", "EnergyShieldRecoupRecoveryAvg",
          "LifeLossLostOverTime", "LifeBelowHalfLossLostOverTime", "LifeLossLostMax", "LifeLossLostAvg",
          "netLifeRecoupAndLossLostOverTimeMax", "netLifeRecoupAndLossLostOverTimeAvg"]
    }
    fn run(&self, env: &mut Env, a: ActorId) {
        let ids = ids();
        let t = taken_ids();
        let enemy = env.enemy;
        let cat = category(env);
        let g = |env: &Env, s: StatId| env.get(a, s).unwrap_or(0.0);

        // Sem estes o PoB calcularia com valores que o motor ainda não tem: nada é escrito.
        let (Some(life_max), Some(life_unreserved)) = (env.get(a, stat!("Life")), env.get(a, stat!("LifeUnreserved"))) else {
            env.note_unmodelled("ehp", "EHP e dano máximo: Life não reservado sem valor (reserva de skills ainda não modelada)");
            return;
        };
        if env.get(a, t.o_taken_hit[0]).is_none() {
            return;
        }
        if flag(env, a, stat!("DamageInsteadReservesLife")) {
            env.note_unmodelled("ehp", "EHP: DamageInsteadReservesLife (Dissolution of the Flesh) precisa da reserva cancelável");
            return;
        }
        if base(env, a, &[stat!("TakenFromParentESBeforeYou"), stat!("TakenFromPartyMemberESBeforeYou")]) != 0.0 {
            env.note_unmodelled("ehp", "EHP: dano levado pelo Energy Shield de um aliado (Soul Link)");
            return;
        }
        let mana_unreserved = g(env, stat!("ManaUnreserved")).max(0.0);
        let es_cap = g(env, stat!("EnergyShieldRecoveryCap"));
        let es = g(env, stat!("EnergyShield"));
        let ward_out = g(env, stat!("Ward"));
        let ward_applies = base(env, a, &[stat!("WardBypass")]) == 0.0;

        // Life recuperável
        let low_life = cfg_bool(env, "conditionLowLife");
        let mut recoverable = life_unreserved;
        if low_life {
            let p = base(env, a, &[stat!("LowLifePercentage")]);
            let percentage = 100.0 * if p > 0.0 { p } else { misc(env, "LowPoolThreshold", 0.35) };
            recoverable = (life_max * percentage / 100.0).min(life_unreserved);
        }
        let recoverable = recoverable.max(1.0);

        // Perda de Life prevenida (e Petrified Blood)
        let prevented = base(env, a, &[stat!("LifeLossPrevented")]).min(100.0);
        let below_half = base(env, a, &[stat!("LifeLossBelowHalfPrevented")]);
        let prevented_below_half = (1.0 - prevented / 100.0) * below_half;
        let prevented_total = if low_life { prevented + prevented_below_half } else { prevented + prevented_below_half * (life_max * 0.5 / recoverable).min(1.0) };
        let hit_pool = life_hit_pool(recoverable, life_max, prevented, below_half);

        // Bypass de Energy Shield
        let mut bypass = [0.0f64; 5];
        let mut min_bypass = 100.0f64;
        let all_bypass = flag(env, a, stat!("UnblockedDamageDoesBypassES"));
        for i in 0..5 {
            let v = if all_bypass { 100.0 } else { over(env, a, &[ids.bypass[i]]).unwrap_or_else(|| base(env, a, &[ids.bypass[i]])) };
            bypass[i] = v.min(100.0).max(0.0);
            min_bypass = min_bypass.min(bypass[i]);
        }

        // Mind over Matter
        let es_protects_mana = flag(env, a, stat!("EnergyShieldProtectsMana"));
        let mom_shared = base(env, a, &[stat!("DamageTakenFromManaBeforeLife")]).min(100.0);
        let (shared_life, shared_hit_pool);
        if mom_shared > 0.0 {
            let mut source = mana_unreserved;
            let mut source_hit = source;
            let b = min_bypass / 100.0;
            if es_protects_mana && b < 1.0 {
                if b > 0.0 {
                    let protected = (source / b - source).min(es_cap);
                    let s0 = source;
                    source = (s0 - protected).max(-recoverable) + (s0 + recoverable).min(protected) / b;
                    source_hit = (s0 - protected).max(-hit_pool) + (s0 + hit_pool).min(protected) / b;
                } else {
                    source += es_cap;
                    source_hit = source;
                }
            }
            if mom_shared >= 100.0 {
                shared_life = recoverable + source;
                shared_hit_pool = hit_pool + source_hit;
            } else {
                shared_life = protect(recoverable, source, mom_shared);
                shared_hit_pool = protect(hit_pool, source_hit, mom_shared);
            }
        } else {
            shared_life = recoverable;
            shared_hit_pool = hit_pool;
        }
        let mut mom = [0.0f64; 5];
        let mut mana_life = [shared_life; 5];
        let mut mom_hit_pool = [shared_hit_pool; 5];
        for i in 0..5 {
            mom[i] = base(env, a, &[ids.mom_mod[i]]).min(100.0 - mom_shared);
            if mom[i] > 0.0 || (bypass[i] > min_bypass && mom_shared > 0.0) {
                let effect = mom[i] + mom_shared;
                let mut source = mana_unreserved;
                let mut source_hit = source;
                if es_protects_mana && bypass[i] < 100.0 {
                    if bypass[i] > 0.0 {
                        let b = bypass[i] / 100.0;
                        let protected = es_cap / (1.0 - b) * b;
                        let s0 = source;
                        source = (s0 - protected).max(-recoverable) + (s0 + recoverable).min(protected) / b;
                        source_hit = (s0 - protected).max(-hit_pool) + (s0 + hit_pool).min(protected) / b;
                    } else {
                        source += es_cap;
                        source_hit = source;
                    }
                }
                if effect >= 100.0 {
                    mana_life[i] = recoverable + source;
                    mom_hit_pool[i] = hit_pool + source_hit;
                } else {
                    mana_life[i] = protect(recoverable, source, effect);
                    mom_hit_pool[i] = protect(hit_pool, source_hit, effect);
                }
            }
        }

        // Guard e Aegis
        let guard_shared_rate = base(env, a, &[stat!("GuardAbsorbRate")]).min(100.0);
        let mut guard_shared = 0.0;
        if guard_shared_rate > 0.0 {
            let limit = max_mod(env, a, stat!("GuardAbsorbLimit")).unwrap_or(0.0);
            let cap = 2.0 * if flag(env, a, stat!("GuardMaximumBasedOnEnergyShield")) { es } else { life_max };
            guard_shared = limit.min(cap);
        }
        let mut guard_rate = [0.0f64; 5];
        let mut guard = [0.0f64; 5];
        let aegis_shared = max_mod(env, a, stat!("AegisValue")).unwrap_or(0.0);
        let aegis_elemental = max_mod(env, a, stat!("ElementalAegisValue")).unwrap_or(0.0);
        let mut aegis = [0.0f64; 5];
        for i in 0..5 {
            guard_rate[i] = base(env, a, &[ids.guard_rate[i]]).min(100.0);
            if guard_rate[i] > 0.0 {
                guard[i] = val(env, a, ids.guard_limit[i]);
            }
            aegis[i] = max_mod(env, a, ids.aegis_value[i]).unwrap_or(0.0).max(0.0);
        }

        // Aliados que levam o dano antes
        let frost = (base(env, a, &[stat!("FrostGlobeHealth")]), base(env, a, &[stat!("FrostGlobeDamageMitigation")]));
        let mut allies: [Option<(f64, f64)>; ALLIES] = [None; ALLIES];
        allies[0] = Some((frost.0, frost.1 / 100.0));
        let spectre = base(env, a, &[stat!("TakenFromSpectresBeforeYou")]);
        if spectre != 0.0 {
            let life = over(env, a, &[stat!("TotalSpectreLife")]).unwrap_or_else(|| base(env, a, &[stat!("TotalSpectreLife")]));
            allies[1] = Some((life, spectre / 100.0));
        }
        let totem = base(env, a, &[stat!("TakenFromTotemsBeforeYou")]);
        if totem != 0.0 {
            allies[2] = Some((base(env, a, &[stat!("TotalTotemLife")]), totem / 100.0));
        }
        let rejuvenation = base(env, a, &[stat!("takenFromVaalRejuvenationTotemsBeforeYou")]) + totem;
        if rejuvenation != totem {
            allies[3] = Some((base(env, a, &[stat!("TotalVaalRejuvenationTotemLife")]), rejuvenation / 100.0));
        }
        let sentinel = base(env, a, &[stat!("takenFromRadianceSentinelBeforeYou")]);
        if sentinel != 0.0 {
            allies[4] = Some((base(env, a, &[stat!("TotalRadianceSentinelLife")]), sentinel / 100.0));
        }
        let companion = base(env, a, &[stat!("TakenFromCompanionBeforeYou")])
            + base(env, a, &[stat!("TakenFromCompanionBeforeYouFromDeflected")]) * g(env, stat!("DeflectChance")) / 100.0;
        if companion != 0.0 {
            // O peso por companion (`actor.companionLifeList`) depende dos minions, que o motor ainda não tem.
            let life = over(env, a, &[stat!("TotalCompanionLife")]).unwrap_or_else(|| base(env, a, &[stat!("TotalCompanionLife")]));
            allies[5] = Some((life, companion / 100.0));
        }
        let vaal_hits = base(env, a, &[stat!("VaalArcticArmourMaxHits")]);
        let vaal_mitigation = (-env.sum(a, stat!("VaalArcticArmourMitigation"), ModKind::More) / 100.0).min(1.0);

        // Reserva total por tipo
        let eternal_life = flag(env, a, stat!("EternalLife"));
        let chaos_double_es = !flag(env, a, stat!("ChaosNotDoubleESDamage"));
        let ward = if ward_applies { ward_out } else { 0.0 };
        let mut total_pool = [0.0f64; 5];
        let mut total_hit_pool = [0.0f64; 5];
        for i in 0..5 {
            let mut pool = mana_life[i];
            let mut hp = mom_hit_pool[i];
            let b = bypass[i] / 100.0;
            let chaos = if i == 4 && chaos_double_es { 2.0 } else { 1.0 };
            if eternal_life {
                pool += es_cap / (1.0 - b) / chaos;
                hp += es_cap / (1.0 - b) / chaos;
            } else if b < 1.0 {
                if b > 0.0 {
                    let protected = es_cap / (1.0 - b) * b / chaos;
                    pool = (pool - protected).max(0.0) + pool.min(protected) / b;
                    hp = (hp - protected).max(0.0) + hp.min(protected) / b;
                } else {
                    pool += es_cap / chaos;
                    hp += es_cap / chaos;
                }
            }
            total_pool[i] = pool + ward;
            total_hit_pool[i] = hp;
        }

        let shift = shift_table(env, a);
        let mut c = Ctx {
            life_max,
            life_recoverable: recoverable,
            mana_unreserved: g(env, stat!("ManaUnreserved")),
            es_cap,
            ward: ward_out,
            ward_applies,
            prevented,
            below_half,
            prevented_below_half,
            prevented_total,
            bypass,
            mom_shared,
            mom,
            eternal_life,
            chaos_double_es,
            aegis_shared,
            aegis_elemental,
            aegis,
            guard_shared,
            guard_shared_rate,
            guard,
            guard_rate,
            allies,
            vaal_hits,
            vaal_mitigation,
            max_damage: misc(env, "ehpCalcMaxDamage", 100_000_000.0),
            max_iterations: misc(env, "ehpCalcMaxIterationsToCalc", 50.0),
            speed_up: misc(env, "ehpCalcSpeedUp", 8.0),
            shift,
            flat: [0.0; 5],
            applied_armour: [0.0; 5],
            after_reduction: [0.0; 5],
            resist_mult: [0.0; 5],
            base_reduction: [0.0; 5],
            overwhelm: [0.0; 5],
            reduction_max: [0.0; 5],
            armour_ratio: misc(env, "ArmourRatio", 10.0),
        };
        let mut taken_hit = [0.0f64; 5];
        let mut damage_reduction = [0.0f64; 5];
        for i in 0..5 {
            c.flat[i] = g(env, t.o_flat[i]);
            c.applied_armour[i] = g(env, t.o_applied_armour[i]);
            c.after_reduction[i] = g(env, t.o_after_reduction[i]);
            c.resist_mult[i] = g(env, t.o_resist_mult[i]);
            c.base_reduction[i] = if flag(env, a, t.ignore_base_reduction[i]) { 0.0 } else { g(env, t.base_reduction_when_hit[i]) };
            c.overwhelm[i] = if flag(env, a, t.ignore_reduction[i]) { 0.0 } else { g(env, t.o_overwhelm[i]) };
            c.reduction_max[i] = g(env, t.reduction_max[i]);
            taken_hit[i] = g(env, t.o_taken_hit[i]);
            damage_reduction[i] = g(env, t.o_reduction[i]);
        }

        // Tempo de ação do inimigo (`calcs.actionSpeedMod` de CalcPerform.lua)
        let action_speed = {
            let (speed, chains) = (inc(env, enemy, &[stat!("ActionSpeed")]), inc(env, enemy, &[stat!("TemporalChainsActionSpeed")]));
            let mut m = 1.0 + ((-misc(env, "TemporalChainsEffectCap", 75.0)).max(chains) + speed) / 100.0;
            m = m.max(max_mod(env, enemy, stat!("MinimumActionSpeed")).unwrap_or(0.0) / 100.0);
            if let Some(r) = max_mod(env, enemy, stat!("MaximumActionSpeedReduction")) {
                m = m.min((100.0 - r) / 100.0);
            }
            m
        };
        let unaffected_by_slows = flag(env, enemy, stat!("UnaffectedBySlows"));
        let skill_time = cfg_num(env, "enemySpeed").unwrap_or(700.0) / (1.0 + inc(env, enemy, &[stat!("Speed")]) / 100.0) / 1000.0 / action_speed;

        env.set(a, stat!("LifeRecoverable"), recoverable);
        env.set(a, stat!("preventedLifeLoss"), prevented);
        env.set(a, stat!("preventedLifeLossBelowHalf"), prevented_below_half);
        env.set(a, stat!("preventedLifeLossTotal"), prevented_total);
        set_finite(env, a, stat!("LifeHitPool"), hit_pool);
        env.set(a, stat!("MinimumBypass"), min_bypass);
        env.set(a, stat!("sharedMindOverMatter"), mom_shared);
        set_finite(env, a, stat!("sharedManaEffectiveLife"), shared_life);
        set_finite(env, a, stat!("sharedMoMHitPool"), shared_hit_pool);
        env.set(a, stat!("sharedGuardAbsorbRate"), guard_shared_rate);
        if guard_shared_rate > 0.0 {
            env.set(a, stat!("sharedGuardAbsorb"), guard_shared);
        }
        env.set(a, stat!("sharedAegis"), aegis_shared);
        env.set(a, stat!("sharedElementalAegis"), aegis_elemental);
        env.set(a, stat!("FrostShieldLife"), frost.0);
        env.set(a, stat!("FrostShieldDamageMitigation"), frost.1);
        if unaffected_by_slows {
            env.note_unmodelled("ehp", "enemySkillTime: inimigo com UnaffectedBySlows (SumPositiveValues)");
        } else {
            set_finite(env, a, stat!("enemySkillTime"), skill_time);
        }
        for i in 0..5 {
            env.set(a, ids.bypass[i], bypass[i]);
            env.set(a, ids.o_mom[i], mom[i]);
            set_finite(env, a, ids.o_mana_life[i], mana_life[i]);
            set_finite(env, a, ids.o_mom_hit_pool[i], mom_hit_pool[i]);
            env.set(a, ids.guard_rate[i], guard_rate[i]);
            if guard_rate[i] > 0.0 {
                env.set(a, ids.o_guard[i], guard[i]);
            }
            env.set(a, ids.o_aegis[i], aegis[i]);
            if is_elemental(i) {
                env.set(a, ids.o_aegis_display[i], aegis[i] + aegis_elemental);
            }
            set_finite(env, a, ids.o_total_pool[i], total_pool[i]);
        }

        // Número de hits até morrer e EHP
        if cat != Category::DamageOverTime {
            let mut plain = DamageIn { damage: taken_hit, limit_speedup: prevented_total > 0.0, ..Default::default() };
            let damaging_hits = hits_to_die(&c, &mut plain);

            let block_chance = match cat {
                Category::Melee | Category::Untyped => g(env, stat!("EffectiveBlockChance")),
                Category::Projectile => g(env, stat!("EffectiveProjectileBlockChance")),
                Category::Spell => g(env, stat!("EffectiveSpellBlockChance")),
                Category::SpellProjectile => g(env, stat!("EffectiveSpellProjectileBlockChance")),
                _ => g(env, stat!("EffectiveAverageBlockChance")),
            } / 100.0;
            let block_effect = 1.0 - block_chance * g(env, stat!("BlockEffect")) / 100.0;
            let spell = matches!(cat, Category::Spell | Category::SpellProjectile);
            let average = cat == Category::Average;
            let gain_on = !cfg_bool(env, "DisableEHPGainOnBlock");
            let mut d = DamageIn::default();
            let (life_on_block, life_on_suppress) = if flag(env, a, stat!("CannotRecoverLifeOutsideLeech")) {
                (0.0, 0.0)
            } else {
                (base(env, a, &[stat!("LifeOnBlock")]), base(env, a, &[stat!("LifeOnSuppress")]))
            };
            let es_on_suppress = base(env, a, &[stat!("EnergyShieldOnSuppress")]);
            if gain_on {
                d.life_when_hit = life_on_block * block_chance;
                d.mana_when_hit = base(env, a, &[stat!("ManaOnBlock")]) * block_chance;
                d.es_when_hit = base(env, a, &[stat!("EnergyShieldOnBlock")]) * block_chance;
                d.ward_when_hit = base(env, a, &[stat!("WardOnBlock")]) * block_chance;
                let on_spell_block = base(env, a, &[stat!("EnergyShieldOnSpellBlock")]);
                if spell {
                    d.es_when_hit += on_spell_block * block_chance;
                } else if average {
                    d.es_when_hit += on_spell_block / 2.0 * block_chance;
                }
            }
            let mut suppress_chance = if spell || average { g(env, stat!("EffectiveSpellSuppressionChance")) / 100.0 } else { 0.0 };
            let mut suppression_effect = 1.0;
            if suppress_chance < 1.0 {
                if average {
                    suppress_chance /= 2.0;
                }
                d.es_when_hit += es_on_suppress * suppress_chance;
                d.life_when_hit += life_on_suppress * suppress_chance;
                suppression_effect = 1.0 - suppress_chance * g(env, stat!("SpellSuppressionEffect")) / 100.0;
            } else {
                let k = if average { 0.5 } else { 1.0 };
                d.es_when_hit += es_on_suppress * k;
                d.life_when_hit += life_on_suppress * k;
            }
            let deflect_chance = g(env, stat!("DeflectChance"));
            let deflect_mult = if deflect_chance < 100.0 { 1.0 - deflect_chance * g(env, stat!("DeflectEffect")) / 10000.0 } else { 1.0 };
            let avoid_projectiles = g(env, stat!("AvoidProjectilesChance"));
            let extra_avoid = match cat {
                Category::Projectile | Category::SpellProjectile => avoid_projectiles,
                Category::Average => avoid_projectiles / 2.0,
                _ => 0.0,
            };
            if gain_on {
                d.gain = d.life_when_hit != 0.0 || d.mana_when_hit != 0.0 || d.es_when_hit != 0.0 || d.ward_when_hit != 0.0;
            } else {
                d.life_when_hit = 0.0;
                d.mana_when_hit = 0.0;
                d.es_when_hit = 0.0;
                d.ward_when_hit = 0.0;
            }
            let specific = t.avoid.iter().any(|&s| g(env, s) > 0.0);
            let worst_of = cfg_num(env, "EHPUnluckyWorstOf").unwrap_or(1.0);
            let cap = misc(env, "AvoidChanceCap", 75.0);
            let mut average_avoid = 0.0;
            for i in 0..5 {
                let mut avoid = 0.0;
                if specific {
                    avoid = (g(env, t.avoid[i]) + extra_avoid).min(cap);
                    if worst_of > 1.0 {
                        avoid = avoid / 100.0 * avoid;
                        if worst_of == 4.0 {
                            avoid = avoid / 100.0 * avoid;
                        }
                    }
                    average_avoid += avoid;
                }
                d.damage[i] = taken_hit[i] * (block_effect * suppression_effect * deflect_mult * (1.0 - avoid / 100.0));
            }
            let any_recoup = g(env, stat!("anyRecoup")) > 0.0;
            let track = any_recoup || prevented_total > 0.0;
            d.track = track;
            d.limit_speedup = track || d.gain;
            average_avoid /= 5.0;
            let damage_chance = 100.0 * (block_effect * suppression_effect * deflect_mult * (1.0 - average_avoid / 100.0));
            let mitigated_hits = if damage_chance != 100.0 || track || d.gain { hits_to_die(&c, &mut d) } else { damaging_hits };
            let total_hits = mitigated_hits / (1.0 - g(env, stat!("ConfiguredNotHitChance")) / 100.0);
            set_finite(env, a, stat!("NumberOfDamagingHits"), damaging_hits);
            env.set(a, stat!("ConfiguredDamageChance"), damage_chance);
            set_finite(env, a, stat!("NumberOfMitigatedDamagingHits"), mitigated_hits);
            set_finite(env, a, stat!("TotalNumberOfHits"), total_hits);
            set_finite(env, a, stat!("TotalEHP"), total_hits * g(env, stat!("totalEnemyDamageIn")));
            if !unaffected_by_slows {
                set_finite(env, a, stat!("EHPSurvivalTime"), total_hits * skill_time);
            }
            let survival = total_hits * skill_time;

            // Recoup ao longo do tempo
            if any_recoup {
                let r = crate::recovery::recoup_ids();
                let total_damage: f64 = d.recoupable.iter().sum();
                let mitigated_physical = mitigated_hits * (g(env, t.o_taken_damage[0]) - taken_hit[0]);
                for i in 0..5 {
                    env.set(a, ids.o_recoupable[i], d.recoupable[i]);
                }
                let mut extra: [Option<(f64, f64)>; 3] = [None; 3];
                for i in 0..3 {
                    let time = if flag(env, a, r.four_second[i]) || flag(env, a, stat!("4SecondRecoup")) { 4.0 } else { 8.0 };
                    let mut recovery = g(env, r.recoup[i]) / 100.0 * total_damage;
                    // (o PoB lê também `Elemental<recurso>Recoup` da saída, que ninguém escreve)
                    for k in 0..5 {
                        let typed = g(env, r.typed[i][k]);
                        if typed > 0.0 && d.recoupable[k] > 0.0 {
                            recovery += typed / 100.0 * d.recoupable[k];
                        }
                    }
                    let mut pseudo = g(env, r.pseudo[i]) / 100.0 * mitigated_physical;
                    let pseudo_time = env.get(a, r.pseudo_duration[i]).unwrap_or(4.0);
                    // Pious Path
                    if pseudo != 0.0 {
                        for j in i + 1..3 {
                            if flag(env, a, r.recovers[i][j]) && !flag(env, a, r.unaffected[j]) && !flag(env, a, r.no_regen[j]) && !flag(env, a, r.cannot_gain[j]) {
                                extra[j] = Some((pseudo * g(env, r.rate_mod[j]) / g(env, r.rate_mod[i]), pseudo_time));
                            }
                        }
                    }
                    if flag(env, a, r.unaffected[i]) {
                        pseudo = 0.0;
                    }
                    let (extra_max, extra_avg) = match extra[i] {
                        Some((amount, time)) => (amount / time, amount / (survival + time)),
                        None => (0.0, 0.0),
                    };
                    set_finite(env, a, r.total_recovery[i], recovery);
                    set_finite(env, a, r.total_pseudo[i], pseudo);
                    set_finite(env, a, r.recovery_max[i], recovery / time + pseudo / pseudo_time + extra_max);
                    if !unaffected_by_slows {
                        set_finite(env, a, r.recovery_avg[i], recovery / (survival + time) + pseudo / (survival + pseudo_time) + extra_avg);
                    }
                }
            }

            // "Degen" do Petrified Blood: a perda de Life prevenida volta em 4 segundos.
            if prevented_total > 0.0 {
                env.set(a, stat!("LifeLossLostOverTime"), d.loss_over_time);
                env.set(a, stat!("LifeBelowHalfLossLostOverTime"), d.below_half_loss_over_time);
                let below_half_lost = base(env, a, &[stat!("LifeLossBelowHalfLost")]) / 100.0;
                let lost = base(env, a, &[stat!("LifeLossLost")]) / 100.0;
                let amount = d.loss_over_time * lost + d.below_half_loss_over_time * below_half_lost;
                set_finite(env, a, stat!("LifeLossLostMax"), amount / 4.0);
                if !unaffected_by_slows {
                    set_finite(env, a, stat!("LifeLossLostAvg"), amount / (survival + 4.0));
                }
            }

            // Recuperação líquida dos hits do inimigo
            let o = |env: &Env, s: StatId| env.get(a, s).unwrap_or(0.0);
            if o(env, stat!("LifeRecoupRecoveryAvg")) > 0.0 || prevented_total > 0.0 {
                env.set(a, stat!("netLifeRecoupAndLossLostOverTimeMax"), o(env, stat!("LifeRecoupRecoveryMax")) - o(env, stat!("LifeLossLostMax")));
                if !unaffected_by_slows {
                    env.set(a, stat!("netLifeRecoupAndLossLostOverTimeAvg"), o(env, stat!("LifeRecoupRecoveryAvg")) - o(env, stat!("LifeLossLostAvg")));
                }
            }
        }

        // Dano máximo por tipo: primeiro as reservas contra um hit só
        for i in 0..5 {
            let mut hp = total_hit_pool[i];
            if ward_applies {
                hp += ward_out;
            }
            hp += aegis[i].max(aegis_shared).max(if is_elemental(i) { aegis[i] + aegis_elemental } else { 0.0 });
            // (sic) pela precedência do `or` em Lua, só o Guard compartilhado entra aqui.
            if guard_shared_rate > 0.0 {
                if guard_shared_rate >= 100.0 {
                    hp += guard_shared;
                } else {
                    hp = protect(hp, guard_shared, guard_shared_rate);
                }
            }
            for (k, ally) in c.allies.iter().enumerate() {
                if let Some((life, fraction)) = ally {
                    if *life > 0.0 {
                        if k == 5 && *fraction >= 1.0 {
                            hp += life;
                        } else {
                            hp = protect(hp, *life, fraction * 100.0);
                        }
                    }
                }
            }
            total_hit_pool[i] = hp;
            set_finite(env, a, ids.o_total_hit_pool[i], hp);
        }
        let passes = misc(env, "maxHitSmoothingPasses", 8.0) as usize;
        let mut minimum = f64::INFINITY;
        let mut second = f64::INFINITY;
        for from in 0..5 {
            let mut part_min = f64::INFINITY;
            let mut smoothing = false;
            for to in 0..5 {
                let percent = c.shift[from][to];
                let flat = c.flat[to];
                if !(percent > 0.0 || flat != 0.0) {
                    continue;
                }
                let armour = c.applied_armour[to];
                let conv = percent / 100.0;
                let pool = total_hit_pool[to];
                let taken_mult = c.after_reduction[to] * (1.0 - c.vaal_mitigation);
                let hit = if conv <= 0.0 {
                    if flat.max(0.0) * taken_mult >= pool { 0.0 } else { f64::INFINITY }
                } else if armour == 0.0 && percent == 100.0 {
                    let dr_mult = c.resist_mult[to] * (1.0 - damage_reduction[to] / 100.0);
                    (pool / conv / dr_mult - flat).max(0.0) / taken_mult
                } else {
                    let res = c.resist_mult[to];
                    let k = 1.0 - c.base_reduction[to] / 100.0 + c.overwhelm[to] / 100.0;
                    let h = (pool / taken_mult - flat) / (conv * res);
                    let qa = c.armour_ratio * conv * k;
                    let qb = armour * k - armour - h * c.armour_ratio * conv;
                    let qc = -h * armour;
                    let raw = if qa != 0.0 { ((qb * qb - 4.0 * qa * qc).max(0.0).sqrt() - qb) / (2.0 * qa) } else { f64::INFINITY };
                    let no_dr = pool / conv / res / taken_mult * (1.0 - flat * taken_mult / pool);
                    let max_dr = no_dr / (1.0 - (c.reduction_max[from] - c.overwhelm[to]) / 100.0);
                    smoothing = smoothing || percent != 100.0;
                    raw.min(max_dr).max(no_dr).floor()
                };
                part_min = part_min.min(hit);
            }
            let enemy_mult = g(env, t.o_damage_mult[from]);
            let max_hit = if part_min == f64::INFINITY {
                f64::INFINITY
            } else if smoothing {
                let mut incoming = part_min;
                let mut previous: Option<f64> = None;
                for n in 1..=passes {
                    let damages = taken_hit_from_damage(&c, incoming, from);
                    let pools = reduce_pools(&c, c.pools(c.ward), &damages);
                    let overkill = pools.overkill - pools.hit_pool_remaining;
                    let mut ratio = 0.0f64;
                    for to in 0..5 {
                        if damages[to].is_some() && total_hit_pool[to] > 0.0 {
                            ratio = ratio.max((overkill + total_hit_pool[to]) / total_hit_pool[to]);
                        }
                    }
                    if ratio <= 0.0 {
                        ratio = 1.0;
                    }
                    let mut step = 1.0;
                    if let Some(p) = previous {
                        if n > 1 && p != 0.0 && !p.is_nan() {
                            step = ((overkill - p) / p).abs().min(2.0);
                        }
                    }
                    let adjust = if step > 1.0 { -overkill / step } else if n > 1 { -overkill * step } else { 0.0 };
                    previous = Some(overkill);
                    incoming = (incoming + adjust) / ratio.sqrt();
                    if overkill < 1.0 && overkill > -1.0 {
                        break;
                    }
                }
                round(incoming / enemy_mult)
            } else {
                round(part_min / enemy_mult)
            };
            set_finite(env, a, ids.o_max_hit[from], max_hit);
            if max_hit < minimum {
                second = minimum;
                minimum = max_hit;
            } else if max_hit < second {
                second = max_hit;
            }
        }
        set_finite(env, a, stat!("SecondMinimalMaximumHitTaken"), second);

        // EHP contra dano contínuo
        for i in 0..5 {
            set_finite(env, a, ids.o_dot_ehp[i], total_pool[i] / g(env, t.o_dot_mult[i]));
        }
    }
}
