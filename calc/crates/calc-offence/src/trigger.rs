//! Gatilhos: a taxa com que uma skill disparada por meta gem de Energy é usada. Porta de PoB
//! `Modules/CalcTriggers.lua` (`calcs.triggers`, `metaGemTriggerHandler`, `calcMaxEnergy`, `calcSocketedSkillEnergy`,
//! `hitEnergy`, `calcHitEnergy`, `calcAilmentEnergy`, `calcFreezeRate`, `blockEnergy`, a energia de Cast on Dodge e
//! de Cast on Charm Use, `isUseSource`, `isHitSource`, `assumeSelfCast`) e do que ele usa de
//! `Modules/CalcOffence.lua` (`calcSkillCooldown`, `<Tipo>StoredCritAvg`/`StoredCombinedAvg`) e de
//! `Modules/CalcSetup.lua` + `Modules/ItemTools.lua` (os ataques padrão da arma, candidatos a skill de origem).
//! Path of Building Community, licença MIT.
//!
//! Como entra no cálculo: `offence-main-skill` chama `resolve` depois de montar a skill principal. Se ela é
//! disparada por uma meta gem de Energy, `resolve` acha a meta gem no grupo, calcula a skill de origem (a que mais
//! dispara, entre todas as skills ativas do jogador) e escreve em `skillData` da skill `triggered` e `triggerRate`
//! (ou só marca `triggerHandled` quando o PoB assume uso próprio); `calc_skill` usa essa taxa como velocidade.
//! Os gatilhos que dependem da defesa do jogador (Cast on Block, Curse on Block, Cast on Dodge) rodam no módulo
//! `offence-trigger`, depois dos módulos de defesa. O que não dá para resolver fica sem número, com o motivo.
use crate::calc::{calc_skill, Pass, SkillOutput};
use crate::db::{cfg_str, misc, round, Cfg, Ctx};
use crate::skill::{build_active_skill, ActiveSkill, DMG};
use crate::trigger_default::DEFAULT_SKILLS;
use calc_core::{stat, ActorId, ActorKind, Build, Env, Gem, ModKind, Module, SkillGroup, StatId};
use calc_core::fast::FastSet as HashSet;

const SOURCE: &str = "Gatilho";

/// De onde a meta gem ganha Energy (`metaGemConfigs` do PoB, pela chave = id do support escondido da meta gem).
#[derive(Clone, Copy, PartialEq)]
enum Energy {
    /// `hitEnergy` com `calcHitEnergy`: `energy_stat` do `skillData` da meta gem por Monster Power.
    Hit { energy_stat: &'static str, on_crit: bool, melee_attack: bool },
    /// `hitEnergy` com `calcAilmentEnergy`.
    Ailment,
    Block,
    Dodge,
    Charm,
}

fn meta_config(support_id: &str) -> Option<(&'static str, Energy)> {
    Some(match support_id {
        "SupportMetaCastOnCritPlayer" => ("Critical Hit", Energy::Hit { energy_stat: "energyPerPowerOnCrit", on_crit: true, melee_attack: false }),
        "SupportMetaCastFireSpellOnHitPlayer" | "SupportMetaCastLightningSpellOnHitPlayer" => {
            ("melee Hit", Energy::Hit { energy_stat: "energyPerPowerOnMeleeHit", on_crit: false, melee_attack: true })
        }
        "SupportMetaCastOnElementalAilmentPlayer" | "SupportElementalInvocationPlayer" => ("Elemental Ailment", Energy::Ailment),
        "SupportMetaCastOnBlockPlayer" | "SupportMetaCastCurseOnBlockPlayer" => ("Block", Energy::Block),
        "SupportMetaCastOnDodgePlayer" => ("dodge roll metre", Energy::Dodge),
        "SupportMetaCastOnCharmUsePlayer" => ("Charm Charge", Energy::Charm),
        _ => return None,
    })
}

/// O que `resolve` devolve: campos do gatilho para juntar à saída da skill, e avisos.
#[derive(Default)]
pub(crate) struct Trigger {
    output: Vec<(StatId, f64)>,
    notes: Vec<String>,
    /// Taxa zero: no PoB `Time` e `TriggerTime` valem infinito (1 / 0); o motor não os escreve.
    infinite_time: bool,
    /// O gatilho depende da defesa do jogador: o módulo `offence-trigger` calcula a skill depois.
    pub(crate) deferred: bool,
}

impl Trigger {
    fn note(mut self, what: String) -> Trigger {
        self.notes.push(what);
        self
    }

