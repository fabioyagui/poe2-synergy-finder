//! Módulo de cálculo e o pipeline que os ordena.
use crate::{ActorId, ActorKind, Env};

/// Uma parte do cálculo. Mecânica nova = módulo novo, sem tocar nos outros.
pub trait Module: Send + Sync {
    fn name(&self) -> &'static str;

    /// Saídas (nomes de stat) que este módulo lê de `Env::get`. Define a ordem.
    fn reads(&self) -> &'static [&'static str] {
        &[]
    }

    /// Saídas que este módulo escreve com `Env::set`.
    fn writes(&self) -> &'static [&'static str];

    /// Em que tipo de ator roda. Padrão: só no jogador.
    fn applies_to(&self, kind: ActorKind) -> bool {
        kind == ActorKind::Player
    }

    /// Antes de qualquer cálculo: acrescenta modificadores e atores (itens, skills, minions).
    fn setup(&self, _env: &mut Env) {}

    fn run(&self, env: &mut Env, actor: ActorId);
}

pub struct Pipeline {
    modules: Vec<Box<dyn Module>>,
}

impl Pipeline {
    /// Ordena para que quem escreve um stat rode antes de quem o lê. Erro se houver ciclo.
    pub fn new(modules: Vec<Box<dyn Module>>) -> Result<Pipeline, String> {
        let n = modules.len();
        let mut done = vec![false; n];
        let mut order = Vec::with_capacity(n);
        while order.len() < n {
            let next = (0..n).find(|&i| {
                !done[i]
                    && (0..n).all(|j| {
                        j == i || done[j] || !modules[j].writes().iter().any(|w| modules[i].reads().contains(w))
                    })
            });
            match next {
                Some(i) => {
                    done[i] = true;
                    order.push(i);
                }
                None => {
                    let stuck: Vec<_> = (0..n).filter(|&i| !done[i]).map(|i| modules[i].name()).collect();
                    return Err(format!("ciclo entre módulos: {}", stuck.join(", ")));
                }
            }
        }
        let mut slots: Vec<Option<Box<dyn Module>>> = modules.into_iter().map(Some).collect();
        Ok(Pipeline { modules: order.into_iter().map(|i| slots[i].take().unwrap()).collect() })
    }

    pub fn names(&self) -> Vec<&'static str> {
        self.modules.iter().map(|m| m.name()).collect()
    }

    /// `setup` de todos, depois o cálculo: inimigo, jogador, minions (cada módulo nos atores a que se aplica).
    pub fn run(&self, env: &mut Env) {
        for m in &self.modules {
            m.setup(env);
        }
        // Flags `Condition:<X>` sem condição própria viram condição do ator (`ModDB:GetCondition` do PoB), para os
        // módulos que testam `Actor::conditions` direto. As condicionais valem nas consultas (`Query::value_in`).
        for a in env.actors.iter_mut() {
            let on = a.mods.unconditional_conditions();
            a.conditions.extend(on);
        }
        let mut actors = vec![env.enemy, env.player];
        actors.extend(env.minions.iter().copied());
        for id in actors {
            let kind = env.actor(id).kind;
            for m in &self.modules {
                if m.applies_to(kind) {
                    m.run(env, id);
                }
            }
        }
    }
}
