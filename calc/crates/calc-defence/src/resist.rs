//! Resistências. Porta o trecho "Resistances" de `calcs.defence` (PoB `Modules/CalcDefence.lua`).
//! Sem os modificadores marcados só para dano contínuo (o motor ainda não tem flags de mod): `*ResistOverTime`
//! sai igual à resistência final.
use crate::db::{base, base_not_inherent, flag, inc, misc, over, round_dec};
use calc_core::{stat, ActorId, Env, ModKind, Module, StatId};
use std::sync::OnceLock;

/// Ordem do PoB (`resistTypeList`).
pub const ELEMS: [&str; 4] = ["Fire", "Cold", "Lightning", "Chaos"];

struct Ids {
    resist: [StatId; 4],
    resist_max: [StatId; 4],
    totem_resist: [StatId; 4],
    totem_resist_max: [StatId; 4],
    /// [de][para]: "FireResConvertToCold", "FireMaxResConvertToCold".
    conv: [[StatId; 4]; 4],
    max_conv: [[StatId; 4]; 4],
    total: [StatId; 4],
    over_cap: [StatId; 4],
    over_75: [StatId; 4],
    missing: [StatId; 4],
    over_time: [StatId; 4],
    totem_total: [StatId; 4],
    totem_over_cap: [StatId; 4],
    totem_missing: [StatId; 4],
}

fn each(f: impl Fn(&str) -> String) -> [StatId; 4] {
    ELEMS.map(|e| StatId::of(&f(e)))
}

fn ids() -> &'static Ids {
    static IDS: OnceLock<Ids> = OnceLock::new();
    IDS.get_or_init(|| Ids {
        resist: each(|e| format!("{e}Resist")),
        resist_max: each(|e| format!("{e}ResistMax")),
        totem_resist: each(|e| format!("Totem{e}Resist")),
        totem_resist_max: each(|e| format!("Totem{e}ResistMax")),
        conv: ELEMS.map(|from| each(|to| format!("{from}ResConvertTo{to}"))),
        max_conv: ELEMS.map(|from| each(|to| format!("{from}MaxResConvertTo{to}"))),
        total: each(|e| format!("{e}ResistTotal")),
        over_cap: each(|e| format!("{e}ResistOverCap")),
        over_75: each(|e| format!("{e}ResistOver75")),
        missing: each(|e| format!("Missing{e}Resist")),
        over_time: each(|e| format!("{e}ResistOverTime")),
        totem_total: each(|e| format!("Totem{e}ResistTotal")),
        totem_over_cap: each(|e| format!("Totem{e}ResistOverCap")),
        totem_missing: each(|e| format!("MissingTotem{e}Resist")),
    })
}

/// O que as conversões de resistência acrescentam a cada elemento (no PoB são `modDB:NewMod` no meio da conta).
#[derive(Default)]
struct Extra {
    base: [f64; 4],
    inc: [f64; 4],
    more: [Vec<f64>; 4],
    max: [f64; 4],
}

fn conversions(env: &Env, a: ActorId, ids: &Ids) -> Extra {
    let mut x = Extra::default();
    let q = env.query(a);
    for from in 0..4 {
        let mut max_res: Option<f64> = None;
        for to in 0..4 {
            let rate = base(env, a, &[ids.max_conv[from][to]]) / 100.0;
            if rate != 0.0 {
                let v = *max_res.get_or_insert_with(|| base_not_inherent(env, a, ids.resist_max[from]) + x.max[from]);
                if v != 0.0 {
                    x.max[to] += v * rate;
                }
            }
        }
    }
    for from in 0..4 {
        let mut res: Option<f64> = None;
        for to in 0..4 {
            let rate = base(env, a, &[ids.conv[from][to]]) / 100.0;
            if rate != 0.0 {
                let v = *res.get_or_insert_with(|| base_not_inherent(env, a, ids.resist[from]) + x.base[from]);
                if v != 0.0 {
                    x.base[to] += v * rate;
                }
                x.inc[to] += (inc(env, a, &[ids.resist[from]]) + x.inc[from]) * rate;
                let mut mores: Vec<f64> = env.actor(a).mods.list(ids.resist[from]).iter()
                    .filter(|m| m.kind == ModKind::More)
                    .filter_map(|m| q.value(m))
                    .collect();
                mores.extend(x.more[from].iter().copied());
                x.more[to].extend(mores.into_iter().map(|v| v * rate));
            }
        }
    }
    x
}

pub struct Resistances;

