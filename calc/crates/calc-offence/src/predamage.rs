//! `preDamageFunc` das skills: a lógica que o PoB escreve em código dentro de `Data/Skills/*.lua`, portada como
//! uma função Rust por skill num registro só (id da skill -> função). Path of Building Community, licença MIT.
//!
//! Cada função lê a skill montada e devolve o que o `preDamageFunc` dela escreve em `skillData` e os modificadores
//! que ele põe na lista da skill. Skill com `preDamageFunc` fora do registro continua sem dano escrito (aviso em
//! `unmodelled`): nada é aproximado.
//! Para acrescentar uma skill: escrever a função, pôr a linha em `REGISTRY` e um caso em
//! `oracle/cases/42-ataque3-predamage*.json` (`tools/predamage/make_cases.py`).
//!
//! Aqui fica também a contagem de estágios de `Modules/CalcActiveSkill.lua` (`Multiplier:<Skill>Stage`), que os
//! `preDamageFunc` de canal leem; ela vale para qualquer skill com `Multiplier:<Skill>MaxStages`.
use crate::db::{Cfg, Ctx};
use crate::skill::ActiveSkill;
use calc_core::{stat, ActorId, Cond, Env, Mod, ModKind, StatId};

/// O que um `preDamageFunc` escreve: chaves de `skillData`, modificadores novos na lista da skill e avisos.
#[derive(Default)]
pub(crate) struct Pre {
    pub data: Vec<(StatId, f64)>,
    pub mods: Vec<Mod>,
    pub notes: Vec<String>,
}

impl Pre {
    fn data(mut self, key: &str, v: f64) -> Pre {
        self.data.push((StatId::of(key), v));
        self
    }

    /// `skillData.hitTimeMultiplier` e `skillData.channelTimeMultiplier` com o mesmo valor.
    fn both(v: f64) -> Pre {
        Pre::default().data("hitTimeMultiplier", v).data("channelTimeMultiplier", v)
    }

    fn channel_only(v: f64) -> Pre {
        Pre::default().data("channelTimeMultiplier", v)
    }

    /// `skillModList:NewMod(nome, "MORE", valor, fonte, ModFlag.Attack)`.
    fn attack_more(mut self, name: &str, value: f64, source: &str) -> Pre {
        let mut m = Mod::new(StatId::of(name), ModKind::More, value, source);
        m.when.push(Cond::ModFlag("Attack".to_string()));
        self.mods.push(m);
        self
    }
}

type Func = fn(&Ctx, &Cfg, &ActiveSkill) -> Pre;

/// `skillModList:Sum("BASE", skillCfg, nome)`.
fn sum(ctx: &Ctx, cfg: &Cfg, name: &str) -> f64 {
    // `+ 0.0`: a soma de lista vazia em Rust é -0.0, e um tempo de -0 viraria um ritmo de -infinito.
    ctx.base(cfg, &[StatId::of(name)]) + 0.0
}

/// Canal com hit ao soltar: os dois tempos valem `skillData.channelPercentOfAttackTime`.
fn channel_percent(_: &Ctx, _: &Cfg, skill: &ActiveSkill) -> Pre {
    match skill.data(stat!("channelPercentOfAttackTime")) {
        Some(v) => Pre::both(v),
        None => Pre::default(),
    }
}

/// Data/Skills/act_int.lua, Bonestorm:
/// `hitTimeMultiplier = channelTimeMultiplier = math.ceil(estágios / output.ProjectileCount or 1)` (a precedência
/// do Lua faz o `or 1` valer para a divisão, que nunca é nil) e `dpsMultiplier = estágios`.
/// `output.ProjectileCount` é o de CalcOffence.lua, "Calculate skill type stats".
fn bonestorm(ctx: &Ctx, cfg: &Cfg, skill: &ActiveSkill) -> Pre {
    let stages = sum(ctx, cfg, "Multiplier:BonestormStage");
    let count = if ctx.flag(cfg, stat!("NoAdditionalProjectiles")) {
        let extra = skill.data(stat!("fixedProjectileCount")).and(skill.data(stat!("extraBaseProjectiles"))).unwrap_or(0.0);
        1.0 + extra
    } else {
        let base = sum(ctx, cfg, "ProjectileCount")
            + 2.0 * sum(ctx, cfg, "TwoAdditionalProjectilesChance") / 100.0
            + sum(ctx, cfg, "SurpassingProjectileChance") / 100.0;
        base * ctx.more(cfg, &[stat!("ProjectileCount")])
    };
    Pre::both((stages / count).ceil()).data("dpsMultiplier", stages)
}

