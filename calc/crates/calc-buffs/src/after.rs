//! O que depende da skill principal já calculada (parte Buffs 2): ataques Empowered por warcry e a regeneração de
//! Rage. Módulo `buffs-after-skill`, que roda no jogador depois de `offence-main-skill`.
//!
//! Portado do PoB 0.27.0 (Path of Building Community, licença MIT):
//! - `Modules/CalcOffence.lua`, `calcs.offence`: "Exerted Attack members" (uptime de Ancestral Cry, Infernal Cry e
//!   Seismic Cry, `DamageGainAsFire` do Infernal Cry), "Calculate Empowered Attack Uptime" (`ExertedAttack*`),
//!   `calcSkillCooldown`, `calcSkillDuration` e `calcWarcryCastTime`;
//! - `Modules/CalcPerform.lua`, `calcs.perform`: `ManaRegenAppliesToRageRegen` (Furious Wellspring);
//! - `Modules/CalcDefence.lua`, `calcs.defence`: "Regeneration", só o recurso Rage.
//!
//! No PoB o trecho dos warcries fica dentro do cálculo da skill, depois da velocidade e antes do dano. Aqui a skill
//! principal já foi calculada uma vez por `offence-main-skill`; o módulo lê a `Speed` dela, põe na lista da skill os
//! modificadores que o PoB poria (`DamageGainAsFire`, `Damage`) e calcula a skill de novo com `calc_skill`. A
//! velocidade não depende desses modificadores, então o resultado é o do PoB.
use crate::effects;
use crate::skills::{active_skills, Built};
use calc_core::{stat, ActorId, Cond, Env, Mod, ModKind, Module, StatId, Target};
use calc_offence::db::{misc, round_dec, Cfg, Ctx};
use calc_offence::{build_active_skill, calc_skill, ActiveSkill};
use calc_core::fast::FastSet as HashSet;

/// Marca posta no `setup` quando a build tem um dos warcries que o trecho de `calcs.offence` procura pelo nome.
pub const EXERTING_WARCRY: &str = "Buffs:ExertingWarcry";
pub const EXERTING_NAMES: [&str; 3] = ["Ancestral Cry", "Infernal Cry", "Seismic Cry"];

/// Stats que o PoB 0.27.0 guarda e não lê em nenhum campo de cálculo, ou que só lê numa situação que o módulo
/// confere antes de marcar. (stat, motivo). Marcados como lidos no registro de leitura (CONTRATO, "Registro de
/// leitura"): não são entrada ignorada.
const NO_EFFECT: &[(&str, &str)] = &[
    ("HeraldOfAshBuff", "o PoB só guarda (Data/Skills/act_str.lua); nenhum Calc*.lua o lê"),
    ("HeraldOfThunderHits", "o PoB só guarda (Data/Skills/act_dex.lua); nenhum Calc*.lua o lê"),
    ("UsesWarcryPower", "só mostra a opção de Warcry Power na config do PoB (`ifFlag`)"),
    ("Condition:CanArmourBreak", "só mostra a opção \"Is enemy Armour Broken?\" na config do PoB (`ifFlag`)"),
    ("Condition:CanGainRage", "lido pela conta de Rage (`calc-offence/src/rage.rs`), que para na condição do ator antes de consultar o banco"),
    ("Empowered", "só é lido por `applyExtraEmpowerMods` (CalcActiveSkill.lua) para os mods LIST `ExtraEmpowerMod`, que o motor não traduz e já avisa"),
    ("Multiplier:EmpoweringWarcryCount", "o PoB soma numa variável local de calcs.offence que nenhuma conta usa"),
    ("InfernalActive", "trava do PoB para aplicar o Infernal Cry uma vez só"),
    ("Condition:Shapeshifted", "condição: só vale para quem a testa, e quem testa marca a leitura; aqui nenhum modificador da build a testou"),
];

fn mark(env: &Env, actor: ActorId, name: &str) {
    env.actor(actor).mods.mark_read(StatId::of(name));
}