    /// Junta os campos do gatilho à saída da skill já calculada.
    pub(crate) fn finish(self, out: &mut SkillOutput) {
        for (k, v) in self.output {
            out.output.insert(k, v);
        }
        if self.infinite_time {
            out.output.remove(&stat!("Time"));
            out.output.remove(&stat!("TriggerTime"));
            out.unmodelled.push((SOURCE.to_string(), "taxa de gatilho zero: Time e TriggerTime são infinitos no PoB e não são escritos".to_string()));
        }
        for n in self.notes {
            out.unmodelled.push((SOURCE.to_string(), n));
        }
    }
}

/// `skillData.triggered` posto por `calcs.triggers` (e não pelos dados da skill): `calc_skill` usa `triggerRate`.
pub(crate) fn handled(skill: &ActiveSkill) -> bool {
    skill.data(stat!("triggerHandled")).is_some()
}

fn with_cfg<R>(env: &Env, actor: ActorId, s: &ActiveSkill, f: impl FnOnce(&Ctx, &Cfg) -> R) -> R {
    let ctx = Ctx::new(env, actor, &s.mods);
    let cfg = Cfg { conds: &env.actor(actor).conditions, types: &s.types, flags: &s.cfg_flags, keywords: &s.keywords };
    f(&ctx, &cfg)
}

/// O grupo com a gem `index` em primeiro: `build_active_skill` mede a primeira gem ativa.
fn group_with_first(group: &SkillGroup, index: usize) -> SkillGroup {
    let mut g = group.clone();
    let gem = g.gems.remove(index);
    g.gems.insert(0, gem);
    g
}

fn is_active_gem(env: &Env, gem: &Gem) -> bool {
    if !gem.enabled {
        return false;
    }
    match env.data.skill(&gem.name) {
        Some(s) => !s.support,
        None => env.data.skills.gems_named(&gem.name).iter().filter_map(|g| env.data.skill(&g.granted_effect_id)).any(|s| !s.support),
    }
}

/// Todas as skills ativas de um grupo, cada uma montada como a medida (`env.player.activeSkillList` do grupo).
fn group_skills(env: &Env, actor: ActorId, group: &SkillGroup) -> Vec<(usize, ActiveSkill)> {
    if !group.enabled {
        return Vec::new();
    }
    (0..group.gems.len())
        .filter(|&i| is_active_gem(env, &group.gems[i]))
        .map(|i| (i, build_active_skill(env, actor, &group_with_first(group, i), 1)))
        .filter(|(_, s)| !s.id.is_empty())
        .collect()
}

/// `findMetaGemSkill`: a gem do grupo com o tipo Meta que concede o support de gatilho da skill.
fn find_meta(env: &Env, group: &SkillGroup, support_id: &str) -> Option<usize> {
    group.gems.iter().position(|gem| {
        gem.enabled
            && env.data.skills.gems.values().any(|g| {
                (g.name == gem.name || g.granted_effect_id == gem.name)
                    && g.additional_granted_effect_ids.iter().any(|id| id == support_id)
                    && env.data.skill(&g.granted_effect_id).is_some_and(|s| s.skill_types.iter().any(|t| t == "Meta"))
            })
    })
}

/// `calcSocketedSkillEnergy`: custo em Energy de uma skill encaixada na meta gem. Modificadores de "Total cast
/// time" contam em dobro.
fn socketed_energy(env: &Env, actor: ActorId, s: &ActiveSkill) -> f64 {
    let per_second = 1000.0 / s.data(stat!("energyPerCastTimeMs")).unwrap_or(f64::INFINITY);
    let added = with_cfg(env, actor, s, |ctx, cfg| ctx.base(cfg, &[stat!("TotalCastTime")]));
    s.cast_time.unwrap_or(0.0) * per_second + added * per_second * 2.0
}

/// `calcSkillCooldown` (CalcOffence.lua): recarga, com o arredondamento ao tick do servidor.
fn skill_cooldown(env: &Env, actor: ActorId, s: &ActiveSkill) -> f64 {
    with_cfg(env, actor, s, |ctx, cfg| {
        let cdr = stat!("CooldownRecovery");
        let temporalis = ctx.base(cfg, &[stat!("CooldownRecoveryFromTemporalis")]);
        let mut base = s.cooldown.unwrap_or(0.0) + ctx.base(cfg, &[cdr]);
        if s.cooldown.is_some() {
            base += temporalis;
        }
        let mut cd = ctx.over(cfg, cdr).unwrap_or(base / ctx.modf(cfg, &[cdr]).max(0.0));
        if s.cooldown.is_some() && temporalis != 0.0 {
            cd = cd.max(0.1);
        }
        if s.stored_uses.unwrap_or(0.0) > 1.0 || ctx.base(cfg, &[stat!("AdditionalCooldownUses")]) > 0.0 {
            cd
        } else {
            let tick = misc(env, "ServerTickRate", 1.0 / 0.033);
            (cd * tick).ceil() / tick
        }
    })
}

/// `getMonsterPower`: `MonsterPower` do jogador (override da config, senão a soma). O PoB põe 20 de base
/// (CalcSetup.lua, `calcs.initModDB`: "Power of a Unique enemy"); o módulo `offence-trigger` põe o mesmo no setup.
fn monster_power(env: &Env, actor: ActorId) -> f64 {
    let q = env.query(actor);
    let db = &env.actor(actor).mods;
    db.override_value(stat!("MonsterPower"), &q).unwrap_or_else(|| db.sum(stat!("MonsterPower"), ModKind::Base, &q))
}

/// `roundEnergy`: ganhos de Energy arredondam para baixo a 0,01.
fn round_energy(energy: f64, mult: f64) -> f64 {
    (energy * mult * 100.0 + 1e-9).floor() / 100.0
}

// ---- Dano guardado do hit (CalcOffence.lua) ----

/// `<Tipo>StoredCritAvg` e `<Tipo>StoredCombinedAvg`: média do hit antes da mitigação do inimigo, a do crítico e a
/// ponderada pela chance de crítico. Chamado por `calc_skill` depois dos passes. Em ataque o PoB guarda os dois por
/// mão (`output.MainHand`, `output.OffHand`) e junta só o combinado (`combineStat(..., "DPS")`); aqui os por mão
/// saem com o prefixo `MainHand.`/`OffHand.` (só os que não são zero).
pub(crate) fn write_stored(ctx: &Ctx, skill_cfg: &Cfg, skill: &ActiveSkill, is_attack: bool, results: &[Pass], off_hands: &[bool], out: &mut SkillOutput) {
    let lucky_all = ctx.flag(skill_cfg, stat!("LuckyHits"));
    let lucky_crit = ctx.flag(skill_cfg, stat!("CritLucky"));
    let lucky_chance = ctx.base(skill_cfg, &[stat!("LuckyHitsChance")]).min(100.0) / 100.0;
    let avg = |lo: f64, hi: f64, crit: bool| {
        let lucky = if lucky_all || (crit && lucky_crit) { 1.0 } else { lucky_chance };
        (lo / 2.0 + hi / 2.0) * (1.0 - lucky) + (lo / 3.0 + 2.0 * hi / 3.0) * lucky
    };
    let combines = results.len() == 2 && skill.data(stat!("combinesHitsWhenDualWielding")).is_some();
    for (i, name) in DMG.iter().enumerate() {
        let mut combined_sum = 0.0;
        for (n, p) in results.iter().enumerate() {
            let crit = avg(p.stored_crit_min[i], p.stored_crit_max[i], true);
            let hit = avg(p.stored_hit_min[i], p.stored_hit_max[i], false);
            let c = p.crit_chance / 100.0;
            let combined = crit * c + hit * (1.0 - c);
            combined_sum += combined;
            if is_attack {
                let hand = if off_hands.get(n).copied().unwrap_or(false) { "OffHand" } else { "MainHand" };
                if crit != 0.0 {
                    out.set(StatId::fmt(format_args!("{hand}.{name}StoredCritAvg")), crit);
                }
                if combined != 0.0 {
                    out.set(StatId::fmt(format_args!("{hand}.{name}StoredCombinedAvg")), combined);
                }
            } else {
                out.set(StatId::fmt(format_args!("{name}StoredCritAvg")), crit);
            }
        }
        if results.len() == 2 && !combines {
            combined_sum /= 2.0;
        }
        out.set(StatId::fmt(format_args!("{name}StoredCombinedAvg")), combined_sum);
    }
}

/// `unmitigatedDamage`: dano do hit antes da mitigação, como os ailments o leem.
fn unmitigated(out: &SkillOutput, kind: &str, source: &ActiveSkill) -> f64 {
    let sum = |prefix: &str| -> f64 { DMG.iter().map(|t| out.get(StatId::fmt(format_args!("{prefix}{t}Stored{kind}"))).unwrap_or(0.0)).sum() };
    if source.has_flag("attack") {
        let (main, off) = (sum("MainHand."), sum("OffHand."));
        if main > 0.0 && off > 0.0 && source.data(stat!("combinesHitsWhenDualWielding")).is_none() {
            (main + off) / 2.0
        } else {
            main + off
        }
    } else {
        sum("")
    }
}

// ---- Skill de origem ----

fn is_triggered(s: &ActiveSkill) -> bool {
    s.data(stat!("triggeredByUnique")).is_some() || s.data(stat!("triggered")).is_some() || s.has_type("InbuiltTrigger") || s.has_type("Triggered")
}

/// `isUseSource`: só skills que o próprio jogador usa disparam coisas. O conjunto de armas do grupo
/// (`usingSkillSet`) não existe na build do motor: todos os grupos valem para o conjunto ativo.
fn is_use_source(s: &ActiveSkill) -> bool {
    let by_player = !(s.has_type("OtherThingUsesSkill") || s.has_type("UsedByProxy") || s.has_flag("totem") || s.has_flag("trap") || s.has_flag("mine"));
    !is_triggered(s) && by_player && s.disabled.is_none()
}

/// `isHitSource`.
fn is_hit_source(s: &ActiveSkill, allow_fake_hit: bool) -> bool {
    s.has_flag("hit") && (allow_fake_hit || !s.has_flag("fakeHit")) && is_use_source(s)
}

/// A arma da mão `hand` do conjunto ativo é um Quarterstaff (base de subtipo Warstaff).
fn is_warstaff(env: &Env, hand: u32) -> bool {
    let swap = env.build.config.get("useSecondWeaponSet").and_then(|v| v.as_bool()) == Some(true);
    let slot = format!("Weapon {hand}{}", if swap { " Swap" } else { "" });
    let Some(item) = env.build.items.iter().find(|i| i.slot == slot) else { return false };
    env.data.items.bases.values().filter(|b| b.sub_type.as_deref() == Some("Warstaff")).any(|b| {
        item.base == b.name || item.text.lines().take_while(|l| !l.starts_with("---")).any(|l| l.contains(b.name.as_str()))
    })
}

/// Classe da arma em `Data/CharacterMeleeSkills.lua` (`getCharacterMeleeSkillClass` de ItemTools.lua).
fn melee_class(env: &Env, hand: u32, kind: &str) -> String {
    match kind {
        "None" => "Unarmed".to_string(),
        "Trap" => "TrapTool".to_string(),
        // O PoB usa `base.subType or base.type`: o único subtipo de arma nos dados é o Warstaff (tipo Staff). O
        // subtipo não fica nas condições do ator: sai da base do item, achada pelo nome no texto dele.
        "Staff" if is_warstaff(env, hand) => "Warstaff".to_string(),
        other => other.to_string(),
    }
}

/// Os ataques padrão do conjunto de armas ativo (`itemLib.getDefaultSkills` + o trecho "Default Attack" de
/// CalcSetup.lua): o PoB cria um grupo por skill, sem supports, no nível mais alto que o personagem pode usar
/// (`getGrantedSkillLevel`). Uma build importada do PoB já traz esses grupos (`source` "Default Attack").
/// Fora: as trocas que um item faz na skill padrão (`data.characterSkillDisplayMods`: base com skill própria).
fn default_attacks(env: &Env, actor: ActorId, build: &Build, notes: &mut Vec<String>) -> Vec<ActiveSkill> {
    if env.actor(actor).kind != ActorKind::Player || build.skills.iter().any(|g| g.source.as_deref() == Some("Default Attack")) {
        return Vec::new();
    }
    let main_kind = crate::weapon_of(env, actor, 1).map(|w| w.kind).unwrap_or_else(|| "None".to_string());
    let main = melee_class(env, 1, &main_kind);
    // Escudo: o PoB só cria a skill do escudo (Raise Shield, Parry) quando o item a traz como skill concedida
    // (`getDisplaySkill`); o motor não lê isso, e a skill do escudo não entra como candidata.
    let off = match crate::weapon_of(env, actor, 2) {
        Some(w) => melee_class(env, 2, &w.kind),
        None if env.actor(actor).conditions.contains(&stat!("UsingShield")) => {
            notes.push("skill padrão do escudo (Raise Shield, Parry) não entra como candidata a origem do gatilho".to_string());
            "Shield".to_string()
        }
        None => "Unarmed".to_string(),
    };
    let find = |m: &str, o: &str| DEFAULT_SKILLS.iter().find(|(a, b, _)| *a == m && *b == o).map(|(_, _, s)| *s);
    let has_main = DEFAULT_SKILLS.iter().any(|(a, _, _)| *a == main);
    let main_skills = if has_main { find(&main, &off).or_else(|| find(&main, "Any")).unwrap_or(&[]) } else { &[] };
    for item in build.items.iter().filter(|i| i.slot.starts_with("Weapon") && i.text.contains("Grants Skill")) {
        notes.push(format!("{}: item com \"Grants Skill\"; a troca do ataque padrão pelo item (characterSkillDisplayMods) não é portada", item.slot));
    }
    let level = env.actor(actor).level;
    let mut out = Vec::new();
    for (id, _, max_level) in main_skills {
        let Some(effect) = env.data.skill(id) else { continue };
        let Some(lvl) = (1..=*max_level).rev().find(|l| effect.level(*l).is_some_and(|row| row.level_requirement <= level)) else { continue };
        let group = SkillGroup {
            gems: vec![Gem { name: id.to_string(), level: lvl, quality: 0, enabled: true }],
            enabled: true,
            slot: None,
            source: Some("Default Attack".to_string()),
        };
        let s = build_active_skill(env, actor, &group, 1);
        if !s.id.is_empty() {
            out.push(s);
        }
    }
    out
}

/// Todas as skills ativas do jogador que o motor conhece: as dos grupos da build e os ataques padrão da arma.
/// Skills concedidas por item ou por nó da árvore (parte Buffs) não entram.
fn player_skills(env: &Env, actor: ActorId, build: &Build, notes: &mut Vec<String>) -> Vec<ActiveSkill> {
    let mut list: Vec<ActiveSkill> = build.skills.iter().flat_map(|g| group_skills(env, actor, g)).map(|(_, s)| s).collect();
    list.extend(default_attacks(env, actor, build, notes));
    list
}

/// Condições que o PoB liga pela skill principal (CalcPerform.lua, `doActorAttribsConditions`, bloco
/// `env.mode_combat`; no motor, `calc-buffs/src/combat.rs`). A skill de origem é calculada pelo PoB num ambiente
/// em que ela é a principal: as condições da skill disparada saem e as da origem entram.
fn combat_conditions(s: &ActiveSkill) -> Vec<StatId> {
    let mut c: Vec<&str> = Vec::new();
    let placed = s.has_flag("trap") || s.has_flag("mine") || s.has_flag("totem");
    if !s.data(stat!("triggered")).is_some_and(|v| v != 0.0) && !placed {
        if s.has_flag("attack") {
            c.push("AttackedRecently");
        } else if s.has_flag("spell") {
            c.push("CastSpellRecently");
        }
        if s.has_type("Movement") {
            c.push("UsedMovementSkillRecently");
        }
        if s.has_flag("minion") && s.has_flag("duration") {
            c.push("UsedMinionSkillRecently");
        }
        if s.has_type("Vaal") {
            c.push("UsedVaalSkillRecently");
        }
        if s.has_type("Channel") {
            c.push("Channelling");
        }
    }
    if s.has_flag("hit") && !s.has_flag("fakeHit") && !placed {
        c.push("HitRecently");
        if s.has_flag("spell") {
            c.push("HitSpellRecently");
        }
    }
    c.into_iter().map(StatId::of).collect()
}

fn form_of(s: &ActiveSkill) -> Vec<&'static str> {
    ["Bear", "Wolf", "Wyvern"].into_iter().filter(|f| s.has_type(f)).collect()
}