/// Data/Skills/act_int.lua, Flicker Strike: 1 + golpes extras por Power Charge; só os extras têm o "more" de
/// velocidade, e o PoB faz a média na sequência inteira.
fn flicker_strike(ctx: &Ctx, cfg: &Cfg, skill: &ActiveSkill) -> Pre {
    let additional = sum(ctx, cfg, "AdditionalFlickersPerPowerCharge");
    let mut pre = Pre::default().data("averageBurstHits", 1.0 + additional);
    if additional > 0.0 {
        let Some(more) = skill.data(stat!("flickerMoreSpeed")) else {
            pre.notes.push("Flicker Strike: skillData.flickerMoreSpeed ausente (o PoB falharia aqui)".to_string());
            return pre;
        };
        let speed_mult = 1.0 + more / 100.0;
        let average = (1.0 + additional) / (1.0 + additional / speed_mult);
        pre = pre.attack_more("Speed", (average - 1.0) * 100.0, "Flicker Strike additional strikes");
    }
    pre
}

/// Data/Skills/act_str.lua, Eviscerate: a abertura é um ataque normal que não bate, seguido dos golpes rápidos; o
/// dano cresce por golpe anterior e o PoB faz a média.
fn eviscerate(ctx: &Ctx, cfg: &Cfg, skill: &ActiveSkill) -> Pre {
    let strikes = sum(ctx, cfg, "EviscerateStrikes");
    if strikes <= 0.0 {
        return Pre::default();
    }
    let (Some(more), Some(per)) = (skill.data(stat!("flickersMoreSpeed")), skill.data(stat!("damagePerFlicker"))) else {
        let mut pre = Pre::default();
        pre.notes.push("Eviscerate: skillData.flickersMoreSpeed ou damagePerFlicker ausente (o PoB falharia aqui)".to_string());
        return pre;
    };
    let average = strikes / (1.0 + strikes / (1.0 + more / 100.0));
    Pre::default()
        .data("averageBurstHits", strikes)
        .attack_more("Speed", (average - 1.0) * 100.0, "Eviscerate Strikes")
        .attack_more("Damage", (strikes - 1.0) * per / 2.0, "Eviscerate damage per strike")
}

/// Data/Skills/act_str.lua, Perforate: a broca dura 0,8 s (`floor(0.8 / intervalo) + 1` hits).
fn perforate(_: &Ctx, _: &Cfg, skill: &ActiveSkill) -> Pre {
    match (skill.data(stat!("perforateDrill")), skill.data(stat!("hitTimeOverride"))) {
        (Some(_), Some(interval)) if interval > 0.0 => Pre::default().data("averageBurstHits", (0.8 / interval).floor() + 1.0),
        _ => Pre::default(),
    }
}

/// Data/Skills/other.lua, Infernal Step: o primeiro golpe é normal e os outros têm o "more" de velocidade.
fn infernal_step(ctx: &Ctx, cfg: &Cfg, skill: &ActiveSkill) -> Pre {
    let (Some(base), Some(more)) = (skill.data(stat!("baseFlickers")), skill.data(stat!("flickerMoreSpeed"))) else {
        let mut pre = Pre::default();
        pre.notes.push("Infernal Step: skillData.baseFlickers ou flickerMoreSpeed ausente (o PoB falharia aqui)".to_string());
        return pre;
    };
    let strikes = base + sum(ctx, cfg, "AdditionalFlickersPerSacrificialFlame");
    let mut pre = Pre::default().data("averageBurstHits", strikes);
    if strikes > 1.0 {
        let speed_mult = 1.0 + more / 100.0;
        let average = strikes / (1.0 + (strikes - 1.0) / speed_mult);
        pre = pre.attack_more("Speed", (average - 1.0) * 100.0, "Infernal Step strikes");
    }
    pre
}

