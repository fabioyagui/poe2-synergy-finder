//! Área de efeito. Porta `calcAreaOfEffect`, `calcAreaMod`, `calcRadius` e `calcMoltenStrikeTertiaryRadius` de PoB
//! `Modules/CalcOffence.lua`, mais o `AreaOfEffect` INC que o bloco dos Seals acrescenta (`AreaSeal`).
use crate::calc::SkillOutput;
use crate::db::round_dec;
use crate::extras::In;
use calc_core::{stat, StatId};

/// `roundSymmetric(val)` (Modules/Common.lua).
fn round_symmetric(v: f64) -> f64 {
    if v >= 0.0 {
        (v + 0.5).floor()
    } else {
        (v - 0.5).ceil()
    }
}

/// `calcAreaMod`: o jogo guarda os dois fatores como percentuais inteiros e trunca o produto.
fn area_mod(inc: f64, more: f64) -> f64 {
    let base = round_symmetric(inc * 100.0);
    let fin = round_symmetric(more.max(0.0) * 100.0);
    let pct = base * fin / 100.0;
    let pct = if pct >= 0.0 { pct.floor() } else { pct.ceil() };
    pct.max(0.0) / 100.0
}

/// `calcRadius`.
fn radius(base: f64, area_mod: f64, radius_mod: f64) -> f64 {
    let pct = (100.0 * area_mod.sqrt()).floor();
    let pct = (pct * radius_mod).floor();
    (base * pct / 100.0).floor()
}

/// O que o PoB acrescenta a `AreaOfEffect` por caminhos que o motor não porta: com um deles a área sairia errada.
fn unported(x: &In) -> Option<&'static str> {
    let (ctx, cfg, skill) = (x.ctx, x.skill_cfg, x.skill);
    if skill.data(stat!("arrowSpeedAppliesToAreaOfEffect")).is_some() {
        return Some("arrowSpeedAppliesToAreaOfEffect (velocidade de flecha vira área)");
    }
    let repeat = [stat!("RepeatAreaOfEffect"), stat!("RepeatFinalAreaOfEffect"), stat!("RepeatPerRepeatAreaOfEffect")];
    if ctx.base(cfg, &[stat!("RepeatCount")]) > 0.0 && ctx.inc(cfg, &repeat) != 0.0 {
        return Some("área por repetição (Repeat*AreaOfEffect)");
    }
    if cfg.conds.contains(&stat!("AncestrallyBoosted")) && ctx.inc(cfg, &[stat!("AncestralBoostAreaOfEffect")]) != 0.0 {
        return Some("área do Ancestral Boost");
    }
    if ctx.actor_mods.has(stat!("SeismicMoreAoE")) {
        return Some("área do Seismic Cry (SeismicMoreAoE)");
    }
    None
}

