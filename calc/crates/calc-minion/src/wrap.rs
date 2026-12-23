//! Os módulos de `calc-defence` rodando nos atores de minion. No PoB é a mesma `calcs.defence(env, env.minion)` que
//! roda para o jogador (`Modules/CalcPerform.lua`, fim de `calcs.perform`); aqui cada módulo de defesa ganha um
//! par que vale para `ActorKind::Minion`, com os mesmos `reads`/`writes`.
use crate::BASE_UNKNOWN;
use calc_core::{ActorId, ActorKind, Env, Module, StatId};
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

/// Módulos de defesa que valem para um minion cuja base é desconhecida (Squire): só o que não depende de vida,
/// armadura e evasão de base.
const WITHOUT_BASE: [&str; 1] = ["resistances"];

/// Só entra o que foi conferido contra `mainOutput.Minion` do PoB (casos `50-minion-*`). Os outros módulos de
/// defesa (bloqueio, recuperação, dano recebido, EHP) leem config e inerentes do jogador; ficam de fora até
/// serem conferidos para minions.
const CHECKED: [&str; 2] = ["resistances", "primary-defences"];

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
    }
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
