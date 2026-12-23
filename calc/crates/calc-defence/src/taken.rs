//! Mitigação contra o inimigo da config: chance de não ser atingido, dano do inimigo, "taken as", multiplicadores
//! de dano recebido, redução por armadura e stun. Porta a primeira metade de `calcs.buildDefenceEstimations`
//! (PoB `Modules/CalcDefence.lua`), até "stun" inclusive.
use crate::block::{each_dmg, is_elemental, DMG};
use crate::db::{base, cfg_num, cfg_str, flag, inc, misc, modf, more, over, percent_stat, round};
use crate::inherent::{boss, enemy_defaults, Boss};
use calc_core::{stat, ActorId, Env, Module, StatId};
use std::sync::OnceLock;

/// Categoria de dano da config (`enemyDamageType`).
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Category {
    Average,
    Melee,
    Projectile,
    Spell,
    SpellProjectile,
    Untyped,
    DamageOverTime,
}

pub fn category(env: &Env) -> Category {
    match cfg_str(env, "enemyDamageType") {
        Some("Melee") => Category::Melee,
        Some("Projectile") => Category::Projectile,
        Some("Spell") => Category::Spell,
        Some("SpellProjectile") => Category::SpellProjectile,
        Some("Untyped") => Category::Untyped,
        Some("DamageOverTime") => Category::DamageOverTime,
        _ => Category::Average,
    }
}

/// `calcs.armourReductionF`.
pub fn armour_reduction_f(armour: f64, raw: f64, ratio: f64) -> f64 {
    if armour == 0.0 && raw == 0.0 {
        0.0
    } else if armour < 0.0 {
        let arm = -armour;
        -(arm / (arm + raw * ratio) * 100.0)
    } else {
        armour / (armour + raw * ratio) * 100.0
    }
}

pub struct Ids {
    // modificadores do jogador
    pub taken: [StatId; 5],
    pub taken_when_hit: [StatId; 5],
    pub reflected_taken: [StatId; 5],
    pub taken_over_time: [StatId; 5],
    pub ignore_resist: [StatId; 5],
    pub ignore_base_reduction: [StatId; 5],
    pub ignore_reduction: [StatId; 5],
    pub cannot_pen: [StatId; 5],
    pub armour_not: [StatId; 5],
    pub armour_applies: [StatId; 5],
    pub evasion_not: [StatId; 5],
    pub evasion_applies: [StatId; 5],
    pub es_not: [StatId; 5],
    pub es_applies: [StatId; 5],
    pub from_attacks: [StatId; 5],
    pub from_melee_attacks: [StatId; 5],
    pub from_projectile_attacks: [StatId; 5],
    pub from_spells: [StatId; 5],
    pub from_spell_projectiles: [StatId; 5],
    /// [de][para]
    pub taken_as: [[StatId; 5]; 5],
    pub hits_taken_as: [[StatId; 5]; 5],
    pub elemental_taken_as: [StatId; 5],
    pub elemental_hits_taken_as: [StatId; 5],
    // modificadores do inimigo
    pub enemy_damage: [StatId; 5],
    pub enemy_min: [StatId; 5],
    pub enemy_max: [StatId; 5],
    pub phys_skill_convert: [StatId; 5],
    pub phys_convert: [StatId; 5],
    pub phys_gain: [StatId; 5],
    pub any_gain: [StatId; 5],
    // saídas
    pub resist: [StatId; 5],
    pub resist_over_time: [StatId; 5],
    pub base_reduction: [StatId; 5],
    pub base_reduction_when_hit: [StatId; 5],
    pub reduction_max: [StatId; 5],
    pub avoid: [StatId; 5],
    pub o_pen: [StatId; 5],
    pub o_damage_mult: [StatId; 5],
    pub o_overwhelm: [StatId; 5],
    pub o_enemy_damage: [StatId; 5],
    pub o_taken_damage: [StatId; 5],
    pub o_hit_mult: [StatId; 5],
    pub o_attack_mult: [StatId; 5],
    pub o_spell_mult: [StatId; 5],
    pub o_reflect: [StatId; 5],
    pub o_dot_mult: [StatId; 5],
    pub o_flat: [StatId; 5],
    pub o_reduction: [StatId; 5],
    pub o_applied_armour: [StatId; 5],
    pub o_resist_mult: [StatId; 5],
    pub o_after_reduction: [StatId; 5],
    pub o_base_mult: [StatId; 5],
    pub o_taken_hit: [StatId; 5],
}

