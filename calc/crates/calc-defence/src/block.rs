//! Bloqueio, supressão de spell, dodge, redução de dano base, avoidance e limiares de ailment.
//! Porta os trechos "Block", "Dodge", "Damage Reduction" e "damage avoidances" de `calcs.defence`
//! (PoB `Modules/CalcDefence.lua`). O bloqueio base do escudo é do item, que o motor ainda não tem: entra 0
//! (ou `ReplaceShieldBlock`).
use crate::db::{apply_luck, base, cfg_num, flag, inc, max_mod, misc, modf, more, over, percent_stat, round};
use calc_core::{stat, ActorId, Env, Module, StatId};
use std::sync::OnceLock;

/// Ordem do PoB (`dmgTypeList`).
pub const DMG: [&str; 5] = ["Physical", "Lightning", "Cold", "Fire", "Chaos"];

pub fn is_elemental(i: usize) -> bool {
    (1..=3).contains(&i)
}

pub fn each_dmg(f: impl Fn(&str) -> String) -> [StatId; 5] {
    DMG.map(|d| StatId::of(&f(d)))
}

struct Ids {
    reduction: [StatId; 5],
    reduction_max: [StatId; 5],
    reduction_when_hit: [StatId; 5],
    base_reduction: [StatId; 5],
    base_reduction_when_hit: [StatId; 5],
    avoid: [StatId; 5],
}

fn ids() -> &'static Ids {
    static IDS: OnceLock<Ids> = OnceLock::new();
    IDS.get_or_init(|| Ids {
        reduction: each_dmg(|d| format!("{d}DamageReduction")),
        reduction_max: each_dmg(|d| format!("{d}DamageReductionMax")),
        reduction_when_hit: each_dmg(|d| format!("{d}DamageReductionWhenHit")),
        base_reduction: each_dmg(|d| format!("Base{d}DamageReduction")),
        base_reduction_when_hit: each_dmg(|d| format!("Base{d}DamageReductionWhenHit")),
        avoid: each_dmg(|d| format!("Avoid{d}DamageChance")),
    })
}

pub struct Block;