/// Data/Skills/act_str.lua, `cycloneSandDiskHitTime` (Cyclone e Arctic Cyclone): os discos de areia batem no intervalo
/// de criação × intervalo de hit / `output.Duration`. Só o statSet dos discos traz os dois intervalos.
fn sand_disks(ctx: &Ctx, cfg: &Cfg, skill: &ActiveSkill) -> Pre {
    let (Some(spawn), Some(hit)) = (skill.data(stat!("sandDiskSpawnInterval")), skill.data(stat!("sandDiskHitInterval"))) else {
        return Pre::default();
    };
    let names = [stat!("Duration"), stat!("PrimaryDuration"), stat!("DamagingAilmentDuration")];
    let base = skill.data(stat!("duration")).unwrap_or(0.0) + ctx.base(cfg, &names[..2]);
    if skill.data(stat!("debuff")).is_some() {
        let mut pre = Pre::default();
        pre.notes.push("Cyclone: duração de debuff no intervalo dos discos de areia não portada".to_string());
        return pre;
    }
    let tick = crate::db::misc(ctx.env, "ServerTickRate", 1.0 / 0.033);
    let duration = (base * ctx.modf(cfg, &names).max(0.0) * tick).ceil() / tick;
    if duration > 0.0 {
        Pre::default().data("hitTimeOverride", spawn * hit / duration)
    } else {
        Pre::default()
    }
}

/// Registro: id da skill -> função. Fonte de cada uma: o `preDamageFunc` da skill no arquivo indicado.
/// São 18 no PoB 0.27.0, e não há outro tipo de função de skill nele (`python tools/predamage/list_funcs.py`).
/// Fora do registro, com o motivo:
/// - `ChaosFrogExplosionPlayer` (sup_int.lua, Dark Consequences do support Doedre's Undoing): skill concedida por
///   support e disparada (`Triggered`), que o motor não monta como skill principal; sem caso, não entra;
/// - `EnemyExplode` (other.lua): lê os mods `ExplodeMod` (tipo LIST) e a fonte da explosão escolhida, que o motor
///   não tem;
/// - `MinionInstability` (minion.lua): skill de minion que põe `FireBonusMin/Max` = Life do minion × multiplicador;
///   o motor não monta essa skill (ela nasce do nó, não de `skill_list`).
const REGISTRY: &[(&str, Func)] = &[
    // Data/Skills/act_dex.lua
    ("DetonatingArrowPlayer", |ctx, cfg, _| Pre::both(sum(ctx, cfg, "Multiplier:DetonatingArrowStage"))),
    ("SnipePlayer", channel_percent),
    // Data/Skills/act_int.lua
    ("BonestormPlayer", bonestorm),
    ("FlameblastPlayer", |ctx, cfg, _| Pre::both(sum(ctx, cfg, "Multiplier:FlameblastStage"))),
    ("FlickerStrikePlayer", flicker_strike),
    ("GatheringStormPlayer", channel_percent),
    ("IncineratePlayer", |ctx, cfg, _| Pre::channel_only(sum(ctx, cfg, "Multiplier:IncinerateStage"))),
    // Data/Skills/act_str.lua
    ("PerfectStrikePlayer", channel_percent),
    ("ShieldChargePlayer", |_, _, _| Pre::both(1.0)),
    ("SuperchargedSlamPlayer", |ctx, cfg, _| Pre::both(sum(ctx, cfg, "Multiplier:SuperchargedSlamStage"))),
    ("EvisceratePlayer", eviscerate),
    ("PerforatePlayer", perforate),
    ("PlasmaBlastPlayer", |_, _, _| Pre::channel_only(1.0)),
    ("CyclonePlayer", sand_disks),
    ("ArcticCyclonePlayer", sand_disks),
    // Data/Skills/other.lua
    ("TemperWeaponPlayer", |ctx, cfg, _| Pre::channel_only(sum(ctx, cfg, "Multiplier:TemperWeaponStage"))),
    ("InfernalStepPlayer", infernal_step),
];

fn func_of(skill: &ActiveSkill) -> Option<Func> {
    REGISTRY.iter().find(|(id, _)| *id == skill.id).map(|(_, f)| *f)
}

/// A skill tem `preDamageFunc` e ele está no registro (outra lógica própria não é coberta aqui).
pub(crate) fn covers(skill: &ActiveSkill) -> bool {
    skill.custom_logic.iter().all(|f| f == "preDamageFunc") && func_of(skill).is_some()
}

