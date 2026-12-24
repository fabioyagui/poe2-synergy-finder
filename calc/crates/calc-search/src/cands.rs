//! Candidatos (o que se pode acrescentar à build) e como cada um entra nela.
use calc_engine::calc_core::{gem_actives, Build, GameData, Gem, Item, Skill, SkillGroup};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet, VecDeque};

pub const SOCKETS: usize = 5;

#[derive(Clone, Debug)]
pub enum Act {
    Support(Gem),
    /// Gem ativa em grupo próprio.
    Group(Gem),
    Unique { slots: Vec<String>, text: String, item_type: String },
    Node { id: u32, choice: Option<String> },
}

#[derive(Clone, Debug)]
pub struct Cand {
    /// Posição na lista de `build_list` (a que os processos de busca usam).
    pub idx: usize,
    pub kind: &'static str,
    pub name: String,
    pub act: Act,
    /// Supports: famílias e tier; duas peças da mesma família não entram juntas.
    pub family: Vec<String>,
    pub tier: f64,
    pub lineage: bool,
    /// Support que a skill recusa sozinha (tipo): só entra em par com quem acrescenta o tipo que falta.
    pub rejected: bool,
    pub adds_types: bool,
    /// Onde a peça aparece em `unmodelled` (`Skill:<id>`, `Tree:<id>`, `Item:<slot>`).
    pub sources: Vec<String>,
    pub info: Value,
}

/// O contexto lido uma vez: a skill medida, os supports dela e o que está vestido.
pub struct Context {
    pub group: usize,
    pub types: Vec<calc_engine::calc_core::fast::FastSet<String>>,
    pub weapons: Vec<String>,
    /// Posição (no grupo) dos supports ligados, na ordem em que saem: primeiro o que menos faz falta.
    pub removal: Vec<usize>,
    /// Slots de anel na ordem de uso: vazio primeiro, depois o anel que menos faz falta.
    pub rings: Vec<String>,
    /// Gems que saíram do jogo e continuam nos dados (`--exclude`).
    pub excluded: HashSet<String>,
}

impl Cand {
    /// Nome único da peça, estável entre builds: `tipo:nome`, e o id nos nós (há nós de mesmo nome e texto diferente).
    pub fn key(&self) -> String {
        match &self.act {
            Act::Node { id, .. } => format!("{}:{}#{id}", self.kind, self.name),
            _ => format!("{}:{}", self.kind, self.name),
        }
    }
}

fn skill_of<'a>(data: &'a GameData, name: &str) -> Option<&'a Skill> {
    match data.skills.gems_named(name).into_iter().next() {
        Some(g) => data.skill(&g.granted_effect_id),
        None => data.skill(name),
    }
}

impl Context {
    pub fn new(data: &GameData, build: &Build) -> Result<Context, String> {
        let group = build.main.group.max(1) as usize - 1;
        let gems = &build.skills.get(group).ok_or("main.group não existe em skills")?.gems;
        let mut types = Vec::new();
        let mut weapons: Vec<String> = Vec::new();
        for gem in gems.iter().filter(|g| g.enabled) {
            let Some(s) = skill_of(data, &gem.name).filter(|s| !s.support) else { continue };
            let mut actives = gem_actives(data, &gem.name, &s.id);
            if actives.is_empty() {
                actives.push(s);
            }
            for a in actives {
                types.push(a.skill_types.iter().cloned().collect());
                if !a.minion_skill_types.is_empty() {
                    types.push(a.minion_skill_types.iter().cloned().collect());
                }
                weapons.extend(a.weapon_types.iter().cloned());
            }
            break;
        }
        if types.is_empty() {
            return Err("o grupo principal não tem skill ativa conhecida".into());
        }
        Ok(Context { group, types, weapons, removal: Vec::new(), rings: Vec::new(), excluded: HashSet::new() })
    }

    pub fn supports(&self, data: &GameData, build: &Build) -> Vec<usize> {
        build.skills[self.group].gems.iter().enumerate()
            .filter(|(_, g)| g.enabled && skill_of(data, &g.name).is_some_and(|s| s.support))
            .map(|(i, _)| i).collect()
    }

