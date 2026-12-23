//! Defesas do jogador, portadas do Path of Building do PoE 2 (`Modules/CalcDefence.lua`, com o que ele usa de
//! `CalcSetup.lua` e `ConfigOptions.lua`; licença MIT). Dono: parte Defesas. Contrato em calc/CONTRATO.md.
//!
//! Módulos, na ordem em que o pipeline os resolve:
//! - `defence-inherent`: modificadores inerentes (evasion base, penalidade e teto de resistência, regeneração de
//!   Mana) e a accuracy do inimigo no nível da config;
//! - `resistances`: resistências, tetos, excedente;
//! - `spirit-reservation`: Spirit e Life/Mana não reservados (só sem skills);
//! - `primary-defences`: Armour, Evasion, Energy Shield, Ward, conversões, chance de evadir, deflect;
//! - `block-avoidance`: bloqueio, supressão, dodge, redução base, avoidance, limiar de ailment;
//! - `conditional-multipliers`: contadores `Multiplier:<X>` com condição, somados à saída que o `per` lê;
//! - `flasks`: o que um frasco ligado dá (recuperação por segundo, guard) e os campos de cargas de frasco;
//! - `recovery`: regeneração, recarga de Energy Shield, recoup;
//! - `flask-stats`: recuperação por uso, duração, cargas e uptime de cada frasco equipado (`Flask<N>:<campo>`);
//! - `self-debuffs`: duração e efeito de ailments e debuffs no próprio ator;
//! - `movement`: velocidade de ação e de movimento (`ActionSpeedMod`, `MovementSpeedMod`, `EffectiveMovementSpeedMod`);
//! - `damage-taken`: dano do inimigo, multiplicadores de dano recebido, redução por armadura, stun;
//! - `ehp`: reservas contra hit, dano máximo por tipo, EHP e recoup ao longo do tempo.
//!
//! Ordem em relação à parte Ataque (declarada desde 2026-12-24): `offence-main-skill` escreve a marca
//! `MainSkillState` (config tardia, Rage, cargas finais, Exposure); `primary-defences` e `recovery` a leem, então
//! rodam depois dele, como `calcs.defence` roda depois de `calcs.perform` no PoB. `movement`, `resistances` e
//! `spirit-reservation` rodam antes. O que ainda falta para ficar igual ao PoB está em
//! `calc/docs/pendencias-por-parte.md` (a skill principal é calculada antes das defesas).
//!
//! Limite conhecido: o tipo MAX do PoB é lido aqui como `Override` (vale o maior).
mod block;
mod db;
mod ehp;
mod flasks;
mod inherent;
mod movement;
mod multipliers;
mod primary;
mod recovery;
mod resist;
mod selfdebuff;
mod taken;

use calc_core::Module;

pub use primary::{slot_condition, SLOTS};

/// Módulos desta parte: o pipeline ordena por `reads`/`writes`.
pub fn modules() -> Vec<Box<dyn Module>> {
    vec![
        Box::new(inherent::Inherent),
        Box::new(resist::Resistances),
        Box::new(primary::Spirit),
        Box::new(primary::Primary),
        Box::new(block::Block),
        Box::new(multipliers::Multipliers),
        Box::new(flasks::Flasks),
        Box::new(recovery::Recovery),
        Box::new(flasks::FlaskStats),
        Box::new(selfdebuff::SelfDebuffs),
        Box::new(movement::Movement),
        Box::new(taken::Taken),
        Box::new(ehp::Ehp),
    ]
}
