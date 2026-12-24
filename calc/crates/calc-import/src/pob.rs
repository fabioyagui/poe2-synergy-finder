//! XML de build do Path of Building 2 -> `Build` do motor. Segue o que o PoB 0.27.0 lê ao abrir o arquivo
//! (`Modules/Build.lua`, `Classes/PassiveSpec.lua`, `ItemsTab.lua`, `SkillsTab.lua`, `ConfigTab.lua`).
use crate::xml::Node;
use crate::{GemRef, Imported};
use calc_core::{Build, Gem, Item, MainSkill, SkillGroup};
use serde_json::Value;
use std::collections::{HashMap, HashSet};

fn ids(text: Option<&str>) -> Vec<u32> {
    let mut out = Vec::new();
    let mut cur = String::new();
    for c in text.unwrap_or("").chars().chain(std::iter::once(',')) {
        if c.is_ascii_digit() {
            cur.push(c);
        } else if !cur.is_empty() {
            if let Ok(n) = cur.parse() {
                out.push(n);
            }
            cur.clear();
        }
    }
    out
}

fn num(node: &Node, attr: &str) -> Option<f64> {
    node.attr(attr).and_then(|v| v.trim().parse::<f64>().ok())
}

fn is_true(node: &Node, attr: &str) -> bool {
    node.attr(attr) == Some("true")
}

/// O conjunto ativo entre os filhos `elem`: o de `id` igual a `active`; sem `id` nos filhos, o de posição `active`.
fn active_set<'a>(parent: &'a Node, elem: &str, active: Option<&str>) -> (Option<&'a Node>, usize) {
    let sets: Vec<&Node> = parent.children.iter().filter(|c| c.name == elem).collect();
    let wanted = active.unwrap_or("1");
    let chosen = sets
        .iter()
        .find(|s| s.attr("id") == Some(wanted))
        .or_else(|| wanted.parse::<usize>().ok().and_then(|i| sets.get(i.wrapping_sub(1))))
        .or(sets.first())
        .copied();
    (chosen, sets.len())
}

fn title(node: &Node) -> String {
    node.attr("title").filter(|t| !t.is_empty()).unwrap_or("sem título").to_string()
}

/// `set1`/`set2`/`set3` de um `<Skill>` como `SkillsTab:LoadSkill` os lê: `Some(false)` só quando o grupo está
/// desligado para o conjunto. Sem `set3` no XML, o PoB o desliga se `set1` ou `set2` estiver desligado.
fn group_sets(group: &Node) -> [Option<bool>; 3] {
    let flag = |name: &str| group.attr(name).map(|v| v == "true");
    let (one, two) = (flag("set1"), flag("set2"));
    let three = match flag("set3") {
        Some(v) => Some(v),
        None if one == Some(false) || two == Some(false) => Some(false),
        None => None,
    };
    [one, two, three]
}

/// `SkillsTab:GetSocketGroupWeaponSet` para o grupo principal: o conjunto ativo se o grupo pode ser usado nele,
/// senão o primeiro conjunto em que pode.
fn main_group_weapon_set(root: &Node, b: &Node, active: u32) -> u32 {
    let Some(skills) = root.child("Skills") else { return active };
    let (set, _) = active_set(skills, "SkillSet", skills.attr("activeSkillSet"));
    let groups: Vec<&Node> = set.unwrap_or(skills).all("Skill").filter(|g| !is_true(g, "removed")).collect();
    let main = num(b, "mainSocketGroup").map(|n| n as usize).unwrap_or(1).clamp(1, groups.len().max(1));
    let Some(group) = groups.get(main - 1) else { return active };
    let sets = group_sets(group);
    if sets[active as usize - 1] != Some(false) {
        return active;
    }
    (1..=3u32).find(|s| sets[*s as usize - 1] != Some(false)).unwrap_or(active)
}

/// Texto do `<Item>` como o PoB o lê: sem a indentação do XML, uma linha por linha do item.
fn item_text(node: &Node) -> String {
    node.text.lines().map(str::trim).filter(|l| !l.is_empty()).collect::<Vec<_>>().join("\n")
}

/// `sanitiseText` do PoB para o nome da gem: só tira espaços das pontas (as entidades o leitor de XML já desfez).
fn sanitise(text: &str) -> String {
    text.trim().to_string()
}

