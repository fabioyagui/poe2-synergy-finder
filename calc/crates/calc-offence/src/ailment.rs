//! Ailments, dano ao longo do tempo e DPS combinado de uma skill. Porta, de `calcs.offence` (PoB
//! `Modules/CalcOffence.lua`), os trechos "Skill duration" (só a duração primária), "Calculate ailments and debuffs"
//! (`canDoAilment`, `calcAverageUnmitigatedSourceDamage`, `calcMinMaxUnmitigatedAilmentSourceDamage`,
//! `calcMinMaxPoiseSourceDamage`, `calcAilmentDamage`, `calcDamagingAilmentOutputs`, chance de Bleed/Poison, Chill,
//! acúmulos de Freeze/Electrocute/Heavy Stun/Pin, chance de Ignite/Shock, duração e efeito de Chill e Shock,
//! knockback e duração de stun), "Combine secondary effect stats" (`combineStat`), "Calculate skill DOT components"
//! e "Calculate combined DPS estimate, including DoTs". Path of Building Community, licença MIT.
//!
//! Fora (vai para `unmodelled` quando aparece): Impale e os ailments antigos do PoE 1, Decay, nuvem de gás e
//! veneno necrótico, culling, totens, `preDotFunc`, e os campos por mão (`MainHand`/`OffHand`) em ataques.
use crate::calc::{enemy_resist, Pass, SkillOutput};
use crate::db::{cfg_str, misc, round, Cfg, Ctx};
use crate::ids::{ail, ids, is_elemental, BLEED, CHILL, ELECTROCUTE, FREEZE, HEAVY_STUN, IGNITE, PIN, POISON, SHOCK};
use crate::setup::enemy_level;
use crate::skill::ActiveSkill;
use calc_core::{stat, ModKind, StatId};
use calc_core::fast::FastSet as HashSet;

/// `ScalesFrom` de `data.defaultAilmentDamageTypes` e `data.buildupTypes` (PoB `Modules/Data.lua`), na ordem de
/// `DMG` (Physical, Lightning, Cold, Fire, Chaos) e de `AILMENTS`.
const SCALES_FROM: [[bool; 5]; 9] = [
    [true, false, false, false, false],  // Bleed
    [true, false, false, false, true],   // Poison
    [false, false, false, true, false],  // Ignite
    [false, false, true, false, false],  // Chill
    [false, false, true, false, false],  // Freeze
    [false, true, false, false, false],  // Shock
    [false, false, false, false, false], // Electrocute
    [true, true, true, true, true],      // HeavyStun
    [false, false, false, false, false], // Pin
];
/// `data.nonDamagingAilment[...].associatedType`.
const ASSOCIATED: [Option<usize>; 9] = [None, None, None, Some(2), Some(2), Some(1), None, None, None];
/// `DamageType` dos ailments de dano (Bleed, Poison, Ignite).
const DAMAGE_TYPE: [usize; 3] = [0, 4, 3];
/// Bits de `ModFlag.WeaponMask` (PoB `Data/Global.lua`).
const WEAPON_MASK: [&str; 18] = [
    "Axe", "Bow", "Claw", "Dagger", "Mace", "Staff", "Sword", "Wand", "Unarmed", "Fishing", "Crossbow", "Flail", "Spear",
    "Talisman", "WeaponMelee", "WeaponRanged", "Weapon1H", "Weapon2H",
];

/// Um passe (mão) já calculado, com o `cfg` dele.
pub(crate) struct PassIn<'a> {
    pub p: &'a Pass,
    pub flags: &'a HashSet<String>,
    pub conds_hit: &'a calc_core::fast::FastSet<StatId>,
    pub conds_crit: &'a calc_core::fast::FastSet<StatId>,
}

/// Saída de um passe que `combineStat` junta em ataques. O resto do passe fica em `local`.
#[derive(Default)]
struct PassOut {
    chance: [Option<f64>; 6],
    dps: [Option<f64>; 3],
    damage: [Option<f64>; 3],
    total_dps: [Option<f64>; 3],
    stacks_max: [Option<f64>; 3],
    poison_unmitigated: Option<f64>,
    duration: [Option<f64>; 6],
    effect_mod: [Option<f64>; 6],
    freeze_duration_mod: f64,
    /// Campos que o PoB só tem no passe (em ataque ficam em `MainHand`/`OffHand`).
    local: Vec<(StatId, f64)>,
}

fn empty() -> &'static HashSet<String> {
    static EMPTY: std::sync::OnceLock<HashSet<String>> = std::sync::OnceLock::new();
    EMPTY.get_or_init(HashSet::default)
}

fn enemy_modf(ctx: &Ctx, cfg: &Cfg, stats: &[StatId]) -> f64 {
    (1.0 + ctx.enemy_sum(cfg, ModKind::Inc, stats) / 100.0) * ctx.enemy_more(cfg, stats)
}

/// O que vale para o cálculo inteiro (não muda de um passe para o outro).
struct Common<'a> {
    ctx: &'a Ctx<'a>,
    skill: &'a ActiveSkill,
    hit: bool,
    can_deal: [bool; 5],
    can_dot: bool,
    enemy_threshold: f64,
    debuff_mult: f64,
    /// `globalOutput.HitSpeed or globalOutput.Speed`.
    rate: f64,
    /// `activeSkill.fakeHitAilment` de um hit simulado: só este ailment pode ser aplicado (`allowsAilment`).
    only_ailment: Option<usize>,
    cooldown: Option<f64>,
    is_attack: bool,
}