/// A saída da skill de origem, calculada como o PoB a calcula (`getSourceData` -> `calcs.buildActiveSkill`: um
/// ambiente em que ela é a skill principal). No motor: as condições "recently" trocadas e as cargas refeitas com o
/// `cfg` dela; o resto do ambiente (vida, defesas, buffs) é o da skill disparada.
fn source_output(env: &mut Env, actor: ActorId, main: &ActiveSkill, source: &ActiveSkill) -> Result<SkillOutput, String> {
    if form_of(main) != form_of(source) {
        return Err(format!("{}: forma (Bear/Wolf/Wyvern) diferente da skill disparada; o PoB a calcula noutro ambiente", source.name));
    }
    let saved = env.actor(actor).conditions.clone();
    let (leave, enter) = (combat_conditions(main), combat_conditions(source));
    for c in leave {
        if !enter.contains(&c) && !env.flag(actor, StatId::fmt(format_args!("Condition:{}", c.name()))) {
            env.actor_mut(actor).conditions.remove(&c);
        }
    }
    for c in enter {
        env.actor_mut(actor).conditions.insert(c);
    }
    crate::charges::apply_charges(env, actor, Some(source));
    let out = calc_skill(env, actor, source);
    env.actor_mut(actor).conditions = saved;
    if out.get(stat!("Speed")).is_none() {
        return Err(format!("{}: candidata a origem do gatilho que o motor não calcula; taxa não escrita", source.name));
    }
    Ok(out)
}

