//! `preDamageFunc` das skills: a lógica que o PoB escreve em código dentro de `Data/Skills/*.lua`, portada como
//! uma função Rust por skill num registro só (id da skill -> função). Path of Building Community, licença MIT.
//!
//! Cada função lê a skill montada e devolve o que o `preDamageFunc` dela escreve em `skillData`. Skill com
//! `preDamageFunc` fora do registro continua sem dano escrito (aviso em `unmodelled`): nada é aproximado.
//! Para acrescentar uma skill: escrever a função, pôr a linha em `REGISTRY` e um caso em
//! `oracle/cases/42-ataque2-predamage.json` (`tools/offence/make_ataque2_cases.py`).
use crate::db::{Cfg, Ctx};
use crate::skill::ActiveSkill;
use calc_core::{stat, ActorId, Env, StatId};

/// O que um `preDamageFunc` pode escrever em `skillData`.
#[derive(Default)]
pub(crate) struct Pre {
    pub hit_time_multiplier: Option<f64>,
    pub channel_time_multiplier: Option<f64>,
}

type Func = fn(&Ctx, &Cfg, &ActiveSkill) -> Pre;

/// `skillModList:Sum("BASE", skillCfg, "Multiplier:<nome>")`.
fn stages(ctx: &Ctx, cfg: &Cfg, name: &str) -> f64 {
    ctx.base(cfg, &[StatId::of(name)])
}

/// Canal com hit ao soltar: os dois tempos valem `skillData.channelPercentOfAttackTime`.
fn channel_percent(_: &Ctx, _: &Cfg, skill: &ActiveSkill) -> Pre {
    let v = skill.data(stat!("channelPercentOfAttackTime"));
    Pre { hit_time_multiplier: v, channel_time_multiplier: v }
}

#[allow(dead_code)]
fn both(v: f64) -> Pre {
    Pre { hit_time_multiplier: Some(v), channel_time_multiplier: Some(v) }
}

fn channel_only(v: f64) -> Pre {
    Pre { hit_time_multiplier: None, channel_time_multiplier: Some(v) }
}

/// Registro: id da skill -> função. Fonte de cada uma: o `preDamageFunc` da skill no arquivo indicado.
/// Fora do registro em 2026-12-23, com o motivo: Flameblast, Detonating Arrow, Supercharged Slam e Plasma Blast
/// (a função foi escrita e o caso pequeno não fechou com o PoB: há outra causa além dos tempos, não achada);
/// Temper Weapon (sem caso); Cyclone e Arctic Cyclone (`cycloneSandDiskHitTime`); Bonestorm (lê `ProjectileCount`);
/// Flicker Strike, Eviscerate e Infernal Step (põem `Speed`/`Damage` more e `averageBurstHits`); Perforate
/// (`averageBurstHits`); Enemy Explode; Minion Instability (lê a Life do minion); Doedre's Undoing (support).
const REGISTRY: &[(&str, Func)] = &[
    // Data/Skills/act_dex.lua
    ("SnipePlayer", channel_percent),
    // Data/Skills/act_int.lua
    ("GatheringStormPlayer", channel_percent),
    ("IncineratePlayer", |ctx, cfg, _| channel_only(stages(ctx, cfg, "Multiplier:IncinerateStage"))),
    // Data/Skills/act_str.lua
    ("PerfectStrikePlayer", channel_percent),
    ("ShieldChargePlayer", |_, _, _| both(1.0)),
];

/// A skill tem `preDamageFunc` e ele está no registro (outra lógica própria, como `preDotFunc`, não é coberta aqui).
pub(crate) fn covers(skill: &ActiveSkill) -> bool {
    skill.custom_logic.iter().all(|f| f == "preDamageFunc") && REGISTRY.iter().any(|(id, _)| *id == skill.id)
}

/// A skill com o que o `preDamageFunc` escreve em `skillData`. `None` quando não há função no registro.
pub(crate) fn apply(env: &Env, actor: ActorId, skill: &ActiveSkill) -> Option<ActiveSkill> {
    if !covers(skill) {
        return None;
    }
    let func = REGISTRY.iter().find(|(id, _)| *id == skill.id)?.1;
    let ctx = Ctx::new(env, actor, &skill.mods);
    let conds = &env.actor(actor).conditions;
    let cfg = Cfg { conds, types: &skill.types, flags: &skill.cfg_flags, keywords: &skill.keywords };
    let pre = func(&ctx, &cfg, skill);
    let mut patched = skill.clone();
    if let Some(v) = pre.hit_time_multiplier {
        patched.data.insert(stat!("hitTimeMultiplier"), v);
    }
    if let Some(v) = pre.channel_time_multiplier {
        patched.data.insert(stat!("channelTimeMultiplier"), v);
    }
    Some(patched)
}