/// `calcSkillCooldown` (só o valor da recarga).
fn skill_cooldown(ctx: &Ctx, cfg: &Cfg, skill: &ActiveSkill) -> f64 {
    let added = ctx.base(cfg, &[stat!("CooldownRecovery")]);
    let temporalis = ctx.base(cfg, &[stat!("CooldownRecoveryFromTemporalis")]);
    let mut base = skill.cooldown.unwrap_or(0.0) + added;
    if skill.cooldown.is_some() {
        base += temporalis;
    }
    let mut cooldown = match ctx.over(cfg, stat!("CooldownRecovery")) {
        Some(v) => v,
        None => base / ctx.modf(cfg, &[stat!("CooldownRecovery")]).max(0.0),
    };
    if skill.cooldown.is_some() && temporalis != 0.0 {
        cooldown = cooldown.max(0.1);
    }
    if skill.stored_uses.unwrap_or(0.0) > 1.0 || ctx.base(cfg, &[stat!("AdditionalCooldownUses")]) > 0.0 {
        cooldown
    } else {
        let tick = misc(ctx.env, "ServerTickRate", 1.0 / 0.033);
        (cooldown * tick).ceil() / tick
    }
}

/// `calcSkillDuration`, sem o multiplicador de debuff (nenhum warcry é debuff; quem chama confere `skillData.debuff`).
fn skill_duration(ctx: &Ctx, cfg: &Cfg, skill: &ActiveSkill) -> f64 {
    let names = [stat!("Duration"), stat!("PrimaryDuration"), stat!("DamagingAilmentDuration")];
    let duration_mod = ctx.modf(cfg, &names).max(0.0);
    let base = skill.data(stat!("duration")).unwrap_or(0.0) + ctx.base(cfg, &names[..2]);
    base * duration_mod
}

/// `calcWarcryCastTime`.
fn warcry_cast_time(env: &Env, actor: ActorId, ctx: &Ctx, cfg: &Cfg, skill: &ActiveSkill) -> f64 {
    let base_speed = 1.0 / ctx.base(cfg, &[stat!("WarcryCastTime")]);
    // `calcs.actionSpeedMod(actor)`: a saída da parte Defesas (`movement`); sem ela, a mesma conta da parte Ataque.
    let action_speed = env
        .get(actor, stat!("ActionSpeedMod"))
        .unwrap_or_else(|| (1.0 + env.sum(actor, stat!("ActionSpeed"), ModKind::Inc) / 100.0).max(0.0));
    let per_second = (base_speed * ctx.modf(cfg, &[stat!("WarcrySpeed")]) * action_speed).min(misc(env, "ServerTickRate", 1.0 / 0.033));
    if ctx.flag(cfg, stat!("InstantWarcry")) || skill.data(stat!("SupportedByAutoexertion")).is_some() {
        0.0
    } else {
        1.0 / per_second
    }
}

struct WarcryTiming {
    duration: f64,
    cooldown: f64,
    cast_time: f64,
    stored_uses: f64,
}

fn timing(env: &Env, actor: ActorId, conds: &calc_core::fast::FastSet<StatId>, warcry: &ActiveSkill) -> WarcryTiming {
    let ctx = Ctx::new(env, actor, &warcry.mods);
    let cfg = Cfg { conds, types: &warcry.types, flags: &warcry.cfg_flags, keywords: &warcry.keywords };
    WarcryTiming {
        duration: skill_duration(&ctx, &cfg, warcry),
        cooldown: skill_cooldown(&ctx, &cfg, warcry),
        cast_time: warcry_cast_time(env, actor, &ctx, &cfg, warcry),
        // `value.skillData.storedUses or 0 + AdditionalCooldownUses`: em Lua o `or` vale menos que o `+`.
        stored_uses: warcry.stored_uses.unwrap_or_else(|| ctx.base(&cfg, &[stat!("AdditionalCooldownUses")])),
    }
}

