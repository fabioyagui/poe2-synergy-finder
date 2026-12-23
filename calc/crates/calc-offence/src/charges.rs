//! Cargas (Power, Frenzy, Endurance) lidas da config. Porta `doActorCharges` (PoB `Modules/CalcPerform.lua`), as
//! bases de `calcs.initEnv` (PoB `Modules/CalcSetup.lua`: `ChargeDuration`, `<X>ChargesMax`) e as opções
//! `use<X>Charges` / `override<X>Charges` de `Modules/ConfigOptions.lua`. Path of Building Community, licença MIT.
//!
//! Grava as saídas `<X>Charges`, `<X>ChargesMin`, `<X>ChargesMax`, `<X>ChargesDuration`, `Removable<X>Charges`,
//! `TotalCharges`, `RemovableTotalCharges` e os contadores `Multiplier:<X>Charge`, `Multiplier:Removable<X>Charge`,
//! `Multiplier:PowerChargeMax`, `Multiplier:TotalCharges`, `Multiplier:RemovableTotalCharges` (lidos por `per`).
//! Fora: cargas que trocam de tipo (Absorption, Affliction, Brutal), máximos amarrados entre tipos, Siphoning,
//! Challenger, Blitz, Inspiration, Blood, Spirit, Ghost Shrouds e Crab Barriers.
use crate::db::{round_dec, Cfg};
use crate::skill::ActiveSkill;
use calc_core::{stat, ActorId, Env, Mod, ModKind, Module, StatId};

struct Kind {
    use_key: &'static str,
    override_key: &'static str,
    constant: &'static str,
    min: StatId,
    max: StatId,
    duration_mod: StatId,
    duration: StatId,
    current: StatId,
    override_mod: StatId,
    removable: StatId,
    min_is_max: StatId,
    have_max: StatId,
    mult: StatId,
    mult_removable: StatId,
}

fn kinds() -> [Kind; 3] {
    [
        Kind {
            use_key: "usePowerCharges",
            override_key: "overridePowerCharges",
            constant: "max_power_charges",
            min: stat!("PowerChargesMin"),
            max: stat!("PowerChargesMax"),
            duration_mod: stat!("PowerChargesDuration"),
            duration: stat!("PowerChargesDuration"),
            current: stat!("PowerCharges"),
            override_mod: stat!("PowerCharges"),
            removable: stat!("RemovablePowerCharges"),
            min_is_max: stat!("MinimumPowerChargesIsMaximumPowerCharges"),
            have_max: stat!("HaveMaximumPowerCharges"),
            mult: stat!("Multiplier:PowerCharge"),
            mult_removable: stat!("Multiplier:RemovablePowerCharge"),
        },
        Kind {
            use_key: "useFrenzyCharges",
            override_key: "overrideFrenzyCharges",
            constant: "max_frenzy_charges",
            min: stat!("FrenzyChargesMin"),
            max: stat!("FrenzyChargesMax"),
            duration_mod: stat!("FrenzyChargesDuration"),
            duration: stat!("FrenzyChargesDuration"),
            current: stat!("FrenzyCharges"),
            override_mod: stat!("FrenzyCharges"),
            removable: stat!("RemovableFrenzyCharges"),
            min_is_max: stat!("MinimumFrenzyChargesIsMaximumFrenzyCharges"),
            have_max: stat!("HaveMaximumFrenzyCharges"),
            mult: stat!("Multiplier:FrenzyCharge"),
            mult_removable: stat!("Multiplier:RemovableFrenzyCharge"),
        },
        Kind {
            use_key: "useEnduranceCharges",
            override_key: "overrideEnduranceCharges",
            constant: "max_endurance_charges",
            min: stat!("EnduranceChargesMin"),
            max: stat!("EnduranceChargesMax"),
            duration_mod: stat!("EnduranceChargesDuration"),
            duration: stat!("EnduranceChargesDuration"),
            current: stat!("EnduranceCharges"),
            override_mod: stat!("EnduranceCharges"),
            removable: stat!("RemovableEnduranceCharges"),
            min_is_max: stat!("MinimumEnduranceChargesIsMaximumEnduranceCharges"),
            have_max: stat!("HaveMaximumEnduranceCharges"),
            mult: stat!("Multiplier:EnduranceCharge"),
            mult_removable: stat!("Multiplier:RemovableEnduranceCharge"),
        },
    ]
}

fn config_on(env: &Env, key: &str) -> bool {
    match env.build.config.get(key) {
        Some(v) => v.as_bool().unwrap_or_else(|| v.as_f64().is_some_and(|n| n != 0.0)),
        None => false,
    }
}

