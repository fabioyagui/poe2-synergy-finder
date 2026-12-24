//! Frascos: recuperação do frasco ligado, guard do frasco, cargas e os números do frasco equipado.
//!
//! Porta de `Modules/CalcPerform.lua` (`calcFlaskRecovery`, `addFlaskGuard`, `mergeFlasks` com `onlyRecovery`, o bloco
//! "flask breakdown"), de `Modules/CalcOffence.lua` (`output.LifeFlaskRecovery`, `output.<Life|Mana>Flask<N>MaxCharges`)
//! e, para os números por frasco, do bloco "Effective flask stats" de `Classes/ItemsTab.lua` (`AddItemTooltip`).
//!
//! O `flaskData` de cada frasco chega da parte Itens como `Base` em `FlaskData:<slot>:<campo>` (`calc-items`).
//!
//! Dois módulos, porque o PoB faz a conta em dois momentos:
//! - `flasks` (antes de `recovery`): põe no banco do jogador o que um frasco **ligado** dá (`<Life|Mana>Recovery`,
//!   `EnergyShieldRecovery`, `WardRecovery`, `GuardAbsorbRate`/`GuardAbsorbLimit`) e escreve os campos de cargas;
//! - `flask-stats` (depois de `recovery`, porque lê `<recurso>RecoveryRateMod`): os números de cada frasco equipado,
//!   ligado ou não. O PoB só os mostra no tooltip do frasco, sem campo em `output`: os nomes `Flask<N>:<campo>` são do
//!   motor e o gabarito dos casos é o texto do tooltip do PoB (`tools/defence/flask_probe.lua`).
use crate::db::{base, cfg_bool, flag, inc, more, round_dec};
use calc_core::{stat, ActorId, Env, Mod, ModKind, Module, StatId};

/// `flaskData` de um frasco equipado.
struct Flask {
    /// "Flask 1"
    slot: String,
    /// "Flask1"
    key: String,
    life_base: Option<f64>,
    mana_base: Option<f64>,
    instant_perc: f64,
    duration: f64,
    life_additional: f64,
    life_effect_not_removed: bool,
    mana_effect_not_removed: bool,
    charges_max: f64,
    charges_used: f64,
    gain_base: f64,
    gain_inc: f64,
    gain_mod: f64,
    effect_inc: f64,
    active: bool,
}

fn config_on(env: &Env, key: &str) -> bool {
    match env.build.config.get(key) {
        Some(v) => v.as_bool().unwrap_or_else(|| v.as_f64().is_some_and(|n| n != 0.0) || v.as_str().is_some_and(|s| s == "true")),
        None => false,
    }
}

/// Frascos equipados, em ordem de slot (`env.itemSlotIndex` do PoB).
fn flasks(env: &Env, a: ActorId) -> Vec<Flask> {
    let mut slots: Vec<(u32, String)> = env
        .build
        .items
        .iter()
        .filter_map(|i| i.slot.strip_prefix("Flask ").and_then(|n| n.parse::<u32>().ok()).map(|n| (n, i.slot.clone())))
        .collect();
    slots.sort();
    slots.dedup();
    let mut out = Vec::new();
    for (_, slot) in slots {
        let id = |name: &str| StatId::fmt(format_args!("FlaskData:{slot}:{name}"));
        let has = |name: &str| !env.actor(a).mods.list(id(name)).is_empty();
        let get = |name: &str| base(env, a, &[id(name)]);
        // `ChargesMax` existe em todo frasco que a parte Itens vestiu.
        if !has("ChargesMax") {
            continue;
        }
        let key = slot.replace(' ', "");
        out.push(Flask {
            life_base: has("LifeBase").then(|| get("LifeBase")),
            mana_base: has("ManaBase").then(|| get("ManaBase")),
            instant_perc: get("InstantPerc"),
            duration: get("Duration"),
            life_additional: get("LifeAdditional"),
            life_effect_not_removed: get("LifeEffectNotRemoved") != 0.0,
            mana_effect_not_removed: get("ManaEffectNotRemoved") != 0.0,
            charges_max: get("ChargesMax"),
            charges_used: get("ChargesUsed"),
            gain_base: get("GainBase"),
            gain_inc: get("GainInc"),
            gain_mod: get("GainMod"),
            effect_inc: get("EffectInc"),
            active: config_on(env, &format!("active{key}")),
            slot,
            key,
        });
    }
    out
}