/// `calcHitEnergy`: (Energy de base por hit, hits por segundo).
fn hit_energy_of(out: &SkillOutput, source: &ActiveSkill, energy_per_power: f64, on_crit: bool, power: f64, max_award: f64) -> Option<(f64, f64)> {
    let g = |s: StatId| out.get(s);
    let mut rate = g(stat!("HitSpeed")).or(g(stat!("Speed"))).unwrap_or(0.0) * g(stat!("DpsMultiplier")).unwrap_or(1.0);
    rate *= if on_crit { g(stat!("CritChance")).unwrap_or(0.0) } else { g(stat!("HitChance")).unwrap_or(100.0) } / 100.0;
    let damage = unmitigated(out, if on_crit { "CritAvg" } else { "CombinedAvg" }, source);
    let threshold = g(stat!("EnemyAilmentThreshold"))?;
    Some(((energy_per_power * power * damage / threshold).min(power).min(max_award), rate))
}

/// `calcFreezeRate`: Freezes por segundo sustentados por hits igualmente espaçados.
fn freeze_rate(env: &Env, hit_rate: f64, buildup: f64, frozen_time: f64) -> Option<f64> {
    let penalty = env.data.game_constant("FreezeThresholdModifier")? / 100.0;
    let penalty_duration = env.data.game_constant("FreezeModifierDuration")?;
    let (skipped, measured) = (32, 32);
    let mut expiries: std::collections::VecDeque<f64> = std::collections::VecDeque::new();
    let (mut hit, mut measure_start) = (0.0_f64, 0.0_f64);
    for freeze in 1..=skipped + measured {
        if freeze == skipped + 1 {
            measure_start = hit;
        }
        expiries.push_back(hit / hit_rate + penalty_duration);
        hit += (frozen_time * hit_rate - 1e-9).ceil().max(1.0);
        let mut total = 0.0;
        loop {
            while expiries.front().is_some_and(|e| e * hit_rate <= hit + 1e-9) {
                expiries.pop_front();
            }
            let per_hit = buildup / (1.0 + penalty * expiries.len() as f64);
            let needed = ((100.0 - total) / per_hit - 1e-9).ceil();
            let available = expiries.front().map_or(f64::INFINITY, |e| (e * hit_rate - hit - 1e-9).ceil());
            if needed <= available {
                hit += needed - 1.0;
                break;
            }
            total += available * per_hit;
            hit += available;
        }
    }
    Some(measured as f64 * hit_rate / (hit - measure_start))
}