impl Common<'_> {
    /// `canDoAilment`.
    fn can_do(&self, cfg: &Cfg, a: usize, t: usize, defaults: &[bool; 5]) -> bool {
        if !self.can_deal[t] || self.only_ailment.is_some_and(|only| only != a) {
            return false;
        }
        let ids = &ail().a[a];
        if defaults[t] || ASSOCIATED[a] == Some(t) {
            return !(self.ctx.flag(cfg, ids.type_cannot[t]) || self.ctx.flag(cfg, ids.cannot));
        }
        self.ctx.flag(cfg, ids.type_can[t]) || self.ctx.flag(cfg, ids.can)
    }

    /// `calcAverageUnmitigatedSourceDamage`: usa `<T>HitAverage`/`<T>CritAverage` (já com a mitigação do inimigo).
    fn average_source(&self, cfg: &Cfg, p: &Pass, a: usize) -> (f64, f64) {
        let can_crit = !self.ctx.flag(cfg, stat!("AilmentsAreNeverFromCrit"));
        let (mut hit, mut crit) = (0.0, 0.0);
        for t in 0..5 {
            if self.can_do(cfg, a, t, &SCALES_FROM[a]) {
                hit += p.hit_avg[t];
                if can_crit {
                    crit += p.crit_avg[t];
                }
            }
        }
        (hit, crit)
    }

    /// `calcMinMaxUnmitigatedAilmentSourceDamage`: (hitMin, hitMax, critMin, critMax).
    fn min_max_source(&self, cfg: &Cfg, p: &Pass, a: usize, after_mitigation: bool, local: &mut Vec<(StatId, f64)>) -> [f64; 4] {
        let ids = &ail().a[a];
        let can_crit = !self.ctx.flag(cfg, stat!("AilmentsAreNeverFromCrit"));
        let mut r = [0.0; 4];
        for t in 0..5 {
            if !self.can_do(cfg, a, t, &SCALES_FROM[a]) {
                continue;
            }
            let over = self.ctx.over(cfg, ids.hit_damage[t]);
            let more = self.ctx.more(cfg, &[ids.buildup_more[t]]) * if after_mitigation { p.eff_mult[t].unwrap_or(1.0) } else { 1.0 };
            let (lo, hi) = (over.unwrap_or(p.stored_hit_min[t]) * more, over.unwrap_or(p.stored_hit_max[t]) * more);
            r[0] += lo;
            r[1] += hi;
            put(local, ids.out_min[t], lo);
            put(local, ids.out_max[t], hi);
            if can_crit {
                let over = self.ctx.over(cfg, ids.crit_damage[t]);
                r[2] += over.unwrap_or(p.stored_crit_min[t]) * more;
                r[3] += over.unwrap_or(p.stored_crit_max[t]) * more;
            }
        }
        r
    }

    /// `calcMinMaxPoiseSourceDamage`: só a média que o PoB usa (`poseDamageAvg`).
    fn poise_source(&self, cfg: &Cfg, p: &Pass, a: usize, local: &mut Vec<(StatId, f64)>) -> f64 {
        let ids = &ail().a[a];
        let can_crit = !self.ctx.flag(cfg, stat!("AilmentsAreNeverFromCrit"));
        let (mut hit, mut crit) = (0.0, 0.0);
        for t in 0..5 {
            if !self.can_do(cfg, a, t, &SCALES_FROM[a]) {
                continue;
            }
            let over = self.ctx.over(cfg, ids.hit_damage[t]);
            let more = self.ctx.more(cfg, &[ids.buildup_more[t]]);
            let average = over.unwrap_or(p.hit_avg[t]);
            hit += average * more;
            put(local, ids.out_min[t], over.unwrap_or(p.stored_hit_min[t]) * more);
            // O PoB grava a média em `<A><T>Max` (a linha do máximo é sobrescrita logo depois).
            put(local, ids.out_max[t], average * more);
            if can_crit {
                crit += self.ctx.over(cfg, ids.crit_damage[t]).unwrap_or(p.crit_avg[t]) * more;
            }
        }
        if can_crit {
            hit * (1.0 - p.crit_chance / 100.0) + crit * p.crit_chance / 100.0
        } else {
            hit
        }
    }
}

fn put(local: &mut Vec<(StatId, f64)>, stat: StatId, v: f64) {
    match local.iter_mut().find(|(k, _)| *k == stat) {
        Some(e) => e.1 = v,
        None => local.push((stat, v)),
    }
}

/// `calcAilmentDamage`: (chance, base). A base é `NaN` quando a chance é zero, como no PoB (0/0).
fn ailment_damage(on_hit: f64, on_crit: f64, source_crit_chance: f64, hit_dmg: f64, crit_dmg: f64) -> (f64, f64) {
    let from_hit = on_hit * (1.0 - source_crit_chance / 100.0);
    let from_crit = on_crit * source_crit_chance / 100.0;
    let total = from_hit + from_crit;
    (total, hit_dmg * from_hit / total + crit_dmg * from_crit / total)
}

/// Ritmo da skill, fechado em `calc_skill` antes dos ailments.
#[derive(Clone, Copy)]
pub(crate) struct Timing {
    /// `globalOutput.Speed`.
    pub speed: f64,
    /// `globalOutput.HitSpeed`, quando a skill bate num ritmo próprio.
    pub hit_speed: Option<f64>,
    /// `skillData.showAverage` depois dos ajustes do cálculo de velocidade.
    pub show_average: bool,
}