/// `min((exerts / Speed) / (cooldown + cast time), 1) * 100`, vezes os usos guardados, até 100.
fn uptime_ratio(count: f64, speed: f64, t: &WarcryTiming) -> f64 {
    let base = ((count / speed) / (t.cooldown + t.cast_time)).min(1.0) * 100.0;
    (base * t.stored_uses).min(100.0)
}

/// O trecho "Exerted Attack members" e "Calculate Empowered Attack Uptime" para a skill principal do jogador.
fn exerted_attacks(env: &mut Env, actor: ActorId) {
    // Só com a skill principal calculada até o dano (skill desligada ou sem dano calculado: o PoB não passa aqui,
    // ou o motor não tem a velocidade).
    let (Some(speed), Some(_)) = (env.get(actor, stat!("Speed")), env.get(actor, stat!("AverageDamage"))) else { return };
    let build = env.build.clone();
    let Some(group) = build.skills.get(build.main.group.max(1) as usize - 1) else { return };
    let mut main = build_active_skill(env, actor, group, build.main.part.max(1));
    if main.id.is_empty() || main.disabled.is_some() {
        return;
    }
    let conds = env.actor(actor).conditions.clone();
    let max_hit = effects::has_cond(env, actor, "WarcryMaxHit");
    let mut out: Vec<(StatId, f64)> = vec![
        (stat!("OffensiveWarcryEffect"), 1.0),
        (stat!("MaxOffensiveWarcryEffect"), 1.0),
        (stat!("TheoreticalOffensiveWarcryEffect"), 1.0),
        (stat!("TheoreticalMaxOffensiveWarcryEffect"), 1.0),
        (stat!("RallyingHitEffect"), 1.0),
        (stat!("AilmentWarcryEffect"), 1.0),
    ];
    let mut notes: Vec<String> = Vec::new();
    let mut added: Vec<Mod> = Vec::new();
    let mut global_ratio = 0.0;
    let mut infernal_ratio: Option<f64> = None;

    let exertable = !["NeverExertable", "Triggered", "OtherThingUsesSkill", "Retaliation"].iter().any(|t| main.has_type(t));
    if exertable && env.flag(actor, StatId::of(EXERTING_WARCRY)) {
        let built: Vec<Built> = active_skills(env, actor);
        let mut done: HashSet<&str> = HashSet::default();
        for b in built.iter().filter(|b| !b.skill.id.is_empty()) {
            let warcry = &b.skill;
            let (prefix, needs, count_stat, ratio_name) = match warcry.name.as_str() {
                "Ancestral Cry" => ("AncestralCry", "MeleeSingleTarget", "NumAncestralExerts", "AncestralUpTimeRatio"),
                "Infernal Cry" => ("InfernalCry", "Melee", "NumInfernalEmpowers", "InfernalCryUptimeRatio"),
                "Seismic Cry" => ("SeismicCry", "Slam", "NumSeismicExerts", "SeismicUpTimeRatio"),
                _ => continue,
            };
            // `SkillType.MeleeSingleTarget` e `SkillType.Strike` têm o mesmo número em Data/Global.lua.
            let has = main.has_type(needs) || (needs == "MeleeSingleTarget" && main.has_type("Strike"));
            if !has || done.contains(prefix) {
                continue;
            }
            done.insert(prefix);
            if warcry.data(stat!("debuff")).is_some() {
                notes.push(format!("{}: duração de debuff no uptime do warcry", warcry.name));
                continue;
            }
            let t = timing(env, actor, &conds, warcry);
            let count = env.sum(actor, StatId::of(count_stat), ModKind::Base);
            mark(env, actor, count_stat);
            let ratio = uptime_ratio(count, speed, &t);
            if !ratio.is_finite() {
                // 0 / 0 no PoB (warcry sem recarga e sem tempo de uso): o campo sai "nan" lá; aqui não é escrito.
                notes.push(format!("{}: uptime sem valor (recarga e tempo de uso zerados)", warcry.name));
                continue;
            }
            let count_name = match prefix {
                "AncestralCry" => "AncestralExertsCount",
                "InfernalCry" => "InfernalEmpoweredCount",
                _ => "SeismicExertsCount",
            };
            out.push((StatId::fmt(format_args!("{prefix}Duration")), t.duration));
            out.push((StatId::fmt(format_args!("{prefix}Cooldown")), t.cooldown));
            out.push((StatId::fmt(format_args!("{prefix}CastTime")), t.cast_time));
            out.push((StatId::of(count_name), count));
            out.push((StatId::of(ratio_name), ratio));
            global_ratio += ratio;
            match prefix {
                "InfernalCry" => {
                    infernal_ratio = Some(ratio);
                    let gain = env.sum(actor, stat!("InfernalExtraFireDamage"), ModKind::Base);
                    if gain > 0.0 {
                        let uptime = if max_hit { 100.0 } else { ratio };
                        let mut m = Mod::new(stat!("DamageGainAsFire"), ModKind::Base, gain * uptime / 100.0, "Uptime Scaled Infernal Cry");
                        m.when.push(Cond::ModFlag("Melee".to_string()));
                        added.push(m);
                    }
                }
                "SeismicCry" => {
                    // `AreaOfEffect` more = `SeismicMoreAoE` vezes o uptime. Nenhum dado do PoB 0.27.0 dá `SeismicMoreAoE`.
                    if env.sum(actor, stat!("SeismicMoreAoE"), ModKind::Base) != 0.0 {
                        notes.push("Seismic Cry: SeismicMoreAoE (área dos slams Empowered)".to_string());
                    }
                }
                _ => {}
            }
        }
    }
    out.push((stat!("GlobalWarcryUptimeRatio"), global_ratio));

    // "Calculate Empowered Attack Uptime": o maior uptime entre o Infernal Cry e os Ancestral Boosts (Fist of War,
    // Ancestral Call, Ancestral Empowerment), que não são desta parte.
    {
        let ctx = Ctx::new(env, actor, &main.mods);
        let cfg = Cfg { conds: &conds, types: &main.types, flags: main.weapon1_flags.as_ref().unwrap_or(&main.cfg_flags), keywords: &main.keywords };
        let skill_cfg = Cfg { conds: &conds, types: &main.types, flags: &main.cfg_flags, keywords: &main.keywords };
        let boosts = ctx.base(&cfg, &[stat!("FistOfWarCooldown")]) != 0.0
            || ctx.base(&cfg, &[stat!("AncestralCallCooldown")]) != 0.0
            || ctx.flag(&cfg, stat!("AncestralEmpowerment"));
        if boosts {
            notes.push("Ancestral Boost (Fist of War, Ancestral Call, Ancestral Empowerment): ExertedAttackUptimeRatio não calculado".to_string());
        } else {
            let forced = ctx.flag(&cfg, stat!("MaxBoostedUptimeRatio")) || ctx.flag(&cfg, stat!("MaxEmpoweredUptimeRatio"));
            let ratio = if forced { 100.0 } else { infernal_ratio.unwrap_or(0.0).max(0.0) };
            out.push((stat!("ExertedAttackUptimeRatio"), ratio));
            if ratio > 0.0 {
                let inc = ctx.inc(&cfg, &[stat!("EmpoweredIncrease")]);
                let value = if max_hit { inc } else { inc * ratio / 100.0 };
                let mut m = Mod::new(stat!("Damage"), ModKind::Inc, value, if max_hit { "Empowered Attacks" } else { "Uptime Scaled Empowered Attacks" });
                m.when.push(Cond::ModFlag("Attack".to_string()));
                if value != 0.0 {
                    added.push(m);
                }
                let avg = ctx.modf(&skill_cfg, &[stat!("EmpoweredIncrease")]);
                out.push((stat!("ExertedAttackAvgDmg"), avg));
                out.push((stat!("ExertedAttackHitEffect"), avg * ratio / 100.0));
                out.push((stat!("ExertedAttackMaxHitEffect"), avg));
            } else {
                // Sem ataque Empowered o PoB não lê `EmpoweredIncrease`.
                mark(env, actor, "EmpoweredIncrease");
            }
        }
    }

    for (k, v) in out {
        env.set(actor, k, v);
    }
    for n in notes {
        env.note_unmodelled("Buffs", &n);
    }
    if !added.is_empty() && env.get(actor, stat!("SkillTriggerRate")).is_some() {
        // Skill com gatilho: `offence-trigger` já reescreveu a velocidade e o DPS; recalcular aqui apagaria isso.
        env.note_unmodelled("Buffs", "ataques Empowered numa skill com gatilho: dano não recalculado");
    } else if !added.is_empty() {
        for m in added {
            main.mods.add(m);
        }
        calc_skill(env, actor, &main).apply(env, actor);
    }
}

