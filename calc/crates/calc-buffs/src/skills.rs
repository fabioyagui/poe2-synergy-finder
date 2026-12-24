//! Todas as skills ativas da build: os grupos de `build.skills` e as skills concedidas por item ou por nó.
//! Porta o trecho "Process extra skills granted by items or tree nodes" e a montagem da lista de skills ativas de
//! `calcs.initEnv` (PoB `Modules/CalcSetup.lua`, com `getGrantedSkillLevel`), `calcLib.getGemStatRequirement`
//! (`Modules/CalcTools.lua`) e `grantedExtraSkill` (`Modules/ModParser.lua`). Path of Building Community, MIT.
use calc_core::{ActorId, Env, Gem, GemData, GameData, Mod, ModKind, Skill, SkillGroup, StatId};
use calc_offence::db::round;
use calc_offence::{build_active_skill, ActiveSkill};

/// Prefixo do ponto único de skills concedidas: modificador `Base` no ator com o stat `ExtraSkill:<nome ou id>`,
/// valor = nível pedido, fonte = quem concede (`Item:<slot>`, `Tree:<id>`). É o `ExtraSkill` (LIST) do PoB.
pub const EXTRA_SKILL: &str = "ExtraSkill:";

/// Uma skill ativa da build, já montada, com o que a parte Buffs precisa saber de onde ela veio.
pub struct Built {
    pub skill: ActiveSkill,
    /// Nome da gem como está no grupo (para a prioridade de curse).
    pub gem_name: String,
    /// Posição da gem no grupo (base 1).
    pub socket: usize,
    /// Slot do grupo (`Weapon 1`, `Belt`...), quando há.
    pub slot: Option<String>,
    /// Quem concede (`Item:<slot>`, `Tree:<id>`); vazio = gem do jogador.
    pub source: String,
    /// Quantas skills do grupo o support escondido desta gem (Blasphemy) está apoiando.
    pub meta_instances: u32,
    /// É a skill principal (a que a parte Ataque calcula e de que já anota o que ficou sem modelo).
    pub main: bool,
    /// Acréscimo da parte Minions 2: grupo (base 1) em `Build::skills`; 0 = skill concedida (sem grupo na build).
    pub group: u32,
}

struct Group {
    gems: Vec<Gem>,
    slot: Option<String>,
    source: String,
    part: u32,
    main: bool,
    /// Nível pedido pelo item (`sourceLevel` do PoB): a skill desce de nível até o personagem cumprir os requisitos.
    item_level: Option<u32>,
    /// Acréscimo da parte Minions 2: posição (base 1) em `Build::skills`; 0 = grupo concedido.
    index: u32,
}

/// `calcLib.getGemStatRequirement`.
fn gem_stat_requirement(level_req: f64, multi: f64) -> f64 {
    if multi == 0.0 {
        return 0.0;
    }
    let req = round((5.0 + (level_req - 3.0) * 1.7) * (multi / 100.0).powf(0.9)) + 4.0;
    if req < 8.0 {
        0.0
    } else {
        req
    }
}

/// `getGrantedSkillLevel`: o maior nível até `max` cujo requisito de nível (e de atributos, com `attrs`) o
/// personagem cumpre; senão o menor nível que a skill tem.
fn granted_level(skill: &Skill, gem: &GemData, max: u32, character_level: u32, attrs: Option<[f64; 3]>) -> u32 {
    for level in (1..=max).rev() {
        let Some(row) = skill.levels.get(level as usize - 1).filter(|r| r.level == level) else { continue };
        let req = row.level_requirement as f64;
        let attrs_ok = attrs.is_none_or(|[s, d, i]| {
            gem_stat_requirement(req, gem.req_str) <= s
                && gem_stat_requirement(req, gem.req_dex) <= d
                && gem_stat_requirement(req, gem.req_int) <= i
        });
        if row.level_requirement <= character_level && attrs_ok {
            return level;
        }
    }
    skill.levels.iter().map(|l| l.level).min().unwrap_or(1)
}

/// `gemIdLookup` do ModParser: nome em minúsculas -> efeito concedido. Supports e versões "Triggered" não tomam o
/// lugar de uma skill ativa com o mesmo nome.
fn skill_by_granted_name<'a>(data: &'a GameData, name: &str) -> Option<&'a Skill> {
    if let Some(s) = data.skill(name) {
        return Some(s);
    }
    let wanted = name.to_lowercase().replace(" skill", "");
    let mut found: Vec<(&GemData, &Skill)> = data
        .skills
        .gems
        .values()
        .filter_map(|g| data.skill(&g.granted_effect_id).map(|s| (g, s)))
        .filter(|(g, s)| {
            let gem_name = if s.from_item { s.base_type_name.as_deref().unwrap_or(&g.name) } else { &g.name };
            gem_name.to_lowercase() == wanted
        })
        .collect();
    found.sort_by(|a, b| a.0.id.cmp(&b.0.id));
    found
        .iter()
        .rev()
        .find(|(_, s)| !s.support && !s.has_type("Triggered"))
        .or_else(|| found.iter().rev().find(|(_, s)| !s.support))
        .map(|(_, s)| *s)
}

