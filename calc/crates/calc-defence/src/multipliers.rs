//! Contadores `Multiplier:<X>` que dependem de uma condição ("10 Demonflame enquanto em Demon Form").
//!
//! No PoB todo `Multiplier:<X>` é um modificador `BASE` e a tag `Multiplier` soma os que valem na hora
//! (`Classes/ModStore.lua`, `GetMultiplier`). No motor o `per` lê a saída do ator; quem acrescenta um contador sem
//! condição já grava a saída (config, buffs). Os que têm condição só podem ser somados depois que as saídas de que a
//! condição depende existem (`Condition:DemonForm` da config pede Life >= 2: `Modules/ConfigOptions.lua`,
//! `inDemonForm`): este módulo roda depois de Life, Mana e Energy Shield e soma à saída os que valem.
//! Path of Building Community, MIT.
use calc_core::{ActorId, Env, ModKind, Module, StatId, Target};

pub struct Multipliers;

impl Module for Multipliers {
    fn name(&self) -> &'static str {
        "conditional-multipliers"
    }
    fn reads(&self) -> &'static [&'static str] {
        &["Life", "Mana", "EnergyShield"]
    }
    fn writes(&self) -> &'static [&'static str] {
        &["ConditionalMultipliers"]
    }
    fn run(&self, env: &mut Env, a: ActorId) {
        let mut add: Vec<(StatId, f64)> = Vec::new();
        {
            let db = &env.actor(a).mods;
            let q = env.query(a);
            for stat in db.stats() {
                let mods = db.peek(stat);
                let conditional = |m: &calc_core::Mod| m.kind == ModKind::Base && m.target == Target::Own && !m.when.is_empty() && m.per.is_none();
                if !mods.iter().any(conditional) || !stat.name().starts_with("Multiplier:") {
                    continue;
                }
                let v: f64 = mods.iter().filter(|m| conditional(m)).filter_map(|m| q.value_in(m, Some(db))).sum();
                db.mark_read(stat);
                if v != 0.0 {
                    add.push((stat, v));
                }
            }
        }
        for (stat, v) in add {
            let now = env.get(a, stat).unwrap_or(0.0);
            env.set(a, stat, now + v);
        }
    }
}