    /// A build com `need` vagas de support livres no grupo principal (tira os que menos fazem falta).
    pub fn trimmed(&self, build: &Build, need: usize) -> Build {
        let mut b = build.clone();
        let out = (self.removal.len() + need).saturating_sub(SOCKETS).min(self.removal.len());
        let gone: HashSet<usize> = self.removal[..out].iter().copied().collect();
        let mut i = 0;
        b.skills[self.group].gems.retain(|_| {
            i += 1;
            !gone.contains(&(i - 1))
        });
        b
    }
}

fn one_hand(data: &GameData, t: &str) -> bool {
    t == "Sceptre" || data.itemmap.weapon_types.get(t).is_some_and(|w| w.one_hand)
}

fn type_at(data: &GameData, build: &Build, slot: &str) -> Option<String> {
    let item = build.items.iter().find(|i| i.slot == slot)?;
    calc_items::parse_item(data, &item.text).ok().map(|p| p.base.item_type)
}

/// Monta a build com as peças. `None` = não cabem juntas (mesmo slot, mesma família, arma que exclui a outra mão).
/// `base` já traz as vagas de support que as peças pedem.
pub fn apply(data: &GameData, ctx: &Context, base: &Build, cands: &[&Cand]) -> Option<Build> {
    let mut b = base.clone();
    let mut used: Vec<&str> = Vec::new();
    let mut families: Vec<&str> = Vec::new();
    let mut weapon: Option<&str> = None;
    let mut offhand: Option<&str> = None;
    for c in cands {
        match &c.act {
            Act::Support(gem) => {
                if c.family.iter().any(|f| families.contains(&f.as_str())) {
                    return None;
                }
                families.extend(c.family.iter().map(String::as_str));
                let gems = &mut b.skills[ctx.group].gems;
                // Uma por família: a peça nova toma o lugar da que já estava.
                gems.retain(|g| !skill_of(data, &g.name).is_some_and(|s| s.support && s.gem_family.iter().any(|f| c.family.contains(f))));
                gems.push(gem.clone());
            }
            Act::Group(gem) => b.skills.push(SkillGroup { gems: vec![gem.clone()], enabled: true, slot: None, source: None }),
            Act::Unique { slots, text, item_type } => {
                let ring = item_type == "Ring";
                let list: &[String] = if ring { &ctx.rings } else { slots };
                let slot = list.iter().find(|s| !used.contains(&s.as_str()))?;
                used.push(slot);
                match slot.as_str() {
                    "Weapon 1" => weapon = Some(item_type),
                    "Weapon 2" => offhand = Some(item_type),
                    _ => {}
                }
                b.items.retain(|i| i.slot != *slot);
                b.items.push(Item { slot: slot.clone(), text: text.clone(), ..Item::default() });
            }
            Act::Node { id, choice } => {
                if b.passives.contains(id) {
                    return None;
                }
                b.passives.push(*id);
                if let Some(k) = choice {
                    b.attribute_choices.insert(*id, k.clone());
                }
            }
        }
    }
    if weapon.is_some() || offhand.is_some() {
        let main = weapon.map(str::to_string).or_else(|| type_at(data, &b, "Weapon 1"));
        let off = offhand.map(str::to_string).or_else(|| type_at(data, &b, "Weapon 2"));
        if let Some(off) = off {
            let fits = match (main.as_deref(), off.as_str()) {
                (Some("Bow"), o) => o == "Quiver",
                (Some(m), o) => o != "Quiver" && one_hand(data, m),
                (None, o) => o != "Quiver",
            };
            if !fits {
                if offhand.is_some() {
                    return None;
                }
                b.items.retain(|i| i.slot != "Weapon 2");
            }
        }
    }
    Some(b)
}