fn gem_of_effect<'a>(data: &'a GameData, effect: &str) -> Option<&'a GemData> {
    let mut found: Vec<&GemData> = data.skills.gems.values().filter(|g| g.granted_effect_id == effect).collect();
    found.sort_by(|a, b| a.id.cmp(&b.id));
    found.into_iter().next()
}

/// A gem de um nome de grupo: a que aceita a arma da mão principal, senão a primeira (como `find_active` da parte
/// Ataque). `None` quando o nome é o id de um efeito ou não existe.
fn gem_named<'a>(data: &'a GameData, name: &str, weapon: Option<&str>) -> Option<&'a GemData> {
    let gems = data.skills.gems_named(name);
    gems.iter()
        .find(|g| {
            data.skill(&g.granted_effect_id).is_some_and(|s| weapon.is_some_and(|w| s.weapon_types.iter().any(|t| t == w)))
        })
        .or_else(|| gems.first())
        .copied()
}

/// Skills concedidas: os modificadores `ExtraSkill:<nome>` do ator e as linhas "Grants Skill: X" dos nós alocados.
/// Devolve (nome, nível pedido, fonte, por item).
fn granted(env: &mut Env, actor: ActorId) -> Vec<(String, u32, String, bool)> {
    let mut out: Vec<(String, u32, String, bool)> = Vec::new();
    let a = env.actor(actor);
    let q = env.query(actor);
    let mut stats: Vec<(String, StatId)> =
        a.mods.stats().map(|s| (s.name(), s)).filter(|(n, _)| n.starts_with(EXTRA_SKILL)).collect();
    stats.sort();
    for (name, id) in stats {
        for m in a.mods.list(id).iter().filter(|m| m.kind == ModKind::Base) {
            let Some(level) = q.value(m) else { continue };
            let skill = name[EXTRA_SKILL.len()..].to_string();
            let level = level.max(1.0) as u32;
            // O mesmo item concedendo a mesma skill duas vezes: o PoB atualiza o mesmo grupo e vale a última linha.
            match out.iter_mut().find(|(n, _, s, _)| n.eq_ignore_ascii_case(&skill) && *s == m.source) {
                Some(e) => e.1 = level,
                None => out.push((skill, level, m.source.clone(), !m.source.starts_with("Tree:"))),
            }
        }
    }
    // Nós da árvore: `node.grantedSkills` do PoB (linha "Grants Skill: X", sem nível).
    let data = env.data.clone();
    if actor == env.player {
        for id in env.build.passives.clone() {
            let Some(node) = data.passives.get(&id) else { continue };
            for line in &node.stats {
                let Some(name) = line.text.trim().strip_prefix("Grants Skill: ") else { continue };
                let source = format!("Tree:{id}");
                if skill_by_granted_name(&data, name).is_some() {
                    env.unmodelled.retain(|u| !(u.source == source && u.what == line.text));
                    out.push((name.to_string(), 0, source, false));
                }
            }
        }
    }
    out
}