impl Module for Resistances {
    fn name(&self) -> &'static str {
        "resistances"
    }
    fn writes(&self) -> &'static [&'static str] {
        &[
            "PhysicalResist",
            "FireResist", "ColdResist", "LightningResist", "ChaosResist",
            "FireResistTotal", "ColdResistTotal", "LightningResistTotal", "ChaosResistTotal",
            "FireResistOverCap", "ColdResistOverCap", "LightningResistOverCap", "ChaosResistOverCap",
            "FireResistOver75", "ColdResistOver75", "LightningResistOver75", "ChaosResistOver75",
            "MissingFireResist", "MissingColdResist", "MissingLightningResist", "MissingChaosResist",
            "FireResistOverTime", "ColdResistOverTime", "LightningResistOverTime", "ChaosResistOverTime",
            "TotemFireResist", "TotemColdResist", "TotemLightningResist", "TotemChaosResist",
            "TotemFireResistTotal", "TotemColdResistTotal", "TotemLightningResistTotal", "TotemChaosResistTotal",
            "TotemFireResistOverCap", "TotemColdResistOverCap", "TotemLightningResistOverCap", "TotemChaosResistOverCap",
            "MissingTotemFireResist", "MissingTotemColdResist", "MissingTotemLightningResist", "MissingTotemChaosResist",
        ]
    }
    fn run(&self, env: &mut Env, a: ActorId) {
        let ids = ids();
        let floor = misc(env, "ResistFloor", -200.0).trunc();
        let cap = misc(env, "MaxResistCap", 90.0);
        let x = conversions(env, a, ids);
        let elemental = |i: usize| i < 3;
        let max_sum = |env: &Env, i: usize| {
            let mut v = base(env, a, &[ids.resist_max[i]]) + x.max[i];
            if elemental(i) {
                v += base(env, a, &[stat!("ElementalResistMax")]);
            }
            v
        };

        // Melding of the Flesh: o maior teto elemental vale para os três.
        let mut melding: Option<f64> = None;
        if flag(env, a, stat!("ElementalResistMaxIsHighestResistMax")) {
            let mut highest = 0.0;
            for i in 0..3 {
                let m = over(env, a, &[ids.resist_max[i]]).unwrap_or_else(|| cap.min(max_sum(env, i)));
                if m > highest {
                    highest = m;
                }
            }
            melding = Some(highest);
        }
        let block_bonus = if flag(env, a, stat!("MaxBlockChanceModsApplyMaxResist")) {
            if over(env, a, &[stat!("BlockChanceMax")]).is_some() { 0.0 } else { base(env, a, &[stat!("BlockChanceMax")]) }
        } else {
            0.0
        };

        env.set(a, stat!("PhysicalResist"), 0.0);
        for i in 0..4 {
            let total = match over(env, a, &[ids.resist[i]]) {
                Some(v) => v,
                None => {
                    let mut b = base(env, a, &[ids.resist[i]]) + x.base[i];
                    let mut n = inc(env, a, &[ids.resist[i]]) + x.inc[i];
                    // More: o PoB arredonda o produto de cada nome a 2 casas.
                    let own: f64 = env.more(a, ids.resist[i]) * x.more[i].iter().map(|v| 1.0 + v / 100.0).product::<f64>();
                    let mut m = round_dec(own, 2);
                    if elemental(i) {
                        b += base(env, a, &[stat!("ElementalResist")]);
                        n += inc(env, a, &[stat!("ElementalResist")]);
                        m *= round_dec(env.more(a, stat!("ElementalResist")), 2);
                    }
                    b * ((1.0 + n / 100.0) * m).max(0.0)
                }
            }
            .trunc(); // "Fractional resistances are truncated"
            let max = match (melding, elemental(i)) {
                (Some(v), true) => v,
                _ => over(env, a, &[ids.resist_max[i]]).unwrap_or_else(|| cap.min(max_sum(env, i) + block_bonus)),
            }
            .trunc();
            let fin = total.min(max).max(floor);

            let totem_max = over(env, a, &[ids.totem_resist_max[i]])
                .unwrap_or_else(|| {
                    let mut v = base(env, a, &[ids.totem_resist_max[i]]);
                    if elemental(i) {
                        v += base(env, a, &[stat!("TotemElementalResistMax")]);
                    }
                    cap.min(v)
                })
                .trunc();
            let totem_total = match over(env, a, &[ids.totem_resist[i]]) {
                Some(v) => v,
                None => {
                    let mut b = base(env, a, &[ids.totem_resist[i]]);
                    let mut n = inc(env, a, &[ids.totem_resist[i]]);
                    let mut m = round_dec(env.more(a, ids.totem_resist[i]), 2);
                    if elemental(i) {
                        b += base(env, a, &[stat!("TotemElementalResist")]);
                        n += inc(env, a, &[stat!("TotemElementalResist")]);
                        m *= round_dec(env.more(a, stat!("TotemElementalResist")), 2);
                    }
                    b * ((1.0 + n / 100.0) * m).max(0.0)
                }
            }
            .trunc();
            let totem_fin = totem_total.min(totem_max).max(floor);

            env.set(a, ids.total[i], total);
            env.set(a, ids.resist[i], fin);
            env.set(a, ids.over_cap[i], (total - max).max(0.0));
            env.set(a, ids.over_75[i], (fin - 75.0).max(0.0));
            env.set(a, ids.missing[i], (max - fin).max(0.0));
            env.set(a, ids.over_time[i], fin);
            env.set(a, ids.totem_resist[i], totem_fin);
            env.set(a, ids.totem_total[i], totem_total);
            env.set(a, ids.totem_over_cap[i], (totem_total - totem_max).max(0.0));
            env.set(a, ids.totem_missing[i], (totem_max - totem_fin).max(0.0));
        }
    }
}
