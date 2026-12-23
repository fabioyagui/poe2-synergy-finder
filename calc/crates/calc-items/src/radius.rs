//! Joias de raio encaixadas na árvore: o que a joia faz aos nós alocados dentro do raio dela.
//!
//! Porta do PoB 0.27.0 (licença MIT):
//! - `Classes/Item.lua`, `ParseRaw`: `Radius: <rótulo>` -> `jewelRadiusIndex`; "Variable" lê o índice das linhas
//!   "Only affects Passives in <X> Ring"; "Upgrades Radius to <X>" (`timeLostJewelRadiusOverride`) troca o índice;
//! - `Modules/ModParser.lua`, `jewelOtherFuncs`: "<Small|Notable> Passive Skills in Radius also grant <mod>" e
//!   "N% increased Effect of <Small|Notable> Passive Skills in Radius";
//! - `Modules/CalcSetup.lua`: a lista `env.radiusJewelList` (com o raio aumentado das Time-Lost não únicas,
//!   `data.resolveTimeLostRadiusIndex`), `refreshJewelStatCache` e `calcs.buildModListForNode` (os mods da joia
//!   entram na lista do nó antes da escala; `localSmallIncEffect` soma com o efeito dos nós pequenos da árvore).
//!
//! Quem está no raio vem de `itemmap.json` (`jewel_radius`, o `socket.nodesInRadius` do próprio PoB).
//! Fora (aviso em `unmodelled`): joias Timeless, o efeito de joia corrompida do The Adorned (`rad.effectScale`), as
//! funções de raio que só existem no PoE 1 (conversões "Transformed", "per N Attribute in Radius", limiares "With at
//! least 40 ...": nenhum item do PoE 2 nos dados do PoB as traz) e nós alocados num conjunto de armas (`allocMode`).
use crate::build::{translate, ItemModifier};
use crate::parse::ParsedItem;
use calc_core::{small_passive_effect, stat, tree_node_mods, ActorId, Env, GameData, Mod, ModKind, NodeJewelEffect};
use std::collections::BTreeMap;

/// Uma função de raio da joia, na ordem das linhas (`jewelData.funcList`).
#[derive(Clone, Debug)]
enum Func {
    /// "<Small|Notable> Passive Skills in Radius also grant ...": `true` = Small.
    Grant { small: bool, mods: Vec<ItemModifier> },
    /// "N% increased Effect of <Small|Notable> Passive Skills in Radius".
    Effect { small: bool, inc: f64 },
}

/// O que as linhas da joia dizem sobre o raio dela.
#[derive(Clone, Debug, Default)]
pub(crate) struct RadiusPlan {
    /// `item.jewelRadiusIndex` (base 1), antes do aumento das Time-Lost; `None` = a joia não tem raio.
    index: Option<usize>,
    funcs: Vec<Func>,
    /// Linhas que este módulo leu (em minúsculas): saem da lista de não modeladas do item.
    pub handled: Vec<String>,
    /// Avisos para `unmodelled`.
    pub notes: Vec<String>,
}

fn key(line: &str) -> String {
    line.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}

/// `^(%w+) passive skills in radius also grant (.*)$`
fn also_grant(line: &str) -> Option<(&str, &str)> {
    let (kind, rest) = line.split_once(" passive skills in radius also grant ")?;
    (!kind.is_empty() && kind.chars().all(|c| c.is_ascii_alphanumeric())).then_some((kind, rest))
}

/// `(%d+)%% increased effect of <small|notable> passive skills in radius$`: (small?, N).
fn effect_line(line: &str) -> Option<(bool, f64)> {
    for (small, tail) in [(true, "% increased effect of small passive skills in radius"), (false, "% increased effect of notable passive skills in radius")] {
        if let Some(head) = line.strip_suffix(tail) {
            let digits: String = head.chars().rev().take_while(|c| c.is_ascii_digit()).collect::<Vec<_>>().into_iter().rev().collect();
            if !digits.is_empty() {
                return digits.parse().ok().map(|n| (small, n));
            }
        }
    }
    None
}