/// Tudo o que vem depois do hit. `out` já tem `Speed`, `TotalDPS`, `AverageDamage` e `DpsMultiplier`.
#[allow(clippy::too_many_arguments)]
pub(crate) fn run(
    ctx: &Ctx,
    skill: &ActiveSkill,
    base_conds: &calc_core::fast::FastSet<StatId>,
    passes: &[PassIn],
    is_attack: bool,
    cooldown: Option<f64>,
    combines: bool,
    timing: Timing,
    out: &mut SkillOutput,
) {
    let env = ctx.env;
    let a = &ail().a;
    let d = &ail().dot;
    let t = &ids().types;
    let source: &str = "Skill";
    let nil = Cfg { conds: base_conds, types: empty(), flags: empty(), keywords: empty() };
    let skill_cfg0 = Cfg { conds: base_conds, types: &skill.types, flags: &skill.cfg_flags, keywords: &skill.keywords };
    let cap = misc(env, "DotDpsCap", 35791394.0);
    let tick = misc(env, "ServerTickRate", 1.0 / 0.033);
    let speed = timing.speed;
    let rate = timing.hit_speed.unwrap_or(speed);
    let dps_multiplier = out.get(stat!("DpsMultiplier")).unwrap_or(1.0);

    let mut can_deal = [true; 5];
    for i in 0..5 {
        can_deal[i] = !(ctx.flag(&skill_cfg0, d[i].deal_no) || ctx.flag(&skill_cfg0, stat!("DealNoDamage")));
    }
    let can_dot = !ctx.flag(&skill_cfg0, stat!("DealNoDamageOverTime"));
    let level = enemy_level(env);
    let enemy_threshold = match env.data.monster.at_level("ailment_threshold", level) {
        Some(v) => v * enemy_modf(ctx, &nil, &[stat!("EnemyAilmentThreshold")]),
        None => {
            out.note(source, "sem a tabela de limiar de ailment do inimigo: ailments, DoT e DPS combinado não calculados");
            return;
        }
    };
    out.set(stat!("EnemyAilmentThreshold"), enemy_threshold);
    let debuff_mult =
        1.0 / misc(env, "BuffExpirationSlowCap", 0.25).max(enemy_modf(ctx, &skill_cfg0, &[stat!("BuffExpireFaster")]));

    // Skill duration (só a primária).
    let dur_names = [stat!("Duration"), stat!("PrimaryDuration"), stat!("DamagingAilmentDuration")];
    let duration_mod = ctx.modf(&skill_cfg0, &dur_names).max(0.0);
    out.set(stat!("DurationMod"), duration_mod);
    let duration_base = skill.data(stat!("duration")).unwrap_or(0.0) + ctx.base(&skill_cfg0, &dur_names[..2]);
    let mut skill_duration: Option<f64> = None;
    if duration_base > 0.0 {
        let mut v = duration_base * duration_mod;
        if skill.data(stat!("debuff")).is_some() {
            v *= debuff_mult;
        }
        v = (v * tick).ceil() / tick;
        out.set(stat!("Duration"), v);
        skill_duration = Some(v);
    }
    for key in [stat!("durationSecondary"), stat!("durationTertiary"), stat!("auraDuration"), stat!("reserveDuration")] {
        if skill.data(key).is_some() {
            out.note(source, "duração secundária, terciária, de aura ou de reserva não escrita");
            break;
        }
    }

    let common = Common {
        ctx,
        skill,
        hit: skill.has_flag("hit"),
        can_deal,
        can_dot,
        enemy_threshold,
        debuff_mult,
        rate,
        only_ailment: if skill.has_flag("fakeHit") {
            // Sem `fakeHitAilment` conhecido nenhum ailment passa (o PoB compara com `nil`).
            Some(match skill.fake_hit_ailment.as_deref() {
                Some("Bleed") => BLEED,
                Some("Poison") => POISON,
                Some("Ignite") => IGNITE,
                _ => usize::MAX,
            })
        } else {
            None
        },
        cooldown,
        is_attack,
    };
    // `skillFlags.bleed/poison/ignite` e `<ailment>CanStack`.
    let mut inflicts = [false; 3];
    let mut can_stack = [false; 3];
    // Em skill que não é ataque o `cfg` do passe é o próprio `skillCfg`: o que o trecho de ailments deixa em
    // `skillCond.CriticalStrike` continua valendo depois.
    let mut skill_conds: &calc_core::fast::FastSet<StatId> = base_conds;
    let mut results: Vec<PassOut> = Vec::with_capacity(passes.len());
    for pass in passes {
        let (o, crit_state) = pass_ailments(&common, pass, &nil, base_conds, &mut inflicts, &mut can_stack, out);
        if !is_attack {
            skill_conds = if crit_state { pass.conds_crit } else { pass.conds_hit };
        }
        results.push(o);
    }
    let skill_cfg = Cfg { conds: skill_conds, types: &skill.types, flags: &skill.cfg_flags, keywords: &skill.keywords };

    // Combine secondary effect stats.
    if is_attack {
        let both = results.len() == 2;
        let first = &results[0];
        let second = results.get(1);
        let pick = |f: &dyn Fn(&PassOut) -> Option<f64>| (f(first), second.and_then(f));
        let average = |v: (Option<f64>, Option<f64>)| {
            if both {
                Some((v.0.unwrap_or(0.0) + v.1.unwrap_or(0.0)) / 2.0)
            } else {
                v.0.or(v.1)
            }
        };
        let chance_ailment = |v: (Option<f64>, Option<f64>), stacks_max: Option<f64>| match v {
            (Some(x), Some(y)) if both => {
                let share = (1.0 / stacks_max.unwrap_or(1.0)).min(1.0);
                Some(x.max(y) * share + x.min(y) * (1.0 - share))
            }
            _ => v.0.or(v.1),
        };
        let dps_mode = |v: (Option<f64>, Option<f64>)| {
            if both {
                Some((v.0.unwrap_or(0.0) + v.1.unwrap_or(0.0)) / if combines { 1.0 } else { 2.0 })
            } else {
                v.0.or(v.1)
            }
        };
        if let Some(v) = chance_ailment(pick(&|o| o.poison_unmitigated), out.get(a[POISON].stacks_max)) {
            out.set(stat!("PoisonDPSUnmitigated"), v);
        }
        for i in 0..3 {
            if let Some(v) = average(pick(&|o| o.chance[i])) {
                out.set(a[i].chance, v);
            }
            if let Some(v) = chance_ailment(pick(&|o| o.dps[i]), out.get(a[i].stacks_max)) {
                out.set(a[i].dps, v);
            }
            if can_stack[i] {
                // combineStat(..., "CHANCE", "<A>Chance"): pesa pela chance de cada mão vezes a chance de acerto.
                let v = pick(&|o| o.damage[i]);
                let combined = match (v, second) {
                    ((Some(x), Some(y)), Some(s)) if both => {
                        let main = first.chance[i].unwrap_or(0.0) * passes[0].p.hit_chance;
                        let off = s.chance[i].unwrap_or(0.0) * passes[1].p.hit_chance;
                        Some(x * main / (main + off) + y * off / (main + off))
                    }
                    _ => v.0.or(v.1),
                };
                if let Some(v) = combined {
                    out.set(a[i].damage, v);
                }
                if let Some(v) = dps_mode(pick(&|o| o.total_dps[i])) {
                    out.set(a[i].total_dps, v);
                }
                if let Some(v) = dps_mode(pick(&|o| o.stacks_max[i])) {
                    out.set(a[i].stacks_max, v);
                }
            }
        }
        for (i, with_chance) in [(CHILL, false), (SHOCK, true)] {
            if with_chance {
                if let Some(v) = average(pick(&|o| o.chance[i])) {
                    out.set(a[i].chance, v);
                }
            }
            if let Some(v) = average(pick(&|o| o.duration[i])) {
                out.set(a[i].duration, v);
            }
            if let Some(v) = average(pick(&|o| o.effect_mod[i])) {
                out.set(a[i].effect_mod, v);
            }
        }
        if let Some(v) = average(pick(&|o| o.chance[FREEZE])) {
            out.set(a[FREEZE].chance, v);
        }
        if let Some(v) = average(pick(&|o| Some(o.freeze_duration_mod))) {
            out.set(stat!("FreezeDurationMod"), v);
        }
    } else {
        let o = &results[0];
        for &(k, v) in &o.local {
            out.set(k, v);
        }
        for i in 0..6 {
            if let Some(v) = o.chance[i] {
                out.set(a[i].chance, v);
            }
            if let Some(v) = o.duration[i] {
                out.set(a[i].duration, v);
            }
            if let Some(v) = o.effect_mod[i] {
                out.set(a[i].effect_mod, v);
            }
        }
        for i in 0..3 {
            if let Some(v) = o.dps[i] {
                out.set(a[i].dps, v);
            }
            if let Some(v) = o.damage[i] {
                out.set(a[i].damage, v);
            }
            if let Some(v) = o.total_dps[i] {
                out.set(a[i].total_dps, v);
            }
            if let Some(v) = o.stacks_max[i] {
                out.set(a[i].stacks_max, v);
            }
        }
        if let Some(v) = o.poison_unmitigated {
            out.set(stat!("PoisonDPSUnmitigated"), v);
        }
        out.set(stat!("FreezeDurationMod"), o.freeze_duration_mod);
    }

    if skill.data(stat!("decay")).is_some() {
        out.note(source, "Decay (DecayDPS) não portado");
    }

    // Burning ground que o personagem larga (`DropsBurningGround`).
    let drops_burning = ctx.actor_mods.sum(stat!("DropsBurningGround"), ModKind::Base, &ctx.query(&nil));
    if can_dot && drops_burning > 0.0 && can_deal[3] {
        let dot_flags: HashSet<String> = ["Dot".to_string()].into_iter().collect();
        let type_kw: HashSet<String> = [d[3].keyword.clone()].into_iter().collect();
        let taken_cfg = Cfg { conds: base_conds, types: empty(), flags: &dot_flags, keywords: empty() };
        let type_cfg = Cfg { conds: base_conds, types: empty(), flags: &dot_flags, keywords: &type_kw };
        let names = [stat!("DamageTaken"), stat!("DamageTakenOverTime"), t[3].damage_taken, d[3].taken_over_time, stat!("ElementalDamageTaken")];
        let eff = (1.0 - enemy_resist(ctx, &type_cfg, 3) / 100.0)
            * (1.0 + ctx.enemy_sum(&taken_cfg, ModKind::Inc, &names) / 100.0)
            * ctx.enemy_more(&taken_cfg, &names);
        let q = ctx.query(&type_cfg);
        let dmg = [stat!("Damage"), t[3].damage, stat!("ElementalDamage")];
        let inc: f64 = dmg.iter().map(|&s| ctx.actor_mods.sum(s, ModKind::Inc, &q)).sum();
        let more: f64 = dmg.iter().map(|&s| crate::db::round_dec(ctx.actor_mods.more(s, &q), 2)).product();
        let mult = ctx.actor_mods.override_value(stat!("DotMultiplier"), &q).unwrap_or_else(|| {
            ctx.actor_mods.sum(stat!("DotMultiplier"), ModKind::Base, &q) + ctx.actor_mods.sum(d[3].dot_multiplier, ModKind::Base, &q)
        });
        let total = drops_burning * (1.0 + inc / 100.0) * more * (1.0 + mult / 100.0) * eff;
        if out.get(stat!("BurningGroundDPS")).map_or(true, |v| v < total) {
            out.set(stat!("BurningGroundDPS"), total);
        }
    }

    // Calculate skill DOT components.
    let mut dot_flags: HashSet<String> = (*skill.cfg_flags).clone();
    dot_flags.insert("Dot".to_string());
    for (flag, key) in [
        ("Area", stat!("dotIsArea")),
        ("Projectile", stat!("dotIsProjectile")),
        ("Spell", stat!("dotIsSpell")),
        ("Attack", stat!("dotIsAttack")),
        ("Hit", stat!("dotIsHit")),
    ] {
        if skill.data(key).is_none() {
            dot_flags.remove(flag);
        }
    }
    let mut dot_keywords: HashSet<String> = (*skill.keywords).clone();
    dot_keywords.remove("Hit");
    let mut taken_flags = dot_flags.clone();
    if skill.data(stat!("dotIsSpell")).is_some() {
        taken_flags.remove("Spell");
    }
    // O `dotCfg` do PoB não tem `skillCond`: só as condições do ator.
    let taken_cfg = Cfg { conds: base_conds, types: &skill.types, flags: &taken_flags, keywords: &dot_keywords };
    let mut total_dot_instance = 0.0;
    let mut has_dot = false;
    if can_dot && skill.custom_logic.iter().any(|f| f == "preDotFunc") {
        out.note(source, "preDotFunc da skill não portada");
    }
    for i in 0..5 {
        if skill.data(d[i].dot_if_decay).is_some() {
            out.note(source, "dano ao longo do tempo extra com Decay no alvo não portado");
        }
        let base_val = if can_deal[i] { skill.data(d[i].dot).unwrap_or(0.0) } else { 0.0 };
        if !(can_dot && base_val > 0.0) {
            continue;
        }
        has_dot = true;
        let mut kw = dot_keywords.clone();
        kw.insert(d[i].keyword.clone());
        let type_cfg = Cfg { conds: base_conds, types: &skill.types, flags: &dot_flags, keywords: &kw };
        let names = [stat!("DamageTaken"), stat!("DamageTakenOverTime"), t[i].damage_taken, d[i].taken_over_time];
        let ele = [stat!("ElementalDamageTaken")];
        let mut taken_inc = ctx.enemy_sum(&taken_cfg, ModKind::Inc, &names);
        let mut taken_more = ctx.enemy_more(&taken_cfg, &names);
        if is_elemental(i) {
            taken_inc += ctx.enemy_sum(&taken_cfg, ModKind::Inc, &ele);
            taken_more *= ctx.enemy_more(&taken_cfg, &ele);
        }
        let resist = if i == 0 {
            ctx.enemy_sum(&nil, ModKind::Base, &[stat!("PhysicalDamageReduction")])
                .min(misc(env, "EnemyPhysicalDamageReductionCap", 75.0))
                .max(0.0)
        } else {
            enemy_resist(ctx, &type_cfg, i)
        };
        let eff = (1.0 - resist / 100.0) * (1.0 + taken_inc / 100.0) * taken_more;
        out.set(d[i].dot_eff_mult, eff);
        let (dmg, n): ([StatId; 3], usize) = if is_elemental(i) {
            ([stat!("Damage"), t[i].damage, stat!("ElementalDamage")], 3)
        } else {
            ([stat!("Damage"), t[i].damage, t[i].damage], 2)
        };
        let dmg = &dmg[..n];
        let inc = ctx.inc(&type_cfg, dmg);
        if ctx.flag(&nil, stat!("dotIsHeraldOfAsh")) {
            out.note(source, "dotIsHeraldOfAsh não portado");
        }
        let more = ctx.more(&type_cfg, dmg);
        let mult = ctx
            .over(&type_cfg, stat!("DotMultiplier"))
            .unwrap_or_else(|| ctx.base(&type_cfg, &[stat!("DotMultiplier")]) + ctx.base(&type_cfg, &[d[i].dot_multiplier]));
        let aura = if skill.has_type("Aura") && !skill.has_type("RemoteMined") {
            ctx.modf(&type_cfg, &[stat!("AuraEffect")]) * ctx.modf(&skill_cfg, &[stat!("Magnitude")])
        } else {
            1.0
        };
        let total = base_val * (1.0 + inc / 100.0) * more * (1.0 + mult / 100.0) * aura * eff;
        out.set(d[i].dot, total);
        total_dot_instance = (total_dot_instance + total).min(cap);
    }
    out.set(stat!("TotalDotInstance"), total_dot_instance);
    let quantity = ctx.base(&skill_cfg, &[stat!("QuantityMultiplier")]).max(1.0);
    let total_dot;
    if ctx.flag(&nil, stat!("DotCanStack")) {
        total_dot = (total_dot_instance * speed * skill_duration.unwrap_or(0.0) * dps_multiplier * quantity).min(cap);
        out.set(stat!("TotalDotCalcSection"), total_dot);
    } else if ctx.flag(&nil, stat!("dotIsBurningGround")) {
        total_dot = 0.0;
        out.set(stat!("TotalDotCalcSection"), total_dot_instance);
        if out.get(stat!("BurningGroundDPS")).map_or(true, |v| v < total_dot_instance) {
            out.set(stat!("BurningGroundDPS"), out.get(stat!("BurningGroundDPS")).unwrap_or(0.0).max(total_dot_instance));
        }
    } else if ctx.flag(&nil, stat!("dotIsCausticGround")) {
        total_dot = 0.0;
        out.set(stat!("TotalDotCalcSection"), total_dot_instance);
        if out.get(stat!("CausticGroundDPS")).map_or(true, |v| v < total_dot_instance) {
            out.set(stat!("CausticGroundDPS"), out.get(stat!("CausticGroundDPS")).unwrap_or(0.0).max(total_dot_instance));
        }
    } else {
        if ctx.flag(&nil, stat!("DotCanStackAsTotems")) && skill.has_flag("totem") {
            out.note(source, "DotCanStackAsTotems não portado");
        }
        total_dot = total_dot_instance;
        out.set(stat!("TotalDotCalcSection"), total_dot_instance);
    }
    out.set(stat!("TotalDot"), total_dot);

    // Calculate combined DPS estimate, including DoTs.
    let show_average = timing.show_average;
    let base_dps = out.get(if show_average { stat!("AverageDamage") } else { stat!("TotalDPS") }).unwrap_or(0.0);
    let mut combined_dps = base_dps;
    let mut combined_avg = base_dps;
    if has_dot {
        out.set(stat!("WithDotDPS"), base_dps + total_dot);
    }
    for i in 0..3 {
        let with = if inflicts[i] {
            if can_stack[i] {
                if show_average {
                    combined_avg = combined_dps + out.get(a[i].damage).unwrap_or(0.0);
                    None
                } else {
                    Some(base_dps + out.get(a[i].total_dps).unwrap_or(0.0))
                }
            } else if show_average {
                let dmg = out.get(a[i].damage).unwrap_or(0.0);
                combined_avg += dmg;
                Some(base_dps + dmg)
            } else {
                Some(base_dps + out.get(a[i].dps).unwrap_or(0.0))
            }
        } else {
            Some(base_dps)
        };
        if let Some(v) = with {
            out.set(a[i].with_dps, v);
        }
    }
    out.set(stat!("CombinedAvg"), combined_avg);
    let ailment_dps = |i: usize| out.get(a[i].total_dps).or(out.get(a[i].dps)).unwrap_or(0.0);
    let total_dot_dps = total_dot
        + ailment_dps(POISON)
        + out.get(stat!("CausticGroundDPS")).unwrap_or(0.0)
        + ailment_dps(IGNITE)
        + out.get(stat!("BurningGroundDPS")).unwrap_or(0.0)
        + ailment_dps(BLEED);
    out.set(stat!("TotalDotDPS"), total_dot_dps.min(cap));
    if !show_average {
        combined_dps += total_dot_dps.min(cap);
    }
    // Calculate culling DPS (CalcOffence.lua, calcs.offence, "Calculate culling DPS"): `globalOutput` fica com o do último passe.
    let rarity = if ctx.enemy_conds.contains(&stat!("Unique")) {
        "CullingStrikeUniqueThreshold"
    } else if ctx.enemy_conds.contains(&stat!("RareOrUnique")) {
        "CullingStrikeRareThreshold"
    } else {
        "CullingStrikeNormalThreshold"
    };
    let mut cull_percent = 0.0;
    for pass in passes {
        let cfg = Cfg { conds: pass.conds_hit, types: &skill.types, flags: pass.flags, keywords: &skill.keywords };
        let threshold = |flag: StatId| -> Option<f64> {
            if ctx.flag(&cfg, flag) {
                env.data.monster.game.get(rarity).copied()
            } else {
                Some(0.0)
            }
        };
        let critical = ctx.over(&cfg, stat!("CriticalCullPercent")).or_else(|| threshold(stat!("CritCanCull")));
        let regular = ctx.over(&cfg, stat!("CullPercent")).or_else(|| threshold(stat!("CanCull")));
        let (Some(mut critical), Some(regular)) = (critical, regular) else {
            out.note(source, "Culling Strike sem o limiar nos dados: CombinedDPS não escrito");
            return;
        };
        if critical > 0.0 {
            let hit_rate = pass.p.hit_chance / 100.0 * speed * pass.p.dps_multiplier;
            critical = critical.min(critical * (1.0 - (1.0 - pass.p.crit_chance / 100.0).powf(hit_rate)));
        }
        let inc = 1.0 + ctx.inc(&cfg, &[stat!("CullPercent")]) / 100.0;
        cull_percent = if skill.has_flag("fakeHit") { 0.0 } else { critical.max(regular) * inc };
    }
    let cull = 100.0 / (100.0 - cull_percent);
    out.set(stat!("CullPercent"), cull_percent);
    out.set(stat!("CullMultiplier"), cull);
    let best_cull = cull.max(1.0);
    let reservation = 100.0 / (100.0 - ctx.enemy_sum(&nil, ModKind::Base, &[stat!("LifeReservationPercent")]));
    out.set(stat!("ReservationDpsMultiplier"), reservation);
    out.set(stat!("CullingDPS"), combined_dps * (best_cull - 1.0));
    out.set(stat!("ReservationDPS"), combined_dps * (reservation - 1.0));
    out.set(stat!("CombinedDPS"), combined_dps * best_cull * reservation);
}