/// Maior nível da gem que o personagem usa (até 20 e até o máximo natural).
fn usable_level(s: &Skill, natural_max: u32, level: u32) -> Option<u32> {
    s.levels.iter().filter(|l| l.level <= natural_max.clamp(1, 20) && l.level_requirement <= level).map(|l| l.level).max()
}

fn read(path: &std::path::Path) -> Result<Value, String> {
    let text = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
    serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display()))
}

const BUFF_TYPES: [&str; 5] = ["Buff", "Mark", "Banner", "Warcry", "Link"];
const BUFF_TAGS: [&str; 8] = ["Buff", "Curse", "Mark", "Aura", "Herald", "Warcry", "Banner", "Persistent"];

pub fn build_list(data: &GameData, index: &std::path::Path, build: &Build, ctx: &Context, kinds: &calc_engine::calc_core::fast::FastSet<String>) -> Result<(Vec<Cand>, Value), String> {
    let mut out: Vec<Cand> = Vec::new();
    let mut skipped: HashMap<&'static str, u32> = HashMap::new();
    let mut skip = |why: &'static str| *skipped.entry(why).or_default() += 1;
    let want = |k: &str| kinds.contains(k);
    let main_names: HashSet<&str> = build.skills[ctx.group].gems.iter().map(|g| g.name.as_str()).collect();
    let all_names: HashSet<&str> = build.skills.iter().flat_map(|g| &g.gems).map(|g| g.name.as_str()).collect();

    let mut gems: Vec<_> = data.skills.gems.values().collect();
    gems.sort_by(|a, b| (&a.name, &a.id).cmp(&(&b.name, &b.id)));
    let mut seen: HashSet<&str> = HashSet::new();
    for g in gems {
        let Some(s) = data.skill(&g.granted_effect_id) else { continue };
        if !(want("support") && s.support || (want("gem") || want("skill")) && !s.support) || !seen.insert(&g.name) {
            continue;
        }
        if ctx.excluded.contains(&g.name) {
            skip("gem que saiu do jogo");
            continue;
        }
        if s.hidden || s.legacy || s.from_tree || (s.from_item && s.support) {
            skip("gem oculta, antiga ou concedida por nó");
            continue;
        }
        let gem = |level| Gem { name: g.name.clone(), level, quality: 0, enabled: true };
        let base = |kind, act| Cand {
            idx: 0, kind, name: g.name.clone(), act, family: Vec::new(), tier: g.tier, lineage: s.is_lineage, rejected: false,
            adds_types: false, sources: vec![format!("Skill:{}", s.id)], info: json!({}),
        };
        if s.support {
            if main_names.contains(g.name.as_str()) || (s.is_lineage && all_names.contains(g.name.as_str())) {
                skip("support já na build");
                continue;
            }
            let mut c = base("support", Act::Support(gem(1)));
            c.rejected = !ctx.types.iter().any(|t| calc_offence::can_support(s, t));
            c.adds_types = !s.add_skill_types.is_empty();
            // Recusado por um tipo proibido nenhuma outra peça conserta; recusado por tipo que falta, talvez.
            if c.rejected && s.require_skill_types.is_empty() {
                skip("support incompatível com a skill");
                continue;
            }
            c.family = if s.gem_family.is_empty() { vec![g.name.clone()] } else { s.gem_family.clone() };
            c.info = json!({"familia": c.family, "tier": g.tier, "lineage": s.is_lineage});
            out.push(c);
            continue;
        }
        let buff = BUFF_TYPES.contains(&g.gem_type.as_str()) || BUFF_TAGS.iter().any(|t| g.tag_string.split(", ").any(|x| x == *t));
        let kind = if buff { "gem" } else { "skill" };
        if !want(kind) {
            continue;
        }
        if all_names.contains(g.name.as_str()) {
            skip("gem ativa já na build");
            continue;
        }
        let Some(level) = usable_level(s, g.natural_max_level, build.level) else {
            skip("gem acima do nível do personagem");
            continue;
        };
        let mut c = base(kind, Act::Group(gem(level)));
        c.info = json!({"nivel": level, "tipo": g.gem_type, "concedida_por_item": s.from_item});
        out.push(c);
    }

    if want("unique") {
        let gear = read(&index.join("gear.json"))?;
        let worn: Vec<&str> = build.items.iter().map(|i| i.text.as_str()).collect();
        let current = type_at(data, build, "Weapon 1");
        for u in gear["uniques"].as_array().into_iter().flatten() {
            let (Some(name), Some(text)) = (u["n"].as_str(), u["x"].as_str()) else { continue };
            if worn.iter().any(|t| t.lines().any(|l| l.trim() == name)) {
                skip("unique já vestido");
                continue;
            }
            let Ok(item) = calc_items::parse_item(data, text) else {
                skip("unique que o motor não lê");
                continue;
            };
            let level = text.lines().find_map(|l| l.strip_prefix("Requires Level ").or_else(|| l.strip_prefix("LevelReq: ")))
                .and_then(|l| l.split(|c: char| !c.is_ascii_digit()).next()?.parse::<u32>().ok()).unwrap_or(0);
            if level > build.level {
                skip("unique acima do nível do personagem");
                continue;
            }
            let t = item.base.item_type.clone();
            let warstaff = item.base.sub_type.as_deref() == Some("Warstaff");
            let slot = match t.as_str() {
                "Helmet" | "Body Armour" | "Gloves" | "Boots" | "Amulet" | "Belt" => t.as_str(),
                "Ring" => "Ring 1",
                "Shield" | "Focus" => "Weapon 2",
                "Quiver" => "Weapon 2",
                "Jewel" | "Flask" | "Charm" => {
                    skip("unique de jewel, flask ou charm (não coberto)");
                    continue;
                }
                _ => "Weapon 1",
            };
            // Regra de arma: a skill de ataque usa os tipos dela; a spell usa os de caster e o tipo já empunhado.
            if slot == "Weapon 1" {
                let ok = if ctx.weapons.is_empty() {
                    matches!(t.as_str(), "Wand" | "Sceptre") || (t == "Staff" && !warstaff) || current.as_deref() == Some(t.as_str())
                } else {
                    ctx.weapons.contains(&t) && (t != "Staff" || warstaff)
                };
                if !ok {
                    skip("unique de arma que a skill não usa");
                    continue;
                }
            }
            if slot == "Weapon 2" && !match current.as_deref() {
                Some("Bow") => t == "Quiver",
                Some(m) => t != "Quiver" && one_hand(data, m),
                None => t != "Quiver",
            } {
                skip("unique de segunda mão que não cabe com a arma atual");
                continue;
            }
            out.push(Cand {
                idx: 0, kind: "unique", name: name.to_string(),
                act: Act::Unique { slots: vec![slot.to_string()], text: text.to_string(), item_type: t.clone() },
                family: Vec::new(), tier: 0.0, lineage: false, rejected: false, adds_types: false,
                sources: if t == "Ring" { vec!["Item:Ring 1".into(), "Item:Ring 2".into()] } else { vec![format!("Item:{slot}")] },
                info: json!({"slot": slot, "nivel": level, "base": item.base.name}),
            });
        }
    }

    if ["notable", "keystone", "ascendancy", "small"].iter().any(|k| want(k)) {
        nodes(data, index, build, kinds, &mut out, &mut skip)?;
    }
    out.iter_mut().enumerate().for_each(|(i, c)| c.idx = i);
    let skipped: Value = json!(skipped);
    Ok((out, skipped))
}