/// Monta a lista de skills ativas do jogador (`env.player.activeSkillList` do PoB), na ordem dos grupos.
pub fn active_skills(env: &mut Env, actor: ActorId) -> Vec<Built> {
    let data = env.data.clone();
    let build = env.build.clone();
    let main_index = build.main.group.max(1) as usize - 1;
    let mut groups: Vec<Group> = build
        .skills
        .iter()
        .enumerate()
        .filter(|(_, g)| g.enabled)
        .map(|(i, g)| Group {
            gems: g.gems.iter().filter(|x| x.enabled).cloned().collect(),
            slot: g.slot.clone(),
            source: String::new(),
            part: if i == main_index { build.main.part.max(1) } else { 1 },
            main: i == main_index,
            item_level: None,
            index: i as u32 + 1,
        })
        .collect();

    let character_level = env.actor(actor).level;
    for (name, level, source, from_item) in granted(env, actor) {
        let Some(skill) = skill_by_granted_name(&data, &name) else {
            env.note_unmodelled(&source, &format!("Grants Skill: {name} (skill fora dos dados)"));
            continue;
        };
        let slot = source.strip_prefix("Item:").map(|s| s.to_string());
        let gem = gem_of_effect(&data, &skill.id);
        let level = match (from_item, gem) {
            (true, _) => level,
            // Nó da árvore: o nível sai do nível do personagem (`getGrantedSkillLevel` sem atributos).
            (false, Some(g)) => granted_level(skill, g, g.natural_max_level.max(1), character_level, None),
            (false, None) => 1,
        };
        // Grupo da build que já é esta skill concedida (mesmo slot e mesma skill): o PoB usa o mesmo grupo.
        let existing = groups.iter_mut().find(|g| {
            slot.is_some()
                && g.slot == slot
                && g.gems.first().is_some_and(|x| {
                    x.name == skill.id || gem_named(&data, &x.name, None).is_some_and(|gd| gd.granted_effect_id == skill.id)
                })
        });
        match existing {
            Some(g) => {
                g.gems[0].level = level;
                g.source = source;
                g.item_level = from_item.then_some(level);
            }
            None => groups.push(Group {
                gems: vec![Gem { name: skill.id.clone(), level, quality: 0, enabled: true }],
                slot,
                source,
                part: 1,
                main: false,
                item_level: from_item.then_some(level),
                index: 0,
            }),
        }
    }

    // Skill concedida por item com nível: o PoB baixa o nível até os atributos do personagem cumprirem o requisito
    // da gem (`calcLib.val(modDB, "Str")` antes do cálculo de atributos).
    let attrs = [stat("Str"), stat("Dex"), stat("Int")].map(|s| round(env.total(actor, s)).max(0.0));
    let weapon = calc_offence::weapon_of(env, actor, 1).map(|w| w.kind);
    let mut out = Vec::new();
    for group in &mut groups {
        if let (Some(max), Some(first)) = (group.item_level, group.gems.first()) {
            if let Some((skill, gem)) = data.skill(&first.name).and_then(|s| gem_of_effect(&data, &s.id).map(|g| (s, g))) {
                group.gems[0].level = granted_level(skill, gem, max, character_level, Some(attrs));
            }
        }
        // Efeitos de cada gem: o principal e os adicionais (`additionalGrantedEffects`); os de support apoiam as
        // skills ativas do grupo, os outros são skills ativas.
        struct Effect<'a> {
            skill: &'a Skill,
            gem: &'a Gem,
            socket: usize,
            from_gem: usize,
        }
        let mut actives: Vec<Effect> = Vec::new();
        let mut supports: Vec<Effect> = Vec::new();
        for (index, gem) in group.gems.iter().enumerate() {
            let gem_data = gem_named(&data, &gem.name, weapon.as_deref());
            let mut ids: Vec<&str> = Vec::new();
            match (data.skill(&gem.name), gem_data) {
                (Some(s), _) => ids.push(&s.id),
                (None, Some(g)) => {
                    ids.extend(g.granted_effects());
                }
                (None, None) => {
                    env.note_unmodelled("Skill", &format!("gem desconhecida: {}", gem.name));
                    continue;
                }
            }
            for id in ids {
                match data.skill(id) {
                    Some(s) if s.support => supports.push(Effect { skill: s, gem, socket: index + 1, from_gem: index }),
                    Some(s) => actives.push(Effect { skill: s, gem, socket: index + 1, from_gem: index }),
                    None => env.note_unmodelled("Skill", &format!("efeito fora dos dados: {id}")),
                }
            }
        }
        let first_active_gem = actives.first().map(|a| a.from_gem);
        // A parte escolhida vale para a primeira gem ativa do grupo principal, e diz qual skill dela é a medida.
        let measured: Option<(String, u32)> = first_active_gem.and_then(|index| {
            let name = &group.gems[index].name;
            let effect = data.skill(name).map(|s| s.id.as_str()).or_else(|| gem_named(&data, name, weapon.as_deref()).map(|g| g.granted_effect_id.as_str()))?;
            let (skill, set, _) = calc_offence::resolve_part(&calc_offence::gem_actives(&data, name, effect), group.part)?;
            Some((skill.id.clone(), set as u32 + 1))
        });
        let mut built: Vec<(Built, usize)> = Vec::new();
        for active in &actives {
            let mut gems = vec![Gem { name: active.skill.id.clone(), level: active.gem.level, quality: active.gem.quality, enabled: true }];
            gems.extend(supports.iter().map(|s| Gem {
                name: s.skill.id.clone(),
                level: s.gem.level,
                quality: s.gem.quality,
                enabled: true,
            }));
            let synthetic = SkillGroup { gems, enabled: true, slot: group.slot.clone(), source: None };
            let chosen = measured.as_ref().filter(|(id, _)| Some(active.from_gem) == first_active_gem && active.skill.id == *id);
            let part = chosen.map_or(1, |(_, set)| *set);
            let mut skill = build_active_skill(env, actor, &synthetic, part);
            // "Apply gem/quality modifiers from support gems" (`getSourceGemPropertyInfo`, CalcActiveSkill.lua): os
            // supports que aceitaram a skill somam nível e qualidade à gem ativa; a skill é remontada com eles.
            let (level, quality) = supported_gem_property(&data, &skill, active.skill.id.as_str());
            if level != 0.0 || quality != 0.0 {
                let mut synthetic = synthetic.clone();
                synthetic.gems[0].level = (active.gem.level as f64 + level).max(1.0) as u32;
                synthetic.gems[0].quality = (active.gem.quality as f64 + quality).max(0.0) as u32;
                skill = build_active_skill(env, actor, &synthetic, part);
            }
            add_level_mods(&data, active.skill, &mut skill);
            built.push((
                Built {
                    skill,
                    gem_name: active.gem.name.clone(),
                    socket: active.socket,
                    slot: group.slot.clone(),
                    source: group.source.clone(),
                    meta_instances: 0,
                    main: group.main && chosen.is_some(),
                    group: group.index,
                },
                active.from_gem,
            ));
        }
        // `supportEffect.isSupporting`: quantas skills do grupo o support escondido de cada gem apoia.
        let hidden: Vec<(usize, &str)> =
            supports.iter().filter(|s| s.skill.hidden).map(|s| (s.from_gem, s.skill.id.as_str())).collect();
        let counts: Vec<u32> = built
            .iter()
            .map(|(_, from_gem)| {
                hidden
                    .iter()
                    .filter(|(g, _)| g == from_gem)
                    .map(|(_, id)| built.iter().filter(|(b, _)| b.skill.supports.iter().any(|s| s.id == *id)).count() as u32)
                    .sum()
            })
            .collect();
        for ((mut b, _), n) in built.into_iter().zip(counts) {
            b.meta_instances = n;
            out.push(b);
        }
    }
    out
}