/// `ModStore:ScaleAddMod` para um valor numérico sem precisão própria em `data.highPrecisionMods`.
fn scale_value(v: f64, scale: f64) -> f64 {
    if scale == 1.0 {
        v
    } else if v.floor() != v {
        // data.defaultHighPrecision = 1
        (v * scale * 10.0).floor() / 10.0
    } else {
        round_dec(v * scale, 2).trunc()
    }
}

/// `mergeBuff`: mesmo nome de mod na mesma chave fica com o maior valor.
fn merge(list: &mut Vec<(StatId, f64, String)>, stat: StatId, value: f64, source: &str) {
    match list.iter_mut().find(|(s, _, _)| *s == stat) {
        Some(entry) => {
            if value > entry.1 {
                *entry = (stat, value, source.to_string());
            }
        }
        None => list.push((stat, value, source.to_string())),
    }
}

pub struct Flasks;

impl Module for Flasks {
    fn name(&self) -> &'static str {
        "flasks"
    }
    fn reads(&self) -> &'static [&'static str] {
        // Modificadores de frasco "por" atributo leem estas saídas.
        &["Str", "Dex", "Int", "Life", "Mana"]
    }
    fn writes(&self) -> &'static [&'static str] {
        // `FlaskRecovery` é só marca de ordem: `recovery` lê os modificadores que este módulo põe.
        &["FlaskRecovery", "FlaskEffect", "FlaskChargeGen", "LifeFlaskChargeGen", "ManaFlaskChargeGen", "UtilityFlaskChargeGen",
          "LifeFlaskRecovery", "LifeFlask1MaxCharges", "LifeFlask2MaxCharges", "ManaFlask1MaxCharges", "ManaFlask2MaxCharges"]
    }
    fn run(&self, env: &mut Env, a: ActorId) {
        let all = flasks(env, a);

        // "flask breakdown" de CalcPerform.lua (o PoB só escreve estes na aba Calcs).
        let effect_inc = inc(env, a, &[stat!("FlaskEffect")]);
        let generated = base(env, a, &[stat!("FlaskChargesGenerated")]);
        env.set(a, stat!("FlaskEffect"), effect_inc);
        env.set(a, stat!("FlaskChargeGen"), generated);
        let life_generated = generated + base(env, a, &[stat!("LifeFlaskChargesGenerated")]);
        env.set(a, stat!("LifeFlaskChargeGen"), life_generated);
        let mana_generated = generated + base(env, a, &[stat!("ManaFlaskChargesGenerated")]);
        env.set(a, stat!("ManaFlaskChargeGen"), mana_generated);
        let utility_generated = generated + base(env, a, &[stat!("UtilityFlaskChargesGenerated")]);
        env.set(a, stat!("UtilityFlaskChargeGen"), utility_generated);

        // CalcOffence.lua: os contadores de `env.itemModDB.multipliers` como saída (a parte Itens grava os contadores).
        for name in ["LifeFlaskRecovery", "LifeFlask1MaxCharges", "LifeFlask2MaxCharges", "ManaFlask1MaxCharges", "ManaFlask2MaxCharges"] {
            if let Some(v) = env.get(a, StatId::fmt(format_args!("Multiplier:{name}"))) {
                env.set(a, StatId::of(name), v);
            }
        }

        let ignored = flag(env, a, stat!("FlasksDoNotApplyToPlayer"));
        let no_life = flag(env, a, stat!("CannotRecoverLifeOutsideLeech"));
        let total_rate_inc = inc(env, a, &[stat!("FlaskRecoveryRate")]);
        let duration_inc = inc(env, a, &[stat!("FlaskDuration")]);
        // Lidos também quando nenhum frasco está ligado, como o PoB faz.
        let low_life_more = more(env, a, &[stat!("FlaskLifeRecoveryLowLife")]);
        let mut add: Vec<Mod> = Vec::new();
        // flaskBuffs["LifeFlask"] e flaskBuffs["ManaFlask"]
        let mut buffs: [Vec<(StatId, f64, String)>; 2] = [Vec::new(), Vec::new()];
        for f in all.iter().filter(|f| f.active) {
            let source = format!("Item:{}", f.slot);
            for (k, kind) in ["Life", "Mana"].into_iter().enumerate() {
                let Some(flask_base) = (if k == 0 { f.life_base } else { f.mana_base }) else { continue };
                if k == 0 && no_life {
                    continue;
                }
                let recovery_stat = StatId::fmt(format_args!("Flask{kind}Recovery"));
                let recovery_inc = inc(env, a, &[recovery_stat]);
                let recovery_more = more(env, a, &[recovery_stat]);

                // addFlaskGuard (primeira passada de mergeFlasks)
                if !ignored {
                    let percent = base(env, a, &[StatId::fmt(format_args!("GuardFrom{kind}FlaskRecovery"))]);
                    if percent > 0.0 {
                        // `flaskData.<tipo>Total` = instantâneo + gradual = `<tipo>Base`
                        let recovery = flask_base * (1.0 + recovery_inc / 100.0) * recovery_more * (1.0 + duration_inc / 100.0);
                        add.push(Mod::new(stat!("GuardAbsorbRate"), ModKind::Base, 100.0, &source));
                        // MAX no PoB: entra como `Override` e vale o maior (convenção desta parte).
                        add.push(Mod::new(stat!("GuardAbsorbLimit"), ModKind::Override, recovery * percent / 100.0, &source));
                    }
                }

                // calcFlaskRecovery (segunda passada, `onlyRecovery`)
                let not_removed = if k == 0 { f.life_effect_not_removed } else { f.mana_effect_not_removed };
                if !not_removed && !flag(env, a, StatId::fmt(format_args!("{kind}FlaskEffectNotRemoved"))) {
                    continue;
                }
                let rate_inc = inc(env, a, &[StatId::fmt(format_args!("Flask{kind}RecoveryRate"))]);
                let mut total = flask_base * (1.0 - f.instant_perc / 100.0) * (1.0 + recovery_inc / 100.0) * recovery_more * (1.0 + duration_inc / 100.0);
                let duration = f.duration * (1.0 + duration_inc / 100.0) / (1.0 + total_rate_inc / 100.0) / (1.0 + rate_inc / 100.0);
                if low_life_more > 1.0 && k == 0 {
                    total *= (low_life_more - 1.0) / (1.0 + effect_inc / 100.0) + 1.0;
                }
                let per_second = total / duration;
                // calcFlaskMods(item, "<Life|Mana>Flask", ...): efeito = global + local do frasco.
                let scale = 1.0 + (effect_inc + f.effect_inc) / 100.0;
                let list = &mut buffs[k];
                if !flag(env, a, StatId::fmt(format_args!("{kind}FlaskDoesNotApply"))) {
                    merge(list, StatId::fmt(format_args!("{kind}Recovery")), scale_value(per_second, scale), &source);
                }
                if flag(env, a, StatId::fmt(format_args!("{kind}FlaskAppliesToEnergyShield"))) {
                    merge(list, stat!("EnergyShieldRecovery"), scale_value(per_second, scale), &source);
                }
                if flag(env, a, StatId::fmt(format_args!("{kind}FlaskAppliesToLife"))) {
                    merge(list, stat!("LifeRecovery"), scale_value(per_second, scale), &source);
                }
                if k == 0 {
                    let ward = base(env, a, &[stat!("LifeFlaskRecoveryAppliesToWard")]);
                    if ward > 0.0 {
                        merge(list, stat!("WardRecovery"), scale_value(per_second * ward / 100.0, scale), &source);
                    }
                }
            }
        }
        if !ignored {
            for list in buffs {
                for (stat, value, source) in list {
                    add.push(Mod::new(stat, ModKind::Base, value, &source));
                }
            }
        } else {
            add.clear();
        }
        for m in add {
            env.add_mod(a, m);
        }
    }
}

