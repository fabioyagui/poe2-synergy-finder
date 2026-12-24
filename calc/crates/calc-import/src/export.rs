//! `Build` do motor -> XML de build do Path of Building 2 (o caminho de volta de `pob.rs`).
//!
//! Escreve o que o PoB 0.27.0 lê ao abrir um arquivo (`Modules/Build.lua`, `Classes/PassiveSpec.lua`,
//! `ItemsTab.lua`, `SkillsTab.lua`, `ConfigTab.lua`): um Spec, um ItemSet, um SkillSet e um ConfigSet. O que a
//! `Build` não guarda (outros loadouts, notas, contagem de gems, minion escolhido por gem) não volta; o que a
//! `Build` tem e o PoB não representa (companions com equipamento, `build.mods`) sai nos avisos.
use crate::code::code_from_xml;
use calc_core::{Build, GameData, Gem};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fmt::Write;

/// Uma build escrita para o PoB.
#[derive(Debug, Clone, Default)]
pub struct Exported {
    /// O arquivo `<PathOfBuilding2>`.
    pub xml: String,
    /// O código de importação do mesmo XML (zlib + base64 url-safe).
    pub code: String,
    /// O que a build tem e não coube no XML, em português.
    pub warnings: Vec<String>,
}

fn esc(text: &str, attr: bool) -> String {
    let mut out = String::with_capacity(text.len() + 8);
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' if attr => out.push_str("&quot;"),
            '\n' if attr => out.push_str("&#10;"),
            '\r' => {}
            '\t' if attr => out.push_str("&#9;"),
            c => out.push(c),
        }
    }
    out
}

fn attr(out: &mut String, name: &str, value: &str) {
    let _ = write!(out, " {name}=\"{}\"", esc(value, true));
}

fn join_ids(ids: impl IntoIterator<Item = u32>) -> String {
    ids.into_iter().map(|i| i.to_string()).collect::<Vec<_>>().join(",")
}

/// `Item:<id>:<nome>` -> id.
fn source_item_id(source: &str) -> Option<u32> {
    source.strip_prefix("Item:")?.split(':').next()?.parse().ok()
}

struct GemIds {
    name_spec: String,
    skill_id: String,
    gem_id: String,
    variant_id: String,
    support: bool,
}

/// O que o PoB precisa para achar a gem (`SkillsTab:LoadSkill`: `gemId` + `variantId`, senão `skillId`, senão o
/// nome). O nome da build pode ser o da gem ou o id do efeito (é o que `resolve_gems` põe quando o nome é ambíguo).
fn gem_ids(data: &GameData, gem: &Gem, granted: bool) -> Option<GemIds> {
    let skills = &data.skills;
    let is_support = |effect: &str| data.skill(effect).is_some_and(|s| s.support);
    let by_name = skills.gems_named(&gem.name);
    let found = if let Some(effect) = data.skill(&gem.name) {
        // Id de efeito: a gem que o concede (a primeira por id, como `resolve_gems`); pode não haver gem.
        let mut same: Vec<_> = skills.gems.values().filter(|g| g.granted_effect_id == effect.id).collect();
        same.sort_by(|a, b| a.id.cmp(&b.id));
        match same.first() {
            Some(g) => Some(*g),
            None => {
                return Some(GemIds {
                    name_spec: if effect.name.is_empty() { gem.name.clone() } else { effect.name.clone() },
                    skill_id: effect.id.clone(),
                    gem_id: String::new(),
                    variant_id: String::new(),
                    support: effect.support,
                });
            }
        }
    } else {
        // Num grupo concedido o nome é de uma skill, nunca de um support homônimo (a regra de `resolve_gems`).
        by_name.iter().find(|g| !granted || !is_support(&g.granted_effect_id)).or(by_name.first()).copied()
    };
    found.map(|g| GemIds {
        name_spec: g.name.clone(),
        skill_id: g.granted_effect_id.clone(),
        gem_id: g.game_id.clone(),
        variant_id: g.variant_id.clone(),
        support: is_support(&g.granted_effect_id),
    })
}

fn number_text(v: &Value) -> Option<String> {
    if let Some(i) = v.as_i64() {
        return Some(i.to_string());
    }
    if let Some(u) = v.as_u64() {
        return Some(u.to_string());
    }
    let f = v.as_f64()?;
    Some(if f.fract() == 0.0 && f.abs() < 9e15 { format!("{}", f as i64) } else { format!("{f}") })
}