/// Modules/CalcActiveSkill.lua, `buildActiveSkillModList`, trecho dos estágios: com `Multiplier:<Skill>MaxStages`
/// acima de zero a skill ganha `Multiplier:<Skill>Stage` = min(limite, estágios) e
/// `Multiplier:<Skill>StageAfterFirst` = min(limite − 1, estágios − 1). `<Skill>` é o nome da skill sem espaços.
///
/// Estágios = max(contagem escolhida na gem, 1 + `Multiplier:<Skill>MinimumStage`). A contagem escolhida
/// (`skillStageCount` do XML) não existe na `Build` do motor: vale o padrão do PoB, 1.
fn stage_mods(ctx: &Ctx, cfg: &Cfg, skill: &ActiveSkill) -> (Vec<Mod>, Option<String>) {
    let name: String = skill.name.split_whitespace().collect();
    let key = |suffix: &str| StatId::fmt(format_args!("Multiplier:{name}{suffix}"));
    let mut mods = Vec::new();
    let per_projectile = ctx.base(cfg, &[stat!("MaxStagesPerAdditionalProjectile")]);
    let mut limit = ctx.base(cfg, &[key("MaxStages")]);
    if per_projectile != 0.0 {
        let additional = ctx.base(cfg, &[stat!("ProjectileCount")]) * ctx.more(cfg, &[stat!("ProjectileCount")]) - 1.0;
        let extra = (additional * per_projectile).floor();
        mods.push(Mod::new(key("MaxStages"), ModKind::Base, extra, "Additional Projectiles"));
        limit += extra;
    }
    if limit > 0.0 {
        let count = 1f64.max(1.0 + ctx.base(cfg, &[key("MinimumStage")]));
        mods.push(Mod::new(key("Stage"), ModKind::Base, limit.min(count), "Base"));
        mods.push(Mod::new(key("StageAfterFirst"), ModKind::Base, (limit - 1.0).min(count - 1.0), "Base"));
        if limit > count {
            let note = format!("estágios de {}: {count} de {limit} (padrão do PoB); a contagem escolhida na gem (skillStageCount) não é lida", skill.name);
            return (mods, Some(note));
        }
    }
    (mods, None)
}

/// A skill com os estágios e com o que o `preDamageFunc` dela escreve. `None` quando nada muda.
pub(crate) fn apply(env: &Env, actor: ActorId, skill: &ActiveSkill) -> Option<ActiveSkill> {
    let conds = &env.actor(actor).conditions;
    let (staged, stage_note) = {
        let ctx = Ctx::new(env, actor, &skill.mods);
        let cfg = Cfg { conds, types: &skill.types, flags: &skill.cfg_flags, keywords: &skill.keywords };
        stage_mods(&ctx, &cfg, skill)
    };
    let func = if covers(skill) { func_of(skill) } else { None };
    if staged.is_empty() && func.is_none() {
        return None;
    }
    let mut patched = skill.clone();
    patched.mods.extend(staged);
    if let Some(note) = stage_note {
        patched.unmodelled.push((format!("Skill:{}", patched.id), note));
    }
    if let Some(func) = func {
        let pre = {
            let ctx = Ctx::new(env, actor, &patched.mods);
            let cfg = Cfg { conds, types: &patched.types, flags: &patched.cfg_flags, keywords: &patched.keywords };
            func(&ctx, &cfg, &patched)
        };
        for (key, v) in pre.data {
            patched.data.insert(key, v);
        }
        patched.mods.extend(pre.mods);
        let source = format!("Skill:{}", patched.id);
        patched.unmodelled.extend(pre.notes.into_iter().map(|n| (source.clone(), n)));
    }
    Some(patched)
}

/// CalcOffence.lua, fim do passe de dano: `AverageBurstHits` e `AverageBurstDamage` quando a skill tem
/// `skillData.averageBurstHits` (o que os `preDamageFunc` de Flicker Strike, Eviscerate, Perforate e Infernal Step
/// escrevem). `average_damage` é o `AverageDamage` do último passe (no PoB o campo global é regravado a cada passe).
/// Skill sem `averageBurstHits` (o PoB usa `Repeats`, ou 1) continua sem os dois campos.
pub(crate) fn burst(ctx: &Ctx, skill_cfg: &Cfg, nil_cfg: &Cfg, skill: &ActiveSkill, average_damage: f64) -> Option<(f64, f64)> {
    let hits = skill.data(stat!("averageBurstHits"))?;
    let sealed = ctx.flag(nil_cfg, stat!("HasSeals")) && ctx.flag(nil_cfg, stat!("DamageSeal")) && !ctx.flag(nil_cfg, stat!("NoRepeatBonuses"));
    let penalty = if sealed { ctx.modf(skill_cfg, &[stat!("SealRepeatPenalty")]) } else { 1.0 };
    Some((hits, average_damage + average_damage * (hits - 1.0) * penalty))
}