/// `JewelData` com `radiusIndex` ("[Only ]Affects Passives in <X> Ring", ModParser.lua).
fn ring_index(line: &str) -> Option<usize> {
    let (only, rest) = match line.strip_prefix("only affects passives in ") {
        Some(rest) => (true, rest),
        None => (false, line.strip_prefix("affects passives in ")?),
    };
    let name = rest.strip_suffix(" ring")?;
    match (name, only) {
        ("very small", true) => Some(5),
        ("small", _) => Some(6),
        ("medium-small", true) => Some(7),
        ("medium", _) => Some(8),
        ("medium-large", true) => Some(9),
        ("large", _) => Some(10),
        ("very large", _) => Some(11),
        ("massive", _) => Some(12),
        _ => None,
    }
}

/// Lê as linhas de raio da joia. Não olha a árvore: só o item.
pub(crate) fn plan(data: &GameData, item: &ParsedItem) -> RadiusPlan {
    let mut out = RadiusPlan::default();
    let radii = &data.itemmap.jewel_radius;
    let mut variable = false;
    if let Some(spec) = &item.radius {
        // specVal:match("^[%a ]+")
        let label: String = spec.chars().take_while(|c| c.is_ascii_alphabetic() || *c == ' ').collect();
        if label.split(' ').next() == Some("Variable") {
            variable = true;
        } else {
            out.index = radii.index_of(&label);
            if out.index.is_none() {
                out.notes.push(format!("joia de raio: rótulo de raio desconhecido ({spec}); o PoB também não aplica o raio"));
            }
        }
    }
    let mut ring = None;
    let mut upgrade = None;
    for line in item.lines.iter().filter(|l| !l.bonded) {
        let text = key(&line.text);
        if let Some((kind, rest)) = also_grant(&text) {
            let small = match kind {
                "small" => true,
                "notable" => false,
                _ => continue, // outro tipo de nó: fica como linha não modelada
            };
            // parseMod(mod): só entra se o PoB lê a linha inteira; aqui, se o itemmap a traduz inteira.
            if let Some(mods) = translate(data, rest) {
                out.funcs.push(Func::Grant { small, mods });
                out.handled.push(text);
            }
        } else if let Some((small, inc)) = effect_line(&text) {
            out.funcs.push(Func::Effect { small, inc });
            out.handled.push(text);
        } else if let Some(index) = ring_index(&text) {
            ring = Some(index);
            out.handled.push(text);
        } else if let Some(size) = text.strip_prefix("upgrades radius to ") {
            let index = match size {
                "medium" => 2,
                "large" => 3,
                "very large" => 4,
                _ => continue,
            };
            upgrade = Some(index);
            out.handled.push(text);
        } else if text == "passives in radius can be allocated without being connected to your tree"
            || (text.starts_with("passives in radius of ") && text.ends_with(" can be allocated without being connected to your tree"))
        {
            // Só muda o que pode ser alocado; os nós alocados já estão em `build.passives`.
            out.handled.push(text);
        }
    }
    if variable {
        out.index = ring;
    }
    if let Some(index) = upgrade {
        out.index = Some(index);
    }
    out
}

/// Uma joia encaixada num socket alocado, com o que `plan` leu dela.
pub(crate) struct Socketed<'a> {
    pub socket: u32,
    pub item: &'a ParsedItem,
    pub plan: &'a RadiusPlan,
}

