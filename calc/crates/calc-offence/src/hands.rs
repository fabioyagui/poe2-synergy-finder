//! Campos por mão de um ataque: o que o PoB guarda em `output.MainHand` e `output.OffHand` (PoB
//! `Modules/CalcOffence.lua`, `calcs.offence`: cada passe de `passList` escreve na tabela da sua mão, e
//! `combineStat` junta as duas na saída global). Aqui só a escrita: os números saem do `Pass` de `calc.rs`.
//! Nome na saída do motor: `MainHand.<campo>` e `OffHand.<campo>`, com o nome de campo do PoB.
//! Path of Building Community, licença MIT.
use crate::calc::{Pass, SkillOutput};
use crate::skill::DMG;
use calc_core::StatId;
use std::sync::OnceLock;

/// Mão de um passe de ataque (`pass.label` do PoB: "Main Hand" / "Off Hand").
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Hand {
    Main,
    Off,
}

struct TypeIds {
    min_base: StatId,
    max_base: StatId,
    min: StatId,
    max: StatId,
    hit_average: StatId,
    crit_min: StatId,
    crit_max: StatId,
    crit_average: StatId,
    eff_mult: StatId,
    stored_hit_min: StatId,
    stored_hit_max: StatId,
    stored_crit_min: StatId,
    stored_crit_max: StatId,
}

struct HandIds {
    accuracy: StatId,
    accuracy_hit_chance: StatId,
    hit_chance: StatId,
    speed: StatId,
    time: StatId,
    pre_effective_crit_chance: StatId,
    pre_bifurcate_crit_chance: StatId,
    crit_bifurcates: StatId,
    crit_chance: StatId,
    crit_multiplier: StatId,
    crit_effect: StatId,
    dps_multiplier: StatId,
    average_hit: StatId,
    average_damage: StatId,
    total_dps: StatId,
    total_min: StatId,
    total_max: StatId,
    types: [TypeIds; 5],
}

fn hand_ids(hand: Hand) -> &'static HandIds {
    static IDS: OnceLock<[HandIds; 2]> = OnceLock::new();
    let all = IDS.get_or_init(|| {
        ["MainHand", "OffHand"].map(|h| {
            let id = |name: &str| StatId::fmt(format_args!("{h}.{name}"));
            HandIds {
                accuracy: id("Accuracy"),
                accuracy_hit_chance: id("AccuracyHitChance"),
                hit_chance: id("HitChance"),
                speed: id("Speed"),
                time: id("Time"),
                pre_effective_crit_chance: id("PreEffectiveCritChance"),
                pre_bifurcate_crit_chance: id("PreBifurcateCritChance"),
                crit_bifurcates: id("CritBifurcates"),
                crit_chance: id("CritChance"),
                crit_multiplier: id("CritMultiplier"),
                crit_effect: id("CritEffect"),
                dps_multiplier: id("DpsMultiplier"),
                average_hit: id("AverageHit"),
                average_damage: id("AverageDamage"),
                total_dps: id("TotalDPS"),
                total_min: id("TotalMin"),
                total_max: id("TotalMax"),
                types: DMG.map(|t| TypeIds {
                    min_base: id(&format!("{t}MinBase")),
                    max_base: id(&format!("{t}MaxBase")),
                    min: id(&format!("{t}Min")),
                    max: id(&format!("{t}Max")),
                    hit_average: id(&format!("{t}HitAverage")),
                    crit_min: id(&format!("{t}CritMin")),
                    crit_max: id(&format!("{t}CritMax")),
                    crit_average: id(&format!("{t}CritAverage")),
                    eff_mult: id(&format!("{t}EffMult")),
                    stored_hit_min: id(&format!("{t}StoredHitMin")),
                    stored_hit_max: id(&format!("{t}StoredHitMax")),
                    stored_crit_min: id(&format!("{t}StoredCritMin")),
                    stored_crit_max: id(&format!("{t}StoredCritMax")),
                }),
            }
        })
    });
    &all[hand as usize]
}

/// Escreve os campos de um passe na tabela da mão. `rate` = `globalOutput.HitSpeed or globalOutput.Speed` (a
/// velocidade já combinada das duas mãos) e `quantity` = `quantityMultiplier`: o `TotalDPS` de cada mão é
/// `AverageDamage × rate × DpsMultiplier × quantity`, como no PoB.
pub(crate) fn write(out: &mut SkillOutput, hand: Hand, p: &Pass, rate: f64, quantity: f64) {
    let ids = hand_ids(hand);
    out.set(ids.accuracy, p.accuracy);
    out.set(ids.accuracy_hit_chance, p.accuracy_hit_chance);
    out.set(ids.hit_chance, p.hit_chance);
    out.set(ids.speed, p.speed);
    out.set(ids.time, if p.speed == 0.0 { 0.0 } else { 1.0 / p.speed });
    out.set(ids.pre_effective_crit_chance, p.pre_crit);
    out.set(ids.pre_bifurcate_crit_chance, p.pre_bifurcate);
    if let Some(b) = p.crit_bifurcates {
        out.set(ids.crit_bifurcates, b);
    }
    out.set(ids.crit_chance, p.crit_chance);
    out.set(ids.crit_multiplier, p.crit_multiplier);
    out.set(ids.crit_effect, p.crit_effect);
    out.set(ids.dps_multiplier, p.dps_multiplier);
    out.set(ids.average_hit, p.average_hit);
    out.set(ids.average_damage, p.average_damage);
    out.set(ids.total_dps, p.average_damage * rate * p.dps_multiplier * quantity);
    out.set(ids.total_min, p.min.iter().sum());
    out.set(ids.total_max, p.max.iter().sum());
    for (i, t) in ids.types.iter().enumerate() {
        out.set(t.min_base, p.min_base[i]);
        out.set(t.max_base, p.max_base[i]);
        out.set(t.min, p.min[i]);
        out.set(t.max, p.max[i]);
        out.set(t.hit_average, p.hit_avg[i]);
        out.set(t.crit_min, p.crit_min[i]);
        out.set(t.crit_max, p.crit_max[i]);
        out.set(t.crit_average, p.crit_avg[i]);
        if let Some(e) = p.eff_mult[i] {
            out.set(t.eff_mult, e);
        }
        out.set(t.stored_hit_min, p.stored_hit_min[i]);
        out.set(t.stored_hit_max, p.stored_hit_max[i]);
        out.set(t.stored_crit_min, p.stored_crit_min[i]);
        out.set(t.stored_crit_max, p.stored_crit_max[i]);
    }
}
