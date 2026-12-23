//! Cadeias, projéteis e alcance de melee. Porta o trecho "Calculate skill type stats" de `calcs.offence` (PoB
//! `Modules/CalcOffence.lua`): `skillFlags.chaining`, `skillFlags.projectile` e `skillFlags.melee`.
use crate::calc::SkillOutput;
use crate::extras::In;
use calc_core::{stat, ModKind};

/// `ProjectileCount` BASE + 2 × `TwoAdditionalProjectilesChance`/100 + `SurpassingProjectileChance`/100.
fn projectile_base(x: &In) -> f64 {
    let (ctx, cfg) = (x.ctx, x.skill_cfg);
    ctx.base(cfg, &[stat!("ProjectileCount")])
        + 2.0 * ctx.base(cfg, &[stat!("TwoAdditionalProjectilesChance")]) / 100.0
        + ctx.base(cfg, &[stat!("SurpassingProjectileChance")]) / 100.0
}

pub(crate) fn chain(x: &In, out: &mut SkillOutput) {
    let (ctx, cfg, skill) = (x.ctx, x.skill_cfg, x.skill);
    if !skill.has_flag("chaining") {
        return;
    }
    // "Cannot chain": o PoB só escreve o texto `ChainMaxString`.
    if ctx.flag(cfg, stat!("CannotChain")) || ctx.flag(cfg, stat!("NoAdditionalChains")) {
        return;
    }
    let beam = [stat!("ChainCountMax"), stat!("BeamChainCountMax")];
    let names = if skill.has_flag("projectile") { &beam[..1] } else { &beam[..] };
    let mut chain_max = (ctx.base(cfg, names) + ctx.base(cfg, &[stat!("ChainChance")]) / 100.0) * ctx.more(cfg, names);
    out.set(stat!("TerrainChain"), ctx.base(cfg, &[stat!("TerrainChainChance")]).min(100.0));
    if ctx.flag(cfg, stat!("AdditionalProjectilesAddChainsInstead")) {
        chain_max += (projectile_base(x) - 1.0) * ctx.more(cfg, &[stat!("ProjectileCount")]);
    }
    let chain = chain_max.min(ctx.base(cfg, &[stat!("ChainCount")]));
    out.set(stat!("ChainMax"), chain_max);
    out.set(stat!("Chain"), chain);
    out.set(stat!("ChainRemaining"), (chain_max - chain).max(0.0));
}

