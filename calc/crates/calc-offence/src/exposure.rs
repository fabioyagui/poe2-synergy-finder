//! Presença e Exposure. Porta de PoB `Modules/CalcPerform.lua`: `calcBuffRadius` + o fim de
//! `doActorAttribsConditions` (condição `EnemyInPresence`) e o trecho de `calcs.perform` que resolve a Exposure
//! do inimigo (`getSkillExposureEffect` e o laço por elemento). Path of Building Community, licença MIT.
use crate::skill::ActiveSkill;
use calc_core::{stat, ActorId, Env, Mod, ModKind, Query, StatId};
use std::collections::HashSet;

/// `calcBuffRadius(actor, "Presence")` e `condList["EnemyInPresence"]`. Roda no `run` de `offence-inherent`.
pub fn presence(env: &mut Env, actor: ActorId) {
    let radius = stat!("PresenceRadius");
    let area = stat!("PresenceArea");
    let base = env.sum(actor, radius, ModKind::Base);
    if base <= 0.0 {
        return;
    }
    let q = plain_query(env, actor);
    let db = &env.actor(actor).mods;
    let scaled = db.override_value(radius, &q).unwrap_or(base * (1.0 + env.sum(actor, radius, ModKind::Inc) / 100.0) * env.more(actor, radius));
    let base_area = std::f64::consts::PI * scaled * scaled;
    let scaled_area =
        db.override_value(area, &q).unwrap_or(base_area * (1.0 + env.sum(actor, area, ModKind::Inc) / 100.0) * env.more(actor, area));
    let final_radius = (scaled_area / std::f64::consts::PI).sqrt().floor();
    let distance = env.sum(actor, stat!("Multiplier:enemyDistance"), ModKind::Base).max(0.0);
    env.set(actor, radius, final_radius);
    env.set(actor, stat!("PresenceRadiusMetres"), final_radius / 10.0);
    if scaled / base != 1.0 {
        env.set(actor, stat!("PresenceMod"), scaled / base);
    }
    if final_radius >= distance {
        env.actor_mut(actor).conditions.insert(stat!("EnemyInPresence"));
    }
}

fn empty() -> &'static HashSet<String> {
    static EMPTY: std::sync::OnceLock<HashSet<String>> = std::sync::OnceLock::new();
    EMPTY.get_or_init(HashSet::new)
}

fn plain_query(env: &Env, actor: ActorId) -> Query<'_> {
    let a = env.actor(actor);
    let other = if actor == env.enemy { env.player } else { env.enemy };
    Query {
        conditions: &a.conditions,
        skill_types: empty(),
        output: &a.output,
        flags: empty(),
        keywords: empty(),
        enemy_conditions: &env.actor(other).conditions,
    }
}