/// `ranges` = alcance das mãos que batem (para `radiusIsWeaponRange`).
pub(crate) fn write(x: &In, ranges: [Option<f64>; 2], out: &mut SkillOutput) {
    let (ctx, cfg, skill) = (x.ctx, x.skill_cfg, x.skill);
    let data = |k: &str| skill.data(StatId::of(k));
    let weapon_radius = data("radiusIsWeaponRange").is_some();
    let aura_mine = skill.has_flag("mine") && skill.has_type("Aura");
    if !(skill.has_flag("area") || data("radius").is_some() || weapon_radius || aura_mine) {
        return;
    }
    if let Some(why) = unported(x) {
        out.note("Skill", &format!("área de efeito não escrita: {why} não portado"));
        return;
    }
    let nil = x.nil();
    // Bloco dos Seals: `AreaSeal` põe `AreaOfEffect` INC na lista da skill antes da área (uso contínuo; o modo
    // `UseMaxUnleash` não chega aqui).
    let mut seal_inc = 0.0;
    if ctx.flag(&nil, stat!("AreaSeal")) {
        if let (Some(cooldown), Some(cast)) = (out.get(stat!("SealCooldown")).filter(|c| *c > 0.0), skill.cast_time.filter(|t| *t > 0.0)) {
            let total_cast_speed = 1.0 / cast * ctx.modf(cfg, &[stat!("Speed")]);
            let seal_area = (ctx.modf(cfg, &[stat!("SealRepeatPenalty")]) - 1.0) * 100.0;
            seal_inc = round_dec(1.0 / cooldown / total_cast_speed * seal_area, 2);
        }
    }
    let area = stat!("AreaOfEffect");
    let light_inc = if skill.has_flag("lightRadiusAsArea") {
        ctx.inc(cfg, &[stat!("LightRadius")])
    } else if ctx.flag(&nil, stat!("LightRadiusAppliesToAreaOfEffect")) {
        ctx.inc(cfg, &[stat!("LightRadius")]) * 0.5
    } else {
        0.0
    };
    let mods = |extra: StatId| {
        let names = [area, extra];
        (1.0 + (ctx.inc(cfg, &names) + seal_inc + light_inc) / 100.0, ctx.more(cfg, &names))
    };
    let (inc, more) = mods(stat!("AreaOfEffectPrimary"));
    let primary = area_mod(inc, more);
    out.set(stat!("AreaOfEffectMod"), primary);
    let radius_mod = ctx.modf(cfg, &[stat!("AreaOfEffectRadius")]);
    let base_radius = if weapon_radius {
        // `skillData.radius = range + 2`, com o maior alcance das mãos que batem.
        Some(ranges.iter().flatten().fold(0.0_f64, |a, b| a.max(*b)) + 2.0)
    } else {
        data("radius")
    };
    let Some(base_radius) = base_radius else { return };
    let extra = data("radiusExtra").unwrap_or(0.0);
    let r = radius(base_radius + extra + ctx.base(cfg, &[area]), primary, radius_mod);
    out.set(stat!("AreaOfEffectRadius"), r);
    out.set(stat!("AreaOfEffectRadiusMetres"), r / 10.0);
    if let Some(secondary) = data("radiusSecondary") {
        let (inc, more) = mods(stat!("AreaOfEffectSecondary"));
        let m = area_mod(inc, more);
        let r = radius(secondary + extra, m, radius_mod);
        out.set(stat!("AreaOfEffectModSecondary"), m);
        out.set(stat!("AreaOfEffectRadiusSecondary"), r);
        out.set(stat!("AreaOfEffectRadiusSecondaryMetres"), r / 10.0);
    }
    if let Some(tertiary) = data("radiusTertiary") {
        let (inc, more) = mods(stat!("AreaOfEffectTertiary"));
        let m = area_mod(inc, more);
        out.set(stat!("AreaOfEffectModTertiary"), m);
        let base = tertiary + extra;
        let r = if data("projectileSpeedAppliesToMSAreaOfEffect").is_some() {
            // calcMoltenStrikeTertiaryRadius: a zona morta é `radiusSecondary`.
            let speed = stat!("ProjectileSpeed");
            let speed_mod = round_dec(round_dec((1.0 + ctx.inc(cfg, &[speed]) / 100.0) * ctx.more(cfg, &[speed]), 10), 2);
            out.set(stat!("SpeedModTertiary"), speed_mod);
            let dead = data("radiusSecondary").unwrap_or(0.0);
            let max_dist = (base * base * m - dead * dead * (m - 1.0)).sqrt();
            ((max_dist - dead) * speed_mod + dead).floor()
        } else if let Some(margin_pct) = data("radiusTertiaryBaseMargin") {
            // Raio de base sorteado entre -margem e +margem, de 1 em 1 ponto percentual (laço numérico do Lua).
            let margin = margin_pct / 100.0;
            let width = margin_pct * 2.0 + 1.0;
            let mut sum = 0.0;
            let mut deviation = 1.0 - margin;
            while deviation <= 1.0 + margin + 0.01 {
                sum += radius((base * deviation).floor(), m, radius_mod);
                deviation += 0.01;
            }
            sum / width
        } else {
            radius(base, m, radius_mod)
        };
        out.set(stat!("AreaOfEffectRadiusTertiary"), r);
        out.set(stat!("AreaOfEffectRadiusTertiaryMetres"), r / 10.0);
    }
}