pub fn ids() -> &'static Ids {
    static IDS: OnceLock<Ids> = OnceLock::new();
    IDS.get_or_init(|| Ids {
        taken: each_dmg(|d| format!("{d}DamageTaken")),
        taken_when_hit: each_dmg(|d| format!("{d}DamageTakenWhenHit")),
        reflected_taken: each_dmg(|d| format!("{d}ReflectedDamageTaken")),
        taken_over_time: each_dmg(|d| format!("{d}DamageTakenOverTime")),
        ignore_resist: each_dmg(|d| format!("SelfIgnore{d}Resistance")),
        ignore_base_reduction: each_dmg(|d| format!("SelfIgnoreBase{d}DamageReduction")),
        ignore_reduction: each_dmg(|d| format!("SelfIgnore{d}DamageReduction")),
        cannot_pen: each_dmg(|d| format!("EnemyCannotPen{d}Resistance")),
        armour_not: each_dmg(|d| format!("ArmourDoesNotApplyTo{d}DamageTaken")),
        armour_applies: each_dmg(|d| format!("ArmourAppliesTo{d}DamageTaken")),
        evasion_not: each_dmg(|d| format!("EvasionDoesNotApplyTo{d}DamageTaken")),
        evasion_applies: each_dmg(|d| format!("EvasionAppliesTo{d}DamageTaken")),
        es_not: each_dmg(|d| format!("EnergyShieldDoesNotApplyTo{d}DamageTaken")),
        es_applies: each_dmg(|d| format!("EnergyShieldAppliesTo{d}DamageTaken")),
        from_attacks: each_dmg(|d| format!("{d}DamageTakenFromAttacks")),
        from_melee_attacks: each_dmg(|d| format!("{d}DamageTakenFromMeleeAttacks")),
        from_projectile_attacks: each_dmg(|d| format!("{d}DamageTakenFromProjectileAttacks")),
        from_spells: each_dmg(|d| format!("{d}DamageTakenFromSpells")),
        from_spell_projectiles: each_dmg(|d| format!("{d}DamageTakenFromSpellProjectiles")),
        taken_as: DMG.map(|from| each_dmg(|to| format!("{from}DamageTakenAs{to}"))),
        hits_taken_as: DMG.map(|from| each_dmg(|to| format!("{from}DamageFromHitsTakenAs{to}"))),
        elemental_taken_as: each_dmg(|to| format!("ElementalDamageTakenAs{to}")),
        elemental_hits_taken_as: each_dmg(|to| format!("ElementalDamageFromHitsTakenAs{to}")),
        enemy_damage: each_dmg(|d| format!("{d}Damage")),
        enemy_min: each_dmg(|d| format!("{d}Min")),
        enemy_max: each_dmg(|d| format!("{d}Max")),
        phys_skill_convert: each_dmg(|to| format!("PhysicalDamageSkillConvertTo{to}")),
        phys_convert: each_dmg(|to| format!("PhysicalDamageConvertTo{to}")),
        phys_gain: each_dmg(|to| format!("PhysicalDamageGainAs{to}")),
        any_gain: each_dmg(|to| format!("DamageGainAs{to}")),
        resist: each_dmg(|d| format!("{d}Resist")),
        resist_over_time: each_dmg(|d| format!("{d}ResistOverTime")),
        base_reduction: each_dmg(|d| format!("Base{d}DamageReduction")),
        base_reduction_when_hit: each_dmg(|d| format!("Base{d}DamageReductionWhenHit")),
        reduction_max: each_dmg(|d| format!("{d}DamageReductionMax")),
        avoid: each_dmg(|d| format!("Avoid{d}DamageChance")),
        o_pen: each_dmg(|d| format!("{d}EnemyPen")),
        o_damage_mult: each_dmg(|d| format!("{d}EnemyDamageMult")),
        o_overwhelm: each_dmg(|d| format!("{d}EnemyOverwhelm")),
        o_enemy_damage: each_dmg(|d| format!("{d}EnemyDamage")),
        o_taken_damage: each_dmg(|d| format!("{d}TakenDamage")),
        o_hit_mult: each_dmg(|d| format!("{d}TakenHitMult")),
        o_attack_mult: each_dmg(|d| format!("{d}AttackTakenHitMult")),
        o_spell_mult: each_dmg(|d| format!("{d}SpellTakenHitMult")),
        o_reflect: each_dmg(|d| format!("{d}TakenReflect")),
        o_dot_mult: each_dmg(|d| format!("{d}TakenDotMult")),
        o_flat: each_dmg(|d| format!("{d}takenFlat")),
        o_reduction: each_dmg(|d| format!("{d}DamageReduction")),
        o_applied_armour: each_dmg(|d| format!("{d}EffectiveAppliedArmour")),
        o_resist_mult: each_dmg(|d| format!("{d}ResistTakenHitMulti")),
        o_after_reduction: each_dmg(|d| format!("{d}AfterReductionTakenHitMulti")),
        o_base_mult: each_dmg(|d| format!("{d}BaseTakenHitMult")),
        o_taken_hit: each_dmg(|d| format!("{d}TakenHit")),
    })
}

/// "Taken as": [de][para] em %, para hits (`actor.damageShiftTable`).
pub fn shift_table(env: &Env, a: ActorId) -> [[f64; 5]; 5] {
    let ids = ids();
    let mut table = [[0.0f64; 5]; 5];
    for from in 0..5 {
        let mut dest_total = 0.0;
        for to in 0..5 {
            if to == from {
                continue;
            }
            let mut v = base(env, a, &[ids.taken_as[from][to], ids.hits_taken_as[from][to]]);
            if is_elemental(from) {
                v += base(env, a, &[ids.elemental_taken_as[to], ids.elemental_hits_taken_as[to]]);
            }
            table[from][to] = v;
            dest_total += v;
        }
        table[from][from] = (100.0 - dest_total).max(0.0);
    }
    table
}