/// Exposure do inimigo: a maior de cada elemento vira `<Elemento>Resist` negativo no inimigo. Roda uma vez, antes
/// do cálculo da skill principal. O efeito de Exposure próprio de uma skill (`<Elemento>ExposureEffect` com fonte
/// `Skill:`) vale para a Exposure que essa skill (ou um support dela) põe: a skill principal já vem montada; as
/// outras skills do jogador só são montadas quando o inimigo tem Exposure vinda de uma delas.
pub fn apply(env: &mut Env, player: ActorId, main: &ActiveSkill) {
    let enemy = env.enemy;
    let sources_of = |skill: &ActiveSkill| -> Vec<String> {
        let mut v = vec![format!("Skill:{}", skill.id)];
        v.extend(skill.supports.iter().map(|s| format!("Skill:{}", s.id)));
        v
    };
    let main_sources = sources_of(main);
    // As outras skills ativas do jogador (`env.player.activeSkillList`), montadas só se preciso.
    let mut others: Option<Vec<(Vec<String>, ActiveSkill)>> = None;
    for element in ["Fire", "Cold", "Lightning"] {
        let exposure = StatId::of(&format!("{element}Exposure"));
        let effect = StatId::of(&format!("{element}ExposureEffect"));
        let chance = StatId::of(&format!("{element}ExposureChance"));
        if env.flag(player, stat!("ElementalEquilibrium")) {
            // Com Elemental Equilibrium a Exposure só vale no elemento que não acertou o inimigo.
            let hit = StatId::of(&format!("HitBy{element}Damage"));
            if env.actor(enemy).conditions.contains(&hit) || env.flag(enemy, StatId::of(&format!("Condition:HitBy{element}Damage"))) {
                continue;
            }
        }
        let (mut magnitude, mut source) = (0.0, String::new());
        let notes: Vec<String> = Vec::new();
        {
            let pq = plain_query(env, player);
            let eq = plain_query(env, enemy);
            let pdb = &env.actor(player).mods;
            let edb = &env.actor(enemy).mods;
            let extra = env.sum(player, stat!("ExtraExposure"), ModKind::Base) + env.sum(player, StatId::of(&format!("Extra{element}Exposure")), ModKind::Base);
            let global = env.sum(player, effect, ModKind::Inc);
            let on_self = env.more(enemy, stat!("ExposureEffectOnSelf"));
            // `skillModList:Sum("INC", { source = "Skill" }, ...)`: só os mods cuja fonte é uma skill.
            let from_skill = |db: &calc_core::ModDb, q: &Query| -> f64 {
                db.list(effect).iter().filter(|m| m.kind == ModKind::Inc && m.source.starts_with("Skill")).filter_map(|m| q.value_in(m, Some(db))).sum()
            };
            let main_effect = from_skill(&main.mods, &pq) + from_skill(pdb, &pq);
            let main_can_apply = main.mods.list(chance).iter().any(|m| m.kind == ModKind::Base)
                || pdb.list(chance).iter().any(|m| m.kind == ModKind::Base && pq.value_in(m, Some(pdb)).is_some())
                || main.mods.list(stat!("InflictExposure")).iter().any(|m| m.kind == ModKind::Flag);
            for m in edb.list(exposure).iter().filter(|m| m.kind == ModKind::Base) {
                let Some(value) = eq.value_in(m, Some(edb)) else { continue };
                let skill_effect = if m.source == "Config" || m.source.starts_with("Config:") {
                    if main_can_apply { main_effect } else { 0.0 }
                } else if main_sources.contains(&m.source) {
                    main_effect
                } else if m.source.starts_with("Skill:") {
                    let list = others.get_or_insert_with(|| {
                        let build = &env.build;
                        build
                            .skills
                            .iter()
                            .filter(|g| g.enabled)
                            .map(|g| crate::build_active_skill(env, player, g, 1))
                            .filter(|s| s.id != main.id)
                            .map(|s| (sources_of(&s), s))
                            .collect()
                    });
                    list.iter()
                        .filter(|(sources, _)| sources.contains(&m.source))
                        .map(|(_, skill)| from_skill(&skill.mods, &pq) + from_skill(pdb, &pq))
                        .fold(0.0, f64::max)
                } else {
                    0.0
                };
                let v = ((value + extra) * ((global + skill_effect) / 100.0 + 1.0) * on_self).floor();
                if v > magnitude {
                    magnitude = v;
                    source = m.source.clone();
                }
            }
            if magnitude > 0.0 {
                if let Some(min) = pdb.override_value(stat!("ExposureMin"), &pq) {
                    magnitude = magnitude.max(min);
                }
            }
        }
        for n in notes {
            env.note_unmodelled("Exposure", &n);
        }
        if magnitude > 0.0 {
            env.actor_mut(enemy).conditions.insert(StatId::of(&format!("Has{element}Exposure")));
            env.actor_mut(enemy).conditions.insert(stat!("HasExposure"));
            env.add_mod(enemy, Mod::new(StatId::of(&format!("{element}Resist")), ModKind::Base, -magnitude, &source));
            env.actor_mut(player).conditions.insert(stat!("AppliedExposureRecently"));
        }
    }
}