pub(crate) fn projectiles(x: &In, out: &mut SkillOutput) {
    let (ctx, cfg, skill) = (x.ctx, x.skill_cfg, x.skill);
    if !skill.has_flag("projectile") {
        return;
    }
    let nil = x.nil();
    // `PointBlank` e `FarShot` põem um `Damage` more por distância antes do dano; o cálculo do hit não os lê.
    for (flag, name) in [(stat!("PointBlank"), "Point Blank"), (stat!("FarShot"), "Far Shot")] {
        if ctx.flag(&nil, flag) {
            out.note("Skill", &format!("{name}: o Damage more por distância do PoB não foi portado"));
        }
    }
    let proj_more = ctx.more(cfg, &[stat!("ProjectileCount")]);
    if ctx.flag(cfg, stat!("NoAdditionalProjectiles")) {
        // The base stat is stored relative to the default projectile.
        let extra = if skill.data(stat!("fixedProjectileCount")).is_some() { skill.data(stat!("extraBaseProjectiles")).unwrap_or(0.0) } else { 0.0 };
        out.set(stat!("ProjectileCount"), 1.0 + extra);
    } else {
        out.set(stat!("ProjectileCount"), projectile_base(x) * proj_more);
    }
    if ctx.flag(cfg, stat!("AdditionalProjectilesAddBouncesInstead")) {
        out.set(stat!("BounceCount"), (projectile_base(x) + ctx.base(cfg, &[stat!("BounceCount")]) - 1.0) * proj_more);
    }
    if !(ctx.flag(cfg, stat!("CannotSplit")) || skill.has_type("ProjectileNumber")) {
        let mut split = ctx.base(cfg, &[stat!("SplitCount")]) + ctx.enemy_sum(cfg, ModKind::Base, &[stat!("SelfSplitCount")]);
        if ctx.flag(cfg, stat!("AdditionalProjectilesAddSplitsInstead")) {
            split += (projectile_base(x) - 1.0) * proj_more;
        }
        if ctx.flag(cfg, stat!("AdditionalChainsAddSplitsInstead")) {
            split += ctx.base(cfg, &[stat!("ChainCountMax")]);
        }
        out.set(stat!("SplitCount"), split);
    }
    if !ctx.flag(cfg, stat!("CannotFork")) && ctx.flag(cfg, stat!("ForkOnce")) {
        let cap = if ctx.flag(cfg, stat!("ForkTwice")) { 2.0 } else { 1.0 };
        let fork_max = ctx.base(cfg, &[stat!("ForkCountMax")]).min(cap);
        let forked = fork_max.min(ctx.base(cfg, &[stat!("ForkedCount")]));
        out.set(stat!("ForkCountMax"), fork_max);
        out.set(stat!("ForkedCount"), forked);
        out.set(stat!("ForkRemaining"), (fork_max - forked).max(0.0));
    }
    if ctx.flag(cfg, stat!("CannotPierce")) {
        out.set(stat!("PierceCount"), 0.0);
    } else {
        let pierce = if ctx.flag(cfg, stat!("PierceAllTargets")) || ctx.enemy_flag(&nil, stat!("AlwaysPierceSelf")) {
            100.0
        } else {
            ctx.base(cfg, &[stat!("PierceCount")]) + ctx.base(cfg, &[stat!("PierceChance")]) / 100.0
        };
        out.set(stat!("PierceCount"), pierce);
        out.set(stat!("PiercedCount"), pierce.min(ctx.base(cfg, &[stat!("PiercedCount")])));
    }
    out.set(stat!("ProjectileSpeedMod"), ctx.modf(cfg, &[stat!("ProjectileSpeed")]));
    out.set(stat!("TwoAdditionalProjectiles"), ctx.base(cfg, &[stat!("TwoAdditionalProjectilesChance")]).min(100.0));
}

/// Alcance de cada mão (`actor.weaponRange1/2`), quando a skill é melee e bate com ela; `WeaponRange` e
/// `StrikeTargets` em skill `MeleeSingleTarget`.
pub(crate) fn melee(x: &In, out: &mut SkillOutput) -> [Option<f64>; 2] {
    let (ctx, cfg, skill) = (x.ctx, x.skill_cfg, x.skill);
    let mut ranges = [None, None];
    if !skill.has_flag("melee") {
        return ranges;
    }
    let hands = [
        ("weapon1Attack", &skill.weapon1, &skill.weapon1_flags),
        ("weapon2Attack", &skill.weapon2, &skill.weapon2_flags),
    ];
    for (i, (flag, weapon, flags)) in hands.into_iter().enumerate() {
        if !skill.has_flag(flag) {
            continue;
        }
        // `weaponData.range` só existe em arma de verdade (o desarmado do PoB não tem).
        let range = weapon.as_ref().map(|w| w.range).filter(|r| *r > 0.0);
        ranges[i] = Some(match (range, flags) {
            (Some(range), Some(flags)) => {
                let wcfg = crate::db::Cfg { conds: cfg.conds, types: cfg.types, flags, keywords: cfg.keywords };
                range + ctx.base(&wcfg, &[stat!("MeleeWeaponRange")]) + 10.0 * ctx.base(&wcfg, &[stat!("MeleeWeaponRangeMetre")])
            }
            _ => 6.0 + ctx.base(cfg, &[stat!("UnarmedRange")]) + 10.0 * ctx.base(cfg, &[stat!("UnarmedRangeMetre")]),
        });
    }
    // `SkillType.MeleeSingleTarget` e `SkillType.Strike` têm o mesmo número (21) em Data/Global.lua.
    if skill.has_type("MeleeSingleTarget") || skill.has_type("Strike") {
        let range = ranges.iter().flatten().fold(100.0_f64, |a, b| a.min(*b));
        out.set(stat!("WeaponRange"), range + 2.0);
        out.set(stat!("WeaponRangeMetre"), (range + 2.0) / 10.0);
        out.set(stat!("StrikeTargets"), 1.0 + ctx.base(cfg, &[stat!("AdditionalStrikeTarget")]));
    }
    ranges
}