pub struct Taken;

impl Module for Taken {
    fn name(&self) -> &'static str {
        "damage-taken"
    }
    fn reads(&self) -> &'static [&'static str] {
        &["Life", "Mana", "Str", "Dex", "Int", "Armour", "Evasion", "EnergyShield", "ArmourDefense",
          "MeleeEvadeChance", "ProjectileEvadeChance", "SpellEvadeChance", "SpellProjectileEvadeChance",
          "EffectiveAttackDodgeChance", "EffectiveSpellDodgeChance", "AvoidAllDamageFromHitsChance", "AvoidProjectilesChance",
          "AvoidPhysicalDamageChance", "AvoidLightningDamageChance", "AvoidColdDamageChance", "AvoidFireDamageChance", "AvoidChaosDamageChance",
          "CritExtraDamageReduction", "ImpaleAvoidChance", "DeflectChance", "DeflectEffect",
          "EffectiveSpellSuppressionChance", "SpellSuppressionEffect",
          "PhysicalResist", "FireResist", "ColdResist", "LightningResist", "ChaosResist",
          "FireResistOverTime", "ColdResistOverTime", "LightningResistOverTime", "ChaosResistOverTime",
          "BasePhysicalDamageReduction", "BaseLightningDamageReduction", "BaseColdDamageReduction", "BaseFireDamageReduction", "BaseChaosDamageReduction",
          "BasePhysicalDamageReductionWhenHit", "BaseLightningDamageReductionWhenHit", "BaseColdDamageReductionWhenHit", "BaseFireDamageReductionWhenHit", "BaseChaosDamageReductionWhenHit",
          "PhysicalDamageReductionMax", "LightningDamageReductionMax", "ColdDamageReductionMax", "FireDamageReductionMax", "ChaosDamageReductionMax"]
    }
    fn writes(&self) -> &'static [&'static str] {
        &["MeleeNotHitChance", "ProjectileNotHitChance", "SpellNotHitChance", "SpellProjectileNotHitChance", "UntypedNotHitChance",
          "AverageNotHitChance", "AverageEvadeChance", "ConfiguredNotHitChance", "ConfiguredEvadeChance",
          "EnemyCritChance", "EnemyCritEffect", "totalEnemyDamage", "totalEnemyDamageIn", "totalTakenDamage", "totalTakenHit",
          "AttackTakenHitMult", "SpellTakenHitMult",
          "PhysicalEnemyPen", "LightningEnemyPen", "ColdEnemyPen", "FireEnemyPen", "ChaosEnemyPen",
          "PhysicalEnemyDamageMult", "LightningEnemyDamageMult", "ColdEnemyDamageMult", "FireEnemyDamageMult", "ChaosEnemyDamageMult",
          "PhysicalEnemyOverwhelm", "LightningEnemyOverwhelm", "ColdEnemyOverwhelm", "FireEnemyOverwhelm", "ChaosEnemyOverwhelm",
          "PhysicalEnemyDamage", "LightningEnemyDamage", "ColdEnemyDamage", "FireEnemyDamage", "ChaosEnemyDamage",
          "PhysicalTakenDamage", "LightningTakenDamage", "ColdTakenDamage", "FireTakenDamage", "ChaosTakenDamage",
          "PhysicalTakenHitMult", "LightningTakenHitMult", "ColdTakenHitMult", "FireTakenHitMult", "ChaosTakenHitMult",
          "PhysicalAttackTakenHitMult", "LightningAttackTakenHitMult", "ColdAttackTakenHitMult", "FireAttackTakenHitMult", "ChaosAttackTakenHitMult",
          "PhysicalSpellTakenHitMult", "LightningSpellTakenHitMult", "ColdSpellTakenHitMult", "FireSpellTakenHitMult", "ChaosSpellTakenHitMult",
          "PhysicalTakenReflect", "LightningTakenReflect", "ColdTakenReflect", "FireTakenReflect", "ChaosTakenReflect",
          "PhysicalTakenDotMult", "LightningTakenDotMult", "ColdTakenDotMult", "FireTakenDotMult", "ChaosTakenDotMult",
          "PhysicaltakenFlat", "LightningtakenFlat", "ColdtakenFlat", "FiretakenFlat", "ChaostakenFlat",
          "PhysicalDamageReduction", "LightningDamageReduction", "ColdDamageReduction", "FireDamageReduction", "ChaosDamageReduction",
          "PhysicalEffectiveAppliedArmour", "LightningEffectiveAppliedArmour", "ColdEffectiveAppliedArmour", "FireEffectiveAppliedArmour", "ChaosEffectiveAppliedArmour",
          "PhysicalResistTakenHitMulti", "LightningResistTakenHitMulti", "ColdResistTakenHitMulti", "FireResistTakenHitMulti", "ChaosResistTakenHitMulti",
          "PhysicalAfterReductionTakenHitMulti", "LightningAfterReductionTakenHitMulti", "ColdAfterReductionTakenHitMulti", "FireAfterReductionTakenHitMulti", "ChaosAfterReductionTakenHitMulti",
          "PhysicalBaseTakenHitMult", "LightningBaseTakenHitMult", "ColdBaseTakenHitMult", "FireBaseTakenHitMult", "ChaosBaseTakenHitMult",
          "PhysicalTakenHit", "LightningTakenHit", "ColdTakenHit", "FireTakenHit", "ChaosTakenHit",
          "StunThreshold", "StunAvoidChance", "StunDuration", "BlockDuration", "InterruptStunAvoidChance", "SelfStunChance"]
    }
    fn run(&self, env: &mut Env, a: ActorId) {
        let ids = ids();
        let enemy = env.enemy;
        let cat = category(env);
        let g = |env: &Env, s: StatId| env.get(a, s).unwrap_or(0.0);

        // Chance de não ser atingido
        let mut configured_evade = 0.0;
        if cat != Category::DamageOverTime {
            let worst_of = cfg_num(env, "EHPUnluckyWorstOf").unwrap_or(1.0);
            let attack_dodge = g(env, stat!("EffectiveAttackDodgeChance"));
            let spell_dodge = g(env, stat!("EffectiveSpellDodgeChance"));
            let avoid_all = g(env, stat!("AvoidAllDamageFromHitsChance"));
            let specific = ids.avoid.iter().any(|&s| g(env, s) > 0.0);
            let avoid_proj = if specific { 0.0 } else { g(env, stat!("AvoidProjectilesChance")) };
            let (me, pe, se, spe) = (g(env, stat!("MeleeEvadeChance")), g(env, stat!("ProjectileEvadeChance")), g(env, stat!("SpellEvadeChance")), g(env, stat!("SpellProjectileEvadeChance")));
            let melee = 100.0 - (1.0 - me / 100.0) * (1.0 - attack_dodge / 100.0) * (1.0 - avoid_all / 100.0) * 100.0;
            let projectile = 100.0 - (1.0 - pe / 100.0) * (1.0 - attack_dodge / 100.0) * (1.0 - avoid_all / 100.0) * (1.0 - avoid_proj / 100.0) * 100.0;
            let spell = 100.0 - (1.0 - se / 100.0) * (1.0 - spell_dodge / 100.0) * (1.0 - avoid_all / 100.0) * 100.0;
            let spell_projectile = 100.0 - (1.0 - spe / 100.0) * (1.0 - spell_dodge / 100.0) * (1.0 - avoid_all / 100.0) * (1.0 - avoid_proj / 100.0) * 100.0;
            let untyped = 100.0 - (1.0 - avoid_all / 100.0) * 100.0;
            let average = (melee + projectile + spell + spell_projectile) / 4.0;
            // (sic) o PoB soma NotHitChance de spell na média de evade.
            let average_evade = (me + pe + spell + spell_projectile) / 4.0;
            let (mut not_hit, mut evade) = match cat {
                Category::Melee => (melee, me),
                Category::Projectile => (projectile, pe),
                Category::Spell => (spell, se),
                Category::SpellProjectile => (spell_projectile, spe),
                Category::Untyped => (untyped, 0.0),
                _ => (average, average_evade),
            };
            if worst_of > 1.0 {
                not_hit = not_hit / 100.0 * not_hit;
                evade = evade / 100.0 * evade;
                if worst_of == 4.0 {
                    not_hit = not_hit / 100.0 * not_hit;
                    evade = evade / 100.0 * evade;
                }
            }
            configured_evade = evade;
            env.set(a, stat!("MeleeNotHitChance"), melee);
            env.set(a, stat!("ProjectileNotHitChance"), projectile);
            env.set(a, stat!("SpellNotHitChance"), spell);
            env.set(a, stat!("SpellProjectileNotHitChance"), spell_projectile);
            env.set(a, stat!("UntypedNotHitChance"), untyped);
            env.set(a, stat!("AverageNotHitChance"), average);
            env.set(a, stat!("AverageEvadeChance"), average_evade);
            env.set(a, stat!("ConfiguredNotHitChance"), not_hit);
            env.set(a, stat!("ConfiguredEvadeChance"), evade);
        }

        // Dano do inimigo
        let mut enemy_damage = [0.0f64; 5];
        let mut total_in = 0.0;
        let enemy_mult = |env: &Env, i: usize| {
            if is_elemental(i) {
                modf(env, enemy, &[stat!("Damage"), ids.enemy_damage[i], stat!("ElementalDamage")])
            } else {
                modf(env, enemy, &[stat!("Damage"), ids.enemy_damage[i]])
            }
        };
        if cat == Category::DamageOverTime {
            for i in 0..5 {
                let m = enemy_mult(env, i);
                env.set(a, ids.o_pen[i], 0.0);
                env.set(a, ids.o_damage_mult[i], m);
                env.set(a, ids.o_overwhelm[i], 0.0);
            }
        } else {
            let crit_chance = if flag(env, enemy, stat!("NeverCrit")) {
                0.0
            } else if flag(env, enemy, stat!("AlwaysCrit")) {
                100.0
            } else {
                let b = over(env, a, &[stat!("enemyCritChance")]).or_else(|| cfg_num(env, "enemyCritChance")).unwrap_or(5.0);
                (b * (1.0 + inc(env, a, &[stat!("EnemyCritChance")]) / 100.0 + inc(env, enemy, &[stat!("CritChance")]) / 100.0) * (1.0 - configured_evade / 100.0))
                    .min(100.0)
                    .max(0.0)
            };
            let crit_chance = if flag(env, a, stat!("EnemyUnluckyCrit")) { crit_chance / 100.0 * crit_chance } else { crit_chance };
            let crit_default = env.data.monster.monster.get("base_critical_hit_damage_bonus").copied().unwrap_or(30.0);
            // calcLib.mod(enemyDB, { flags = ModFlag.Hit }, "CritMultiplier"): o produto é lido com a flag Hit
            // ("Hits against you have N% reduced Critical Damage Bonus" é um EnemyModifier com essa flag).
            let had_hit = !env.skill_flags.insert("Hit".to_string());
            let crit_mod = modf(env, enemy, &[stat!("CritMultiplier")]);
            if !had_hit {
                env.skill_flags.remove("Hit");
            }
            let crit_damage = ((cfg_num(env, "enemyCritDamage").unwrap_or(crit_default) + base(env, enemy, &[stat!("CritMultiplier")])) * crit_mod).max(0.0);
            let crit_effect = 1.0 + crit_chance / 100.0 * (crit_damage / 100.0) * (1.0 - g(env, stat!("CritExtraDamageReduction")) / 100.0);
            env.set(a, stat!("EnemyCritChance"), crit_chance);
            env.set(a, stat!("EnemyCritEffect"), crit_effect);

            let (default_damage, default_chaos, default_pen) = enemy_defaults(env);
            let preset = boss(env);
            const KEYS: [(&str, &str, &str); 5] = [
                ("enemyPhysicalDamage", "enemyPhysicalPen", "enemyPhysicalOverwhelm"),
                ("enemyLightningDamage", "enemyLightningPen", "enemyLightningOverwhelm"),
                ("enemyColdDamage", "enemyColdPen", "enemyColdOverwhelm"),
                ("enemyFireDamage", "enemyFirePen", "enemyFireOverwhelm"),
                ("enemyChaosDamage", "enemyChaosPen", "enemyChaosOverwhelm"),
            ];
            // Dano convertido/ganho a partir do físico do inimigo: [para] = dano físico × %.
            let mut from_physical: [Option<f64>; 5] = [None; 5];
            let extra_overwhelm = base(env, enemy, &[stat!("PhysicalOverwhelm")]) + base(env, a, &[stat!("EnemyPhysicalOverwhelm")]);
            for i in 0..5 {
                let mult = enemy_mult(env, i);
                let mut damage = cfg_num(env, KEYS[i].0).unwrap_or(if i == 4 { default_chaos } else { default_damage });
                let pen = cfg_num(env, KEYS[i].1).unwrap_or(if is_elemental(i) && matches!(preset, Boss::Pinnacle | Boss::Uber) { default_pen } else { 0.0 });
                let overwhelm = cfg_num(env, KEYS[i].2).unwrap_or(0.0) + extra_overwhelm;
                damage += (base(env, enemy, &[ids.enemy_min[i]]) + base(env, enemy, &[ids.enemy_max[i]])) / 2.0;

                let mut conversion_total = 0.0;
                if i == 0 {
                    let mut skill = [0.0f64; 5];
                    let mut global = [0.0f64; 5];
                    let (mut total_skill, mut total) = (0.0, 0.0);
                    for t in 0..5 {
                        skill[t] = base(env, enemy, &[ids.phys_skill_convert[t]]);
                        global[t] = base(env, enemy, &[ids.phys_convert[t]]);
                        total_skill += skill[t];
                        total += global[t];
                    }
                    if total_skill > 100.0 {
                        let k = 100.0 / total_skill;
                        total_skill *= k;
                        total = 0.0;
                        for t in 0..5 {
                            skill[t] *= k;
                            global[t] = 0.0;
                        }
                    } else if total + total_skill > 100.0 {
                        let k = (100.0 - total_skill) / total;
                        total *= k;
                        for t in 0..5 {
                            global[t] *= k;
                        }
                    }
                    conversion_total = total + total_skill;
                    for t in 0..5 {
                        let gain = (base(env, enemy, &[ids.phys_gain[t], ids.any_gain[t]]) + skill[t] + global[t]) / 100.0;
                        if gain > 0.0 {
                            from_physical[t] = Some(damage * gain);
                        }
                    }
                }

                total_in += damage;
                let mut out = damage * (1.0 - conversion_total / 100.0) * mult * crit_effect;
                if let Some(converted) = from_physical[i] {
                    // (sic) o PoB lista o nome do tipo de origem e, para o próprio físico, conta "PhysicalDamage" duas vezes.
                    let m = if is_elemental(i) {
                        modf(env, enemy, &[stat!("Damage"), ids.enemy_damage[i], ids.enemy_damage[0], stat!("ElementalDamage")])
                    } else {
                        modf(env, enemy, &[stat!("Damage"), ids.enemy_damage[i], ids.enemy_damage[0]])
                    };
                    out += converted * m * crit_effect;
                }
                enemy_damage[i] = out;
                env.set(a, ids.o_pen[i], pen);
                env.set(a, ids.o_damage_mult[i], mult);
                env.set(a, ids.o_overwhelm[i], overwhelm);
            }
        }
        let total_enemy: f64 = enemy_damage.iter().sum();
        env.set(a, stat!("totalEnemyDamage"), total_enemy);
        env.set(a, stat!("totalEnemyDamageIn"), total_in);
        for i in 0..5 {
            env.set(a, ids.o_enemy_damage[i], enemy_damage[i]);
        }

        // "Damage taken as"
        let shift = shift_table(env, a);
        let mut taken_damage = [0.0f64; 5];
        for i in 0..5 {
            taken_damage[i] = enemy_damage[i] * shift[i][i] / 100.0;
        }
        for from in 0..5 {
            for to in 0..5 {
                if from != to {
                    taken_damage[to] += enemy_damage[from] * shift[from][to] / 100.0;
                }
            }
        }
        for i in 0..5 {
            env.set(a, ids.o_taken_damage[i], taken_damage[i]);
        }
        env.set(a, stat!("totalTakenDamage"), taken_damage.iter().sum());

        // Multiplicadores de dano recebido (hit, ataque/spell, refletido, contínuo)
        let dt = stat!("DamageTaken");
        let mut hit_mult = [0.0f64; 5];
        let mut attack_mult = [0.0f64; 5];
        let mut spell_mult = [0.0f64; 5];
        let mut reflect_mult = [0.0f64; 5];
        for i in 0..5 {
            let el = is_elemental(i);
            let mut base_inc = inc(env, a, &[dt, ids.taken[i]]);
            let mut base_more = more(env, a, &[dt, ids.taken[i]]);
            if el {
                base_inc += inc(env, a, &[stat!("ElementalDamageTaken")]);
                base_more *= more(env, a, &[stat!("ElementalDamageTaken")]);
            }
            let wh = [stat!("DamageTakenWhenHit"), ids.taken_when_hit[i]];
            let mut taken_inc = base_inc + inc(env, a, &wh);
            let mut taken_more = base_more * more(env, a, &wh);
            if el {
                taken_inc += inc(env, a, &[stat!("ElementalDamageTakenWhenHit")]);
                taken_more *= more(env, a, &[stat!("ElementalDamageTakenWhenHit")]);
            }
            hit_mult[i] = ((1.0 + taken_inc / 100.0) * taken_more).max(0.0);
            attack_mult[i] = ((1.0 + (taken_inc + inc(env, a, &[stat!("AttackDamageTaken")])) / 100.0) * taken_more * more(env, a, &[stat!("AttackDamageTaken")])).max(0.0);
            spell_mult[i] = ((1.0 + (taken_inc + inc(env, a, &[stat!("SpellDamageTaken")])) / 100.0) * taken_more * more(env, a, &[stat!("SpellDamageTaken")])).max(0.0);
            let rf = [stat!("ReflectedDamageTaken"), ids.reflected_taken[i]];
            let mut r_inc = taken_inc + inc(env, a, &rf);
            let mut r_more = taken_more * more(env, a, &rf);
            if el {
                r_inc += inc(env, a, &[stat!("ElementalReflectedDamageTaken")]);
                r_more *= more(env, a, &[stat!("ElementalReflectedDamageTaken")]);
            }
            reflect_mult[i] = ((1.0 + r_inc / 100.0) * r_more).max(0.0);

            let ot = [stat!("DamageTakenOverTime"), ids.taken_over_time[i]];
            let mut d_inc = base_inc + inc(env, a, &ot);
            let mut d_more = base_more * more(env, a, &ot);
            if el {
                d_inc += inc(env, a, &[stat!("ElementalDamageTakenOverTime")]);
                d_more *= more(env, a, &[stat!("ElementalDamageTakenOverTime")]);
            }
            let resist = if flag(env, a, ids.ignore_resist[i]) { 0.0 } else { env.get(a, ids.resist_over_time[i]).unwrap_or_else(|| g(env, ids.resist[i])) };
            let reduction = if flag(env, a, ids.ignore_base_reduction[i]) { 0.0 } else { g(env, ids.base_reduction[i]) };
            let dot = ((1.0 - resist / 100.0) * (1.0 - reduction / 100.0) * (1.0 + d_inc / 100.0) * d_more).max(0.0);
            env.set(a, ids.o_attack_mult[i], attack_mult[i]);
            env.set(a, ids.o_spell_mult[i], spell_mult[i]);
            env.set(a, ids.o_reflect[i], reflect_mult[i]);
            env.set(a, ids.o_dot_mult[i], dot);
        }
        // No PoB estes dois campos sem tipo ficam com o valor do último tipo (Chaos).
        env.set(a, stat!("AttackTakenHitMult"), attack_mult[4]);
        env.set(a, stat!("SpellTakenHitMult"), spell_mult[4]);

        // Hit recebido por tipo
        let armour = g(env, stat!("Armour"));
        let evasion = g(env, stat!("Evasion"));
        let es = g(env, stat!("EnergyShield"));
        let armour_defense = g(env, stat!("ArmourDefense"));
        let ratio = misc(env, "ArmourRatio", 10.0);
        // ImpaleChance do inimigo: o PoB filtra por ModFlag.Attack; o motor ainda não tem flags de mod.
        let impale_chance = base(env, enemy, &[stat!("ImpaleChance")]) * (if cat == Category::Average { 0.5 } else { 1.0 }) * (1.0 - g(env, stat!("ImpaleAvoidChance")));
        let suppression = g(env, stat!("EffectiveSpellSuppressionChance"));
        let suppression_effect = g(env, stat!("SpellSuppressionEffect"));
        let deflect_mult = if g(env, stat!("DeflectChance")) == 100.0 { 1.0 - g(env, stat!("DeflectEffect")) / 100.0 } else { 1.0 };
        let mut total_hit = 0.0;
        let mut physical_hit = 0.0;
        for i in 0..5 {
            let el = is_elemental(i);
            let ignore_resist = flag(env, a, ids.ignore_resist[i]);
            let resist = if ignore_resist { 0.0 } else { g(env, ids.resist[i]) };
            let reduction = if flag(env, a, ids.ignore_base_reduction[i]) { 0.0 } else { g(env, ids.base_reduction_when_hit[i]) };
            let pen = if ignore_resist || flag(env, a, ids.cannot_pen[i]) { 0.0 } else { g(env, ids.o_pen[i]) };
            let overwhelm = if flag(env, a, ids.ignore_reduction[i]) { 0.0 } else { g(env, ids.o_overwhelm[i]) };
            let damage = taken_damage[i];
            let mut impale = if impale_chance > 0.0 && i == 0 { damage * misc(env, "ImpaleStoredDamageBase", 0.1) } else { 0.0 };
            let reduction_max = g(env, ids.reduction_max[i]);

            // O PoB cria "ArmourAppliesToPhysicalDamageTaken" = 100 no próprio cálculo.
            let mut armour_applies = if flag(env, a, ids.armour_not[i]) { 0.0 } else { base(env, a, &[ids.armour_applies[i]]) + if i == 0 { 100.0 } else { 0.0 } };
            if el && !flag(env, a, stat!("ArmourDoesNotApplyToElementalDamageTaken")) {
                armour_applies += base(env, a, &[stat!("ArmourAppliesToElementalDamageTaken")]);
            }
            let mut applied = (armour * armour_applies / 100.0) * (1.0 + armour_defense);
            let evasion_applies = if flag(env, a, ids.evasion_not[i]) { 0.0 } else { base(env, a, &[ids.evasion_applies[i]]) };
            let es_applies = if flag(env, a, ids.es_not[i]) { 0.0 } else { base(env, a, &[ids.es_applies[i]]) };
            if evasion_applies > 0.0 {
                applied += (evasion * evasion_applies / 100.0).max(0.0);
            }
            if es_applies > 0.0 {
                applied += (es * es_applies / 100.0).max(0.0);
            }

            let res_mult = 1.0 - (if resist > 0.0 { (resist - pen).max(0.0) } else { resist }) / 100.0;
            let mut flat = base(env, a, &[dt, ids.taken[i], stat!("DamageTakenWhenHit"), ids.taken_when_hit[i]]);
            match cat {
                Category::Melee => flat += base(env, a, &[stat!("DamageTakenFromAttacks"), ids.from_attacks[i], ids.from_melee_attacks[i]]),
                Category::Projectile => flat += base(env, a, &[stat!("DamageTakenFromAttacks"), ids.from_attacks[i], ids.from_projectile_attacks[i]]),
                Category::Spell | Category::SpellProjectile => flat += base(env, a, &[stat!("DamageTakenFromSpells"), ids.from_spells[i], ids.from_spell_projectiles[i]]),
                Category::Average => {
                    flat += base(env, a, &[stat!("DamageTakenFromAttacks"), ids.from_attacks[i]]) / 2.0
                        + base(env, a, &[ids.from_projectile_attacks[i]]) / 4.0
                        + base(env, a, &[stat!("DamageTakenFromSpells"), ids.from_spells[i]]) / 2.0
                        + base(env, a, &[stat!("DamageTakenFromSpellProjectiles"), ids.from_spell_projectiles[i]]) / 4.0
                }
                _ => {}
            }
            let (mut armour_reduct, mut impale_armour_reduct) = (0.0, 0.0);
            if applied > 0.0 {
                armour_reduct = round(armour_reduction_f(applied, damage, ratio)).min(reduction_max);
                if impale > 0.0 {
                    impale_armour_reduct = round(armour_reduction_f(applied, impale, ratio)).min(reduction_max);
                }
            }
            let total_reduct = (armour_reduct + reduction).min(reduction_max);
            let reduct_mult = 1.0 - (total_reduct - overwhelm).min(reduction_max).max(0.0) / 100.0;
            if impale > 0.0 {
                impale = impale * res_mult * (1.0 - ((impale_armour_reduct + reduction).min(reduction_max) - overwhelm).min(reduction_max).max(0.0) / 100.0);
                impale = impale * impale_chance / 100.0 * 5.0 * reflect_mult[i];
            }
            let (taken_mult, suppress_mult) = match cat {
                Category::Melee | Category::Projectile => (attack_mult[i], 1.0),
                Category::Spell | Category::SpellProjectile => (spell_mult[i], if suppression == 100.0 { 1.0 - suppression_effect / 100.0 } else { 1.0 }),
                Category::Average => ((spell_mult[i] + attack_mult[i]) / 2.0, if suppression == 100.0 { 1.0 - suppression_effect / 100.0 / 2.0 } else { 1.0 }),
                _ => (hit_mult[i], 1.0),
            };
            let after = taken_mult * suppress_mult * deflect_mult;
            let base_mult = res_mult * reduct_mult;
            let hit = (damage * base_mult + flat).max(0.0) * after + impale;
            total_hit += hit;
            if i == 0 {
                physical_hit = hit;
            }
            env.set(a, ids.o_flat[i], flat);
            env.set(a, ids.o_reduction[i], 100.0 - reduct_mult * 100.0);
            env.set(a, ids.o_applied_armour[i], applied);
            env.set(a, ids.o_resist_mult[i], res_mult);
            env.set(a, ids.o_after_reduction[i], after);
            env.set(a, ids.o_base_mult[i], base_mult * after);
            env.set(a, ids.o_taken_hit[i], hit);
            env.set(a, ids.o_hit_mult[i], if damage > 0.0 { hit / damage } else { 0.0 });
        }
        env.set(a, stat!("totalTakenHit"), total_hit);

        // Stun
        let life = g(env, stat!("Life"));
        let mut threshold_base = if flag(env, a, stat!("StunThresholdBasedOnEnergyShieldInsteadOfLife")) {
            es * base(env, a, &[stat!("StunThresholdEnergyShieldPercent")]) / 100.0
        } else if flag(env, a, stat!("StunThresholdBasedOnManaInsteadOfLife")) {
            g(env, stat!("Mana")) * base(env, a, &[stat!("StunThresholdManaPercent")]) / 100.0
        } else if flag(env, a, stat!("ChaosInoculation")) {
            base(env, a, &[stat!("Life")])
        } else {
            life
        };
        if flag(env, a, stat!("AddESToStunThreshold")) {
            threshold_base += es * base(env, a, &[stat!("ESToStunThresholdPercent")]) / 100.0;
        }
        let st = stat!("StunThreshold");
        let threshold = (threshold_base + base(env, a, &[st]) + percent_stat(env, a, "StunThreshold")) * (1.0 + inc(env, a, &[st]) / 100.0) * more(env, a, &[st]);
        let mut not_avoid = if flag(env, a, stat!("StunImmune")) { 0.0 } else { 100.0 - base(env, a, &[stat!("AvoidStun")]).min(100.0) };
        if es > total_hit && !flag(env, a, stat!("EnergyShieldProtectsMana")) {
            not_avoid *= 0.5;
        }
        let avoid = 100.0 - not_avoid;
        env.set(a, st, threshold);
        env.set(a, stat!("StunAvoidChance"), avoid);
        if avoid >= 100.0 {
            env.set(a, stat!("StunDuration"), 0.0);
            env.set(a, stat!("BlockDuration"), 0.0);
        } else {
            let tick = misc(env, "ServerTickRate", 1.0 / 0.033);
            let duration = 1.0 + inc(env, a, &[stat!("StunDuration")]) / 100.0;
            let base_duration = misc(env, "StunBaseDuration", 0.5);
            let recovery = 1.0 + inc(env, a, &[stat!("StunRecovery")]) / 100.0;
            let block_recovery = 1.0 + inc(env, a, &[stat!("StunRecovery"), stat!("BlockRecovery")]) / 100.0;
            env.set(a, stat!("StunDuration"), (base_duration * duration / recovery * tick).ceil() / tick);
            env.set(a, stat!("BlockDuration"), (base_duration * duration / block_recovery * tick).ceil() / tick);
        }
        let v = base(env, a, &[stat!("AvoidInterruptStun")]).min(100.0);
        env.set(a, stat!("InterruptStunAvoidChance"), v);
        let mut effective = total_hit + physical_hit * 0.25;
        let phys_stun = misc(env, "PhysicalStunMult", 1.0);
        if cat != Category::Average {
            effective = effective * phys_stun * (1.0 + misc(env, "MeleeStunMult", 0.33) * 3.0) / 4.0;
        } else {
            // (sic) no PoB o segundo ramo testa ~= "Melee" depois de ~= "Average".
            effective *= phys_stun;
        }
        let chance = (misc(env, "StunBaseMult", 200.0) * effective / threshold).min(100.0);
        let self_stun = (if chance >= misc(env, "MinStunChanceNeeded", 15.0) { chance } else { 0.0 }) * not_avoid / 100.0;
        env.set(a, stat!("SelfStunChance"), self_stun);
    }
}