/// `calcAilmentEnergy`: (Energy de base por ailment elemental aplicado, ailments por segundo).
fn ailment_energy_of(env: &Env, out: &SkillOutput, meta: &ActiveSkill, power: f64, max_award: f64) -> Result<Option<(f64, f64)>, String> {
    let g = |s: StatId| out.get(s);
    let hit_rate = g(stat!("HitSpeed")).or(g(stat!("Speed"))).unwrap_or(0.0) * g(stat!("DpsMultiplier")).unwrap_or(1.0) * g(stat!("HitChance")).unwrap_or(100.0) / 100.0;
    if hit_rate <= 0.0 {
        return Ok(None);
    }
    let shock_rate = hit_rate * g(stat!("ShockChance")).unwrap_or(0.0) / 100.0;
    let ignite_rate = hit_rate * g(stat!("IgniteChancePerHit")).unwrap_or(0.0) / 100.0;
    let mut freeze = 0.0;
    let buildup = g(stat!("FreezeBuildupAvg")).unwrap_or(0.0);
    if buildup > 0.0 {
        let duration = env.data.game_constant("FreezeDuration").ok_or("constante FreezeDuration fora dos dados")?;
        let frozen_time = duration * g(stat!("FreezeDurationMod")).unwrap_or(1.0);
        freeze = freeze_rate(env, hit_rate, buildup, frozen_time).ok_or("constantes de Freeze fora dos dados")?;
    }
    let rate = shock_rate + ignite_rate + freeze;
    if rate <= 0.0 {
        return Ok(None);
    }
    let data = |key: &str| meta.data(StatId::of(key)).ok_or(format!("{}: skillData {key} ausente", meta.name));
    let threshold = g(stat!("EnemyAilmentThreshold")).ok_or("EnemyAilmentThreshold não calculado para a skill de origem")?;
    let shock_energy = (data("energyPerPowerOnShock")? * power).min(max_award);
    let ignite_energy =
        (data("energyPerPowerOnIgnite")? * power * g(stat!("IgniteUnmitigatedDamage")).unwrap_or(0.0) / threshold).min(power).min(max_award);
    let freeze_energy = (data("energyPerPowerOnFreeze")? * power).min(max_award);
    Ok(Some(((shock_rate * shock_energy + ignite_rate * ignite_energy + freeze * freeze_energy) / rate, rate)))
}

struct Event {
    energy: f64,
    rate: f64,
    /// (nome, multiplicador `EnergyGeneratedFromSkill`) da skill de origem.
    source: Option<(String, f64)>,
}

/// `hitEnergy`: a skill cujos hits mais disparam a meta gem.
#[allow(clippy::too_many_arguments)]
fn hit_energy(
    env: &mut Env,
    actor: ActorId,
    build: &Build,
    main: &ActiveSkill,
    meta: &ActiveSkill,
    kind: Energy,
    energy_mult: f64,
    max_energy: f64,
    capacity: Option<f64>,
    notes: &mut Vec<String>,
) -> Result<Option<Event>, String> {
    let power = monster_power(env, actor);
    let allow_fake = kind == Energy::Ailment;
    let mut best: Option<(Event, f64)> = None;
    for source in player_skills(env, actor, build, notes) {
        if !is_hit_source(&source, allow_fake) {
            continue;
        }
        if let Energy::Hit { melee_attack: true, .. } = kind {
            if !(source.has_type("Melee") && source.has_type("Attack")) {
                continue;
            }
        }
        let out = source_output(env, actor, main, &source)?;
        let source_mult = with_cfg(env, actor, &source, |ctx, cfg| ctx.more(cfg, &[stat!("EnergyGeneratedFromSkill")]));
        let max_award = match capacity {
            Some(c) if source_mult * energy_mult > 0.0 => c / (source_mult * energy_mult),
            _ => f64::INFINITY,
        };
        let found = match kind {
            Energy::Hit { energy_stat, on_crit, .. } => {
                let per_power = meta.data(StatId::of(energy_stat)).ok_or(format!("{}: skillData {energy_stat} ausente", meta.name))?;
                Some(
                    hit_energy_of(&out, &source, per_power, on_crit, power, max_award)
                        .ok_or(format!("{}: EnemyAilmentThreshold não calculado; taxa não escrita", source.name))?,
                )
            }
            _ => ailment_energy_of(env, &out, meta, power, max_award)?,
        };
        let Some((energy, rate)) = found else { continue };
        let per_hit = round_energy(energy, source_mult * energy_mult);
        let trigger_rate = if per_hit > 0.0 { rate / (max_energy / per_hit - 1e-9).ceil() } else { 0.0 };
        // Uma origem que nunca dispara (sem crítico, por exemplo) ainda vale mais que nenhuma.
        if best.as_ref().map_or(true, |(_, r)| trigger_rate > *r) {
            best = Some((Event { energy, rate, source: Some((source.name.clone(), source_mult)) }, trigger_rate));
        }
    }
    Ok(best.map(|(e, _)| e))
}

