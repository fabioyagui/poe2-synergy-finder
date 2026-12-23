//! Velocidade de ação e de movimento.
//! Porta `calcs.actionSpeedMod` (PoB `Modules/CalcPerform.lua`), o trecho "Miscellaneous: move speed" de
//! `calcs.defence` (`Modules/CalcDefence.lua`) e os modificadores inerentes de movimento de `calcs.initModDB`
//! (`Modules/CalcSetup.lua`). A penalidade da armadura chega dos itens como `Base` em `MovementSpeed`
//! (`Classes/Item.lua`, `BuildModListForSlotNum`).
use crate::db::{base, flag, inc, max_mod, misc, modf, over, round_dec};
use calc_core::{stat, ActorId, Cond, Env, Mod, ModKind, Module, Per, StatId};

/// `calcs.actionSpeedMod(actor)`.
pub fn action_speed_mod(env: &Env, a: ActorId) -> f64 {
    let minimum = max_mod(env, a, stat!("MinimumActionSpeed")).unwrap_or(0.0);
    let (speed, chains) = if flag(env, a, stat!("UnaffectedBySlows")) {
        (positive_inc(env, a, stat!("ActionSpeed")), positive_inc(env, a, stat!("TemporalChainsActionSpeed")))
    } else {
        (inc(env, a, &[stat!("ActionSpeed")]), inc(env, a, &[stat!("TemporalChainsActionSpeed")]))
    };
    let mut m = 1.0 + ((-misc(env, "TemporalChainsEffectCap", 75.0)).max(chains) + speed) / 100.0;
    m = m.max(minimum / 100.0);
    if let Some(r) = max_mod(env, a, stat!("MaximumActionSpeedReduction")) {
        m = m.min((100.0 - r) / 100.0);
    }
    m
}

/// `modDB:SumPositiveValues("INC", nil, name)`.
fn positive_inc(env: &Env, a: ActorId, stat: StatId) -> f64 {
    let q = env.query(a);
    env.actor(a).mods.list(stat).iter().filter(|m| m.kind == ModKind::Inc).filter_map(|m| q.value(m)).filter(|v| *v > 0.0).sum()
}

pub struct Movement;

impl Module for Movement {
    fn name(&self) -> &'static str {
        "movement"
    }
    fn reads(&self) -> &'static [&'static str] {
        // Modificadores de movimento "por" atributo ou carga leem estas saídas.
        &["Str", "Dex", "Int", "Life", "Mana"]
    }
    fn writes(&self) -> &'static [&'static str] {
        &["ActionSpeedMod", "MovementSpeedMod", "EffectiveMovementSpeedMod"]
    }
    fn setup(&self, env: &mut Env) {
        // calcs.initModDB: Maimed, Hindered, Sprinting e Tailwind.
        let ms = StatId::of("MovementSpeed");
        let cond = |value: f64, name: &str| {
            let mut m = Mod::new(ms, ModKind::Inc, value, "Base");
            m.when = vec![Cond::Flag(StatId::of(name))];
            m
        };
        let mut tailwind = Mod::new(ms, ModKind::Inc, 1.0, "Base");
        tailwind.per = Some(Per { stat: StatId::of("Multiplier:Tailwind"), div: 1.0, limit: Some(10.0) });
        let player = env.player;
        for m in [cond(-30.0, "Maimed"), cond(-30.0, "Hindered"), cond(50.0, "Sprinting"), tailwind] {
            env.add_mod(player, m);
        }
    }
    fn run(&self, env: &mut Env, a: ActorId) {
        let action = action_speed_mod(env, a);
        env.set(a, stat!("ActionSpeedMod"), action);
        let ms = stat!("MovementSpeed");
        let mut movement = match over(env, a, &[ms]) {
            Some(v) => v,
            None if flag(env, a, stat!("MovementSpeedEqualHighestLinkedPlayers")) => {
                env.note_unmodelled("Defence", "MovementSpeedEqualHighestLinkedPlayers: velocidade de movimento de outro jogador (party) não existe no motor");
                return;
            }
            None => round_dec((1.0 + base(env, a, &[ms])) * modf(env, a, &[ms]), 3),
        };
        if flag(env, a, stat!("MovementSpeedCannotBeBelowBase")) {
            movement = movement.max(1.0);
        }
        env.set(a, stat!("MovementSpeedMod"), movement);
        env.set(a, stat!("EffectiveMovementSpeedMod"), round_dec(movement * action, 3));
    }
}