/// `ManaRegenAppliesToRageRegen` e o recurso Rage do laço "Regeneration" de `calcs.defence`.
fn rage_regen(env: &mut Env, actor: ActorId) {
    if env.flag(actor, stat!("ManaRegenAppliesToRageRegen")) {
        // Furious Wellspring: cada INC de `ManaRegen` vira um INC de `RageRegen`, com as mesmas condições.
        let copies: Vec<Mod> = env
            .actor(actor)
            .mods
            .list(stat!("ManaRegen"))
            .iter()
            .filter(|m| m.kind == ModKind::Inc && m.target == Target::Own)
            .map(|m| Mod { stat: stat!("RageRegen"), ..m.clone() })
            .collect();
        for m in copies {
            env.add_mod(actor, m);
        }
    }
    // O que outro recurso do laço empurra para Rage, ou Rage para Ward: fora (nenhuma linha do jogo 1.0 traduzida usa).
    for f in [
        "ManaRegenToRageRegen", "LifeRegenToRageRegen", "EnergyShieldRegenToRageRegen", "RageRegenToWardRegen",
        "ManaRegenerationRecoversRage", "LifeRegenerationRecoversRage", "EnergyShieldRegenerationRecoversRage",
        "RageRegenerationRecoversWard",
    ] {
        if env.flag(actor, StatId::of(f)) {
            env.note_unmodelled("Buffs", &format!("{f}: regeneração de Rage não calculada"));
            return;
        }
    }
    let sum = |env: &Env, names: &[StatId], kind: ModKind| -> f64 { names.iter().map(|&s| env.sum(actor, s, kind)).sum() };
    let pool = env.get(actor, stat!("Rage")).unwrap_or(0.0);
    let rate_names = [stat!("RageRegen"), stat!("RageRecoveryRate")];
    let inc = sum(env, &rate_names, ModKind::Inc);
    let more: f64 = rate_names.iter().map(|&s| round_dec(env.more(actor, s), 2)).product();
    let mut regen_rate = 0.0;
    if !(env.flag(actor, stat!("NoRageRegen")) || env.flag(actor, stat!("CannotGainRage"))) {
        let base = env.sum(actor, stat!("RageRegen"), ModKind::Base) + pool * env.sum(actor, stat!("RageRegenPercent"), ModKind::Base) / 100.0;
        regen_rate = round_dec(base * (1.0 + inc / 100.0) * more, 1);
    }
    env.set(actor, stat!("RageRegen"), regen_rate);
    env.set(actor, stat!("RageRegenInc"), inc);
    let base_degen = env.sum(actor, stat!("RageDegen"), ModKind::Base) + pool * env.sum(actor, stat!("RageDegenPercent"), ModKind::Base) / 100.0;
    let degen = if base_degen > 0.0 {
        base_degen * (1.0 + env.sum(actor, stat!("RageDegen"), ModKind::Inc) / 100.0) * round_dec(env.more(actor, stat!("RageDegen")), 2)
    } else {
        0.0
    };
    env.set(actor, stat!("RageDegen"), degen);
    // `output.RageRecoveryRateMod` não existe no PoB: o multiplicador é 1.
    let recovery = env.sum(actor, stat!("RageRecovery"), ModKind::Base);
    env.set(actor, stat!("RageRecovery"), recovery);
    let overflow = env.sum(actor, stat!("OverflowRageRecovery"), ModKind::Base);
    let unaffected = env.flag(actor, stat!("UnaffectedByRageRegen"));
    let total = (if unaffected { 0.0 } else { regen_rate }) - degen + recovery + overflow;
    env.set(actor, stat!("RageRegenRecovery"), total);
    env.set(actor, stat!("RageRegenPercent"), if pool > 0.0 { round_dec(total / pool * 100.0, 1) } else { 0.0 });
}

