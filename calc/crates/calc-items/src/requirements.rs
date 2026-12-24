//! Atributos exigidos por itens e gems: `ReqStr`, `ReqDex`, `ReqInt` e `<Attr>RequirementsOn<slot>`.
//! Porta o bloco "Process attribute requirements" de `Modules/CalcPerform.lua` e as tabelas `requirementsTableItems`
//! e `requirementsTableGems` de `Modules/CalcSetup.lua` (PoB, licença MIT). O PoB não desliga item nem gem cujo
//! requisito falta: só escreve o maior requisito de cada atributo (e pinta o número de vermelho na tela).
use crate::build::ItemStats;
use crate::parse::ParsedItem;
use calc_core::{stat, ActorId, Env, GameData, Mod, ModKind, Module, Skill, StatId};

const ATTRS: [&str; 3] = ["Str", "Dex", "Int"];

/// Guarda no ator o requisito de um item vestido (`item.requirements.strMod/dexMod/intMod`), para o módulo ler no
/// `run`: `ItemAttributeRequirement:<Attr>` (peça que não é arma), `WeaponAttributeRequirement:<Attr>` e
/// `MeleeWeaponAttributeRequirement:<Attr>`. São `Base` com a fonte `Item:<slot>`; ninguém os soma.
pub(crate) fn note_item(env: &mut Env, actor: ActorId, slot: &str, item: &ParsedItem, stats: &ItemStats, data: &GameData) {
    let family = if item.base.weapon.is_none() {
        "ItemAttributeRequirement"
    } else if data.itemmap.weapon_types.get(&item.base.item_type).is_some_and(|i| i.melee) {
        "MeleeWeaponAttributeRequirement"
    } else {
        "WeaponAttributeRequirement"
    };
    for (i, attr) in ATTRS.iter().enumerate() {
        if stats.requirements[i] > 0.0 {
            env.add_mod(actor, Mod::new(StatId::fmt(format_args!("{family}:{attr}")), ModKind::Base, stats.requirements[i], &format!("Item:{slot}")));
        }
    }
}

/// `calcLib.mod(modDB, nil, nomes...)`: (1 + soma dos INC / 100) × produto dos MORE.
fn multiplier(env: &Env, actor: ActorId, names: &[&str]) -> f64 {
    let inc: f64 = names.iter().map(|n| env.sum(actor, StatId::of(n), ModKind::Inc)).sum();
    let more: f64 = names.iter().map(|n| env.more(actor, StatId::of(n))).product();
    (1.0 + inc / 100.0) * more
}

/// `round` do PoB.
fn round(v: f64) -> f64 {
    (v + 0.5).floor()
}

/// `calcLib.getGemStatRequirement` (Modules/CalcTools.lua, "In-game formula").
fn gem_requirement(level: f64, multi: f64, support: bool) -> f64 {
    if multi == 0.0 || support {
        return 0.0;
    }
    let req = round((5.0 + (level - 3.0) * 1.7) * (multi / 100.0).powf(0.9)) + 4.0;
    if req < 8.0 { 0.0 } else { req }
}

/// `calcLib.validateGemLevel`, só para achar a linha de nível da gem.
fn level_requirement(skill: &Skill, level: u32, natural_max: u32) -> Option<f64> {
    let row = skill.level(level).or_else(|| {
        let clamped = level.max(1).min(skill.levels.len().max(1) as u32);
        skill.level(clamped).or_else(|| skill.level(natural_max)).or_else(|| skill.levels.first())
    })?;
    Some(row.level_requirement as f64)
}

struct Source {
    /// Str, Dex, Int já multiplicados e arredondados para baixo.
    req: [f64; 3],
    /// Arma melee ou gem com a tag `melee` (Jarngreipr: `StrengthSatisfiesMeleeWeaponsAndSkills`).
    melee: bool,
    gem: bool,
}

pub(crate) struct Requirements;

