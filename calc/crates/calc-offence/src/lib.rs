//! Parte Ataque: dano da skill selecionada, para qualquer ator.
//!
//! API pública (CONTRATO.md, "Formatos", seção Ataque):
//! - `build_active_skill(env, ator, &SkillGroup, parte) -> ActiveSkill`: monta a skill de um grupo de gems;
//! - `calc_skill(env, ator, &ActiveSkill) -> SkillOutput`: calcula sem escrever no ambiente;
//! - `SkillOutput::apply(env, ator)`: grava os campos na saída do ator.
//! Os módulos do jogador só chamam essas funções com `build.skills[build.main.group]`.
mod ailment;
mod calc;
mod charges;
mod config;
mod convert;
mod cost;
mod exposure;
mod extras;
mod fulldps;
mod extras_area;
mod extras_leech;
mod extras_proj;
mod hands;
mod predamage;
mod predamage_cost;
mod rage;
pub mod db;
mod ids;
mod setup;
mod skill;
mod trigger;
mod trigger_default;

pub use calc::{calc_skill, SkillOutput};
pub use charges::apply_charges;
// Acréscimo da parte Buffs: quem monta buffs traduz os mods `GlobalEffect` com o mesmo conversor.
pub use convert::{convert, Converted};
// Acréscimo da parte Ataque 3: Full DPS (quem roda cada cálculo é `calc_engine::calculate`).
pub use exposure::OWNER_ARMOUR;
pub use fulldps::{full_dps, write as write_full_dps, FullDps, FullDpsLine};
pub use setup::{enemy_level, Boss};
pub use calc_core::{gem_actives, resolve_part};
pub use skill::{
    skill_cache_on,
    build_active_skill, build_active_skill_for, build_main_skill, can_support, gem_property_bonus, instance_stats, type_expression_matches, weapon_of, ActiveSkill, SupportRef,
    WeaponData, DMG,
};

use calc_core::Module;

pub fn modules() -> Vec<Box<dyn Module>> {
    vec![Box::new(setup::Inherent), Box::new(charges::Charges), Box::new(setup::MainSkill), Box::new(extras::Extras), Box::new(trigger::LateTrigger)]
}