/// `blockEnergy`: bloqueios por segundo, pelos golpes do inimigo que não são evadidos nem esquivados.
fn block_energy(env: &Env, actor: ActorId, meta: &ActiveSkill) -> Result<Event, String> {
    let energy = meta.data(stat!("energyOnBlock")).ok_or(format!("{}: skillData energyOnBlock ausente", meta.name))?;
    let g = |name: &str| env.get(actor, StatId::of(name));
    let skill_time = g("enemySkillTime").unwrap_or(0.0);
    if skill_time <= 0.0 {
        return Ok(Event { energy, rate: 0.0, source: None });
    }
    let category = cfg_str(env, "enemyDamageType").unwrap_or("Average");
    let types: [(&str, Option<&str>, Option<&str>, &str); 5] = [
        ("Melee", Some("MeleeEvadeChance"), Some("EffectiveAttackDodgeChance"), "EffectiveBlockChance"),
        ("Projectile", Some("ProjectileEvadeChance"), Some("EffectiveAttackDodgeChance"), "EffectiveProjectileBlockChance"),
        ("Spell", Some("SpellEvadeChance"), Some("EffectiveSpellDodgeChance"), "EffectiveSpellBlockChance"),
        ("SpellProjectile", Some("SpellProjectileEvadeChance"), Some("EffectiveSpellDodgeChance"), "EffectiveSpellProjectileBlockChance"),
        ("Untyped", None, None, "EffectiveBlockChance"),
    ];
    let (mut chance, mut count) = (0.0, 0.0);
    for (name, evade, dodge, block) in types {
        if name == category || (category == "Average" && name != "Untyped") {
            let hit = (1.0 - evade.and_then(g).unwrap_or(0.0) / 100.0) * (1.0 - dodge.and_then(g).unwrap_or(0.0) / 100.0);
            chance += hit * g(block).unwrap_or(0.0) / 100.0;
            count += 1.0;
        }
    }
    if count == 0.0 {
        return Ok(Event { energy, rate: 0.0, source: None });
    }
    Ok(Event { energy, rate: chance / count / skill_time, source: None })
}

/// Cast on Dodge: Energy por metro inteiro de rolamento, rolando sem parar.
fn dodge_energy(env: &Env, actor: ActorId, meta: &ActiveSkill) -> Result<Event, String> {
    let energy = meta.data(stat!("energyPerMetreDodgeRolling")).ok_or(format!("{}: skillData energyPerMetreDodgeRolling ausente", meta.name))?;
    // cfg = { skillCond = { DodgeRolledRecently = true } }: consulta do banco do jogador com essa condição ligada.
    let mut conds = env.actor(actor).conditions.clone();
    conds.insert(stat!("DodgeRolledRecently"));
    let empty: HashSet<String> = HashSet::default();
    let none = calc_core::ModDb::default();
    let ctx = Ctx::new(env, actor, &none);
    let cfg = Cfg { conds: &conds, types: &empty, flags: &empty, keywords: &empty };
    let val = |s: StatId| ctx.over(&cfg, s).unwrap_or_else(|| ctx.base(&cfg, &[s]) * ctx.modf(&cfg, &[s]));
    let movement = env.get(actor, stat!("MovementSpeedMod")).unwrap_or(1.0);
    let roll_speed = ctx.modf(&cfg, &[stat!("DodgeRollSpeed")]) * movement;
    if env.flag(actor, stat!("Condition:CannotDodgeRoll")) || env.actor(actor).conditions.contains(&stat!("CannotDodgeRoll")) || roll_speed <= 0.0 {
        return Ok(Event { energy, rate: 0.0, source: None });
    }
    // A distância do rolamento é truncada a 0,1 metro.
    let distance = (val(stat!("DodgeRollDistance")) * movement.sqrt() * 10.0 + 1e-9).floor() / 10.0;
    let metres = (distance + 1e-9).floor();
    let action_speed = env.get(actor, stat!("ActionSpeedMod")).unwrap_or(1.0);
    let roll_time = val(stat!("DodgeRollTime")) / roll_speed.sqrt() / action_speed;
    Ok(Event { energy, rate: metres / roll_time, source: None })
}

/// `assumeSelfCast`: o PoB calcula a skill como de uso próprio e avisa.
fn assume_self_cast(skill: &mut ActiveSkill, message: String) -> Trigger {
    skill.data.remove(&stat!("triggered"));
    skill.data.insert(stat!("triggerHandled"), 1.0);
    Trigger::default().note(format!("{message}: DPS como uso próprio (o PoB faz o mesmo, \"DPS reported assuming Self-Cast\")"))
}

/// A skill é disparada por uma meta gem cuja Energy vem da defesa do jogador (bloqueio, rolamento).
fn is_deferred(env: &Env, group: &SkillGroup, skill: &ActiveSkill) -> bool {
    if skill.disabled.is_some() || skill.data(stat!("energyPerCastTimeMs")).is_none() {
        return false;
    }
    let Some(support_id) = &skill.triggered_by else { return false };
    skill.supports.iter().filter(|s| env.data.skill(&s.id).is_some_and(|e| e.is_trigger)).count() == 1
        && matches!(meta_config(support_id), Some((_, Energy::Block | Energy::Dodge)))
        && find_meta(env, group, support_id).is_some()
}

