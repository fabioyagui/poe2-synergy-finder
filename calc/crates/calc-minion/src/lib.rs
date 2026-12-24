//! Minions, companions e o Summon Squire como atores completos. Dono: parte Minions. Contrato em calc/CONTRATO.md,
//! seção "Minions"; regras do Squire em calc/docs/squire.md.
//!
//! - `summon`: no `setup`, cria o ator do minion da skill selecionada (porta de `Modules/CalcActiveSkill.lua`,
//!   "Create minion", e `Modules/CalcPerform.lua`, `initMinionModDB`, do PoB 0.27.0, MIT).
//! - `squire`: cria o ator de cada `build.companions` (o PoB não calcula o Summon Squire).
//! - `pools`: atributos, Life e Mana do minion, e os números do bando.
//! - `wrap`: roda os módulos de `calc-defence` nos atores de minion (resistências, Armour, Evasion, Energy Shield).
//! - `hooks`: os dois pontos únicos de ligação com as partes Itens e Ataque.
mod convert;
pub mod hooks;
mod pools;
mod squire;
mod tidy;
pub(crate) mod summon;
mod wrap;

use calc_core::Module;
pub use tidy::tidy;

/// Condição ligada no ator de um minion cuja base de monstro (vida, armadura, evasão) não está nos dados: os
/// campos que dependem dela não são escritos.
pub const BASE_UNKNOWN: &str = "MinionBaseUnknown";
/// Idem para a vida de base (`Life` não é escrita) e para a mana de base (`Mana` não é escrita).
pub const LIFE_UNKNOWN: &str = "MinionLifeUnknown";
pub const MANA_UNKNOWN: &str = "MinionManaUnknown";

/// Prefixo das condições que dizem os tipos da skill que invocou o minion (`SummonSkillType:CreatesCompanion`).
/// É como o `statmap_minion.json` escreve a tag `SkillType` do `MinionModifier` do PoB.
pub const SUMMON_TYPE: &str = "SummonSkillType:";

/// Módulos desta parte, na ordem que quiser: o pipeline ordena por `reads`/`writes`.
pub fn modules() -> Vec<Box<dyn Module>> {
    let mut list: Vec<Box<dyn Module>> = vec![Box::new(summon::Summon), Box::new(pools::Ready), Box::new(pools::MinionPools), Box::new(pools::Pack), Box::new(pools::Owner), Box::new(hooks::MinionOffence)];
    list.extend(wrap::defence_on_minions());
    list
}
