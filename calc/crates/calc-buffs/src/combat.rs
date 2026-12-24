//! Condições e modificadores que o PoB liga pela skill principal e pelas skills ativas, em modo de combate.
//! Portado do PoB 0.27.0 (MIT): `Modules/CalcPerform.lua`, `doActorAttribsConditions` (bloco `env.mode_combat`:
//! "recently" da skill principal, formas de Bear/Wolf/Wyvern, `Gigantic`) e `calcs.perform` (`HaveCompanion`);
//! `Modules/ConfigOptions.lua`, opção `companionInPresence` (ligada por padrão).
use crate::skills::Built;
use calc_core::{stat, ActorId, Cond, Env, Mod, ModKind, StatId};

fn cfg_bool(env: &Env, key: &str, default: bool) -> bool {
    env.build.config.get(key).and_then(|v| v.as_bool()).unwrap_or(default)
}

/// Aplica ao jogador o que depende de quais skills existem. `built` = todas as skills ativas montadas.
pub fn apply(env: &mut Env, actor: ActorId, built: &[Built]) {
    let mut conditions: Vec<&str> = Vec::new();
    let mut mods: Vec<Mod> = Vec::new();
    if let Some(main) = built.iter().find(|b| b.main && !b.skill.id.is_empty()) {
        let s = &main.skill;
        let flag = |f: &str| s.has_flag(f);
        let triggered = s.data(stat!("triggered")).is_some_and(|v| v != 0.0);
        let placed = flag("trap") || flag("mine") || flag("totem");
        if !triggered && !placed {
            if flag("attack") {
                conditions.push("AttackedRecently");
            } else if flag("spell") {
                conditions.push("CastSpellRecently");
            }
            if s.has_type("Movement") {
                conditions.push("UsedMovementSkillRecently");
            }
            if flag("minion") && flag("duration") {
                conditions.push("UsedMinionSkillRecently");
            }
            if s.has_type("Vaal") {
                conditions.push("UsedVaalSkillRecently");
            }
            if s.has_type("Channel") {
                conditions.push("Channelling");
            }
        }
        let form = |name: &str| Mod::new(StatId::of("?"), ModKind::Base, 0.0, name);
        if s.has_type("Bear") {
            conditions.extend(["Shapeshifted", "BearForm"]);
            for elem in ["Fire", "Cold", "Lightning"] {
                mods.push(Mod { stat: StatId::fmt(format_args!("ArmourAppliesTo{elem}DamageTaken")), value: 30.0, ..form("Bear Form") });
            }
            // { type = "Multiplier", var = "Level", base = 10 }: 10 por nível mais 10.
            let level = env.actor(actor).level as f64;
            mods.push(Mod { stat: stat!("Armour"), value: 10.0 * level + 10.0, ..form("Bear Form") });
        }
        if s.has_type("Wolf") {
            conditions.extend(["Shapeshifted", "WolfForm"]);
            mods.push(Mod { stat: stat!("MovementSpeed"), kind: ModKind::Inc, value: 30.0, ..form("Wolf Form") });
        }
        if s.has_type("Wyvern") {
            conditions.extend(["Shapeshifted", "WyvernForm"]);
            for name in ["EnergyShieldRechargeFaster", "StunThreshold", "AilmentThreshold"] {
                mods.push(Mod { stat: StatId::of(name), kind: ModKind::Inc, value: 50.0, ..form("Wyvern Form") });
            }
        }
        if flag("hit") && !flag("fakeHit") && !placed {
            conditions.push("HitRecently");
            if flag("spell") {
                conditions.push("HitSpellRecently");
            }
        }
        if flag("totem") {
            conditions.extend(["HaveTotem", "SummonedTotemRecently"]);
            if flag("hit") {
                conditions.push("TotemsHitRecently");
                if flag("spell") {
                    conditions.push("TotemsSpellHitRecently");
                }
            }
        }
        if flag("mine") {
            conditions.push("DetonatedMinesRecently");
        }
        if flag("trap") {
            conditions.push("TriggeredTrapsRecently");
        }
    }
    if env.flag(actor, stat!("Gigantic")) {
        mods.push(Mod::new(stat!("Life"), ModKind::More, 20.0, "Gigantic"));
        mods.push(Mod::new(stat!("Damage"), ModKind::More, 20.0, "Gigantic"));
    }
    // calcs.perform: `Condition:HaveCompanion` por skill ativa com o tipo CreatesCompanion; a config
    // `companionInPresence` (padrão ligada) dá `CompanionInPresence` a quem tem companion.
    if built.iter().any(|b| !b.skill.id.is_empty() && b.skill.has_type("CreatesCompanion")) {
        conditions.push("HaveCompanion");
        if cfg_bool(env, "companionInPresence", true) {
            conditions.push("CompanionInPresence");
        }
    }
    let set = &mut env.actor_mut(actor).conditions;
    for c in conditions {
        set.insert(StatId::of(c));
    }
    for mut m in mods {
        m.when = Vec::<Cond>::new();
        env.add_mod(actor, m);
    }
}
