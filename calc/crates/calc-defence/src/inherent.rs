//! O que todo personagem tem de defesa antes de árvore e itens, e o inimigo da config.
//! Porta `calcs.initModDB` e o trecho do jogador em `calcs.initEnv` (PoB `Modules/CalcSetup.lua`), mais os
//! valores que o PoB põe na config pelo tipo de inimigo (`Modules/ConfigOptions.lua`, opção `enemyIsBoss`).
use crate::db::{cfg_num, cfg_str, misc, round};
use calc_core::{ActorId, Cond, Env, Mod, ModKind, Module, Per, StatId};

/// Tipo de inimigo da config (`enemyIsBoss`). O padrão do PoB é "Pinnacle".
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Boss {
    None,
    Boss,
    Pinnacle,
    Uber,
}

pub fn boss(env: &Env) -> Boss {
    match cfg_str(env, "enemyIsBoss") {
        Some("None") => Boss::None,
        Some("Boss") => Boss::Boss,
        Some("Uber") => Boss::Uber,
        _ => Boss::Pinnacle,
    }
}

/// `env.enemyLevel` (ConfigTab:UpdateLevel): a config, senão o valor que o tipo de inimigo sugere (nível do
/// personagem para None/Boss, 82 para Pinnacle/Uber), até `MaxEnemyLevel`.
pub fn enemy_level(env: &Env) -> u32 {
    // Regra única no núcleo (`Env::enemy_level`), para Defesa e Ataque não divergirem.
    env.enemy_level()
}

/// Dano e penetração que o PoB sugere para o inimigo (placeholders da config): (dano físico/elemental,
/// dano de chaos, penetração elemental).
pub fn enemy_defaults(env: &Env) -> (f64, f64, f64) {
    let kind = boss(env);
    let level = match kind {
        Boss::None | Boss::Boss => enemy_level(env),
        Boss::Pinnacle | Boss::Uber => enemy_level(env).max(82),
    };
    let table = env.data.monster.at_level("damage", level).unwrap_or(0.0);
    let (mult, chaos_div, pen) = match kind {
        Boss::None => (misc(env, "normalEnemyDPSMult", 1.0 / 4.4), 2.5, 0.0),
        Boss::Boss => (misc(env, "stdBossDPSMult", 4.0 / 4.4), 2.5, 0.0),
        Boss::Pinnacle => (misc(env, "pinnacleBossDPSMult", 8.0 / 4.4), 2.5, misc(env, "pinnacleBossPen", 3.0)),
        Boss::Uber => (misc(env, "uberBossDPSMult", 10.0 / 4.25), 4.0, misc(env, "uberBossPen", 8.0)),
    };
    let damage = round(table * 1.5 * mult);
    (damage, round(damage / chaos_div), pen)
}

fn m(stat: &str, kind: ModKind, value: f64) -> Mod {
    Mod::new(StatId::of(stat), kind, value, "Base")
}

pub struct Inherent;

impl Module for Inherent {
    fn name(&self) -> &'static str {
        "defence-inherent"
    }
    fn writes(&self) -> &'static [&'static str] {
        &[]
    }
    fn setup(&self, env: &mut Env) {
        let c = |env: &Env, key: &str, fallback: f64| env.data.constant(key).unwrap_or(fallback);
        let max_res = c(env, "base_maximum_all_resistances_%", 75.0);
        let block_max = c(env, "object_inherent_base_maximum_block_%_from_ot", 50.0);
        let penalty = cfg_num(env, "resistancePenalty").unwrap_or(-60.0);
        let mut mods = vec![
            m("Evasion", ModKind::Base, c(env, "base_evasion_rating", 7.0)),
            m("FireResist", ModKind::Base, penalty),
            m("ColdResist", ModKind::Base, penalty),
            m("LightningResist", ModKind::Base, penalty),
            m("BaseBlockChanceMax", ModKind::Base, block_max),
            m("BaseSpellBlockChanceMax", ModKind::Base, block_max),
            m("SpellDodgeChanceMax", ModKind::Base, 75.0),
            m("WardRegenPercent", ModKind::Base, env.data.monster.game.get("BaseWardRegenerationPercentPerMinute").copied().unwrap_or(300.0) / 60.0),
        ];
        for elem in ["Fire", "Cold", "Lightning", "Chaos"] {
            mods.push(m(&format!("{elem}ResistMax"), ModKind::Base, max_res));
            mods.push(m(&format!("Totem{elem}ResistMax"), ModKind::Base, 75.0));
            mods.push(m(&format!("Totem{elem}Resist"), ModKind::Base, if elem == "Chaos" { 20.0 } else { 40.0 }));
        }
        // ManaRegen: ManaRegenBase por ponto de Mana, salvo com a condição NoInherentManaRegen.
        let mut regen = m("ManaRegen", ModKind::Base, misc(env, "ManaRegenBase", 0.04));
        regen.per = Some(Per { stat: StatId::of("Mana"), div: 1.0, limit: None });
        regen.when = vec![Cond::Not(Box::new(Cond::Flag(StatId::of("NoInherentManaRegen"))))];
        mods.push(regen);
        let mut maimed = m("Evasion", ModKind::Inc, -15.0);
        maimed.when = vec![Cond::Flag(StatId::of("Maimed"))];
        mods.push(maimed);
        let mut crushed = m("PhysicalDamageReduction", ModKind::Base, -15.0);
        crushed.when = vec![Cond::Flag(StatId::of("Crushed"))];
        mods.push(crushed);
        let player = env.player;
        for md in mods {
            env.add_mod(player, md);
        }

        // Inimigo: accuracy da tabela de monstros no nível da config (CalcSetup.lua, enemyDB "Accuracy").
        let level = enemy_level(env);
        match env.data.monster.at_level("accuracy", level) {
            Some(acc) => {
                let enemy = env.enemy;
                env.add_mod(enemy, m("Accuracy", ModKind::Base, acc));
            }
            None => env.note_unmodelled("Defence", "monster.json sem a tabela accuracy: chance de evadir e deflect sem inimigo"),
        }
    }
    fn run(&self, _env: &mut Env, _actor: ActorId) {}
}