/// Aplica as joias de raio aos nós alocados (`jewels` em qualquer ordem; o PoB percorre os sockets por id).
/// Refaz a lista de modificadores de cada nó atingido: tira os `Tree:<id>` do banco e põe a lista nova.
pub(crate) fn apply(env: &mut Env, actor: ActorId, jewels: &[Socketed]) {
    let data = env.data.clone();
    let radii = &data.itemmap.jewel_radius;
    let mut order: Vec<&Socketed> = jewels.iter().filter(|j| j.plan.index.is_some()).collect();
    if order.is_empty() {
        return;
    }
    order.sort_by_key(|j| j.socket);
    // nodesModsList:Sum("INC", nil, "NonUniqueTimeLostJewelRadius") (Baryanic Leylines)
    let radius_inc = env.sum(actor, stat!("NonUniqueTimeLostJewelRadius"), ModKind::Inc);
    let adorned = jewels.iter().any(|j| j.item.name.contains("The Adorned"));
    // nó -> (o que as joias lhe dão, "uma Time-Lost já o tratou": o `break` do primeiro laço de buildModListForNode)
    let mut effects: BTreeMap<u32, (NodeJewelEffect, bool)> = BTreeMap::new();
    for jewel in order {
        let source = format!("Item:Jewel {}", jewel.socket);
        let mut index = jewel.plan.index.unwrap_or(0);
        if radii.sinister.contains(&jewel.socket) {
            env.note_unmodelled(&source, "socket Sinister: o raio da joia não vale aqui (CalcSetup.lua, `node.sinister`)");
            continue;
        }
        if !radii.sockets.contains_key(&jewel.socket) {
            if !jewel.plan.funcs.is_empty() {
                env.note_unmodelled(&source, "joia de raio num socket sem raio nos dados: sem efeito nos nós");
            }
            continue;
        }
        let unique = matches!(jewel.item.rarity.as_str(), "UNIQUE" | "RELIC");
        if jewel.item.base.sub_type.as_deref() == Some("Radius") && !unique {
            index = radii.resolve_time_lost(index, radius_inc);
        }
        if jewel.plan.funcs.is_empty() {
            continue; // `defaultRadiusJewelFunc`: só soma atributos do raio para a tela
        }
        if adorned && jewel.item.corrupted && matches!(jewel.item.rarity.as_str(), "MAGIC" | "RARE") {
            env.note_unmodelled(&source, "The Adorned: o efeito aumentado desta joia corrompida não entra nos mods que ela dá aos nós do raio");
        }
        // rad.item.baseName:find("Time%-Lost") / "Timeless Jewel": estas vão pelo cache e fecham o nó.
        let cached = jewel.item.base.name.contains("Time-Lost") || jewel.item.base.name.contains("Timeless Jewel");
        for node in radii.nodes_in(jewel.socket, index) {
            if !env.build.passives.contains(&node) {
                continue;
            }
            let Some(kind) = data.passives.get(&node).map(|p| p.kind.as_str()) else { continue };
            let entry = effects.entry(node).or_default();
            if entry.1 {
                continue;
            }
            if cached && !matches!(kind, "small" | "attribute" | "notable") {
                continue;
            }
            for func in &jewel.plan.funcs {
                match func {
                    Func::Grant { small, mods } => {
                        if (*small && kind == "small") || (!*small && kind == "notable") {
                            entry.0.extra.extend(mods.iter().map(|m| Mod {
                                stat: m.stat,
                                kind: m.kind,
                                value: m.value,
                                when: m.when.clone(),
                                per: m.per.clone(),
                                source: source.clone(),
                                target: m.target,
                                scale: m.scale.clone(),
                            }));
                        }
                    }
                    // `localSmallIncEffect = mod.value`: atribuição, vale a última.
                    Func::Effect { small: true, inc } if kind == "small" => entry.0.small_inc = *inc,
                    Func::Effect { small: false, inc } if kind == "notable" => entry.0.notable_inc = *inc,
                    Func::Effect { .. } => {}
                }
            }
            if cached {
                entry.1 = true;
            }
        }
    }
    let small_effect = small_passive_effect(&data, &env.build);
    let build = env.build.clone();
    for (node, (effect, _)) in effects {
        if effect.extra.is_empty() && effect.small_inc == 0.0 && effect.notable_inc == 0.0 {
            continue;
        }
        let rebuilt = tree_node_mods(&data, &build, node, small_effect, Some(&effect));
        let db = &mut env.actor_mut(actor).mods;
        db.remove_source(&format!("Tree:{node}"));
        db.extend(rebuilt.mods);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn linhas_de_raio() {
        assert_eq!(also_grant("small passive skills in radius also grant 3% increased armour"), Some(("small", "3% increased armour")));
        assert_eq!(also_grant("notable passive skills in radius also grant +7% to fire resistance"), Some(("notable", "+7% to fire resistance")));
        assert_eq!(also_grant("passives in radius also grant 1% increased damage"), None);
        assert_eq!(effect_line("20% increased effect of small passive skills in radius"), Some((true, 20.0)));
        assert_eq!(effect_line("25% increased effect of notable passive skills in radius"), Some((false, 25.0)));
        // O ModParser do PoB só casa "increased": "reduced" sobra como texto não lido.
        assert_eq!(effect_line("25% reduced effect of small passive skills in radius"), None);
        assert_eq!(ring_index("only affects passives in large ring"), Some(10));
        assert_eq!(ring_index("only affects passives in very small ring"), Some(5));
        assert_eq!(ring_index("affects passives in medium ring"), Some(8));
        assert_eq!(ring_index("affects passives in medium-small ring"), None);
    }
}