pub struct FlaskStats;

impl Module for FlaskStats {
    fn name(&self) -> &'static str {
        "flask-stats"
    }
    fn reads(&self) -> &'static [&'static str] {
        &["LifeRecoveryRateMod", "ManaRecoveryRateMod", "EnergyShieldRecoveryRateMod"]
    }
    fn writes(&self) -> &'static [&'static str] {
        // Campos por frasco (`Flask<N>:<campo>`): o nome depende do slot.
        &[]
    }
    fn run(&self, env: &mut Env, a: ActorId) {
        let all = flasks(env, a);
        if all.is_empty() {
            // Sem frasco equipado estes modificadores não mudam número nenhum (no PoB também não): ficam marcados
            // como lidos para não aparecerem como "lido e não usado", que é o aviso do que o motor não modela.
            for name in ["FlaskLifeRecovery", "FlaskManaRecovery", "FlaskLifeRecoveryRate", "FlaskManaRecoveryRate", "FlaskRecoveryRate",
                         "FlaskDuration", "FlaskChargesGained", "LifeFlaskChargesGained", "ManaFlaskChargesGained", "FlaskChargesUsed",
                         "LifeFlaskChargesUsed", "ManaFlaskChargesUsed", "FlaskInstantRecovery", "LifeFlaskInstantRecovery",
                         "ManaFlaskInstantRecovery", "FlaskChanceNotConsumeCharges", "LifeFlaskChargesGenerated", "ManaFlaskChargesGenerated"] {
                env.actor(a).mods.mark_read(StatId::of(name));
            }
            return;
        }
        let duration_inc = inc(env, a, &[stat!("FlaskDuration")]);
        let effect_inc = inc(env, a, &[stat!("FlaskEffect")]);
        let rate_inc = inc(env, a, &[stat!("FlaskRecoveryRate")]);
        let life_rate = env.get(a, stat!("LifeRecoveryRateMod")).unwrap_or(1.0);
        let mana_rate = env.get(a, stat!("ManaRecoveryRateMod")).unwrap_or(1.0);
        let es_rate = env.get(a, stat!("EnergyShieldRecoveryRateMod")).unwrap_or(1.0);
        for f in &all {
            let key = f.key.clone();
            let set = |env: &mut Env, name: &str, v: f64| {
                if v.is_finite() {
                    env.set(a, StatId::fmt(format_args!("{key}:{name}")), v);
                }
            };
            let mut life_duration = 0.0;
            let mut mana_duration = 0.0;
            if let Some(life_base) = f.life_base {
                let recovery = stat!("FlaskLifeRecovery");
                let life_inc = inc(env, a, &[recovery]);
                let life_more = more(env, a, &[recovery]);
                let life_rate_inc = inc(env, a, &[stat!("FlaskLifeRecoveryRate")]);
                let instant_perc = f.instant_perc + base(env, a, &[stat!("FlaskInstantRecovery"), stat!("LifeFlaskInstantRecovery")]);
                let low_more = more(env, a, &[stat!("FlaskLifeRecoveryLowLife")]);
                let low = if low_more > 1.0 { (low_more - 1.0) / (1.0 + effect_inc / 100.0) + 1.0 } else { 1.0 };
                let common = (1.0 + life_inc / 100.0) * life_more * (1.0 + effect_inc / 100.0) * low;
                let inst = life_base * instant_perc / 100.0 * common;
                let gradual = life_base * (1.0 - instant_perc / 100.0) * common * (1.0 + duration_inc / 100.0);
                let grad = gradual * life_rate;
                let es_grad = gradual * es_rate;
                life_duration = f.duration * (1.0 + duration_inc / 100.0) / (1.0 + rate_inc / 100.0) / (1.0 + life_rate_inc / 100.0);
                // `flaskData.lifeTotal` = `lifeBase`
                let life_total = life_base;
                if !flag(env, a, stat!("LifeFlaskDoesNotApply")) {
                    let mut recovered = inst + grad;
                    if f.life_additional > 0.0 && !cfg_bool(env, "conditionFullLife") {
                        let additional = f.life_additional / 100.0 * life_total * life_rate;
                        recovered += additional;
                        set(env, "LifeAdditional", additional);
                    }
                    set(env, "LifeRecovered", recovered);
                    set(env, "LifeInstant", inst);
                    set(env, "LifeGradual", grad);
                    if grad > 0.0 {
                        set(env, "LifeDuration", life_duration);
                    }
                }
                if flag(env, a, stat!("LifeFlaskAppliesToEnergyShield")) {
                    set(env, "EnergyShieldRecovered", inst + es_grad);
                    set(env, "EnergyShieldGradual", es_grad);
                    if es_grad > 0.0 {
                        set(env, "EnergyShieldDuration", life_duration);
                    }
                }
            }
            if let Some(mana_base) = f.mana_base {
                let recovery = stat!("FlaskManaRecovery");
                let mana_inc = inc(env, a, &[recovery]);
                let mana_more = more(env, a, &[recovery]);
                let mana_rate_inc = inc(env, a, &[stat!("FlaskManaRecoveryRate")]);
                let instant_perc = f.instant_perc + base(env, a, &[stat!("FlaskInstantRecovery"), stat!("ManaFlaskInstantRecovery")]);
                let common = (1.0 + mana_inc / 100.0) * mana_more * (1.0 + effect_inc / 100.0);
                let inst = mana_base * instant_perc / 100.0 * common;
                let gradual = mana_base * (1.0 - instant_perc / 100.0) * common * (1.0 + duration_inc / 100.0);
                let grad = gradual * mana_rate;
                let life_grad = gradual * life_rate;
                mana_duration = f.duration * (1.0 + duration_inc / 100.0) / (1.0 + rate_inc / 100.0) / (1.0 + mana_rate_inc / 100.0);
                set(env, "ManaRecovered", inst + grad);
                set(env, "ManaInstant", inst);
                set(env, "ManaGradual", grad);
                if grad > 0.0 {
                    set(env, "ManaDuration", mana_duration);
                }
                if flag(env, a, stat!("ManaFlaskAppliesToLife")) && life_grad > 0.0 {
                    // O tooltip do frasco de Mana mostra esta linha como "Life recovered".
                    set(env, "LifeGradual", life_grad);
                    set(env, "LifeDuration", mana_duration);
                }
            }
            let effect_mod = 1.0 + (f.effect_inc + effect_inc) / 100.0;
            set(env, "EffectMod", effect_mod * 100.0 - 100.0);

            let mut used_inc = inc(env, a, &[stat!("FlaskChargesUsed")]);
            let mut gain_inc = f.gain_inc + inc(env, a, &[stat!("FlaskChargesGained")]);
            let mut generated = f.gain_base + base(env, a, &[stat!("FlaskChargesGenerated")]);
            if f.life_base.is_some() {
                used_inc += inc(env, a, &[stat!("LifeFlaskChargesUsed")]);
                gain_inc += inc(env, a, &[stat!("LifeFlaskChargesGained")]);
                generated += base(env, a, &[stat!("LifeFlaskChargesGenerated")]);
            }
            if f.mana_base.is_some() {
                used_inc += inc(env, a, &[stat!("ManaFlaskChargesUsed")]);
                gain_inc += inc(env, a, &[stat!("ManaFlaskChargesGained")]);
                generated += base(env, a, &[stat!("ManaFlaskChargesGenerated")]);
            }
            let used = (f.charges_used * (1.0 + used_inc / 100.0)).floor();
            set(env, "ChargesUsed", used);
            set(env, "ChargesMax", f.charges_max);
            if used > 0.0 {
                set(env, "Uses", (f.charges_max / used).floor());
            }
            let gain_mod = f.gain_mod * (1.0 + gain_inc / 100.0);
            set(env, "ChargeGainMod", gain_mod * 100.0 - 100.0);
            let total_generated = generated * gain_mod;
            set(env, "ChargesGenerated", total_generated);
            let not_consume = base(env, a, &[stat!("FlaskChanceNotConsumeCharges")]).min(100.0);
            set(env, "ChanceNotConsumeCharges", not_consume);

            // "flask uptime"
            let mut has_uptime = f.life_base.is_none() && f.mana_base.is_none();
            let mut flask_duration = f.duration * (1.0 + duration_inc / 100.0);
            if f.life_base.is_some() && (f.life_effect_not_removed || flag(env, a, stat!("LifeFlaskEffectNotRemoved"))) {
                has_uptime = true;
                flask_duration = life_duration;
            } else if f.mana_base.is_some() && (f.mana_effect_not_removed || flag(env, a, stat!("ManaFlaskEffectNotRemoved"))) {
                has_uptime = true;
                flask_duration = mana_duration;
            }
            if has_uptime {
                let charges_used = f.charges_used * (1.0 + used_inc / 100.0);
                if charges_used > 0.0 && flask_duration > 0.0 {
                    let average_generated = total_generated * flask_duration;
                    let minimum = (average_generated / charges_used * 100.0).min(100.0);
                    if minimum < 100.0 && not_consume < 100.0 {
                        let average_used = charges_used * (100.0 - not_consume) / 100.0;
                        set(env, "UptimeAvg", (average_generated / average_used * 100.0).min(100.0));
                        set(env, "UptimeMin", minimum);
                    } else {
                        set(env, "UptimeAvg", 100.0);
                        set(env, "UptimeMin", 100.0);
                    }
                }
            }
        }
    }
}
