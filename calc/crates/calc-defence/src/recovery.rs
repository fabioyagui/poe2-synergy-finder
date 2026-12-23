//! Recuperação: regeneração de Mana, Life, Energy Shield e Ward, recarga de Energy Shield e recoup.
//! Porta os trechos "Recovery modifiers", "Regeneration", "Energy Shield Recharge" e o recoup base de
//! `calcs.defence` (PoB `Modules/CalcDefence.lua`). Rage fica de fora (o motor ainda não tem o recurso).
use crate::block::{each_dmg, DMG};
use crate::db::{base, flag, inc, misc, modf, more, over, round_dec};
use calc_core::{stat, ActorId, Env, Module, StatId};
use std::sync::OnceLock;

/// Ordem do PoB (`resources`), sem Rage.
const RES: [&str; 4] = ["Mana", "Life", "EnergyShield", "Ward"];
const RECOUP: [&str; 3] = ["Life", "Mana", "EnergyShield"];

struct Ids {
    pool: [StatId; 4],
    regen: [StatId; 4],
    recovery_rate: [StatId; 4],
    regen_percent: [StatId; 4],
    degen: [StatId; 4],
    degen_percent: [StatId; 4],
    recovery: [StatId; 4],
    overflow: [StatId; 4],
    no_regen: [StatId; 4],
    cannot_gain: [StatId; 4],
    unaffected: [StatId; 4],
    regen_inc: [StatId; 4],
    regen_recovery: [StatId; 4],
    recovery_rate_mod: [StatId; 4],
    /// [de][para]: "LifeRegenerationRecoversEnergyShield".
    recovers: [[StatId; 4]; 4],
    recoup: [StatId; 3],
    /// [recurso][tipo de dano]: "PhysicalLifeRecoup".
    typed_recoup: [[StatId; 5]; 3],
}

fn each(f: impl Fn(&str) -> String) -> [StatId; 4] {
    RES.map(|r| StatId::of(&f(r)))
}

fn ids() -> &'static Ids {
    static IDS: OnceLock<Ids> = OnceLock::new();
    IDS.get_or_init(|| Ids {
        pool: each(|r| r.to_string()),
        regen: each(|r| format!("{r}Regen")),
        recovery_rate: each(|r| format!("{r}RecoveryRate")),
        regen_percent: each(|r| format!("{r}RegenPercent")),
        degen: each(|r| format!("{r}Degen")),
        degen_percent: each(|r| format!("{r}DegenPercent")),
        recovery: each(|r| format!("{r}Recovery")),
        overflow: each(|r| format!("Overflow{r}Recovery")),
        no_regen: each(|r| format!("No{r}Regen")),
        cannot_gain: each(|r| format!("CannotGain{r}")),
        unaffected: each(|r| format!("UnaffectedBy{r}Regen")),
        regen_inc: each(|r| format!("{r}RegenInc")),
        regen_recovery: each(|r| format!("{r}RegenRecovery")),
        recovery_rate_mod: each(|r| format!("{r}RecoveryRateMod")),
        recovers: RES.map(|from| each(|to| format!("{from}RegenerationRecovers{to}"))),
        recoup: RECOUP.map(|r| StatId::of(&format!("{r}Recoup"))),
        typed_recoup: RECOUP.map(|r| each_dmg(|d| format!("{d}{r}Recoup"))),
    })
}

pub struct Recovery;