impl Module for Requirements {
    fn name(&self) -> &'static str {
        "item-requirements"
    }
    fn reads(&self) -> &'static [&'static str] {
        &["Str", "Dex", "Int"]
    }
    fn writes(&self) -> &'static [&'static str] {
        &["ReqStr", "ReqDex", "ReqInt", "CharmLimit", "EmptyCharms"]
    }
    fn run(&self, env: &mut Env, actor: ActorId) {
        let data = env.data.clone();
        let mult_item = multiplier(env, actor, &["GlobalAttributeRequirements", "GlobalItemAttributeRequirements"]);
        let mult_gem = multiplier(env, actor, &["GlobalAttributeRequirements", "GlobalGemAttributeRequirements"]);
        let mult_weapon = multiplier(env, actor, &["GlobalAttributeRequirements", "GlobalItemAttributeRequirements", "GlobalWeaponAttributeRequirements"]);
        env.set(actor, stat!("GlobalItemAttributeRequirements"), mult_item);
        env.set(actor, stat!("GlobalGemAttributeRequirements"), mult_gem);
        env.set(actor, stat!("GlobalWeaponAttributeRequirements"), mult_weapon);

        // Itens, na ordem em que foram vestidos por família (a ordem não muda o maior).
        let mut sources: Vec<Source> = Vec::new();
        let mut on_slot: Vec<(String, f64)> = Vec::new();
        for (family, mult, melee) in [("ItemAttributeRequirement", mult_item, false), ("WeaponAttributeRequirement", mult_weapon, false), ("MeleeWeaponAttributeRequirement", mult_weapon, true)] {
            for (i, attr) in ATTRS.iter().enumerate() {
                for m in env.actor(actor).mods.list(StatId::fmt(format_args!("{family}:{attr}"))) {
                    let req = (m.value * mult).floor();
                    let mut source = Source { req: [0.0; 3], melee, gem: false };
                    source.req[i] = req;
                    sources.push(source);
                    if let Some(slot) = m.source.strip_prefix("Item:") {
                        on_slot.push((format!("{attr}RequirementsOn{slot}"), req));
                    }
                }
            }
        }
        for (name, req) in on_slot {
            env.set(actor, StatId::of(&name), req);
        }

        // Gems: toda gem ligada dos grupos ligados (e do grupo principal); os supports contam 5 por gem, pela cor.
        let main = env.build.main.group as usize;
        let mut supports = [0.0f64; 3];
        for (index, group) in env.build.skills.iter().enumerate() {
            if !(group.enabled || index + 1 == main) {
                continue;
            }
            for gem in group.gems.iter().filter(|g| g.enabled) {
                let gem_data = data.skills.gems_named(&gem.name).into_iter().next().or_else(|| data.skills.gems.values().find(|g| g.granted_effect_id == gem.name));
                let Some(gem_data) = gem_data else { continue };
                let Some(skill) = data.skill(&gem_data.granted_effect_id) else { continue };
                if skill.support {
                    if group.enabled && !skill.hidden {
                        if let Some(c) = skill.color.and_then(|c| (c as usize).checked_sub(1)).filter(|c| *c < 3) {
                            supports[c] += 1.0;
                        }
                    }
                    continue;
                }
                let Some(level) = level_requirement(skill, gem.level, gem_data.natural_max_level) else { continue };
                let multi = [gem_data.req_str, gem_data.req_dex, gem_data.req_int];
                let mut source = Source { req: [0.0; 3], melee: gem_data.tags.iter().any(|t| t == "melee"), gem: true };
                for i in 0..3 {
                    source.req[i] = (gem_requirement(level, multi[i], false) * mult_gem).floor();
                }
                sources.push(source);
            }
        }
        sources.push(Source { req: [supports[0] * 5.0, supports[1] * 5.0, supports[2] * 5.0], melee: false, gem: false });

        let ignore = env.flag(actor, stat!("IgnoreAttributeRequirements"));
        let highest_satisfies_gems = env.flag(actor, stat!("GemAttributeRequirementsSatisfiedByHighestAttribute"));
        let str_satisfies_melee = env.flag(actor, stat!("StrengthSatisfiesMeleeWeaponsAndSkills"));
        let strength = env.get(actor, stat!("Str")).unwrap_or(0.0);
        let highest = if highest_satisfies_gems {
            ATTRS.iter().map(|a| env.get(actor, StatId::of(a)).unwrap_or(0.0)).fold(0.0, f64::max)
        } else {
            0.0
        };
        for (i, attr) in ATTRS.iter().enumerate() {
            let mut out = 0.0;
            for s in &sources {
                let req = s.req[i];
                if req <= 0.0 {
                    continue;
                }
                let satisfied_by = if highest_satisfies_gems && s.gem { highest } else { out };
                let bar = if str_satisfies_melee && s.melee && i != 0 { satisfied_by.max(strength) } else { satisfied_by };
                if req > bar {
                    out = req;
                }
            }
            if ignore {
                out = 0.0;
            }
            // O PoB só escreve `Req<Attr>` quando algum requisito passa de zero.
            if out > 0.0 {
                env.set(actor, StatId::fmt(format_args!("Req{attr}")), out);
            }
        }

        // `output.CharmLimit` e `output.EmptyCharms` (CalcPerform.lua, antes de `mergeCharms`).
        let limit_id = stat!("CharmLimit");
        let limit = {
            let q = env.query(actor);
            env.actor(actor).mods.override_value(limit_id, &q).unwrap_or_else(|| env.sum(actor, limit_id, ModKind::Base)).min(6.0) + 0.0
        };
        env.set(actor, limit_id, limit);
        let equipped = env.get(actor, stat!("Items:EquippedCharms")).unwrap_or(0.0);
        env.set(actor, stat!("EmptyCharms"), (limit - equipped).max(0.0));
    }
}