/// `doActorCharges` para o ator. `skill` = a skill principal (o `skillCfg` de `ExtraConsumablePowerCharges`).
pub fn apply_charges(env: &mut Env, actor: ActorId, skill: Option<&ActiveSkill>) {
    for flag in [
        stat!("MaximumFrenzyChargesIsMaximumPowerCharges"),
        stat!("MaximumEnduranceChargesIsMaximumFrenzyCharges"),
        stat!("PowerChargesConvertToAbsorptionCharges"),
        stat!("FrenzyChargesConvertToAfflictionCharges"),
        stat!("EnduranceChargesConvertToBrutalCharges"),
    ] {
        if env.flag(actor, flag) {
            env.note_unmodelled("Charges", "cargas que trocam de tipo ou máximos amarrados entre tipos: cargas não escritas");
            return;
        }
    }
    let q = env.query(actor);
    let mods = &env.actor(actor).mods;
    let charge_duration = stat!("ChargeDuration");
    let mut writes: Vec<(StatId, f64)> = Vec::with_capacity(24);
    let (mut total, mut total_removable) = (0.0, 0.0);
    for (index, k) in kinds().iter().enumerate() {
        let max = mods.override_value(k.max, &q).unwrap_or_else(|| mods.sum(k.max, ModKind::Base, &q).max(0.0));
        let mut min = mods.sum(k.min, ModKind::Base, &q).max(0.0);
        let dur_inc = mods.sum(k.duration_mod, ModKind::Inc, &q) + mods.sum(charge_duration, ModKind::Inc, &q);
        let dur_more = round_dec(mods.more(k.duration_mod, &q), 2) * round_dec(mods.more(charge_duration, &q), 2);
        let duration = (mods.sum(charge_duration, ModKind::Base, &q) * (1.0 + dur_inc / 100.0) * dur_more).floor();
        if mods.flag(k.min_is_max, &q) {
            min = max;
        }
        let mut current = 0.0;
        if config_on(env, k.use_key) {
            // Config: `override<X>Charges` é um OVERRIDE em `<X>Charges` (vale em combate, que é o modo do cálculo).
            current = mods
                .override_value(k.override_mod, &q)
                .or_else(|| crate::db::cfg_num(env, k.override_key))
                .unwrap_or(max);
        }
        current = current.max(max.min(min));
        let mut removable = (current - min).max(0.0);
        if index == 0 && removable > 0.0 {
            if let Some(s) = skill {
                let conds = &env.actor(actor).conditions;
                let cfg = Cfg { conds, types: &s.types, flags: &s.cfg_flags, keywords: &s.keywords };
                let ctx = crate::db::Ctx::new(env, actor, &s.mods);
                removable += ctx.actor_mods.sum(stat!("Multiplier:ExtraConsumablePowerCharges"), ModKind::Base, &ctx.query(&cfg));
            }
        }
        if mods.flag(k.have_max, &q) {
            current = max;
        }
        total += current;
        total_removable += removable;
        writes.extend([(k.min, min), (k.max, max), (k.duration, duration), (k.current, current), (k.removable, removable)]);
        writes.extend([(k.mult, current), (k.mult_removable, removable)]);
        if index == 0 {
            writes.push((stat!("Multiplier:PowerChargeMax"), max));
        }
    }
    writes.extend([
        (stat!("TotalCharges"), total),
        (stat!("RemovableTotalCharges"), total_removable),
        (stat!("Multiplier:TotalCharges"), total),
        (stat!("Multiplier:RemovableTotalCharges"), total_removable),
    ]);
    for (k, v) in writes {
        env.set(actor, k, v);
    }
}

/// Bases de carga do jogador e uma primeira conta no `setup`, para todo módulo já ver os contadores; a conta final
/// (com a skill principal) é refeita pelo módulo `offence-main-skill` antes de calcular a skill.
pub struct Charges;

impl Module for Charges {
    fn name(&self) -> &'static str {
        "offence-charges"
    }
    fn writes(&self) -> &'static [&'static str] {
        &[]
    }
    fn setup(&self, env: &mut Env) {
        let player = env.player;
        env.add_mod(player, Mod::new(stat!("ChargeDuration"), ModKind::Base, 15.0, "Base"));
        for k in kinds() {
            match env.data.constant(k.constant) {
                Some(v) => env.add_mod(player, Mod::new(k.max, ModKind::Base, v, "Base")),
                None => env.note_unmodelled("Charges", "sem o máximo de cargas da classe nos dados"),
            }
        }
        apply_charges(env, player, None);
    }
    fn run(&self, _env: &mut Env, _actor: ActorId) {}
}
