//! Presença e Exposure. Porta de PoB `Modules/CalcPerform.lua`: `calcBuffRadius` + o fim de
//! `doActorAttribsConditions` (condição `EnemyInPresence`) e o trecho de `calcs.perform` que resolve a Exposure
//! do inimigo (`getSkillExposureEffect` e o laço por elemento). Path of Building Community, licença MIT.
use crate::skill::ActiveSkill;
use calc_core::{stat, ActorId, Env, Mod, ModKind, Query, StatId};
use calc_core::fast::FastSet as HashSet;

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
    EMPTY.get_or_init(HashSet::default)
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

/// Saída que o inimigo recebe com a Armour do jogador, para os debuffs "por 1000 Armour" dele (Subjugation).
pub const OWNER_ARMOUR: &str = "Player:Armour";

/// Há Exposure no inimigo que depende da Armour do jogador? No PoB `calcs.defence` roda antes desta conta; aqui a
/// skill principal espera pelo módulo `offence-trigger`, que roda depois das defesas.
pub fn waits_for_armour(env: &Env) -> bool {
    let id = StatId::of(OWNER_ARMOUR);
    [stat!("FireExposure"), stat!("ColdExposure"), stat!("LightningExposure")]
        .iter()
        .any(|s| env.actor(env.enemy).mods.list(*s).iter().any(|m| m.per.as_ref().is_some_and(|p| p.stat == id)))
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
    if waits_for_armour(env) {
        let armour = env.get(player, stat!("Armour")).unwrap_or(0.0);
        env.set(enemy, StatId::of(OWNER_ARMOUR), armour);
    }
    // As outras skills ativas do jogador (`env.player.activeSkillList`), montadas só se preciso.
    let mut others: Option<Vec<(Vec<String>, ActiveSkill)>> = None;
    for element in ["Fire", "Cold", "Lightning"] {
        let exposure = StatId::fmt(format_args!("{element}Exposure"));
        let effect = StatId::fmt(format_args!("{element}ExposureEffect"));
        let chance = StatId::fmt(format_args!("{element}ExposureChance"));
        if env.flag(player, stat!("ElementalEquilibrium")) {
            // Com Elemental Equilibrium a Exposure só vale no elemento que não acertou o inimigo.
            let hit = StatId::fmt(format_args!("HitBy{element}Damage"));
            if env.actor(enemy).conditions.contains(&hit) || env.flag(enemy, StatId::fmt(format_args!("Condition:HitBy{element}Damage"))) {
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
            let extra = env.sum(player, stat!("ExtraExposure"), ModKind::Base) + env.sum(player, StatId::fmt(format_args!("Extra{element}Exposure")), ModKind::Base);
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
            env.actor_mut(enemy).conditions.insert(StatId::fmt(format_args!("Has{element}Exposure")));
            env.actor_mut(enemy).conditions.insert(stat!("HasExposure"));
            env.add_mod(enemy, Mod::new(StatId::fmt(format_args!("{element}Resist")), ModKind::Base, -magnitude, &source));
            env.actor_mut(player).conditions.insert(stat!("AppliedExposureRecently"));
        }
    }
}

/// Os debuffs do inimigo que não dependem da skill principal: Fully Broken Armour (PoB `Modules/CalcPerform.lua`,
/// `Condition:ArmourFullyBroken`) e os inerentes de todo ator (`calcs.initModDB`: Intimidated, Unnerved, Debilitated,
/// Crushed, Maimed). Ficam no inimigo, que é um só: valem para o jogador e para os minions.
///
/// Diferença de propósito para o PoB 0.27.0: lá o trecho da quebra roda em `doActorMisc` do jogador e de novo no do
/// minion, no mesmo inimigo, e o dano do minion recebe o efeito duas vezes (+50% em vez de +25%). Aqui ele entra uma vez,
/// como no texto do jogo ("non-player targets with Fully Broken Armour take 25% increased Physical damage from Hits").
///
/// Sundered Armour (Sunder), que o PoB não calcula: "increases the Physical damage they take from Hits by an additional
/// 25%. This effect stacks with the target's normal Fully Broken Armour". Chave própria do motor na config,
/// `conditionEnemyArmourSundered`; só vale com a armadura quebrada.
pub fn debuffs(env: &mut Env, player: ActorId) {
    let enemy = env.enemy;
    let when = |stat: StatId, kind: ModKind, value: f64, cond: StatId| {
        let mut m = Mod::new(stat, kind, value, "Base");
        m.when.push(calc_core::Cond::Flag(cond));
        m
    };
    let mut unnerved = when(stat!("DamageTaken"), ModKind::Inc, 10.0, stat!("Unnerved"));
    unnerved.when.push(calc_core::Cond::ModFlag("Spell".to_string()));
    for m in [
        when(stat!("DamageTaken"), ModKind::Inc, 10.0, stat!("Intimidated")),
        when(stat!("Damage"), ModKind::Inc, -10.0, stat!("Intimidated")),
        unnerved,
        when(stat!("Damage"), ModKind::More, -10.0, stat!("Debilitated")),
        when(stat!("PhysicalDamageReduction"), ModKind::Base, -15.0, stat!("Crushed")),
        when(stat!("Evasion"), ModKind::Inc, -15.0, stat!("Maimed")),
    ] {
        env.add_mod(enemy, m);
    }
    if !env.actor(enemy).conditions.contains(&stat!("ArmourFullyBroken")) {
        return;
    }
    // ConfigOptions.lua, `conditionEnemyArmourBroken`: a Armour vai a 0, ou ao negativo da base com "You can Break
    // Enemy Armour to below 0".
    let below = [stat!("CanArmourBreakBelowZero"), stat!("Condition:CanArmourBreakBelowZero")];
    let below_zero = below.iter().any(|f| env.flag(player, *f) || env.actor(player).conditions.contains(f));
    let floor = if below_zero { -env.sum(enemy, stat!("Armour"), ModKind::Base) } else { 0.0 };
    env.add_mod(enemy, Mod::new(stat!("Armour"), ModKind::Override, floor, "ArmourBreak"));
    let sundered = env.build.config.get("conditionEnemyArmourSundered").and_then(|v| v.as_bool()) == Some(true);
    let effect = if sundered { 50.0 } else { 25.0 } * (1.0 + env.sum(player, stat!("FullyBrokenArmourEffect"), ModKind::Inc) / 100.0);
    let mut taken = Vec::new();
    if env.flag(player, stat!("FullyBrokenArmourIncreasesAllDamageFromHits")) {
        taken.push(stat!("DamageTaken"));
    } else {
        taken.push(stat!("PhysicalDamageTaken"));
        for (flag, stat) in [
            (stat!("ArmourBreakColdDamageTaken"), stat!("ColdDamageTaken")),
            (stat!("ArmourBreakFireDamageTaken"), stat!("FireDamageTaken")),
            (stat!("ArmourBreakLightningDamageTaken"), stat!("LightningDamageTaken")),
        ] {
            if env.flag(player, flag) {
                taken.push(stat);
            }
        }
    }
    for stat in taken {
        let mut m = Mod::new(stat, ModKind::Inc, effect, "Fully Broken Armour");
        m.when.push(calc_core::Cond::ModFlag("Hit".to_string()));
        env.add_mod(enemy, m);
    }
}

/// Shock e Chill no inimigo (PoB `Modules/CalcPerform.lua`, "Calculate maximum and apply the strongest non-damaging
/// ailments"; as bases vêm de `calcs.initModDB`, CalcSetup.lua). Roda uma vez, antes do cálculo da skill principal.
///
/// Para cada ailment: o maior entre os `<Ailment>Base` / `<Ailment>Minimum` do jogador (vezes a magnitude da skill
/// principal e a do inimigo), os `<Ailment>Override` e o `<Ailment>Val` do inimigo (o efeito digitado na config),
/// preso a `Maximum<Ailment>`. O Shock vira `DamageTaken` INC no inimigo; o Chill vira `ActionSpeed` INC negativo.
/// Escreve `CurrentShock`, `MaximumShock`, `CurrentChill`, `MaximumChill` (e `ShockStackCount` com Shocks acumulados).
/// Fora: `Condition:Already<Ailment>` (segunda passada do PoB para minions), Bonechill (`supportBonechill` não existe
/// nos dados 1.0) e os trechos por nome de skill do PoE 1 (Skitterbots, Shock Ground, `ChillingArea`/`NonHitChill`).
pub fn ailments(env: &mut Env, player: ActorId, main: &ActiveSkill) {
    let enemy = env.enemy;
    for (ailment, cond, default_max) in [("Chill", "Chilled", None), ("Shock", "Shocked", Some(100.0))] {
        let id = |suffix: &str| StatId::fmt(format_args!("{ailment}{suffix}"));
        let (base_id, override_id, minimum_id, max_id, val_id) = (id("Base"), id("Override"), id("Minimum"), id("Max"), id("Val"));
        let cond_id = StatId::of(cond);
        let ailment_max = default_max.unwrap_or_else(|| env.data.game_constant("ChillMaxEffect").unwrap_or(50.0));
        let mut set_condition = false;
        let (current, maximum, stacks, slow_mod, chill_damage, shock_stacks_max);
        {
            let pq = plain_query(env, player);
            let eq = plain_query(env, enemy);
            let pdb = &env.actor(player).mods;
            let edb = &env.actor(enemy).mods;
            // calcLib.mod(mainSkill.skillModList, skillCfg, "Enemy<A>Magnitude", "AilmentMagnitude") × o do inimigo.
            let ctx = crate::db::Ctx::new(env, player, &main.mods);
            let conds = &env.actor(player).conditions;
            let cfg = crate::db::Cfg { conds, types: &main.types, flags: &main.cfg_flags, keywords: &main.keywords };
            let magnitude = ctx.modf(&cfg, &[StatId::fmt(format_args!("Enemy{ailment}Magnitude")), stat!("AilmentMagnitude")])
                * {
                    let names = [StatId::fmt(format_args!("Self{ailment}Magnitude")), stat!("AilmentMagnitude")];
                    let inc: f64 = names.iter().map(|&n| edb.sum(n, ModKind::Inc, &eq)).sum();
                    let more: f64 = names.iter().map(|&n| crate::db::round_dec(edb.more(n, &eq), 2)).product();
                    (1.0 + inc / 100.0) * more
                };
            // modDB:Tabulate("BASE", nil, Base, Override, Minimum): o valor do mod como está escrito.
            let (mut over, mut minimum) = (0.0f64, 0.0f64);
            for name in [base_id, override_id, minimum_id] {
                for m in pdb.list(name).iter().filter(|m| m.kind == ModKind::Base) {
                    if pq.value_in(m, Some(pdb)).map_or(true, |v| v == 0.0) {
                        continue;
                    }
                    let mut effect = m.value;
                    if name == override_id {
                        set_condition = true;
                    } else {
                        effect *= magnitude;
                        if name == minimum_id {
                            minimum += effect;
                        }
                    }
                    over = over.max(effect).max(minimum);
                }
            }
            // Maximum<A>: o OVERRIDE do jogador, senão o maior entre as skills ativas (teto do ailment + `<A>Max` BASE
            // da skill, que enxerga também o banco do jogador).
            maximum = match pdb.override_value(max_id, &pq) {
                Some(v) => v,
                None => {
                    let actor_base = pdb.sum(max_id, ModKind::Base, &pq);
                    let mut best = ailment_max + main.mods.sum(max_id, ModKind::Base, &pq) + actor_base;
                    for other in other_skills_with_max(env, player, main, ailment) {
                        best = best.max(ailment_max + other.mods.sum(max_id, ModKind::Base, &pq) + actor_base);
                    }
                    best
                }
            };
            let val = edb.sum(val_id, ModKind::Base, &eq);
            // `+ 0.0`: sem efeito nenhum a soma do banco pode vir como -0.
            current = over.max(val).min(maximum).floor() + 0.0;
            let can_stack = pdb.flag(StatId::fmt(format_args!("{ailment}CanStack")), &pq);
            stacks = if can_stack {
                let stacks_max_id = StatId::fmt(format_args!("{ailment}StacksMax"));
                let limit = pdb.override_value(stacks_max_id, &pq).unwrap_or_else(|| pdb.sum(stacks_max_id, ModKind::Base, &pq));
                Some((edb.sum(StatId::fmt(format_args!("Multiplier:{ailment}Stacks")), ModKind::Base, &eq).min(limit), limit))
            } else {
                None
            };
            shock_stacks_max = pdb.override_value(stat!("ShockStacksMax"), &pq).unwrap_or_else(|| pdb.sum(stat!("ShockStacksMax"), ModKind::Base, &pq));
            slow_mod = (1.0 + edb.sum(stat!("SlowEffectOnSelf"), ModKind::Inc, &eq) / 100.0) * crate::db::round_dec(edb.more(stat!("SlowEffectOnSelf"), &eq), 2);
            chill_damage = pdb.flag(stat!("ChillEffectIncDamageTaken"), &pq);
        }
        if set_condition {
            env.actor_mut(enemy).conditions.insert(cond_id);
        }
        let when = |mut m: Mod| {
            m.when.push(calc_core::Cond::Flag(cond_id));
            m
        };
        let mut shown = current;
        if ailment == "Shock" {
            let mut m = when(Mod::new(stat!("DamageTaken"), ModKind::Inc, current, "Shock"));
            if let Some((count, limit)) = stacks {
                env.set(player, stat!("ShockStackCount"), count);
                m.per = Some(calc_core::Per { stat: stat!("Multiplier:ShockStacks"), div: 1.0, limit: Some(limit) });
                shown = current * count;
            }
            if current != 0.0 {
                env.add_mod(enemy, m);
            }
        } else {
            let mut m = when(Mod::new(stat!("ActionSpeed"), ModKind::Inc, -(current * slow_mod), "Chill"));
            if let Some((count, _)) = stacks {
                // Com Chills acumulados o PoB põe a lentidão "por ShockStacks" com teto `ShockStacksMax` (é o que está
                // em CalcPerform.lua, dentro de `if breakdown then`; o cálculo da tela principal roda com o
                // detalhamento ligado, e o gabarito é esse).
                shown = current * count;
                m.source = "Chill Stacks".to_string();
                m.per = Some(calc_core::Per { stat: stat!("Multiplier:ShockStacks"), div: 1.0, limit: Some(shock_stacks_max) });
            }
            if current != 0.0 {
                env.add_mod(enemy, m);
            }
            if chill_damage && current != 0.0 {
                env.add_mod(enemy, when(Mod::new(stat!("DamageTaken"), ModKind::Inc, current, "Asphyxia's Wrath")));
            }
        }
        env.set(player, StatId::fmt(format_args!("Maximum{ailment}")), maximum);
        env.set(player, StatId::fmt(format_args!("Current{ailment}")), shown);
        // "Update chill and shock multipliers".
        let effect_id = StatId::fmt(format_args!("Multiplier:{ailment}Effect"));
        let have = env.sum(enemy, effect_id, ModKind::Base);
        if have < shown {
            env.add_mod(enemy, Mod::new(effect_id, ModKind::Base, shown - have, ""));
            let total = env.get(enemy, effect_id).unwrap_or(0.0).max(shown);
            env.set(enemy, effect_id, total);
        }
    }
}

/// As outras skills ativas do jogador que mexem no teto do ailment (`<Ailment>Max` BASE na lista da skill). Só são
/// montadas as de grupos com alguma gem cujo stat vira esse mod (`shock_maximum_magnitude_+`).
fn other_skills_with_max(env: &Env, player: ActorId, main: &ActiveSkill, ailment: &str) -> Vec<ActiveSkill> {
    let data = &env.data;
    let target = format!("{ailment}Max");
    let stat_hits = |skill: &calc_core::Skill| {
        skill.stat_sets.iter().any(|set| {
            set.stats.iter().map(|s| s.as_str()).chain(set.constant_stats.iter().map(|c| c.id.as_str())).any(|stat| {
                set.stat_map
                    .get(stat)
                    .or_else(|| skill.stat_map.get(stat))
                    .or_else(|| data.skillstatmap.stats.get(stat))
                    .is_some_and(|map| map.mods.iter().any(|m| m.name == target))
            })
        }) || skill.quality_stats.iter().any(|q| data.skillstatmap.stats.get(&q.id).is_some_and(|map| map.mods.iter().any(|m| m.name == target)))
    };
    let gem_hits = |name: &str| {
        data.skill(name).is_some_and(|s| stat_hits(s))
            || data.skills.gems_named(name).iter().any(|g| {
                std::iter::once(&g.granted_effect_id).chain(g.additional_granted_effect_ids.iter()).filter_map(|id| data.skill(id)).any(|s| stat_hits(s))
            })
    };
    env.build
        .skills
        .iter()
        .filter(|g| g.enabled && g.gems.iter().any(|gem| gem.enabled && gem_hits(&gem.name)))
        .map(|g| crate::build_active_skill(env, player, g, 1))
        .filter(|s| s.id != main.id && s.disabled.is_none())
        .collect()
}
