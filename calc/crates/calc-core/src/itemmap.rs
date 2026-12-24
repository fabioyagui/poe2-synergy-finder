//! `itemmap.json` (parte Itens, `tools/items/build_itemmap.py`): linha de mod de item -> modificadores do motor.
//! Formato em CONTRATO.md, seção "Itens". Quem usa é a crate `calc-items`.
use crate::fast::FastMap as HashMap;
use crate::{Cond, ModKind, Per, Scale, StatId, Target};
use serde::{Deserialize, Serialize};

/// Um modificador de um molde. Valor = `mult` × o número `arg` da linha (ou só `mult` sem `arg`).
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ItemMapEntry {
    pub stat: StatId,
    pub kind: ModKind,
    #[serde(default = "one")]
    pub mult: f64,
    /// Índice (base 0) do número da linha que dá o valor.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub arg: Option<usize>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub when: Vec<Cond>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub per: Option<Per>,
    /// O divisor do `per` é o número `div_arg` da linha ("per 25 Strength").
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub div_arg: Option<usize>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit_arg: Option<usize>,
    #[serde(default)]
    pub target: Target,
    /// O mod do PoB não tem tag nenhuma (só flags): candidato às regras de arma de `BuildModListForSlotNum`.
    #[serde(default)]
    pub notags: bool,
    /// Pode ser local (`calcLocal` de `Classes/Item.lua`): sem keywordFlags e sem tag, ou com `InSlot` primeiro.
    #[serde(default)]
    pub local: bool,
    /// Tag `InSlot`/`SlotNumber` do PoB: só vale com o item nesse número de slot (1 ou 2).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub slot_num: Option<u32>,
    /// `PercentStat` / `limitTotal` do PoB (`Mod::scale`), como no statmap.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scale: Option<Scale>,
    /// O `percent` de `scale.percent_of` é o número `percent_arg` da linha ("Recover 2% of maximum Life on Kill").
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub percent_arg: Option<usize>,
    /// O teto `scale.limit_total` é o número `limit_total_arg` da linha.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit_total_arg: Option<usize>,
}

fn one() -> f64 {
    1.0
}

/// `data.weaponTypeInfo` do PoB.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct WeaponTypeInfo {
    pub flag: String,
    #[serde(default)]
    pub one_hand: bool,
    #[serde(default)]
    pub melee: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
}

/// `data.unarmedWeaponData` do PoB, por id de classe.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct UnarmedWeapon {
    pub physical_min: f64,
    pub physical_max: f64,
    pub attack_rate: f64,
    pub crit_chance: f64,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct ItemMap {
    #[serde(default)]
    pub source: HashMap<String, String>,
    /// Molde (linha em minúsculas com `#` no lugar dos números) -> modificadores.
    #[serde(default)]
    pub templates: HashMap<String, Vec<ItemMapEntry>>,
    /// Linha exata (minúsculas) cujo molde o PoB não confirmou para outros números.
    #[serde(default)]
    pub lines: HashMap<String, Vec<ItemMapEntry>>,
    #[serde(default)]
    pub weapon_types: HashMap<String, WeaponTypeInfo>,
    #[serde(default)]
    pub unarmed: HashMap<String, UnarmedWeapon>,
    /// Nós da árvore com `applyToArmour` no `tree.json` do PoB (acerto manual dele): os notáveis alocados entre
    /// eles são o `Multiplier:AllocatedConnectedNotable` (CalcSetup.lua, `allocatedSmithBodyArmourNodeCount`).
    #[serde(default)]
    pub apply_to_armour: Vec<u32>,
    /// Raio das joias da árvore (`tools/items/build_jewel_radius.py`, do `socket.nodesInRadius` do PoB).
    #[serde(default)]
    pub jewel_radius: JewelRadiusData,
    /// `data.modScalability` do PoB (`tools/items/build_scalability.py`): linha com `#` no lugar dos números que
    /// escalam -> uma entrada por número, "1" ou "0" (isScalable) e depois "|formato". Quem lê é o porte de
    /// `itemLib.applyRange` em `calc-items` (parte Itens 4).
    #[serde(default)]
    pub scalability: HashMap<String, Vec<String>>,
    /// `data.highPrecisionMods` do PoB: "<mod>:<tipo>" (`CritChance:BASE`) -> casas decimais.
    #[serde(default)]
    pub high_precision: HashMap<String, u32>,
    /// `data.defaultHighPrecision` do PoB.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default_high_precision: Option<u32>,
    /// Tipo de arma -> stats `Weapon1Type:<tipo>` e `Weapon2Type:<tipo>`, montado no primeiro uso.
    #[serde(skip)]
    pub weapon_type_stats: crate::fast::Lazy<Vec<(String, [StatId; 2])>>,
}