impl Module for Recovery {
    fn name(&self) -> &'static str {
        "recovery"
    }
    fn reads(&self) -> &'static [&'static str] {
        &["Life", "Mana", "Str", "Dex", "Int", "EnergyShield", "Ward", "Armour", "Evasion", "ConditionalMultipliers"]
    }
    fn writes(&self) -> &'static [&'static str] {
        &["LifeRecoveryRateMod", "ManaRecoveryRateMod", "EnergyShieldRecoveryRateMod",
          "ManaRegen", "LifeRegen", "EnergyShieldRegen", "WardRegen",
          "ManaRegenInc", "LifeRegenInc", "EnergyShieldRegenInc", "WardRegenInc",
          "ManaDegen", "LifeDegen", "EnergyShieldDegen", "WardDegen",
          "ManaRecovery", "LifeRecovery", "EnergyShieldRecovery", "WardRecovery",
          "ManaRegenRecovery", "LifeRegenRecovery", "EnergyShieldRegenRecovery", "WardRegenRecovery",
          "ManaRegenPercent", "LifeRegenPercent", "EnergyShieldRegenPercent", "WardRegenPercent",
          "EnergyShieldRecharge", "EnergyShieldRechargeDelay", "LifeRecharge",
          "LifeRecoup", "ManaRecoup", "EnergyShieldRecoup", "anyRecoup",
          "PhysicalLifeRecoup", "LightningLifeRecoup", "ColdLifeRecoup", "FireLifeRecoup", "ChaosLifeRecoup",
          "PhysicalManaRecoup", "LightningManaRecoup", "ColdManaRecoup", "FireManaRecoup", "ChaosManaRecoup",
          "PhysicalEnergyShieldRecoup", "LightningEnergyShieldRecoup", "ColdEnergyShieldRecoup", "FireEnergyShieldRecoup", "ChaosEnergyShieldRecoup"]
    }
    fn run(&self, env: &mut Env, a: ActorId) {
        let ids = ids();
        for (cond, what) in [
            (stat!("ArcaneSurge"), "Arcane Surge (regeneração de Mana)"),
            (stat!("AffectedByArcaneSurge"), "Arcane Surge (regeneração de Mana)"),
        ] {
            if env.actor(a).conditions.contains(&cond) {
                env.note_unmodelled("Defence", what);
            }
        }
        for (f, what) in [
            (stat!("ArmourAppliesToEnergyShieldRecharge"), "Armour aplicado à recarga de Energy Shield"),
            (stat!("ManaRegenToEnergyShieldRegen"), "regeneração de Mana aplicada a outro recurso"),
            (stat!("LifeRegenToEnergyShieldRegen"), "regeneração de Life aplicada a outro recurso"),
            (stat!("AddLifeRecoupToEnergyShieldRecoup"), "recoup de Life somado ao de Energy Shield"),
            (stat!("AddManaRecoupToEnergyShieldRecoup"), "recoup de Mana somado ao de Energy Shield"),
        ] {
            if flag(env, a, f) {
                env.note_unmodelled("Defence", what);
            }
        }

        // Modificadores de taxa de recuperação
        let cannot_recover_life = flag(env, a, stat!("CannotRecoverLifeOutsideLeech"));
        // índice em RES: 0 Mana, 1 Life, 2 EnergyShield, 3 Ward (Ward não tem RecoveryRateMod no PoB: vale 1)
        let mut rate_mod = [1.0f64; 4];
        rate_mod[0] = modf(env, a, &[ids.recovery_rate[0]]);
        if !cannot_recover_life {
            rate_mod[1] = modf(env, a, &[ids.recovery_rate[1]]);
        }
        rate_mod[2] = modf(env, a, &[ids.recovery_rate[2]]);
        for i in 0..3 {
            env.set(a, ids.recovery_rate_mod[i], rate_mod[i]);
        }

        // Modificadores INC que o PoB copia de um stat para outro antes da regeneração.
        let mut extra_regen_inc = [0.0f64; 4];
        if flag(env, a, stat!("LifeRegenAppliesToManaRegen")) {
            extra_regen_inc[0] += inc(env, a, &[ids.regen[1]]);
        }
        let mut extra_recharge_inc = 0.0;
        if flag(env, a, stat!("MovementSpeedAppliesToEnergyShieldRecharge")) {
            extra_recharge_inc += inc(env, a, &[stat!("MovementSpeed")]);
        }
        if flag(env, a, stat!("ManaRegenAppliesToEnergyShieldRecharge")) {
            extra_recharge_inc += inc(env, a, &[ids.regen[0]]) + extra_regen_inc[0];
        }

        // Regeneração
        let mut extra_recovery = [0.0f64; 4];
        let mut extra_overflow = [0.0f64; 4];
        for i in 0..4 {
            let pool = env.get(a, ids.pool[i]).unwrap_or(0.0);
            let names = [ids.regen[i], ids.recovery_rate[i]];
            let n = inc(env, a, &names) + extra_regen_inc[i];
            let m = more(env, a, &names);
            let mut regen_rate = 0.0;
            if !(flag(env, a, ids.no_regen[i]) || flag(env, a, ids.cannot_gain[i])) {
                let b = base(env, a, &[ids.regen[i]]) + pool * base(env, a, &[ids.regen_percent[i]]) / 100.0;
                let regen = b * (1.0 + n / 100.0) * m;
                if regen != 0.0 {
                    for j in i + 1..4 {
                        if flag(env, a, ids.recovers[i][j]) {
                            extra_recovery[j] += regen;
                        }
                    }
                }
                regen_rate = round_dec(regen, 1);
            }
            let base_degen = base(env, a, &[ids.degen[i]]) + pool * base(env, a, &[ids.degen_percent[i]]) / 100.0;
            let degen = if base_degen > 0.0 { base_degen * modf(env, a, &[ids.degen[i]]) } else { 0.0 };
            let recovery = (base(env, a, &[ids.recovery[i]]) + extra_recovery[i]) * rate_mod[i];
            let overflow = base(env, a, &[ids.overflow[i]]) + extra_overflow[i];
            let mut regen_recovery = (if flag(env, a, ids.unaffected[i]) { 0.0 } else { regen_rate }) - degen + recovery + overflow;
            if i == 1 && regen_recovery > 0.0 && flag(env, a, stat!("ZealotsOath")) {
                extra_overflow[2] += regen_recovery - recovery;
                regen_recovery = 0.0;
            }
            env.set(a, ids.regen[i], regen_rate);
            env.set(a, ids.regen_inc[i], n);
            env.set(a, ids.degen[i], degen);
            env.set(a, ids.recovery[i], recovery);
            env.set(a, ids.regen_recovery[i], regen_recovery);
            env.set(a, ids.regen_percent[i], if pool > 0.0 { round_dec(regen_recovery / pool * 100.0, 1) } else { 0.0 });
        }

        // Recarga de Energy Shield
        let to_life = flag(env, a, stat!("EnergyShieldRechargeAppliesToLife")) && !cannot_recover_life;
        let to_es = !(flag(env, a, stat!("NoEnergyShieldRecharge")) || flag(env, a, stat!("CannotGainEnergyShield")));
        let rc = stat!("EnergyShieldRecharge");
        if to_life || to_es {
            let n = inc(env, a, &[rc]) + extra_recharge_inc;
            let m = more(env, a, &[rc]);
            let rate = misc(env, "EnergyShieldRechargeBase", 0.125);
            if to_life {
                let recharge = env.get(a, stat!("Life")).unwrap_or(0.0) * rate * (1.0 + n / 100.0) * m;
                env.set(a, stat!("LifeRecharge"), round_dec(recharge * rate_mod[1], 1));
            }
            if to_es {
                let recharge = env.get(a, stat!("EnergyShield")).unwrap_or(0.0) * rate * (1.0 + n / 100.0) * m;
                env.set(a, rc, round_dec(recharge * rate_mod[2], 1));
            }
            let faster = stat!("EnergyShieldRechargeFaster");
            let delay_base = over(env, a, &[stat!("EnergyShieldRechargeBase")])
                .unwrap_or_else(|| misc(env, "EnergyShieldRechargeDelay", 4.0) + base(env, a, &[faster]));
            env.set(a, stat!("EnergyShieldRechargeDelay"), delay_base / (1.0 + inc(env, a, &[faster]) / 100.0));
        } else {
            env.set(a, rc, 0.0);
        }

        // Recoup base e por tipo de dano
        let mut any = 0.0;
        for r in 0..3 {
            // RECOUP: 0 Life, 1 Mana, 2 EnergyShield -> índice em RES
            let rm = rate_mod[[1, 0, 2][r]];
            let v = base(env, a, &[ids.recoup[r]]) * rm;
            any += v;
            env.set(a, ids.recoup[r], v);
        }
        for r in 0..3 {
            let rm = rate_mod[[1, 0, 2][r]];
            for d in 0..DMG.len() {
                let v = base(env, a, &[ids.typed_recoup[r][d]]) * rm;
                any += v;
                env.set(a, ids.typed_recoup[r][d], v);
            }
        }
        env.set(a, stat!("anyRecoup"), any);
    }
}