/// `calcs.triggers` para a skill principal do jogador. `late` = chamado pelo módulo `offence-trigger`, com a saída
/// da defesa pronta.
pub(crate) fn resolve(env: &mut Env, actor: ActorId, skill: &mut ActiveSkill, late: bool) -> Trigger {
    // As skills da `configTable` do PoB (`defaultTriggerHandler`, `plagueBearer`: disparadas por support, nó ou
    // unique) não são portadas: `calc_skill` para nelas sem escrever dano (lista `TRIGGER_CONFIG` de calc.rs).
    if skill.disabled.is_some() {
        return Trigger::default();
    }
    let (Some(support_id), Some(_)) = (skill.triggered_by.clone(), skill.data(stat!("energyPerCastTimeMs"))) else {
        return Trigger::default();
    };
    // CalcActiveSkill.lua, createActiveSkill: mais de um support de gatilho desliga a skill.
    let triggers = skill.supports.iter().filter(|s| env.data.skill(&s.id).is_some_and(|e| e.is_trigger)).count();
    if triggers > 1 {
        skill.disabled = Some("This skill is supported by more than one trigger".to_string());
        return Trigger::default();
    }
    let build = env.build.clone();
    let Some(group) = build.skills.get(build.main.group.max(1) as usize - 1) else { return Trigger::default() };
    let meta_index = find_meta(env, group, &support_id);
    let (Some((event_name, kind)), Some(meta_index)) = (meta_config(&support_id), meta_index) else {
        let name = meta_index
            .map(|i| build_active_skill(env, actor, &group_with_first(group, i), 1).name)
            .or_else(|| env.data.skill(&support_id).map(|s| s.name.clone()))
            .unwrap_or(support_id);
        return assume_self_cast(skill, format!("{name} is not supported yet"));
    };
    if matches!(kind, Energy::Block | Energy::Dodge) && !late {
        return Trigger { deferred: true, ..Trigger::default() };
    }
    let meta = build_active_skill(env, actor, &group_with_first(group, meta_index), 1);
    let mut notes: Vec<String> = meta
        .unmodelled
        .iter()
        .filter(|(_, what)| !what.contains("UsesMonsterPower"))
        .map(|(source, what)| format!("meta gem {}: {source}: {what}", meta.name))
        .collect();

    // calcMaxEnergy.
    let invocation = meta.has_type("Invocation");
    let mut max_energy = if invocation { 0.0 } else { meta.data(stat!("maxEnergy")).unwrap_or(0.0) };
    let socketed: Vec<ActiveSkill> = group_skills(env, actor, group)
        .into_iter()
        .map(|(_, s)| s)
        .filter(|s| s.data(stat!("energyPerCastTimeMs")).is_some() && s.disabled.is_none())
        .collect();
    let costs: Vec<f64> = socketed.iter().map(|s| socketed_energy(env, actor, s)).collect();
    if meta.data(stat!("maxEnergyFromSocketedSkills")).is_some() || invocation {
        max_energy += costs.iter().sum::<f64>();
    }
    if max_energy <= 0.0 {
        return assume_self_cast(skill, format!("{} has no socketed skills that use Energy", meta.name));
    }
    let keep_excess = invocation;
    let capacity = invocation.then(|| {
        round(meta.data(stat!("maxEnergy")).unwrap_or(0.0) * with_cfg(env, actor, &meta, |ctx, cfg| ctx.modf(cfg, &[stat!("MaximumEnergy")])))
    });
    if capacity.is_some_and(|c| max_energy > c) {
        return assume_self_cast(skill, format!("{} cannot store enough Energy to trigger its socketed skills", meta.name));
    }
    let energy_mult = with_cfg(env, actor, &meta, |ctx, cfg| ctx.modf(cfg, &[stat!("EnergyGenerated")]));
    if env.actor(env.enemy).conditions.contains(&stat!("HasExposure")) && matches!(kind, Energy::Hit { .. } | Energy::Ailment) {
        notes.push("inimigo com Exposure: a skill de origem é calculada com o efeito de Exposure resolvido para a skill disparada".to_string());
    }
    let event = match kind {
        Energy::Hit { .. } | Energy::Ailment => hit_energy(env, actor, &build, skill, &meta, kind, energy_mult, max_energy, capacity, &mut notes),
        Energy::Block => block_energy(env, actor, &meta).map(Some),
        Energy::Dodge => dodge_energy(env, actor, &meta).map(Some),
        Energy::Charm => meta
            .data(stat!("energyPerCharmCharge"))
            .ok_or(format!("{}: skillData energyPerCharmCharge ausente", meta.name))
            .map(|energy| Some(Event { energy, rate: env.sum(actor, stat!("Multiplier:CharmChargesUsedPerSecond"), ModKind::Base), source: None })),
    };
    // As cargas voltam a ser as da skill disparada (`source_output` as refez para cada candidata).
    let event = match event {
        Ok(Some(e)) => e,
        Ok(None) => {
            let mut t = assume_self_cast(skill, format!("No {} Triggering Skill Found", meta.name));
            t.notes.extend(notes);
            return t;
        }
        Err(why) => {
            notes.push(format!("gatilho de {} não resolvido: {why}", meta.name));
            return Trigger { notes, ..Trigger::default() };
        }
    };
    let source_mult = event.source.as_ref().map_or(1.0, |(_, m)| *m);
    let per_event = round_energy(event.energy, source_mult * energy_mult);
    let mut out = Trigger { notes, ..Trigger::default() };
    if per_event * event.rate <= 0.0 {
        if event.source.is_none() {
            let mut t = assume_self_cast(skill, format!("{} gains no Energy from {event_name}s", meta.name));
            t.notes.extend(out.notes);
            return t;
        }
        out.output.push((stat!("SkillTriggerRate"), 0.0));
        out.infinite_time = true;
        skill.data.insert(stat!("triggered"), 1.0);
        skill.data.insert(stat!("triggerRate"), 0.0);
        skill.data.insert(stat!("triggerHandled"), 1.0);
        return out;
    }
    // Cada skill disparada rola em separado para devolver metade da Energy gasta e, em Invocations, para
    // consumir só metade do custo.
    let chance = |name: StatId| with_cfg(env, actor, &meta, |ctx, cfg| ctx.base(cfg, &[name])).min(100.0) / 100.0;
    let refund = chance(stat!("EnergyRefundChance"));
    let half = chance(stat!("EnergyConsumeHalfChance"));
    let mut refunds: Vec<(f64, f64)> = vec![(0.0, 1.0)];
    if refund > 0.0 || half > 0.0 {
        for cost in &costs {
            let outcomes = [(0.0, (1.0 - half) * (1.0 - refund)), (cost / 2.0, half * (1.0 - refund) + (1.0 - half) * refund), (cost * 3.0 / 4.0, half * refund)];
            let mut next: Vec<(f64, f64)> = Vec::new();
            for (amount, p) in &refunds {
                for (saved, q) in outcomes {
                    if q > 0.0 {
                        let key = amount + saved;
                        match next.iter_mut().find(|(k, _)| *k == key) {
                            Some(e) => e.1 += p * q,
                            None => next.push((key, p * q)),
                        }
                    }
                }
            }
            refunds = next;
        }
    }
    let (mut events, mut average_cost) = (0.0, 0.0);
    for (saved, p) in &refunds {
        let to_max = (max_energy - saved) / per_event;
        events += p * if keep_excess { to_max } else { (to_max - 1e-9).ceil() };
        average_cost += p * (max_energy - saved);
    }
    out.output.push((stat!("EnergyPerSecond"), per_event * event.rate));
    out.output.push((stat!("MaxEnergy"), max_energy));

    // A recarga da própria skill disparada ainda limita a taxa.
    let mut cap = f64::INFINITY;
    let cooldown = skill_cooldown(env, actor, skill);
    if cooldown > 0.0 {
        cap = 1.0 / cooldown;
    }
    // Cada uso de uma Invocation só dispara quantas vezes a Energy guardada paga.
    if let Some(capacity) = capacity {
        let invocation_cooldown = skill_cooldown(env, actor, &meta);
        let per_use = (capacity / average_cost + 1e-9).floor();
        if invocation_cooldown > 0.0 && per_use / invocation_cooldown < cap {
            cap = per_use / invocation_cooldown;
        }
    }
    if cap.is_finite() {
        out.output.push((stat!("TriggerRateCap"), cap));
    }
    let rate = (event.rate / events).min(cap);
    out.output.push((stat!("SkillTriggerRate"), rate));
    skill.data.insert(stat!("triggered"), 1.0);
    skill.data.insert(stat!("triggerRate"), rate);
    skill.data.insert(stat!("triggerHandled"), 1.0);
    if meta.unmodelled.iter().any(|(_, what)| what.contains("TriggeredSkillMod")) {
        out.notes.push(format!("TriggeredSkillMod de {} não aplicado à skill disparada", meta.name));
    }
    out
}

