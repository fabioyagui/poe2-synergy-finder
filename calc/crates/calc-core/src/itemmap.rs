//! `itemmap.json` (parte Itens, `tools/items/build_itemmap.py`): linha de mod de item -> modificadores do motor.
//! Formato em CONTRATO.md, seção "Itens". Quem usa é a crate `calc-items`.
use crate::{Cond, ModKind, Per, StatId, Target};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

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
}