/// Distância em pontos do que está alocado (ou do início da classe) até cada nó, por busca em largura.
fn distances(tree: &Value, start: Vec<u64>, allowed: &HashSet<u64>) -> HashMap<u64, u32> {
    let mut next: HashMap<u64, Vec<u64>> = HashMap::new();
    for l in tree["links"].as_array().into_iter().flatten() {
        if let (Some(a), Some(b)) = (l[0].as_u64(), l[1].as_u64()) {
            next.entry(a).or_default().push(b);
            next.entry(b).or_default().push(a);
        }
    }
    let mut dist: HashMap<u64, u32> = start.iter().map(|&s| (s, 0)).collect();
    let mut queue: VecDeque<u64> = start.into();
    while let Some(n) = queue.pop_front() {
        for &m in next.get(&n).into_iter().flatten() {
            if allowed.contains(&m) && !dist.contains_key(&m) {
                dist.insert(m, dist[&n] + 1);
                queue.push_back(m);
            }
        }
    }
    dist
}

fn nodes(data: &GameData, index: &std::path::Path, build: &Build, kinds: &calc_engine::calc_core::fast::FastSet<String>, out: &mut Vec<Cand>, skip: &mut impl FnMut(&'static str)) -> Result<(), String> {
    let tree = read(&index.join("tree.json"))?;
    let list = tree["nodes"].as_array().ok_or("tree.json sem nodes")?;
    let main: HashSet<u64> = list.iter().filter(|n| n["a"].is_null() && n["k"] != "image").filter_map(|n| n["i"].as_u64()).collect();
    let asc: HashSet<u64> = list.iter().filter(|n| !n["a"].is_null()).filter_map(|n| n["i"].as_u64()).collect();
    let have: Vec<u64> = build.passives.iter().map(|p| *p as u64).collect();
    let mut start: Vec<u64> = have.iter().copied().filter(|p| main.contains(p)).collect();
    start.extend(tree["starts"][&build.class].as_u64());
    let dist = distances(&tree, start, &main);
    let own = build.ascendancy.clone().unwrap_or_default();
    let mut start: Vec<u64> = have.iter().copied().filter(|p| asc.contains(p)).collect();
    start.extend(tree["asc_starts"][&own].as_u64());
    let asc_dist = distances(&tree, start, &asc);

    let mut found: Vec<Cand> = Vec::new();
    for n in list {
        let Some(id) = n["i"].as_u64() else { continue };
        let Some(node) = data.passives.get(&(id as u32)) else { continue };
        if have.contains(&id) {
            continue;
        }
        let kind = match (&node.ascendancy, node.kind.as_str()) {
            (Some(a), k) if k != "socket" => {
                if *a == own || (own == "Abyssal Lich" && a == "Lich") { "ascendancy" } else { continue }
            }
            (None, "notable") => "notable",
            (None, "keystone") => "keystone",
            (None, "small") => "small",
            _ => continue,
        };
        if !kinds.contains(kind) {
            continue;
        }
        let Some(points) = (if kind == "ascendancy" { &asc_dist } else { &dist }).get(&id).copied() else {
            skip("nó sem caminho pela árvore (anoint, liberado por outro nó)");
            continue;
        };
        let text: Vec<&str> = n["s"].as_array().into_iter().flatten().filter_map(|s| s.as_str()).collect();
        let mut push = |name: String, choice: Option<String>, text: Value| found.push(Cand {
            idx: 0, kind, name, act: Act::Node { id: id as u32, choice }, family: Vec::new(), tier: 0.0, lineage: false,
            rejected: false, adds_types: false, sources: vec![format!("Tree:{id}")],
            info: json!({"id": id, "pontos": points, "texto": text}),
        });
        match n["v"].as_object() {
            Some(v) => v.iter().filter(|(k, _)| node.options.contains_key(*k)).for_each(|(k, o)| {
                push(format!("{}: {}", node.name, o["name"].as_str().unwrap_or(k)), Some(k.clone()), o["stats"].clone())
            }),
            None => push(node.name.clone(), None, json!(text)),
        }
    }
    // Nós iguais (mesmo nome e texto): fica o mais perto.
    found.sort_by_key(|c| (c.name.clone(), c.info["pontos"].as_u64(), c.info["id"].as_u64()));
    let mut seen = HashSet::new();
    for c in found {
        if seen.insert((c.name.clone(), c.info["texto"].to_string())) {
            out.push(c);
        } else {
            skip("nó repetido (fica o mais perto)");
        }
    }
    Ok(())
}