fn rarity_of(text: &str) -> String {
    text.lines().find_map(|l| l.strip_prefix("Rarity:")).map(|r| r.trim().to_string()).unwrap_or_default()
}

fn is_support(gem: &Node) -> bool {
    gem.attr("skillId").is_some_and(|s| s.starts_with("Support"))
        || gem.attr("gemId").is_some_and(|g| g.contains("/SupportGem"))
}

/// Elementos que são cache de resultado ou estado da interface do PoB: não entram na build e não geram aviso.
const IGNORED: &[&str] = &["Calcs", "TreeView", "Import", "TradeSearchWeights"];

pub fn import(root: &Node) -> Result<Imported, String> {
    if !root.name.starts_with("PathOfBuilding") {
        return Err(format!("não é uma build do Path of Building (raiz `<{}>`)", root.name));
    }
    if root.name == "PathOfBuilding" {
        return Err("build do Path of Building do PoE 1 (`<PathOfBuilding>`); o motor é do PoE 2".to_string());
    }
    let mut warn: Vec<String> = Vec::new();
    let mut build = Build::default();

    // --- <Build> ---------------------------------------------------------------------------------------------
    let b = root.child("Build").ok_or("build sem o elemento <Build>")?;
    build.class = b.attr("className").filter(|c| !c.is_empty()).ok_or("<Build> sem className")?.to_string();
    build.ascendancy = b.attr("ascendClassName").filter(|a| !a.is_empty() && *a != "None").map(str::to_string);
    build.level = num(b, "level").map(|l| l.clamp(1.0, 100.0) as u32).unwrap_or(1);
    if is_true(b, "characterLevelAutoMode") {
        warn.push(format!(
            "nível automático ligado (characterLevelAutoMode): o PoB recalcula o nível pelos pontos gastos; importado o nível gravado ({})",
            build.level
        ));
    }
    for child in &b.children {
        match child.name.as_str() {
            // Cache do último cálculo do PoB e estado de busca de joia Timeless.
            "PlayerStat" | "MinionStat" | "FullDPSSkill" | "Buffs" | "TimelessData" => {}
            // Acréscimo da parte Minions 2: a biblioteca de espectros e de feras é a lista de escolha das skills
            // "Spectre: {0}" e "Companion: {0}" (Modules/Build.lua, `spectreList` e `beastList`).
            "Spectre" => build.spectres.extend(child.attr("id").filter(|i| !i.is_empty()).map(str::to_string)),
            "BeastCompanion" => build.beasts.extend(child.attr("id").filter(|i| !i.is_empty()).map(str::to_string)),
            other => warn.push(format!("<Build>: elemento <{other}> não importado")),
        }
    }

    // --- <Tree>: o Spec ativo --------------------------------------------------------------------------------
    let mut tree_version = None;
    let mut jewel_sockets: Vec<(u32, u32)> = Vec::new();
    let mut allocated: HashSet<u32> = HashSet::new();
    let mut weapon_set_nodes: HashMap<u32, u32> = HashMap::new();
    match root.child("Tree") {
        None => warn.push("build sem <Tree>: nenhuma passiva importada".to_string()),
        Some(tree) => {
            let (spec, count) = active_set(tree, "Spec", tree.attr("activeSpec"));
            if let Some(spec) = spec {
                if count > 1 {
                    let others: Vec<String> = tree.all("Spec").filter(|s| !std::ptr::eq(*s, spec)).map(title).collect();
                    warn.push(format!("{} árvores (Spec) além da ativa \"{}\" não importadas: {}", count - 1, title(spec), others.join(", ")));
                }
                tree_version = spec.attr("treeVersion").map(str::to_string);
                build.passives = ids(spec.attr("nodes"));
                if spec.attr("masteryEffects").is_some_and(|m| !m.trim().is_empty()) {
                    warn.push("masteryEffects do Spec não importado".to_string());
                }
                if num(spec, "secondaryAscendClassId").is_some_and(|n| n != 0.0) {
                    warn.push("ascendência secundária (secondaryAscendClassId) não importada".to_string());
                }
                for child in &spec.children {
                    match child.name.as_str() {
                        "URL" => {}
                        "Sockets" => {
                            for s in child.all("Socket") {
                                if let (Some(n), Some(i)) = (num(s, "nodeId"), num(s, "itemId")) {
                                    if i != 0.0 {
                                        jewel_sockets.push((n as u32, i as u32));
                                    }
                                }
                            }
                        }
                        "Overrides" => {
                            for o in &child.children {
                                if o.name == "AttributeOverride" {
                                    for (attr, key) in [("strNodes", "Str"), ("dexNodes", "Dex"), ("intNodes", "Int")] {
                                        for id in ids(o.attr(attr)) {
                                            build.attribute_choices.insert(id, key.to_string());
                                        }
                                    }
                                } else if let ("VariantOverride", Some(node), Some(effect)) =
                                    (o.name.as_str(), num(o, "nodeId"), num(o, "effectId"))
                                {
                                    // Variante de nó (Bannerlord, Tattoos...): `PassiveNode::options` tem o `effectId` como chave.
                                    build.attribute_choices.insert(node as u32, (effect as u32).to_string());
                                } else {
                                    warn.push(format!(
                                        "<Overrides>: <{}> não importado (nó {})",
                                        o.name,
                                        o.attr("nodeId").unwrap_or("?")
                                    ));
                                }
                            }
                        }
                        name if name.starts_with("WeaponSet") => {
                            let set = name["WeaponSet".len()..].parse::<u32>().unwrap_or(0);
                            for id in ids(child.attr("nodes")) {
                                weapon_set_nodes.insert(id, set);
                            }
                        }
                        "Notes" => {
                            if !child.children.is_empty() {
                                warn.push(format!("{} notas de nó da árvore não importadas", child.children.len()));
                            }
                        }
                        other => warn.push(format!("<Spec>: elemento <{other}> não importado")),
                    }
                }
            } else {
                warn.push("<Tree> sem <Spec>: nenhuma passiva importada".to_string());
            }
        }
    }

    // --- <Items>: o ItemSet ativo ----------------------------------------------------------------------------
    let mut weapon_set = 1u32;
    if let Some(items) = root.child("Items") {
        let texts: HashMap<u32, &Node> =
            items.all("Item").filter_map(|i| num(i, "id").map(|id| (id as u32, i))).collect();
        let (set, count) = active_set(items, "ItemSet", items.attr("activeItemSet"));
        let mut used: HashSet<u32> = HashSet::new();
        let make = |slot: String, id: u32, warn: &mut Vec<String>, used: &mut HashSet<u32>| -> Option<Item> {
            let Some(node) = texts.get(&id) else {
                warn.push(format!("slot {slot}: item {id} não existe no XML"));
                return None;
            };
            used.insert(id);
            let text = item_text(node);
            if node.attr("variant").is_some() && !text.contains("Selected Variant:") {
                warn.push(format!(
                    "slot {slot}: variante {} escolhida no atributo do <Item> e ausente do texto",
                    node.attr("variant").unwrap_or("?")
                ));
            }
            Some(Item { slot, rarity: rarity_of(&text), text, saved: true, ..Item::default() })
        };
        match set {
            None => {
                if !texts.is_empty() {
                    warn.push("<Items> sem <ItemSet>: nenhum item equipado".to_string());
                }
            }
            Some(set) => {
                if count > 1 {
                    let others: Vec<String> = items.all("ItemSet").filter(|s| !std::ptr::eq(*s, set)).map(title).collect();
                    warn.push(format!("{} conjuntos de itens (ItemSet) além do ativo \"{}\" não importados: {}", count - 1, title(set), others.join(", ")));
                }
                // 0.27: weaponSet="1|2|3"; antes: useSecondWeaponSet="true".
                weapon_set = num(set, "weaponSet")
                    .or_else(|| num(items, "weaponSet"))
                    .map(|n| n as u32)
                    .unwrap_or(if is_true(set, "useSecondWeaponSet") { 2 } else { 1 })
                    .clamp(1, 3);
                // CalcSetup.lua (`env.weaponSet = ... GetSocketGroupWeaponSet(mainSocketGroup)`): quando o grupo
                // principal está desligado para o conjunto ativo, o PoB calcula a build inteira (armas, nós de
                // conjunto de armas) no primeiro conjunto em que o grupo está ligado.
                let wielded = main_group_weapon_set(root, b, weapon_set);
                if wielded != weapon_set {
                    warn.push(format!(
                        "conjunto de armas {weapon_set} ativo no ItemSet, mas o grupo principal está desligado para ele: como o PoB, a build usa o conjunto {wielded}"
                    ));
                    weapon_set = wielded;
                }
                let suffix = |n: u32| match n {
                    2 => " Swap",
                    3 => " Set 3",
                    _ => "",
                };
                let mut active_flasks = Vec::new();
                for slot in set.all("Slot") {
                    let (Some(name), Some(id)) = (slot.attr("name"), num(slot, "itemId")) else { continue };
                    if id == 0.0 {
                        continue;
                    }
                    // A build não tem "conjunto de armas ativo": as armas do conjunto ativo entram como
                    // Weapon 1 / Weapon 2 e as do conjunto 1 tomam o nome das que saíram.
                    let mut slot_name = name.to_string();
                    if weapon_set > 1 {
                        for hand in ["Weapon 1", "Weapon 2"] {
                            if name == format!("{hand}{}", suffix(weapon_set)) {
                                slot_name = hand.to_string();
                            } else if name == hand {
                                slot_name = format!("{hand}{}", suffix(weapon_set));
                            }
                        }
                    }
                    if is_true(slot, "active") {
                        active_flasks.push(name.to_string());
                    }
                    if let Some(item) = make(slot_name, id as u32, &mut warn, &mut used) {
                        build.items.push(item);
                    }
                }
                if weapon_set > 1 {
                    warn.push(format!(
                        "conjunto de armas {weapon_set} ativo: as armas dele foram importadas como Weapon 1 / Weapon 2 e as do conjunto 1 como Weapon N{}",
                        suffix(weapon_set)
                    ));
                }
                // Frasco ou charm ligado no PoB (`active` do slot): no motor é a config `active<Slot sem espaço>`
                // (`activeFlask1`, `activeCharm2`), que a parte Itens lê.
                for name in &active_flasks {
                    build.config.insert(format!("active{}", name.replace(' ', "")), Value::from(true));
                }
                for child in &set.children {
                    if !matches!(child.name.as_str(), "Slot" | "SocketIdURL" | "RuneSlot") {
                        warn.push(format!("<ItemSet>: elemento <{}> não importado", child.name));
                    }
                }
            }
        }
        // Joias: ficam no Spec (<Sockets>), no slot que o PoB chama de "Jewel <id do nó>".
        allocated = build.passives.iter().copied().collect();
        for (node_id, item_id) in &jewel_sockets {
            if !allocated.contains(node_id) {
                used.insert(*item_id);
                warn.push(format!("joia (item {item_id}) num socket não alocado ({node_id}): não importada, o PoB também não a conta"));
                continue;
            }
            if let Some(item) = make(format!("Jewel {node_id}"), *item_id, &mut warn, &mut used) {
                build.items.push(item);
            }
        }
        let loose = texts.keys().filter(|id| !used.contains(id)).count();
        if loose > 0 {
            warn.push(format!("{loose} itens do XML fora do conjunto ativo (não equipados) não importados"));
        }
    } else if !jewel_sockets.is_empty() {
        warn.push("joias em sockets sem <Items>: não importadas".to_string());
    }

    // Nós de conjunto de armas: valem só com aquele conjunto na mão (condição `WeaponSet<n>` no CalcSetup do PoB).
    let mut inactive_nodes: Vec<u32> = Vec::new();
    if !weapon_set_nodes.is_empty() {
        let before = build.passives.len();
        inactive_nodes = build.passives.iter().copied().filter(|id| weapon_set_nodes.get(id).is_some_and(|set| *set != weapon_set)).collect();
        build.passives.retain(|id| weapon_set_nodes.get(id).map_or(true, |set| *set == weapon_set));
        let kept = weapon_set_nodes.values().filter(|s| **s == weapon_set).count();
        warn.push(format!(
            "{} nós ligados a um conjunto de armas: mantidos os {kept} do conjunto ativo ({weapon_set}), retirados {}",
            weapon_set_nodes.len(),
            before - build.passives.len()
        ));
        allocated = build.passives.iter().copied().collect();
    }
    if allocated.is_empty() {
        allocated = build.passives.iter().copied().collect();
    }
    build.attribute_choices.retain(|id, _| allocated.contains(id));

    // --- <Skills>: o SkillSet ativo --------------------------------------------------------------------------
    let main_group = num(b, "mainSocketGroup").map(|n| n as u32).unwrap_or(1).max(1);
    let mut gem_refs: Vec<Vec<GemRef>> = Vec::new();
    let mut pending_main: Option<crate::PendingMain> = None;
    let mut granted: Vec<usize> = Vec::new();
    let mut main_part = 1u32;
    if let Some(skills) = root.child("Skills") {
        let (set, count) = active_set(skills, "SkillSet", skills.attr("activeSkillSet"));
        if count > 1 {
            if let Some(set) = set {
                let others: Vec<String> = skills.all("SkillSet").filter(|s| !std::ptr::eq(*s, set)).map(title).collect();
                warn.push(format!("{} conjuntos de skills (SkillSet) além do ativo \"{}\" não importados: {}", count - 1, title(set), others.join(", ")));
            }
        }
        // Formato antigo: <Skill> direto em <Skills>.
        let holder = set.unwrap_or(skills);
        let mut full_dps = 0;
        let mut removed = 0;
        let mut other_set_groups: Vec<u32> = Vec::new();
        for group in holder.all("Skill") {
            if is_true(group, "removed") {
                removed += 1;
                continue;
            }
            let index = build.skills.len() as u32 + 1;
            let is_main = index == main_group;
            if is_true(group, "includeInFullDPS") {
                full_dps += 1;
                // Acréscimo da parte Ataque 3: o grupo entra no Full DPS com a contagem do grupo (`groupCount`).
                let count = num(group, "groupCount").filter(|c| *c >= 1.0).map(|c| c as u32).unwrap_or(1);
                build.full_dps.push(calc_core::FullDpsGroup { group: index, count, part: None });
            }
            let mut gem_nodes: Vec<&Node> = group.all("Gem").collect();
            let xml_order = gem_nodes.clone();
            let warned = warn.len();
            let mut pending = crate::PendingMain::default();
            // mainActiveSkill: qual das skills ativas do grupo é a medida. Na build a ativa é a primeira gem.
            let main_active = num(group, "mainActiveSkill").map(|n| n as usize).unwrap_or(1).max(1);
            if is_main && main_active > 1 {
                let actives: Vec<usize> = gem_nodes
                    .iter()
                    .enumerate()
                    .filter(|(_, g)| !is_support(g) && g.attr("enabled") != Some("false"))
                    .map(|(i, _)| i)
                    .collect();
                match actives.get(main_active - 1) {
                    Some(&pos) => {
                        let chosen = gem_nodes.remove(pos);
                        gem_nodes.insert(0, chosen);
                        warn.push(format!(
                            "grupo principal ({index}): mainActiveSkill = {main_active}; a gem \"{}\" foi posta em primeiro para ser a medida",
                            chosen.attr("nameSpec").unwrap_or("?")
                        ));
                    }
                    None => warn.push(format!(
                        "grupo principal ({index}): mainActiveSkill = {main_active}, mas o grupo tem {} gems ativas (skill concedida por support ou por outra gem?); medida a primeira",
                        actives.len()
                    )),
                }
            }
            pending.warnings.extend(warn[warned..].iter().cloned());
            let mut out = SkillGroup {
                gems: Vec::new(),
                enabled: is_true(group, "enabled") || is_true(group, "active"),
                slot: group.attr("slot").filter(|s| !s.is_empty()).map(str::to_string),
                source: group.attr("source").filter(|s| !s.is_empty()).map(str::to_string),
            };
            let mut group_ids = Vec::new();
            // Grupo concedido (item, nó, ataque básico): o PoB o recria da fonte a cada cálculo (CalcSetup) e ali
            // limita o nível pelo nível do personagem. Aqui entra o que o XML guardou.
            let source = group.attr("source").filter(|s| !s.is_empty());
            if source.is_some() {
                granted.push(build.skills.len());
            }
            for gem in &gem_nodes {
                let skill_id = gem.attr("skillId").unwrap_or("").to_string();
                let name = sanitise(gem.attr("nameSpec").filter(|n| !n.is_empty()).unwrap_or(&skill_id));
                if name.is_empty() {
                    warn.push(format!("grupo {index}: gem sem nameSpec nem skillId não importada"));
                    continue;
                }
                // Acréscimo da parte Minions 2: a escolha de minion, a skill do minion e a contagem da gem cabem em
                // `Build::minions` (antes só viravam aviso).
                {
                    let minion = gem.attr("skillMinion").filter(|m| !m.is_empty()).map(str::to_string);
                    let skill = num(gem, "skillMinionSkill").map(|n| n.max(1.0) as u32);
                    let count = num(gem, "count").filter(|c| *c > 1.0).map(|c| c as u32);
                    if minion.is_some() || count.is_some() || skill.is_some_and(|s| s > 1) {
                        build.minions.push(calc_core::MinionChoice { group: index, gem: out.gems.len() as u32 + 1, minion, skill, count });
                    }
                }
                let level = num(gem, "level").map(|l| l.max(1.0) as u32).unwrap_or(1);
                let gem_ref = GemRef {
                    gem_id: gem.attr("gemId").unwrap_or("").to_string(),
                    variant_id: gem.attr("variantId").unwrap_or("").to_string(),
                    skill_id,
                    granted: source.is_some(),
                };
                out.gems.push(Gem {
                    name,
                    level,
                    quality: num(gem, "quality").map(|q| q.max(0.0) as u32).unwrap_or(0),
                    enabled: gem.attr("enabled") != Some("false"),
                });
                group_ids.push(gem_ref);
                if is_main {
                    let at = xml_order.iter().position(|n| std::ptr::eq(*n, *gem)).unwrap_or(0);
                    let sets = gem.all("StatSetIndex").filter_map(|i| Some((i.attr("grantedEffect")?.to_string(), num(i, "index")? as u32)));
                    pending.gems.push((at, sets.collect()));
                }
            }
            if is_main {
                pending.active = main_active;
                // Parte (statSet): só <StatSetIndex grantedEffect index> vale; o atributo statSetIndex da gem é
                // descartado pelo PoB 0.27 ao abrir (SkillsTab:LoadSkill).
                if let Some(first) = gem_nodes.iter().find(|g| !is_support(g) && g.attr("enabled") != Some("false")) {
                    let own = first.attr("skillId").unwrap_or("");
                    let indexes: Vec<&Node> = first.all("StatSetIndex").collect();
                    if let Some(i) = indexes.iter().find(|i| i.attr("grantedEffect") == Some(own)).and_then(|i| num(i, "index")) {
                        main_part = (i as u32).max(1);
                    }
                    let foreign = indexes.iter().filter(|i| i.attr("grantedEffect") != Some(own)).count();
                    if foreign > 0 {
                        warn.push(format!("grupo principal: {foreign} escolhas de parte (StatSetIndex) de efeitos adicionais da gem não importadas"));
                        pending.warnings.extend(warn.last().cloned());
                    }
                    if main_part == 1 && num(first, "statSetIndex").is_some_and(|n| n > 1.0) {
                        warn.push(format!(
                            "grupo principal: atributo statSetIndex=\"{}\" da gem é de formato antigo; o PoB 0.27 o ignora e mede a parte 1, e a importação faz o mesmo",
                            first.attr("statSetIndex").unwrap_or("?")
                        ));
                    }
                }
                if group_sets(group)[weapon_set as usize - 1] == Some(false) {
                    warn.push(format!("grupo principal ({index}) está desligado para o conjunto de armas ativo ({weapon_set})"));
                }
            } else if out.enabled && group_sets(group)[weapon_set as usize - 1] == Some(false) {
                // SkillsTab:GetSocketGroupWeaponSet: o grupo usa o primeiro conjunto em que está ligado, e o PoB
                // calcula as skills dele com as armas desse conjunto. A `Build` não guarda a que conjunto um grupo
                // pertence: fica o aviso com os grupos.
                other_set_groups.push(index);
            }
            if is_main {
                pending_main = Some(pending);
            }
            build.skills.push(out);
            gem_refs.push(group_ids);
        }
        if !other_set_groups.is_empty() {
            let list: Vec<String> = other_set_groups.iter().map(u32::to_string).collect();
            warn.push(format!(
                "{} grupos de skill ligados só a outro conjunto de armas que não o ativo ({weapon_set}): {} (o PoB os calcula com as armas do conjunto deles; importados como grupos comuns)",
                other_set_groups.len(),
                list.join(", ")
            ));
        }
        if removed > 0 {
            warn.push(format!("{removed} grupos de skill marcados como removidos (skills de item apagadas pelo autor) não importados"));
        }
        if full_dps > 0 {
            warn.push(format!("{full_dps} grupos marcados para o Full DPS: contagem pelo groupCount do grupo (o count e o skillPart de cada gem não são lidos)"));
        }
    } else {
        warn.push("build sem <Skills>".to_string());
    }
    if !granted.is_empty() {
        warn.push(format!(
            "{} grupos de skill concedidos (item, nó ou ataque básico) importados como o XML os guarda; o PoB os recria da fonte ao calcular (nível limitado pelo nível do personagem) e, num XML salvo por versão antiga, cria os que faltam",
            granted.len()
        ));
    }
    if build.skills.is_empty() {
        build.main = MainSkill::default();
    } else {
        if main_group as usize > build.skills.len() {
            warn.push(format!("mainSocketGroup = {main_group}, mas há {} grupos; usado o último", build.skills.len()));
        }
        build.main = MainSkill { group: main_group.min(build.skills.len() as u32), part: main_part };
    }

    // --- <Config>: o ConfigSet ativo -------------------------------------------------------------------------
    if let Some(config) = root.child("Config") {
        let (set, count) = active_set(config, "ConfigSet", config.attr("activeConfigSet"));
        if count > 1 {
            if let Some(set) = set {
                let others: Vec<String> = config.all("ConfigSet").filter(|s| !std::ptr::eq(*s, set)).map(title).collect();
                warn.push(format!("{} configurações (ConfigSet) além da ativa \"{}\" não importadas: {}", count - 1, title(set), others.join(", ")));
            }
        }
        // Formato antigo: <Input> direto em <Config>.
        let holder = set.unwrap_or(config);
        let mut custom: Vec<String> = Vec::new();
        for child in &holder.children {
            match child.name.as_str() {
                "Input" => {
                    let Some(name) = child.attr("name") else { continue };
                    let value = if let Some(n) = num(child, "number") {
                        if n.fract() == 0.0 && n.abs() < 9e15 { Value::from(n as i64) } else { Value::from(n) }
                    } else if let Some(s) = child.attr("string") {
                        Value::from(s)
                    } else if let Some(v) = child.attr("boolean") {
                        Value::from(v == "true")
                    } else {
                        continue;
                    };
                    build.config.insert(name.to_string(), value);
                }
                // Valores de exibição que o PoB recalcula ao abrir (nível e defesas do inimigo...).
                "Placeholder" => {}
                // 0.27: blocos de mods personalizados no lugar do Input "customMods".
                "CustomModifierBlock" => {
                    let text: Vec<&str> = child.text.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
                    if text.is_empty() {
                        continue;
                    }
                    if child.attr("enabled") == Some("false") {
                        warn.push(format!("bloco de mods personalizados \"{}\" desligado: não importado", title(child)));
                    } else {
                        custom.extend(text.iter().map(|l| l.to_string()));
                    }
                }
                other => warn.push(format!("<ConfigSet>: elemento <{other}> não importado")),
            }
        }
        if !custom.is_empty() {
            let mut all = build.config.get("customMods").and_then(|v| v.as_str()).map(str::to_string).unwrap_or_default();
            for line in custom {
                if !all.is_empty() {
                    all.push('\n');
                }
                all.push_str(&line);
            }
            build.config.insert("customMods".to_string(), Value::from(all));
        }
        if let Some(mods) = build.config.get("customMods").and_then(|v| v.as_str()).filter(|m| !m.trim().is_empty()) {
            warn.push(format!(
                "mods personalizados (config.customMods, {} linhas) importados como texto: o motor só os aplica se um módulo ler essa chave",
                mods.lines().filter(|l| !l.trim().is_empty()).count()
            ));
        }
    }

    // --- o resto do arquivo ----------------------------------------------------------------------------------
    for child in &root.children {
        match child.name.as_str() {
            "Build" | "Tree" | "Items" | "Skills" | "Config" => {}
            "Notes" => {
                let n = child.text.trim().chars().count();
                if n > 0 {
                    warn.push(format!("notas da build ({n} caracteres) não importadas"));
                }
            }
            "Party" => {
                if !child.text.trim().is_empty() || !child.children.is_empty() {
                    warn.push("dados de grupo (<Party>: buffs de aliados) não importados".to_string());
                }
            }
            name if IGNORED.contains(&name) => {}
            other => warn.push(format!("elemento <{other}> não importado")),
        }
    }

    Ok(Imported { build, warnings: warn, tree_version, weapon_set, gem_refs, granted_groups: granted, inactive_weapon_set_nodes: inactive_nodes, pending_main })
}
