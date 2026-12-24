//! Nós que o equipamento aloca: "Allocates <nome>" (amuleto ungido e uniques que dão um notável).
//!
//! Porta de `PassiveSpec:ResolveGrantedPassiveNodes` e de `CalcSetup.lua` ("Add granted passives (e.g., amulet
//! anoints)"): o nó entra na lista de alocados e vale como qualquer outro, uma vez só mesmo que já esteja na árvore.
//! Quem chama (`calc_engine::calculate`) junta o resultado a `Build::passives` antes de montar o ambiente.
//! Fora, e continua em `unmodelled`: "Allocates N Sinister Jewel sockets" e o par Forbidden Flame/Flesh (o texto não é
//! nome de nó), e nome que dois nós com linhas diferentes têm.
use crate::text::{strip_braces, strip_suffix_flags};
use calc_core::{Build, GameData};

/// Nó que a linha de item aloca, ou `None` se ela não aloca nenhum que se saiba dizer qual é.
pub fn allocated_node(data: &GameData, line: &str) -> Option<u32> {
    if !line.contains("llocates ") {
        return None;
    }
    let (line, _) = strip_braces(line);
    let (line, _) = strip_suffix_flags(line.trim());
    let line = line.trim();
    let name = match line.get(..10) {
        Some(head) if head.eq_ignore_ascii_case("allocates ") => line[10..].trim(),
        _ => return None,
    };
    // `notableMap` não tem os de ascendência; sem notável com o nome, vale o keystone.
    for kind in ["notable", "keystone"] {
        let mut found: Vec<_> = data.passives.values()
            .filter(|n| n.kind == kind && (kind == "keystone" || n.ascendancy.is_none()) && n.name.eq_ignore_ascii_case(name))
            .collect();
        found.sort_by_key(|n| n.id);
        if let Some(first) = found.first() {
            let lines = |n: &calc_core::PassiveNode| n.stats.iter().map(|s| (s.id.clone(), s.text.clone())).collect::<Vec<_>>();
            return found.iter().all(|n| lines(n) == lines(first)).then_some(first.id);
        }
    }
    None
}

/// Nós que os itens vestidos pelo jogador alocam e que a árvore da build ainda não tem.
pub fn granted_passives(data: &GameData, build: &Build) -> Vec<u32> {
    let second = build.config.get("useSecondWeaponSet").and_then(|v| v.as_bool()).unwrap_or(false);
    let mut out = Vec::new();
    for item in &build.items {
        let slot = item.slot.as_str();
        // Só o conjunto de armas em uso é vestido; o terceiro anel depende de um nó e a joia, do socket alocado.
        let off = match slot {
            "Weapon 1" | "Weapon 2" => second,
            "Weapon 1 Swap" | "Weapon 2 Swap" => !second,
            "Ring 3" => true,
            _ => match slot.strip_prefix("Jewel ").and_then(|n| n.parse::<u32>().ok()) {
                Some(socket) => !build.passives.contains(&socket),
                None => slot.ends_with(" Set 3"),
            },
        };
        if off {
            continue;
        }
        for id in item.text.lines().filter_map(|l| allocated_node(data, l)) {
            if !build.passives.contains(&id) && !out.contains(&id) {
                out.push(id);
            }
        }
    }
    out
}