/// Escreve a build como XML do PoB 2 e como código de importação. `data` dá os ids de classe e de gem que o PoB
/// usa (o nome sozinho não basta: há nomes repetidos e gems renomeadas).
pub fn export_build(build: &Build, data: &GameData) -> Result<Exported, String> {
    let mut warn: Vec<String> = Vec::new();
    let class = data
        .character
        .classes
        .iter()
        .find(|c| c.name == build.class)
        .ok_or_else(|| format!("classe desconhecida nos dados: {}", build.class))?;
    // `ascendClassId` do PoB: posição da ascendência na classe (base 1; 0 = nenhuma), a ordem de `character.json`.
    let asc_id = match &build.ascendancy {
        None => 0,
        Some(a) => class.ascendancies.iter().position(|x| x == a).map(|i| i + 1).ok_or_else(|| format!("{} não é ascendência de {}", a, build.class))?,
    };

    let mut x = String::with_capacity(64 * 1024);
    x.push_str("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<PathOfBuilding2>\n");

    // --- <Build> ---------------------------------------------------------------------------------------------
    x.push_str("\t<Build");
    attr(&mut x, "ascendClassName", build.ascendancy.as_deref().unwrap_or("None"));
    attr(&mut x, "characterLevelAutoMode", "false");
    attr(&mut x, "className", &build.class);
    attr(&mut x, "level", &build.level.clamp(1, 100).to_string());
    attr(&mut x, "mainSocketGroup", &build.main.group.max(1).to_string());
    attr(&mut x, "targetVersion", "0_1");
    attr(&mut x, "viewMode", "TREE");
    if build.spectres.is_empty() && build.beasts.is_empty() {
        x.push_str("/>\n");
    } else {
        // Biblioteca de espectros e de feras: a lista de escolha das skills "Spectre: {0}" e "Companion: {0}".
        x.push_str(">\n");
        for (elem, list) in [("Spectre", &build.spectres), ("BeastCompanion", &build.beasts)] {
            for id in list {
                let _ = writeln!(x, "\t\t<{elem} id=\"{}\"/>", esc(id, true));
            }
        }
        x.push_str("\t</Build>\n");
    }

    // --- itens: ids ------------------------------------------------------------------------------------------
    // Um grupo concedido por item guarda `Item:<id>:<nome>`; o item daquele slot fica com esse id para o PoB
    // reconhecer o grupo em vez de criar outro.
    let mut item_ids: Vec<u32> = vec![0; build.items.len()];
    let mut used: HashSet<u32> = HashSet::new();
    for group in &build.skills {
        let (Some(source), Some(slot)) = (&group.source, &group.slot) else { continue };
        let Some(id) = source_item_id(source) else { continue };
        if id == 0 || used.contains(&id) {
            continue;
        }
        if let Some(pos) = build.items.iter().position(|i| &i.slot == slot) {
            if item_ids[pos] == 0 {
                item_ids[pos] = id;
                used.insert(id);
            }
        }
    }
    let mut next = 1u32;
    for id in item_ids.iter_mut().filter(|id| **id == 0) {
        while used.contains(&next) {
            next += 1;
        }
        *id = next;
        used.insert(next);
    }

    // --- <Tree> ----------------------------------------------------------------------------------------------
    x.push_str("\t<Tree activeSpec=\"1\">\n\t\t<Spec");
    attr(&mut x, "ascendClassId", &asc_id.to_string());
    attr(&mut x, "classInternalId", &class.id.to_string());
    attr(&mut x, "masteryEffects", "");
    attr(&mut x, "nodes", &join_ids(build.passives.iter().copied()));
    attr(&mut x, "secondaryAscendClassId", "0");
    attr(&mut x, "title", "Default");
    attr(&mut x, "treeVersion", &data.version.replace('.', "_"));
    x.push_str(">\n\t\t\t<Sockets>\n");
    let allocated: HashSet<u32> = build.passives.iter().copied().collect();
    let mut slotted: Vec<(usize, &str)> = Vec::new();
    for (i, item) in build.items.iter().enumerate() {
        match item.slot.strip_prefix("Jewel ").and_then(|n| n.trim().parse::<u32>().ok()) {
            Some(node) => {
                if !allocated.contains(&node) {
                    warn.push(format!("joia no socket {node}, que não está alocado: o PoB não a conta"));
                }
                let _ = writeln!(x, "\t\t\t\t<Socket nodeId=\"{node}\" itemId=\"{}\"/>", item_ids[i]);
            }
            None => slotted.push((i, &item.slot)),
        }
    }
    x.push_str("\t\t\t</Sockets>\n\t\t\t<Overrides>\n");
    let mut by_attr: BTreeMap<&str, Vec<u32>> = BTreeMap::new();
    let mut other_choices: Vec<String> = Vec::new();
    let mut variants: Vec<(u32, u32)> = Vec::new();
    for (node, choice) in &build.attribute_choices {
        match choice.as_str() {
            "Str" | "Dex" | "Int" => by_attr.entry(choice.as_str()).or_default().push(*node),
            other => match other.parse::<u32>() {
                Ok(effect) => variants.push((*node, effect)),
                Err(_) => other_choices.push(format!("{node}: {other}")),
            },
        }
    }
    for list in by_attr.values_mut() {
        list.sort_unstable();
    }
    let ids_of = |k: &str| join_ids(by_attr.get(k).cloned().unwrap_or_default());
    x.push_str("\t\t\t\t<AttributeOverride");
    attr(&mut x, "dexNodes", &ids_of("Dex"));
    attr(&mut x, "intNodes", &ids_of("Int"));
    attr(&mut x, "strNodes", &ids_of("Str"));
    x.push_str("/>\n");
    variants.sort_unstable();
    for (node, effect) in variants {
        x.push_str("\t\t\t\t<VariantOverride");
        attr(&mut x, "effectId", &effect.to_string());
        attr(&mut x, "nodeId", &node.to_string());
        x.push_str("/>\n");
    }
    x.push_str("\t\t\t</Overrides>\n\t\t</Spec>\n\t</Tree>\n");
    if !other_choices.is_empty() {
        other_choices.sort();
        warn.push(format!(
            "escolhas de nó \"+5 to any Attribute\" que não são Str, Dex ou Int não cabem no <AttributeOverride> do PoB: {}",
            other_choices.join(", ")
        ));
    }

    // --- <Items> ---------------------------------------------------------------------------------------------
    // O motor troca de conjunto de armas pela config `useSecondWeaponSet`; no PoB é o `weaponSet` do ItemSet.
    let second_set = build.config.get("useSecondWeaponSet").is_some_and(|v| v.as_bool() == Some(true) || v.as_f64().is_some_and(|n| n != 0.0));
    let weapon_set = if second_set { "2" } else { "1" };
    let _ = writeln!(x, "\t<Items activeItemSet=\"1\" showStatDifferences=\"true\" weaponSet=\"{weapon_set}\">");
    for (i, item) in build.items.iter().enumerate() {
        let mut text = item.text.replace("\r\n", "\n");
        if text.trim().is_empty() {
            if item.base.is_empty() {
                warn.push(format!("slot {}: item sem texto nem base; exportado vazio", item.slot));
            } else {
                warn.push(format!("slot {}: item sem texto; exportado só com a base ({})", item.slot, item.base));
                text = format!("Rarity: {}\n{}", if item.rarity.is_empty() { "NORMAL" } else { item.rarity.as_str() }, item.base);
            }
        }
        if !item.stats.is_empty() {
            warn.push(format!("slot {}: stats postos direto no item (`stats`) não vão para o PoB; vale o texto", item.slot));
        }
        let _ = writeln!(x, "\t\t<Item id=\"{}\">", item_ids[i]);
        for line in text.lines().map(str::trim).filter(|l| !l.is_empty()) {
            x.push_str(&esc(line, false));
            x.push('\n');
        }
        x.push_str("\t\t</Item>\n");
    }
    let _ = writeln!(x, "\t\t<ItemSet id=\"1\" title=\"Default\" weaponSet=\"{weapon_set}\">");
    for (i, slot) in &slotted {
        x.push_str("\t\t\t<Slot");
        // Frasco ou charm ligado: no motor é a config `active<Slot sem espaço>`; no PoB, `active` do slot.
        let key = format!("active{}", slot.replace(' ', ""));
        if (slot.starts_with("Flask ") || slot.starts_with("Charm ")) && build.config.get(&key).and_then(Value::as_bool) == Some(true) {
            attr(&mut x, "active", "true");
        }
        attr(&mut x, "itemId", &item_ids[*i].to_string());
        attr(&mut x, "itemPbURL", "");
        attr(&mut x, "name", slot);
        x.push_str("/>\n");
    }
    x.push_str("\t\t</ItemSet>\n\t</Items>\n");

    // --- <Skills> --------------------------------------------------------------------------------------------
    x.push_str("\t<Skills activeSkillSet=\"1\" defaultGemLevel=\"normalMaximum\" defaultGemQuality=\"0\" showLegacyGems=\"false\" showSupportGemTypes=\"ALL\" sortGemsByDPS=\"true\" sortGemsByDPSField=\"CombinedDPS\">\n\t\t<SkillSet id=\"1\">\n");
    let main_group = build.main.group.max(1) as usize;
    let mut unknown: Vec<String> = Vec::new();
    let mut part_lost = false;
    for (gi, group) in build.skills.iter().enumerate() {
        // A parte medida (`main.part`) é uma skill ativa da primeira gem ativa ligada do grupo e um statSet dela.
        let measured = (gi + 1 == main_group && build.main.part > 1).then(|| {
            let ids = group.gems.iter().filter(|g| g.enabled).find_map(|g| gem_ids(data, g, group.source.is_some()).filter(|i| !i.support).map(|i| (g, i)));
            ids.and_then(|(g, i)| {
                let actives = calc_core::gem_actives(data, &g.name, &i.skill_id);
                let (skill, set, _) = calc_core::resolve_part(&actives, build.main.part)?;
                Some((actives.iter().position(|s| s.id == skill.id)? + 1, skill.id.clone(), set + 1))
            })
        }).flatten();
        x.push_str("\t\t\t<Skill");
        attr(&mut x, "enabled", if group.enabled { "true" } else { "false" });
        attr(&mut x, "label", "");
        let active_index = measured.as_ref().map_or(1, |m| m.0).to_string();
        attr(&mut x, "mainActiveSkill", &active_index);
        attr(&mut x, "mainActiveSkillCalcs", &active_index);
        attr(&mut x, "set1", "true");
        attr(&mut x, "set2", "true");
        attr(&mut x, "set3", "true");
        if let Some(slot) = &group.slot {
            attr(&mut x, "slot", slot);
        }
        if let Some(source) = &group.source {
            attr(&mut x, "source", source);
        }
        x.push_str(">\n");
        // A parte medida (`main.part`) vai na primeira gem ativa ligada do grupo principal, como o PoB a guarda.
        let mut part_pending = gi + 1 == main_group && build.main.part > 1;
        for (gem_index, gem) in group.gems.iter().enumerate() {
            let ids = gem_ids(data, gem, group.source.is_some());
            // Escolhas da gem de minion (`Build::minions`): monstro, skill do minion e contagem.
            let choice = build.minion_choice(gi as u32 + 1, gem_index as u32 + 1);
            x.push_str("\t\t\t\t<Gem");
            attr(&mut x, "count", &choice.and_then(|c| c.count).unwrap_or(1).max(1).to_string());
            attr(&mut x, "enableGlobal1", "true");
            attr(&mut x, "enableGlobal2", "true");
            attr(&mut x, "enabled", if gem.enabled { "true" } else { "false" });
            if let Some(ids) = ids.as_ref().filter(|i| !i.gem_id.is_empty()) {
                attr(&mut x, "gemId", &ids.gem_id);
            }
            attr(&mut x, "level", &gem.level.max(1).to_string());
            attr(&mut x, "nameSpec", ids.as_ref().map_or(gem.name.as_str(), |i| i.name_spec.as_str()));
            attr(&mut x, "quality", &gem.quality.to_string());
            if let Some(ids) = &ids {
                attr(&mut x, "skillId", &ids.skill_id);
                if !ids.variant_id.is_empty() {
                    attr(&mut x, "variantId", &ids.variant_id);
                }
            } else {
                unknown.push(gem.name.clone());
            }
            if let Some(choice) = choice {
                if let Some(minion) = &choice.minion {
                    attr(&mut x, "skillMinion", minion);
                }
                if let Some(skill) = choice.skill {
                    attr(&mut x, "skillMinionSkill", &skill.to_string());
                }
            }
            let takes_part = part_pending && gem.enabled && ids.as_ref().is_some_and(|i| !i.support);
            if takes_part {
                part_pending = false;
                let (effect, set) = measured.as_ref().map_or((String::new(), 1), |(_, id, set)| (id.clone(), *set));
                if set > 1 {
                    let _ = write!(x, ">\n\t\t\t\t\t<StatSetIndex grantedEffect=\"{}\" index=\"{set}\"/>\n\t\t\t\t</Gem>\n", esc(&effect, true));
                } else {
                    x.push_str("/>\n");
                }
            } else {
                x.push_str("/>\n");
            }
        }
        part_lost |= part_pending;
        x.push_str("\t\t\t</Skill>\n");
    }
    x.push_str("\t\t</SkillSet>\n\t</Skills>\n");
    if !unknown.is_empty() {
        unknown.sort();
        unknown.dedup();
        warn.push(format!("gems que os dados do motor não conhecem, exportadas só pelo nome (o PoB pode não achá-las): {}", unknown.join(", ")));
    }
    if part_lost {
        warn.push(format!("a parte medida ({}) não foi gravada: o grupo principal não tem gem ativa conhecida", build.main.part));
    }
    if !build.skills.is_empty() && main_group > build.skills.len() {
        warn.push(format!("main.group = {main_group}, mas a build tem {} grupos", build.skills.len()));
    }

    // --- <Config> --------------------------------------------------------------------------------------------
    x.push_str("\t<Config activeConfigSet=\"1\">\n\t\t<ConfigSet id=\"1\" title=\"Default\">\n");
    let sorted: BTreeMap<&String, &Value> = build.config.iter().collect();
    let mut odd: Vec<String> = Vec::new();
    let mut not_pob: Vec<&str> = Vec::new();
    for (name, value) in &sorted {
        if name.as_str() == "customMods" && value.is_string() {
            continue;
        }
        if name.as_str() == "useSecondWeaponSet" {
            continue; // virou o weaponSet do ItemSet
        }
        if name.starts_with("squire") {
            not_pob.push(name.as_str());
        }
        x.push_str("\t\t\t<Input");
        match value {
            Value::Bool(b) => attr(&mut x, "boolean", if *b { "true" } else { "false" }),
            Value::Number(_) => attr(&mut x, "number", &number_text(value).unwrap_or_default()),
            Value::String(s) => attr(&mut x, "string", s),
            _ => {
                x.truncate(x.len() - "\t\t\t<Input".len());
                odd.push((*name).clone());
                continue;
            }
        }
        attr(&mut x, "name", name);
        x.push_str("/>\n");
    }
    if let Some(mods) = build.config.get("customMods").and_then(Value::as_str) {
        x.push_str("\t\t\t<CustomModifierBlock enabled=\"true\" title=\"Default\">\n");
        for line in mods.lines().map(str::trim).filter(|l| !l.is_empty()) {
            x.push_str(&esc(line, false));
            x.push('\n');
        }
        x.push_str("\t\t\t</CustomModifierBlock>\n");
    }
    x.push_str("\t\t</ConfigSet>\n\t</Config>\n</PathOfBuilding2>\n");
    if !odd.is_empty() {
        warn.push(format!("chaves de config que não são número, texto nem verdadeiro/falso não foram exportadas: {}", odd.join(", ")));
    }
    if second_set {
        warn.push("config useSecondWeaponSet: exportada como conjunto de armas 2 ativo no PoB (weaponSet=\"2\")".to_string());
    }
    if !not_pob.is_empty() {
        warn.push(format!("chaves de config só do motor (o PoB as guarda e ignora): {}", not_pob.join(", ")));
    }

    // --- o que o PoB não representa ---------------------------------------------------------------------------
    if !build.companions.is_empty() {
        let names: Vec<&str> = build.companions.iter().map(|c| c.skill.as_str()).collect();
        warn.push(format!(
            "companions com equipamento e skills próprios ({}) não existem no PoB: não exportados",
            names.join(", ")
        ));
    }
    if !build.mods.is_empty() {
        warn.push(format!("{} modificadores diretos (build.mods) são do motor e não vão para o PoB; use Custom Modifiers lá", build.mods.len()));
    }
    let mut seen: HashMap<&str, usize> = HashMap::new();
    for item in &build.items {
        *seen.entry(item.slot.as_str()).or_default() += 1;
    }
    let mut twice: Vec<&str> = seen.into_iter().filter(|(_, n)| *n > 1).map(|(s, _)| s).collect();
    if !twice.is_empty() {
        twice.sort_unstable();
        warn.push(format!("mais de um item no mesmo slot ({}): o PoB fica com o último", twice.join(", ")));
    }

    let code = code_from_xml(&x);
    Ok(Exported { xml: x, code, warnings: warn })
}
