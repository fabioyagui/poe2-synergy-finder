//! Duração e efeito de ailments e debuffs no próprio ator.
//! Porta o trecho "Ailment duration on self" de `calcs.defence` (PoB `Modules/CalcDefence.lua`):
//! `DebuffExpirationRate`, `DebuffExpirationModifier`, `SelfBlindDuration`, `Self<Ailment>Duration` e
//! `Self<Ailment>Effect`. Listas de ailment de `Modules/Data.lua` (`data.ailmentTypeList` e afins).
use crate::db::{base, flag, inc, modf, more};
use calc_core::{stat, ActorId, Env, Module, StatId};
use std::sync::OnceLock;

/// `data.ailmentTypeList`; os dois primeiros são `nonElementalAilmentTypeList`, o resto `elementalAilmentTypeList`.
const AILMENTS: [&str; 6] = ["Bleed", "Poison", "Ignite", "Chill", "Freeze", "Shock"];

struct Ids {
    duration: [StatId; 6],
    expiration: [StatId; 6],
    effect: [StatId; 6],
    magnitude: [StatId; 6],
    /// `Condition:<Ailment>edSelf` (sic: "Bleeded", "Poisoned", "Ignited", "Chilled", "Freezeed", "Shocked").
    on_self_flag: [StatId; 6],
    on_self: [StatId; 6],
}

fn ids() -> &'static Ids {
    static IDS: OnceLock<Ids> = OnceLock::new();
    let each = |f: &dyn Fn(&str) -> String| AILMENTS.map(|a| StatId::of(&f(a)));
    IDS.get_or_init(|| Ids {
        duration: each(&|a| format!("Self{a}Duration")),
        expiration: each(&|a| format!("Self{a}DebuffExpirationRate")),
        effect: each(&|a| format!("Self{a}Effect")),
        magnitude: each(&|a| format!("Enemy{a}Magnitude")),
        on_self_flag: each(&|a| format!("Condition:{a}edSelf")),
        on_self: each(&|a| format!("{a}edSelf")),
    })
}

pub struct SelfDebuffs;

impl Module for SelfDebuffs {
    fn name(&self) -> &'static str {
        "self-debuffs"
    }
    fn reads(&self) -> &'static [&'static str] {
        // Modificadores "por" atributo leem estas saídas.
        &["Str", "Dex", "Int", "Life", "Mana"]
    }
    fn writes(&self) -> &'static [&'static str] {
        &["DebuffExpirationRate", "DebuffExpirationModifier", "SelfBlindDuration",
          "SelfBleedDuration", "SelfPoisonDuration", "SelfIgniteDuration", "SelfChillDuration", "SelfFreezeDuration", "SelfShockDuration",
          "SelfBleedEffect", "SelfPoisonEffect", "SelfIgniteEffect", "SelfChillEffect", "SelfFreezeEffect", "SelfShockEffect"]
    }
    fn run(&self, env: &mut Env, a: ActorId) {
        let ids = ids();
        let enemy = env.enemy;
        let rate = base(env, a, &[stat!("SelfDebuffExpirationRate")]);
        let modifier = 10000.0 / (100.0 + rate);
        env.set(a, stat!("DebuffExpirationRate"), rate);
        set_finite(env, a, stat!("DebuffExpirationModifier"), modifier);
        let blind = stat!("SelfBlindDuration");
        set_finite(env, a, blind, more(env, a, &[blind]) * (100.0 + inc(env, a, &[blind])) * modifier / 100.0);

        let all = stat!("SelfAilmentDuration");
        let elemental = stat!("SelfElementalAilmentDuration");
        let ignite = ids.duration[2];
        let ignite_to_all = flag(env, a, stat!("IgniteDurationAppliesToElementalAilments"));
        for i in 0..AILMENTS.len() {
            let own = ids.duration[i];
            let (m, n) = if i < 2 {
                (more(env, a, &[own, all]), inc(env, a, &[own, all]))
            } else {
                let copy = ignite_to_all && i != 2;
                (
                    more(env, a, &[own, all, elemental]) * if copy { more(env, a, &[ignite]) } else { 1.0 },
                    inc(env, a, &[own, all, elemental]) + if copy { inc(env, a, &[ignite]) } else { 0.0 },
                )
            };
            let v = (100.0 + n) * 100.0 * m / (100.0 + rate + base(env, a, &[ids.expiration[i]]));
            set_finite(env, a, own, v);
        }
        let magnitude = stat!("AilmentMagnitude");
        for i in 0..AILMENTS.len() {
            // Com `Condition:<Ailment>edSelf` a magnitude é a do próprio ator; senão, a do inimigo.
            let own = flag(env, a, ids.on_self_flag[i]) || env.actor(a).conditions.contains(&ids.on_self[i]);
            let from = if own { a } else { enemy };
            let v = modf(env, a, &[ids.effect[i]]) * modf(env, from, &[ids.magnitude[i], magnitude]) * 100.0;
            set_finite(env, a, ids.effect[i], v);
        }
    }
}

fn set_finite(env: &mut Env, a: ActorId, s: StatId, v: f64) {
    if v.is_finite() {
        env.set(a, s, v);
    }
}