/// O trecho de ailments de um passe. Devolve a saída do passe e o estado em que fica `skillCond.CriticalStrike`.
fn pass_ailments(
    c: &Common,
    pass: &PassIn,
    nil: &Cfg,
    base_conds: &calc_core::fast::FastSet<StatId>,
    inflicts: &mut [bool; 3],
    can_stack: &mut [bool; 3],
    out: &mut SkillOutput,
) -> (PassOut, bool) {
    let ctx = c.ctx;
    let env = ctx.env;
    let skill = c.skill;
    let p = pass.p;
    let a = &ail().a;
    let d = &ail().dot;
    let t = &ids().types;
    let source: &str = "Skill";
    let game = |key: &str| env.data.monster.game.get(key).copied();
    let cap = misc(env, "DotDpsCap", 35791394.0);
    let cfg_of = |crit: bool| Cfg {
        conds: if crit { pass.conds_crit } else { pass.conds_hit },
        types: &skill.types,
        flags: pass.flags,
        keywords: &skill.keywords,
    };
    let mut o = PassOut::default();
    let mut on_hit = [0.0; 6];
    let mut on_crit = [0.0; 6];
    let cc = p.crit_chance;

    // Calculate flat chance ailment (Poison, Bleed). O PoB copia o `cfg` sem copiar `skillCond`: depois deste
    // trecho `CriticalStrike` fica ligada no `cfg` do passe.
    let mut crit_state = false;
    for i in [BLEED, POISON] {
        if !c.hit || c.only_ailment.is_some_and(|only| only != i) || ctx.flag(&cfg_of(crit_state), a[i].cannot) {
            continue;
        }
        for crit in [false, true] {
            let cfg = cfg_of(crit);
            let names = [a[i].chance, stat!("AilmentChance")];
            let base = ctx.base(&cfg, &names) + ctx.enemy_sum(nil, ModKind::Base, &[a[i].self_chance]);
            let chance = ctx
                .over(&cfg, a[i].chance)
                .unwrap_or(base * (1.0 + ctx.inc(&cfg, &names) / 100.0) * ctx.more(&cfg, &names))
                .min(100.0);
            if crit {
                on_crit[i] = chance;
            } else {
                on_hit[i] = chance;
            }
        }
        crit_state = true;
    }
    let cfg = cfg_of(crit_state);
    let skill_cfg = if c.is_attack {
        Cfg { conds: base_conds, types: &skill.types, flags: &skill.cfg_flags, keywords: &skill.keywords }
    } else {
        cfg_of(crit_state)
    };

    // Chill: o hit de Cold tem de passar de um mínimo do limiar de ailment.
    let (cold, _) = c.average_source(&cfg, p, CHILL);
    let chill_min = c.enemy_threshold / game("ChillEffectMultiplier").unwrap_or(100.0);
    o.local.push((stat!("chillMinimumThreshold"), chill_min));
    if cold > chill_min {
        on_hit[CHILL] = 100.0;
        on_crit[CHILL] = 100.0;
    }

    // Calculate poise-related debuffs.
    match env.data.minions.at_level("monster_poise_threshold", enemy_level(env)) {
        None => out.note(source, "sem a tabela de poise do inimigo: acúmulos de Freeze, Electrocute, Heavy Stun e Pin não escritos"),
        Some(table) => {
            for i in [FREEZE, ELECTROCUTE, HEAVY_STUN, PIN] {
                let mut names = vec![stat!("PoiseThreshold"), a[i].threshold];
                if i == HEAVY_STUN {
                    names.push(stat!("EnemyStunThreshold"));
                }
                if i == FREEZE || i == ELECTROCUTE {
                    names.push(stat!("EnemyAilmentThreshold"));
                }
                let threshold = (table * enemy_modf(ctx, nil, &names)).floor();
                let average = c.poise_source(&cfg, p, i, &mut o.local);
                let immob = stat!("EnemyImmobilisationBuildup");
                let inc = if ctx.flag(&cfg, a[i].pin_instead) {
                    ctx.inc(&cfg, &[immob])
                } else {
                    ctx.inc(&cfg, &[a[i].enemy_buildup, immob])
                };
                let mut enemy_names = vec![a[i].buildup, stat!("ImmobilisationBuildup")];
                if i == HEAVY_STUN {
                    enemy_names.push(stat!("StunBuildup"));
                }
                let more = ctx.more(&cfg, &[a[i].enemy_buildup, immob]) * enemy_modf(ctx, nil, &enemy_names);
                let scale = match game(&a[i].damage_scale) {
                    Some(s) => s,
                    None => {
                        out.note(source, "sem a constante de escala de acúmulo nos dados");
                        continue;
                    }
                };
                let buildup = scale / threshold * (1.0 + inc / 100.0) * more * 100.0;
                let v = if c.hit && !skill.has_flag("fakeHit") && !ctx.flag(&cfg, a[i].cannot) { average * buildup } else { 0.0 };
                out.set(a[i].buildup_avg, v);
            }
        }
    }

    // Calculate scaling threshold ailment chance (Ignite pela Flammability, Shock).
    for i in [IGNITE, SHOCK] {
        let [hit_min, hit_max, crit_min, crit_max] = c.min_max_source(&cfg, p, i, i == SHOCK, &mut o.local);
        let hit_avg = hit_min + (hit_max - hit_min) / 2.0;
        let crit_avg = crit_min + (crit_max - crit_min) / 2.0;
        let names = [a[i].enemy_chance, stat!("AilmentChance")];
        let self_chance = [a[i].self_chance];
        let base = ctx.base(&cfg, &names) + ctx.enemy_sum(nil, ModKind::Base, &self_chance);
        let inc = ctx.inc(&cfg, &names) + ctx.enemy_sum(nil, ModKind::Inc, &self_chance);
        let more = ctx.more(&cfg, &names) * ctx.enemy_more(nil, &self_chance);
        let mult = game(if i == IGNITE { "IgniteChanceMultiplier" } else { "ShockChanceMultiplier" }).unwrap_or(0.0);
        let scale = |avg: f64| (avg / c.enemy_threshold * mult + base) * (1.0 + inc / 100.0) * more;
        let flammability = if i == IGNITE && ctx.flag(&cfg, stat!("DoubleFlammabilityMagnitude")) { 2.0 } else { 1.0 };
        let (mut hit_chance, mut crit_chance) = (scale(hit_avg) * flammability, scale(crit_avg) * flammability);
        if i == IGNITE && skill.has_flag("alwaysIgnites") {
            hit_chance = 100.0;
            crit_chance = 100.0;
        } else if i == IGNITE {
            // Cada hit soma Flammability; a chance de Ignite é a Flammability acumulada nos últimos segundos.
            let hit_rate = p.hit_chance / 100.0 * c.rate * p.dps_multiplier;
            let average = hit_chance * (1.0 - cc / 100.0) + crit_chance * cc / 100.0;
            let other = average * (hit_rate * game("BaseFlammabilityDuration").unwrap_or(8.0) - 1.0).max(0.0);
            hit_chance += other;
            crit_chance += other;
        }
        if c.hit && !c.only_ailment.is_some_and(|only| only != i) && !ctx.flag(&cfg, a[i].cannot) {
            on_hit[i] = hit_chance.min(100.0);
            on_crit[i] = crit_chance.min(100.0);
        }
    }

    // Apply user damage type config.
    if cfg_str(env, "ailmentMode") == Some("CRIT") {
        on_hit = [0.0; 6];
    }

    // Calculate damaging ailment values.
    for i in [BLEED, POISON, IGNITE] {
        let ty = DAMAGE_TYPE[i];
        let mut types: Vec<usize> = Vec::new();
        if c.can_deal[ty] {
            types.push(ty);
        } else {
            for other in 0..5 {
                if ctx.flag(&skill_cfg, a[i].type_can[other]) {
                    types.push(other);
                }
            }
        }
        for ty in types {
            if !c.can_dot || !c.can_deal[ty] || on_hit[i] + on_crit[i] <= 0.0 {
                continue;
            }
            if i == POISON && (skill.has_flag("gasCloudPoison") || skill.has_flag("necroticPoison")) {
                out.note(source, "veneno de nuvem de gás ou necrótico não portado: Poison não escrito");
                continue;
            }
            // O `cfg` do ailment: Dot + Ailment + a arma do passe; sem a palavra-chave Hit; `CriticalStrike` ligada.
            let mut flags: HashSet<String> = ["Dot".to_string(), "Ailment".to_string()].into_iter().collect();
            for f in WEAPON_MASK {
                if pass.flags.contains(f) {
                    flags.insert(f.to_string());
                }
            }
            if pass.flags.contains("Melee") {
                flags.insert("MeleeHit".to_string());
            }
            let mut keywords: HashSet<String> = (*skill.keywords).clone();
            keywords.remove("Hit");
            keywords.insert(a[i].keyword.clone());
            keywords.insert("Ailment".to_string());
            keywords.insert(d[ty].keyword.clone());
            let dot_cfg = Cfg { conds: pass.conds_crit, types: &skill.types, flags: &flags, keywords: &keywords };

            out.set(a[i].chance_per_hit, on_hit[i] * (1.0 - cc / 100.0) + on_crit[i] * cc / 100.0);
            let mut max_stacks = 1.0;
            if ctx.flag(&skill_cfg, a[i].can_stack) {
                can_stack[i] = true;
                max_stacks = ctx
                    .over(&cfg, a[i].stacks)
                    .unwrap_or((max_stacks + ctx.base(&cfg, &[a[i].stacks])) * ctx.more(&cfg, &[a[i].stacks]));
            }
            out.set(a[i].stacks_max, max_stacks);

            // The ailment duration.
            let type_mod = match ty {
                0 => stat!("EnemyPhysicalAilmentDuration"),
                4 => stat!("EnemyChaosAilmentDuration"),
                _ => stat!("EnemyElementalAilmentDuration"),
            };
            let self_type_mod = match ty {
                0 => stat!("SelfPhysicalAilmentDuration"),
                4 => stat!("SelfChaosAilmentDuration"),
                _ => stat!("SelfElementalAilmentDuration"),
            };
            let rate_mod = (ctx.modf(&cfg, &[a[i].faster]) + ctx.enemy_sum(nil, ModKind::Inc, &[a[i].self_faster]) / 100.0)
                / ctx.modf(&cfg, &[a[i].slower]);
            let is_skill_duration = skill.data(a[i].duration_is_skill).is_some();
            let duration_base = if is_skill_duration {
                skill.data(stat!("duration")).unwrap_or(0.0)
            } else {
                ctx.actor_mods
                    .override_value(a[i].duration_base, &ctx.query(nil))
                    .unwrap_or_else(|| misc(env, &a[i].duration_base_key, 0.0))
            };
            let mut dur_names =
                vec![a[i].enemy_duration, stat!("EnemyAilmentDuration"), type_mod, stat!("DamagingAilmentDuration")];
            if is_skill_duration {
                dur_names.push(stat!("Duration"));
            }
            let duration_mod = (ctx.modf(&dot_cfg, &dur_names)
                * enemy_modf(ctx, nil, &[a[i].self_duration, stat!("SelfAilmentDuration"), self_type_mod]))
            .max(0.0);
            let duration = duration_base * duration_mod / rate_mod * c.debuff_mult;
            out.set(a[i].duration, duration);

            // The average number of ailments active on the enemy at once.
            let ailment_chance = on_hit[i] / 100.0 * (1.0 - cc / 100.0) + on_crit[i] / 100.0 * cc / 100.0;
            let mut stacks = p.hit_chance / 100.0 * ailment_chance * p.dps_multiplier;
            let config_stacks = ctx.enemy_sum(nil, ModKind::Base, &[a[i].mult_stacks]);
            let triggered_on_death = skill.data(stat!("triggeredOnDeath")).is_some();
            if !triggered_on_death {
                // Em ataque `output.Cooldown` não existe na tabela da mão: só o ramo da velocidade vale.
                match c.cooldown.filter(|_| !c.is_attack) {
                    Some(cd) => stacks *= duration / cd.max(if p.speed > 0.0 { 1.0 / p.speed } else { 0.0 }),
                    None if c.rate > 0.0 => stacks *= duration * c.rate,
                    None => {}
                }
                if skill.has_flag("totem") {
                    stacks *= out.get(stat!("TotemsSummoned")).unwrap_or(0.0);
                }
                if config_stacks > 0.0 {
                    stacks = config_stacks;
                }
            }
            let potential = stacks / max_stacks;
            out.set(a[i].stack_potential, potential);
            out.set(a[i].stack_potential_percent, potential * 100.0);
            let roll = if potential > 1.0 { (stacks - (max_stacks - 1.0) / 2.0) / (stacks + 1.0) * 100.0 } else { 50.0 };
            out.set(a[i].roll_average, roll);

            let [hit_min, hit_max, crit_min, crit_max] = c.min_max_source(&cfg, p, i, false, &mut o.local);
            let hit_avg = hit_min + (hit_max - hit_min) * roll / 100.0;
            let crit_avg = crit_min + (crit_max - crit_min) * roll / 100.0;
            // Over-stacking stacks increases the chance a critical is present.
            let ailment_crit = 100.0 * (1.0 - (1.0 - cc / 100.0).powf(potential.max(1.0)));
            let magnitude_stats = [stat!("AilmentMagnitude")];
            let light_inc = if i == IGNITE && ctx.flag(&dot_cfg, stat!("LightRadiusAppliesToIgniteMagnitude")) {
                ctx.inc(&dot_cfg, &[stat!("LightRadius")])
            } else {
                0.0
            };
            let magnitude = (1.0 + (ctx.inc(&dot_cfg, &magnitude_stats) + light_inc) / 100.0)
                * ctx.more(&dot_cfg, &magnitude_stats);
            out.set(a[i].magnitude_effect, magnitude);
            let percent_base = misc(env, &a[i].percent_base_key, 0.0) * magnitude;
            let (_, application) = ailment_damage(on_hit[i], on_crit[i], cc, (hit_min + hit_max) / 2.0, (crit_min + crit_max) / 2.0);
            let (chance, base) = ailment_damage(on_hit[i], on_crit[i], ailment_crit, hit_avg, crit_avg);
            o.chance[i] = Some(chance);
            let base_val = base * percent_base;
            if !(base_val > 0.0) {
                continue;
            }
            inflicts[i] = true;
            let eff_type = if ctx.flag(&cfg, a[i].to_chaos) {
                4
            } else if ctx.flag(&cfg, a[i].to_fire) {
                3
            } else {
                ty
            };
            let mut taken = vec![stat!("DamageTaken"), stat!("DamageTakenOverTime"), t[eff_type].damage_taken, d[eff_type].taken_over_time];
            if eff_type == ty && is_elemental(ty) {
                taken.push(stat!("ElementalDamageTaken"));
            }
            let eff_mult = (1.0 - enemy_resist(ctx, &dot_cfg, eff_type) / 100.0)
                * (1.0 + ctx.enemy_sum(&dot_cfg, ModKind::Inc, &taken) / 100.0)
                * ctx.enemy_more(&dot_cfg, &taken);
            out.set(a[i].eff_mult, eff_mult);

            let effect_mod = ctx.modf(&dot_cfg, &[stat!("AilmentEffect")]);
            out.set(a[i].unmitigated_damage, application * percent_base * effect_mod * rate_mod * duration);
            let active = stacks.min(max_stacks);
            let unmitigated = base_val * effect_mod * rate_mod * active;
            if i == POISON {
                o.poison_unmitigated = Some(unmitigated);
            }
            let dps = (unmitigated * eff_mult).min(cap);
            o.dps[i] = Some(dps);
            if i != BLEED {
                let (name, out_name) = if i == IGNITE {
                    (stat!("IgniteDpsAsBurningGround"), stat!("BurningGroundDPS"))
                } else {
                    (stat!("PoisonDpsAsCausticGround"), stat!("CausticGroundDPS"))
                };
                // `Max(nil, ...)` do PoB: no motor um mod MAX entra como override.
                let ground = ctx
                    .over(nil, name)
                    .unwrap_or(0.0)
                    .max(ctx.enemy_over(nil, name).unwrap_or(0.0));
                if ground > 0.0 {
                    out.set(out_name, (base_val * effect_mod * rate_mod * eff_mult * ground / 100.0).min(cap));
                }
            }
            out.set(a[i].damage, dps * duration);
            if can_stack[i] {
                o.damage[i] = Some(dps * duration);
                o.stacks_max[i] = Some(max_stacks);
                o.total_dps[i] = Some(dps);
            }
        }
    }

    // Calculate non-damaging ailments effect and duration modifiers.
    let ele_dur = [stat!("EnemyAilmentDuration"), stat!("EnemyElementalAilmentDuration")];
    let self_ele_dur = [stat!("SelfElementalAilmentDuration"), stat!("SelfAilmentDuration")];
    if skill.has_type("ChillingArea") || skill.has_type("NonHitChill") {
        let chill_mod = (1.0 + ctx.inc(&cfg, &[a[CHILL].enemy_magnitude, stat!("AilmentMagnitude")]) / 100.0)
            * ctx.more(&cfg, &[a[CHILL].enemy_magnitude]);
        o.effect_mod[CHILL] = Some(chill_mod);
        o.local.push((stat!("ChillDurationMod"), 1.0 + (ctx.inc(&cfg, &[a[CHILL].enemy_duration]) + ctx.inc(&cfg, &ele_dur)) / 100.0));
        let max = ctx.over(nil, stat!("ChillMax")).or(game("ChillMaxEffect")).unwrap_or(50.0);
        o.local.push((stat!("ChillSourceEffect"), max.min((30.0 * chill_mod).floor())));
    }
    o.freeze_duration_mod = 1.0
        + (ctx.inc(&cfg, &[a[FREEZE].enemy_duration]) + ctx.inc(&cfg, &ele_dur)) / 100.0
        + (ctx.enemy_sum(nil, ModKind::Inc, &[a[FREEZE].self_duration, stat!("HoarfrostFreezeDuration")])
            + ctx.enemy_sum(nil, ModKind::Inc, &self_ele_dur))
            / 100.0;
    for i in [CHILL, SHOCK] {
        if on_hit[i] + on_crit[i] <= 0.0 {
            continue;
        }
        let (src_hit, src_crit) = c.average_source(&cfg, p, i);
        let (chance, base) = ailment_damage(on_hit[i], on_crit[i], cc, src_hit, src_crit);
        o.chance[i] = Some(chance);
        let damage = base * ctx.more(&cfg, &[a[i].as_though_dealing]);
        if !(damage > 0.0) {
            continue;
        }
        let inc = ctx.inc(&cfg, &[a[i].enemy_duration]) + ctx.inc(&cfg, &ele_dur)
            + ctx.enemy_sum(nil, ModKind::Inc, &[a[i].self_duration])
            + ctx.enemy_sum(nil, ModKind::Inc, &self_ele_dur);
        let more = ctx.more(&cfg, &[a[i].enemy_duration]) * ctx.more(&cfg, &ele_dur)
            * ctx.enemy_more(nil, &[a[i].self_duration])
            * ctx.enemy_more(nil, &self_ele_dur);
        let base_duration = game(if i == CHILL { "BaseChillDuration" } else { "BaseShockDuration" }).unwrap_or(0.0);
        o.duration[i] = Some(base_duration * (1.0 + inc / 100.0) * more * c.debuff_mult);
        let magnitude = [stat!("AilmentMagnitude")];
        o.effect_mod[i] = Some(
            (1.0 + (ctx.inc(&cfg, &[a[i].enemy_magnitude]) + ctx.inc(&cfg, &magnitude)) / 100.0)
                * ctx.more(&cfg, &[a[i].enemy_magnitude])
                * ctx.more(&cfg, &magnitude)
                * enemy_modf(ctx, &cfg, &[a[i].self_magnitude, magnitude[0]]),
        );
    }

    // Knockback.
    let knock = if ctx.flag(&cfg, stat!("Knockback")) { 100.0 } else { 0.0 };
    let knock_chance = (knock + ctx.enemy_sum(nil, ModKind::Base, &[stat!("SelfKnockbackChance")])).min(100.0);
    if knock_chance > 0.0 {
        o.local.push((stat!("KnockbackChanceOnHit"), knock));
        o.local.push((stat!("KnockbackChanceOnCrit"), knock));
        o.local.push((stat!("KnockbackChance"), knock_chance));
        o.local.push((stat!("KnockbackDistance"), round(4.0 * ctx.modf(&cfg, &[stat!("EnemyKnockbackDistance")]))));
    }

    // Calculate enemy stun modifiers.
    let threshold_red = -ctx.inc(&cfg, &[stat!("EnemyStunThreshold")]);
    let threshold_mod = if threshold_red > 75.0 {
        1.0 - (75.0 + (threshold_red - 75.0) * 25.0 / (threshold_red - 50.0)) / 100.0
    } else {
        1.0 - threshold_red / 100.0
    };
    o.local.push((stat!("EnemyStunThresholdMod"), threshold_mod));
    let stun = stat!("EnemyStunDuration");
    let base = skill.data(stat!("baseStunDuration")).unwrap_or(0.35);
    let inc = ctx.inc(&cfg, &[stun]);
    let inc_crit = ctx.inc(&cfg, &[stat!("EnemyStunDurationOnCrit")]);
    let double = (ctx.base(&cfg, &[stat!("DoubleEnemyStunDurationChance")])
        + ctx.enemy_sum(&cfg, ModKind::Base, &[stat!("SelfDoubleStunDurationChance")]))
    .min(100.0);
    let recovery = ctx.enemy_sum(nil, ModKind::Inc, &[stat!("StunRecovery")]);
    let minimum = base * ctx.more(&cfg, &[stun]) / (1.0 + recovery / 100.0);
    let mut stun_duration = if inc_crit != 0.0 && cc != 0.0 {
        if cc == 100.0 {
            minimum * (1.0 + (inc + inc_crit) / 100.0)
        } else {
            minimum * (1.0 + (inc + inc_crit * cc / 100.0) / 100.0)
        }
    } else {
        minimum * (1.0 + inc / 100.0)
    };
    if double != 0.0 {
        stun_duration *= 1.0 + double / 100.0;
    }
    o.local.push((stun, stun_duration));

    for i in 0..6 {
        o.local.push((a[i].chance_on_hit, on_hit[i]));
        o.local.push((a[i].chance_on_crit, on_crit[i]));
    }
    (o, crit_state)
}