fn stat(name: &str) -> StatId {
    StatId::of(name)
}

/// O que `buildActiveSkillModList` põe na lista da skill a partir da linha de nível e a parte Ataque não põe (não é
/// de dano): `ReservationMultiplier` da skill e dos supports e o `ExtraSpirit` dos supports que reservam Spirit.
fn add_level_mods(data: &GameData, active: &Skill, skill: &mut ActiveSkill) {
    if skill.id.is_empty() {
        return;
    }
    for s in skill.supports.clone() {
        let Some(row) = data.skill(&s.id).and_then(|e| e.level(s.level)) else { continue };
        let source = format!("Skill:{}", s.id);
        if let Some(v) = row.reservation_multiplier {
            skill.mods.add(Mod::new(stat("ReservationMultiplier"), ModKind::More, v, &source));
        }
        if let Some(v) = row.spirit_reservation_flat {
            skill.mods.add(Mod::new(stat("ExtraSpirit"), ModKind::Base, v, &source));
        }
    }
    if let Some(v) = active.level(skill.level).and_then(|r| r.reservation_multiplier) {
        skill.mods.add(Mod::new(stat("ReservationMultiplier"), ModKind::More, v, &format!("Skill:{}", active.id)));
    }
}

/// `SupportedGemProperty` do PoB (`Data/SkillStatMap.lua`): os stats de support "supported_<tag>_skill_gem_level_+" e
/// "supported_active_skill_gem_quality_%", com a condição `GemTag` conferida nas tags da gem ativa.
/// Devolve (nível, qualidade) a somar. Só stats constantes do support (é como os dados os trazem).
fn supported_gem_property(data: &GameData, skill: &ActiveSkill, effect: &str) -> (f64, f64) {
    let Some(gem) = gem_of_effect(data, effect) else { return (0.0, 0.0) };
    let tag = |t: &str| gem.tags.iter().any(|x| x.eq_ignore_ascii_case(t));
    if tag("support") {
        return (0.0, 0.0);
    }
    let (mut level, mut quality) = (0.0, 0.0);
    for support in &skill.supports {
        let Some(s) = data.skill(&support.id) else { continue };
        for stat in s.stat_sets.iter().flat_map(|set| set.constant_stats.iter()) {
            match stat.id.as_str() {
                "supported_active_skill_gem_level_+" => level += stat.value,
                "supported_active_skill_gem_quality_%" => quality += stat.value,
                "supported_elemental_skill_gem_level_+" if tag("lightning") || tag("cold") || tag("fire") => level += stat.value,
                id => {
                    let word = id.strip_prefix("supported_").and_then(|r| r.strip_suffix("_skill_gem_level_+"));
                    if word.is_some_and(|w| ["fire", "cold", "lightning", "chaos", "physical", "aura", "curse", "strike", "minion"].contains(&w) && tag(w)) {
                        level += stat.value;
                    }
                }
            }
        }
    }
    (level, quality)
}
