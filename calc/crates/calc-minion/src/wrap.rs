//! Os módulos de `calc-defence` rodando nos atores de minion. No PoB é a mesma `calcs.defence(env, env.minion)` que
//! roda para o jogador (`Modules/CalcPerform.lua`, fim de `calcs.perform`); aqui cada módulo de defesa ganha um
//! par que vale para `ActorKind::Minion`, com os mesmos `reads`/`writes`.
use crate::BASE_UNKNOWN;
use calc_core::{ActorId, ActorKind, Env, Module, StatId};
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

/// Módulos de defesa que valem para um minion cuja base é desconhecida (Squire): só o que não depende de vida,
/// armadura e evasão de base. O movimento é um multiplicador (1 = velocidade normal dele).
const WITHOUT_BASE: [&str; 2] = ["resistances", "movement"];

/// Só entra o que foi conferido contra `mainOutput.Minion` do PoB: casos `50-minion-*` e `52-minion3-defesas-*`, e a
/// varredura `tools/minion/sweep.py` (todas as gems que invocam, 45 espectros e 12 feras, config padrão: todos os
/// campos escritos por estes módulos iguais aos do PoB). `calcs.defence(env, env.minion)` roda inteiro no PoB.
/// Fora: `defence-inherent`, `flasks`, `flask-stats` (inerentes e frascos são do jogador).
const CHECKED: [&str; 10] = [
    "resistances", "spirit-reservation", "primary-defences", "block-avoidance", "conditional-multipliers", "recovery", "self-debuffs", "movement", "damage-taken", "ehp",
];

struct OnMinion {
    inner: Box<dyn Module>,
    name: &'static str,
    /// Os `reads` do módulo de defesa mais `MinionReady`.
    reads: &'static [&'static str],
}

/// `reads` do par: criado uma vez por módulo.
fn static_reads(inner: &dyn Module) -> &'static [&'static str] {
    static READS: OnceLock<Mutex<HashMap<&'static str, &'static [&'static str]>>> = OnceLock::new();
    let mut reads = READS.get_or_init(Default::default).lock().unwrap();
    reads.entry(inner.name()).or_insert_with(|| {
        let mut list: Vec<&'static str> = inner.reads().to_vec();
        list.push(crate::pools::READY);
        Box::leak(list.into_boxed_slice())
    })
}

/// Nome `'static` do par ("minion:resistances"): criado uma vez por nome, não a cada pipeline.
fn static_name(inner: &'static str) -> &'static str {
    static NAMES: OnceLock<Mutex<HashMap<&'static str, &'static str>>> = OnceLock::new();
    let mut names = NAMES.get_or_init(Default::default).lock().unwrap();
    names.entry(inner).or_insert_with(|| Box::leak(format!("minion:{inner}").into_boxed_str()))
}

impl Module for OnMinion {
    fn name(&self) -> &'static str {
        self.name
    }
    fn reads(&self) -> &'static [&'static str] {
        self.reads
    }
    fn writes(&self) -> &'static [&'static str] {
        self.inner.writes()
    }
    fn applies_to(&self, kind: ActorKind) -> bool {
        kind == ActorKind::Minion
    }
    // O `setup` do módulo de defesa é do jogador e já rodou pelo próprio módulo: aqui não roda de novo.
    fn run(&self, env: &mut Env, actor: ActorId) {
        let unknown = env.actor(actor).conditions.contains(&StatId::of(BASE_UNKNOWN));
        if unknown && !WITHOUT_BASE.contains(&self.inner.name()) {
            return;
        }
        self.inner.run(env, actor);
        if self.inner.name() == "damage-taken" {
            minion_stun_duration(env, actor);
        }
    }
}

/// `calcs.defence` (Modules/CalcDefence.lua, "Stun"): num minion a duração de base do stun não é a do jogador:
/// `actor == env.minion and (modDB:Override(nil, "StunDuration") or data.misc.MinionBaseStunDuration) or
/// data.misc.StunBaseDuration`. O módulo de defesa usa a do jogador; aqui `StunDuration` e `BlockDuration` são
/// refeitos com a base de minion. Sem a constante nos dados os dois campos saem da saída (não ficam com a do jogador).
fn minion_stun_duration(env: &mut Env, a: ActorId) {
    let (duration, block) = (StatId::of("StunDuration"), StatId::of("BlockDuration"));
    if env.get(a, StatId::of("StunAvoidChance")).is_none_or(|v| v >= 100.0) || env.get(a, duration).is_none() {
        return;
    }
    let base = env.actor(a).mods.override_value(duration, &env.query(a)).or_else(|| {
        let v = calc_offence::db::misc(env, "MinionBaseStunDuration", f64::NAN);
        (!v.is_nan()).then_some(v)
    });
    let Some(base) = base else {
        let out = &mut env.actor_mut(a).output;
        out.remove(&duration);
        out.remove(&block);
        env.note_unmodelled("Minion", "MinionBaseStunDuration fora de monster.json: StunDuration e BlockDuration do minion não escritos");
        return;
    };
    let tick = calc_offence::db::misc(env, "ServerTickRate", 1.0 / 0.033);
    let inc = |stat: &str| env.sum(a, StatId::of(stat), calc_core::ModKind::Inc);
    let longer = 1.0 + inc("StunDuration") / 100.0;
    let recovery = 1.0 + inc("StunRecovery") / 100.0;
    let block_recovery = 1.0 + (inc("StunRecovery") + inc("BlockRecovery")) / 100.0;
    env.set(a, duration, (base * longer / recovery * tick).ceil() / tick);
    env.set(a, block, (base * longer / block_recovery * tick).ceil() / tick);
}

pub fn defence_on_minions() -> Vec<Box<dyn Module>> {
    calc_defence::modules()
        .into_iter()
        .filter(|m| CHECKED.contains(&m.name()))
        .map(|inner| {
            let name = static_name(inner.name());
            let reads = static_reads(inner.as_ref());
            Box::new(OnMinion { inner, name, reads }) as Box<dyn Module>
        })
        .collect()
}