impl Module for Block {
    fn name(&self) -> &'static str {
        "block-avoidance"
    }
    fn reads(&self) -> &'static [&'static str] {
        &["Life", "Mana", "Str", "Dex", "Int", "ChaosResistTotal", "EnergyShield", "Armour", "Evasion"]
    }
    fn writes(&self) -> &'static [&'static str] {
        &["BlockChanceMax", "BlockChance", "BlockChanceOverCap", "ProjectileBlockChance",
          "SpellBlockChanceMax", "SpellBlockChance", "SpellBlockChanceOverCap", "SpellProjectileBlockChance",
          "EffectiveBlockChance", "EffectiveProjectileBlockChance", "EffectiveSpellBlockChance",
          "EffectiveSpellProjectileBlockChance", "EffectiveAverageBlockChance", "BlockEffect", "DamageTakenOnBlock",
          "ShieldBlockChance",
          "SpellSuppressionChance", "SpellSuppressionEffect", "EffectiveSpellSuppressionChance", "SpellSuppressionChanceOverCap",
          "AttackDodgeChance", "EffectiveAttackDodgeChance", "SpellDodgeChance", "EffectiveSpellDodgeChance",
          "AttackDodgeChanceOverCap", "SpellDodgeChanceOverCap",
          "DamageReductionMax",
          "PhysicalDamageReductionMax", "LightningDamageReductionMax", "ColdDamageReductionMax", "FireDamageReductionMax", "ChaosDamageReductionMax",
          "BasePhysicalDamageReduction", "BaseLightningDamageReduction", "BaseColdDamageReduction", "BaseFireDamageReduction", "BaseChaosDamageReduction",
          "BasePhysicalDamageReductionWhenHit", "BaseLightningDamageReductionWhenHit", "BaseColdDamageReductionWhenHit", "BaseFireDamageReductionWhenHit", "BaseChaosDamageReductionWhenHit",
          "AvoidPhysicalDamageChance", "AvoidLightningDamageChance", "AvoidColdDamageChance", "AvoidFireDamageChance", "AvoidChaosDamageChance",
          "AvoidProjectilesChance", "AvoidAllDamageFromHitsChance", "CritExtraDamageReduction", "AilmentThreshold",
          "ImpaleAvoidChance"]
    }
    fn run(&self, env: &mut Env, a: ActorId) {
        let ids = ids();
        let enemy = env.enemy;
        let bc = stat!("BlockChance");
        let bcm = stat!("BlockChanceMax");
        let cap = misc(env, "BlockChanceCap", 90.0);

        // Block
        let max_over = over(env, a, &[bcm]);
        let block_max = if flag(env, a, stat!("MaxBlockChanceModsApplyMaxResist")) {
            max_over.unwrap_or_else(|| base(env, a, &[stat!("BaseBlockChanceMax")]))
        } else {
            max_over.unwrap_or_else(|| base(env, a, &[stat!("BaseBlockChanceMax")]) + base(env, a, &[bcm])).min(cap)
        };
        // armourData.BlockChance do escudo: a parte Itens o entrega como `Base` em `ShieldBlockChance` (CONTRATO.md).
        let shield_block = base(env, a, &[stat!("ShieldBlockChance")]);
        let base_block = over(env, a, &[stat!("ReplaceShieldBlock")]).unwrap_or(shield_block);
        let n = inc(env, a, &[bc]);
        let m = more(env, a, &[bc]);
        let (mut block, block_over) = if flag(env, a, stat!("MaxBlockIfNotBlockedRecently")) {
            (block_max, 0.0)
        } else {
            let total = round((base_block + base(env, a, &[bc])) * (1.0 + n / 100.0) * m);
            (total.min(block_max), (total - block_max).max(0.0))
        };
        let mut projectile = (block + base(env, a, &[stat!("ProjectileBlockChance")]) * modf(env, a, &[bc])).min(block_max);
        let spell_max = if flag(env, a, stat!("SpellBlockChanceMaxIsBlockChanceMax")) {
            block_max
        } else {
            max_over
                .unwrap_or_else(|| base(env, a, &[stat!("BaseSpellBlockChanceMax")]) + base(env, a, &[stat!("SpellBlockChanceMax")]) + base(env, a, &[bcm]))
                .min(cap)
        };
        let (mut spell, mut spell_projectile, spell_over);
        if flag(env, a, stat!("MaxSpellBlockIfNotBlockedRecently")) {
            spell = spell_max;
            spell_projectile = spell_max;
            spell_over = 0.0;
        } else if flag(env, a, stat!("SpellBlockChanceIsBlockChance")) {
            spell = block;
            spell_projectile = projectile;
            spell_over = block_over;
        } else {
            let total = round(block + base(env, a, &[stat!("SpellBlockChance")]) * (1.0 + n / 100.0) * m);
            spell = total.min(spell_max);
            spell_over = (total - spell_max).max(0.0);
            let sp = (spell + base(env, a, &[stat!("ProjectileSpellBlockChance")]) * modf(env, a, &[stat!("SpellBlockChance")])).min(spell_max);
            spell_projectile = sp.max(projectile).max(0.0);
        }
        let unblockable = flag(env, enemy, stat!("CannotBeBlocked"));
        if flag(env, a, stat!("CannotBlockAttacks")) || unblockable {
            block = 0.0;
            projectile = 0.0;
        }
        if flag(env, a, stat!("CannotBlockSpells")) || unblockable {
            spell = 0.0;
            spell_projectile = 0.0;
        }
        env.set(a, stat!("ShieldBlockChance"), shield_block);
        env.set(a, bcm, block_max);
        env.set(a, bc, block);
        env.set(a, stat!("BlockChanceOverCap"), block_over);
        env.set(a, stat!("ProjectileBlockChance"), projectile);
        env.set(a, stat!("SpellBlockChanceMax"), spell_max);
        env.set(a, stat!("SpellBlockChance"), spell);
        env.set(a, stat!("SpellBlockChanceOverCap"), spell_over);
        env.set(a, stat!("SpellProjectileBlockChance"), spell_projectile);

        // Chances efetivas (modo "effective" do PoB), com sorte/azar e a config "EHPUnluckyWorstOf".
        let worst_of = cfg_num(env, "EHPUnluckyWorstOf").unwrap_or(1.0);
        let reduce = base(env, enemy, &[stat!("reduceEnemyBlock")]);
        let kinds = [
            (block, stat!("EffectiveBlockChance"), stat!("BlockChanceIsLucky"), stat!("BlockChanceIsUnlucky")),
            (projectile, stat!("EffectiveProjectileBlockChance"), stat!("ProjectileBlockChanceIsLucky"), stat!("ProjectileBlockChanceIsUnlucky")),
            (spell, stat!("EffectiveSpellBlockChance"), stat!("SpellBlockChanceIsLucky"), stat!("SpellBlockChanceIsUnlucky")),
            (spell_projectile, stat!("EffectiveSpellProjectileBlockChance"), stat!("SpellProjectileBlockChanceIsLucky"), stat!("SpellProjectileBlockChanceIsUnlucky")),
        ];
        let mut average = 0.0;
        for (chance, out, lucky, unlucky) in kinds {
            let luck = (if flag(env, a, lucky) { 2.0 } else { 1.0 }) / (if flag(env, a, unlucky) { 2.0 } else { 1.0 }) / worst_of;
            let eff = apply_luck((chance - reduce).max(0.0), luck);
            average += eff / 4.0;
            env.set(a, out, eff);
        }
        env.set(a, stat!("EffectiveAverageBlockChance"), average);
        let block_effect = 100.0 - base(env, a, &[stat!("BlockEffect")]);
        env.set(a, stat!("BlockEffect"), block_effect);
        if block_effect != 0.0 {
            env.set(a, stat!("DamageTakenOnBlock"), 100.0 - block_effect);
        }

        // Supressão de spell e dodge
        let suppression = base(env, a, &[stat!("SpellSuppressionChance")]);
        let total_suppression = over(env, a, &[stat!("SpellSuppressionChance")]).unwrap_or(suppression);
        let suppression_cap = misc(env, "SuppressionChanceCap", 100.0);
        let suppression_chance = total_suppression.min(suppression_cap);
        env.set(a, stat!("SpellSuppressionChance"), suppression_chance);
        env.set(a, stat!("SpellSuppressionEffect"), (misc(env, "SuppressionEffect", 50.0) + base(env, a, &[stat!("SpellSuppressionEffect")])).max(0.0));
        let luck = (if flag(env, a, stat!("SpellSuppressionChanceIsLucky")) { 2.0 } else { 1.0 })
            / (if flag(env, a, stat!("SpellSuppressionChanceIsUnlucky")) { 2.0 } else { 1.0 })
            / worst_of;
        let eff = if flag(env, enemy, stat!("CannotBeSuppressed")) { 0.0 } else { suppression_chance };
        env.set(a, stat!("EffectiveSpellSuppressionChance"), apply_luck(eff, luck));
        env.set(a, stat!("SpellSuppressionChanceOverCap"), (total_suppression - suppression_cap).max(0.0));

        let mut spell_dodge = base(env, a, &[stat!("SpellDodgeChance")]);
        if flag(env, a, stat!("ConvertSpellSuppressionToSpellDodge")) {
            spell_dodge += suppression / 2.0;
        }
        let attack_dodge = base(env, a, &[stat!("AttackDodgeChance")]);
        let attack_dodge_max = misc(env, "DodgeChanceCap", 75.0);
        let spell_dodge_max = over(env, a, &[stat!("SpellDodgeChanceMax")]).unwrap_or_else(|| base(env, a, &[stat!("SpellDodgeChanceMax")]));
        let reduce_dodge = base(env, enemy, &[stat!("reduceEnemyDodge")]);
        let undodgeable = flag(env, enemy, stat!("CannotBeDodged"));
        let mut eff_attack = if undodgeable { 0.0 } else { (attack_dodge - reduce_dodge).max(0.0).min(attack_dodge_max) };
        let mut eff_spell = if undodgeable { 0.0 } else { (spell_dodge - reduce_dodge).max(0.0).min(spell_dodge_max) };
        if flag(env, a, stat!("DodgeChanceIsUnlucky")) {
            eff_attack = eff_attack / 100.0 * eff_attack;
            eff_spell = eff_spell / 100.0 * eff_spell;
        }
        env.set(a, stat!("AttackDodgeChance"), attack_dodge.min(attack_dodge_max));
        env.set(a, stat!("EffectiveAttackDodgeChance"), eff_attack);
        env.set(a, stat!("SpellDodgeChance"), spell_dodge.min(spell_dodge_max));
        env.set(a, stat!("EffectiveSpellDodgeChance"), eff_spell);
        env.set(a, stat!("AttackDodgeChanceOverCap"), (attack_dodge - attack_dodge_max).max(0.0));
        env.set(a, stat!("SpellDodgeChanceOverCap"), (spell_dodge - spell_dodge_max).max(0.0));

        // Redução de dano base por tipo
        let dr_cap = misc(env, "DamageReductionCap", 90.0);
        let dr_max = max_mod(env, a, stat!("DamageReductionMax")).unwrap_or(dr_cap);
        env.set(a, stat!("DamageReductionMax"), dr_max);
        for i in 0..5 {
            let type_max = max_mod(env, a, ids.reduction_max[i]).unwrap_or(dr_cap).min(dr_max);
            let mut b = base(env, a, &[ids.reduction[i]]);
            if is_elemental(i) {
                b += base(env, a, &[stat!("ElementalDamageReduction")]);
            }
            let reduction = b.max(0.0).min(type_max);
            let when_hit = (reduction + base(env, a, &[ids.reduction_when_hit[i]])).min(type_max);
            env.set(a, ids.reduction_max[i], type_max);
            env.set(a, ids.base_reduction[i], reduction);
            env.set(a, ids.base_reduction_when_hit[i], when_hit);
        }

        // Avoidance
        let avoid_cap = misc(env, "AvoidChanceCap", 75.0);
        for i in 0..5 {
            let v = base(env, a, &[ids.avoid[i]]).min(avoid_cap);
            env.set(a, ids.avoid[i], v);
        }
        let v = base(env, a, &[stat!("AvoidProjectilesChance")]).min(avoid_cap);
        env.set(a, stat!("AvoidProjectilesChance"), v);
        let v = base(env, a, &[stat!("AvoidAllDamageFromHitsChance")]).min(avoid_cap);
        env.set(a, stat!("AvoidAllDamageFromHitsChance"), v);
        let v = if flag(env, a, stat!("ImpaleImmune")) { 100.0 } else { base(env, a, &[stat!("AvoidImpale")]).min(100.0) };
        env.set(a, stat!("ImpaleAvoidChance"), v);
        let v = base(env, a, &[stat!("ReduceCritExtraDamage")]).min(100.0);
        env.set(a, stat!("CritExtraDamageReduction"), v);

        // Limiar de ailment: base inerente de 50% do Life (PercentStat do PoB: ceil(50 × Life × 1/100)) mais os
        // modificadores, com `calcLib.val`.
        if let Some(life) = env.get(a, stat!("Life")) {
            let at = stat!("AilmentThreshold");
            let b = (50.0 * (life * (1.0 / 100.0))).ceil() + base(env, a, &[at]) + percent_stat(env, a, "AilmentThreshold");
            let mut n = inc(env, a, &[at]);
            if flag(env, a, stat!("AilmentThresholdIncreasedByUncappedChaosRes")) {
                n += env.get(a, stat!("ChaosResistTotal")).unwrap_or(0.0);
            }
            let v = if b != 0.0 { b * (1.0 + n / 100.0) * more(env, a, &[at]) } else { 0.0 };
            env.set(a, at, v);
        }
    }
}