/// Gatilhos que leem a defesa do jogador (Cast on Block, Curse on Block, Cast on Dodge): no PoB `calcs.triggers`
/// roda depois de `calcs.defence`; aqui, um módulo que roda depois dos de defesa e calcula a skill principal que
/// `offence-main-skill` deixou para depois.
pub struct LateTrigger;

impl Module for LateTrigger {
    fn name(&self) -> &'static str {
        "offence-trigger"
    }
    fn reads(&self) -> &'static [&'static str] {
        &[
            "MainSkillState",
            "enemySkillTime",
            "EffectiveBlockChance",
            "EffectiveProjectileBlockChance",
            "EffectiveSpellBlockChance",
            "EffectiveSpellProjectileBlockChance",
            "MeleeEvadeChance",
            "EffectiveAttackDodgeChance",
            "MovementSpeedMod",
            "ActionSpeedMod",
            "Armour",
        ]
    }
    fn writes(&self) -> &'static [&'static str] {
        // `Speed` e `TotalDPS`: quem os lê roda depois deste módulo, que os escreve quando o gatilho é de defesa.
        &["SkillTriggerRate", "Speed", "TotalDPS"]
    }
    fn applies_to(&self, kind: ActorKind) -> bool {
        kind == ActorKind::Player
    }
    fn setup(&self, env: &mut Env) {
        // CalcSetup.lua, calcs.initModDB: poder de um inimigo Unique, e o rolamento de base.
        let player = env.player;
        for (name, value) in [("MonsterPower", 20.0), ("DodgeRollDistance", 4.6), ("DodgeRollTime", 1.0)] {
            env.add_mod(player, calc_core::Mod::new(StatId::of(name), ModKind::Base, value, "Base"));
        }
    }
    fn run(&self, env: &mut Env, actor: ActorId) {
        let build = env.build.clone();
        let armour = crate::exposure::waits_for_armour(env);
        let Some(group) = build.skills.get(build.main.group.max(1) as usize - 1) else {
            if armour {
                crate::exposure::apply(env, actor, &ActiveSkill::default());
                crate::exposure::ailments(env, actor, &ActiveSkill::default());
            }
            return;
        };
        let mut skill = if armour {
            crate::skill::build_main_skill(env, actor, group, build.main.part.max(1))
        } else {
            build_active_skill(env, actor, group, build.main.part.max(1))
        };
        if armour {
            crate::exposure::apply(env, actor, &skill);
            crate::exposure::ailments(env, actor, &skill);
        } else if !is_deferred(env, group, &skill) {
            return;
        }
        let trigger = resolve(env, actor, &mut skill, true);
        let mut out = calc_skill(env, actor, &skill);
        trigger.finish(&mut out);
        out.apply(env, actor);
    }
}