/// Uma linha de `data.jewelRadius` do PoB (`Modules/Data.lua`), com os quadrados que ele compara.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct JewelRadius {
    pub label: String,
    pub inner_squared: f64,
    pub outer_squared: f64,
}

/// O que `Classes/PassiveTree.lua` pré-calcula para os sockets de joia: por socket, os nós que algum raio alcança e a
/// distância ao quadrado. Um nó está no raio `i` quando `inner_squared <= dist² <= outer_squared` (o teste do PoB).
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct JewelRadiusData {
    /// Índice do PoB = posição + 1 (1 Small, 2 Medium, 3 Large, 4 Very Large, 5..12 anéis, 13..16 os aumentados).
    #[serde(default)]
    pub radii: Vec<JewelRadius>,
    /// `data.nonUniqueTimeLostJewelRadiusUpgrades`: % de raio aumentado -> índice de base -> índice aumentado.
    #[serde(default)]
    pub upgrades: HashMap<String, HashMap<String, u32>>,
    /// Socket -> [(nó, distância²)]. Socket fora daqui não tem raio (`noRadius`, `containJewelSocket`, charm).
    #[serde(default)]
    pub sockets: HashMap<u32, Vec<(u32, f64)>>,
    /// Sockets `sinister` (Zarokh's Gift...): o PoB não aplica o raio da joia encaixada neles.
    #[serde(default)]
    pub sinister: Vec<u32>,
}

impl JewelRadiusData {
    /// Índice (base 1) do raio com este rótulo ("Small", "Very Large"): o primeiro, como o laço de `ParseRaw`.
    pub fn index_of(&self, label: &str) -> Option<usize> {
        self.radii.iter().position(|r| r.label == label).map(|i| i + 1)
    }

    /// `data.resolveTimeLostRadiusIndex`: o maior degrau de aumento que cabe em `upgrade_pct` e tem o índice.
    pub fn resolve_time_lost(&self, index: usize, upgrade_pct: f64) -> usize {
        if upgrade_pct <= 0.0 {
            return index;
        }
        let mut best: Option<(f64, usize)> = None;
        for (pct, map) in &self.upgrades {
            let Ok(pct) = pct.parse::<f64>() else { continue };
            let Some(&to) = map.get(&index.to_string()) else { continue };
            if pct <= upgrade_pct && best.map_or(true, |(b, _)| pct > b) {
                best = Some((pct, to as usize));
            }
        }
        best.map_or(index, |(_, to)| to)
    }

    /// Nós dentro do raio `index` (base 1) do socket, em ordem de id. Vazio se o socket não tem raio.
    pub fn nodes_in(&self, socket: u32, index: usize) -> Vec<u32> {
        let (Some(radius), Some(nodes)) = (index.checked_sub(1).and_then(|i| self.radii.get(i)), self.sockets.get(&socket)) else {
            return Vec::new();
        };
        let mut out: Vec<u32> =
            nodes.iter().filter(|(_, d)| radius.inner_squared <= *d && *d <= radius.outer_squared).map(|(id, _)| *id).collect();
        out.sort_unstable();
        out
    }
}