/// Marca como lido o que o PoB não usa nesta build (ver `NO_EFFECT`) e o que só vale com um warcry ou totem.
fn mark_no_effect(env: &Env, player: ActorId) {
    for (name, _) in NO_EFFECT {
        mark(env, player, name);
    }
    // `Num<Warcry>Empowers`: o PoB só lê o do Infernal Cry (`exerted_attacks` marca quando lê); os outros ficam
    // guardados. `InfernalExtraFireDamage` só é lido com o Infernal Cry no uptime de uma skill Melee.
    let stored: Vec<StatId> = env
        .actor(player)
        .mods
        .stats()
        .filter(|s| {
            let n = s.text();
            (n.starts_with("Num") && n.ends_with("Empowers")) || n == "InfernalExtraFireDamage" || n == EXERTING_WARCRY
        })
        .collect();
    for s in stored {
        env.actor(player).mods.mark_read(s);
    }
    // Sem warcry que conte Power, `ExtraEmpoweredAttacks` não tem o que aumentar (o `setup` lê quando há).
    mark(env, player, "ExtraEmpoweredAttacks");
    // `WarcrySpeed` só entra no tempo de uso de um warcry (skill principal, pela parte Ataque, ou um dos warcries
    // de `EXERTING_NAMES` acima) e `TotemPlacementSpeed` no de um totem (skill principal, parte Ataque).
    mark(env, player, "WarcrySpeed");
    mark(env, player, "TotemPlacementSpeed");
    // Arcane Surge desligado: o PoB só lê o efeito com o buff ativo (`effects::after_buffs`).
    if !env.flag(player, stat!("ArcaneSurgeModelled")) {
        mark(env, player, "ArcaneSurgeEffect");
    }
    // Inimigo: `Hindered` só muda a velocidade de movimento dele (mod de base de CalcSetup.lua), que não é campo;
    // `BlindEffect` só é lido com o inimigo cego (`effects::after_buffs`).
    let enemy = env.enemy;
    mark(env, enemy, "Condition:Hindered");
    if !effects::has_cond(env, enemy, "Blinded") {
        mark(env, enemy, "BlindEffect");
    }
}

pub struct AfterSkill;

impl Module for AfterSkill {
    fn name(&self) -> &'static str {
        "buffs-after-skill"
    }
    fn reads(&self) -> &'static [&'static str] {
        // `Speed`: depois de `offence-main-skill` (que também deixa Rage pronta); `ActionSpeedMod`: tempo do warcry.
        &["Speed", "ActionSpeedMod"]
    }
    fn writes(&self) -> &'static [&'static str] {
        &["RageRegen", "RageRegenInc", "RageDegen", "RageRecovery", "RageRegenRecovery", "RageRegenPercent",
          "GlobalWarcryUptimeRatio", "ExertedAttackUptimeRatio", "InfernalCryUptimeRatio"]
    }
    fn run(&self, env: &mut Env, actor: ActorId) {
        effects::check_late(env, actor);
        exerted_attacks(env, actor);
        rage_regen(env, actor);
        mark_no_effect(env, actor);
    }
}
