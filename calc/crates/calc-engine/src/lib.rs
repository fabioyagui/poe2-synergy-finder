//! Junta as partes: é o que a linha de comando, o WASM e os testes chamam.
use calc_core::{build_env, Build, Env, GameData, Pipeline};
use std::collections::BTreeMap;
use std::sync::Arc;

pub use calc_core;

/// Todos os módulos de todas as partes, já ordenados.
pub fn pipeline() -> Result<Pipeline, String> {
    let mut modules = calc_base::modules();
    modules.extend(calc_items::modules());
    modules.extend(calc_defence::modules());
    modules.extend(calc_offence::modules());
    modules.extend(calc_minion::modules());
    modules.extend(calc_buffs::modules());
    Pipeline::new(modules)
}

pub struct Calc {
    pub env: Env,
}

impl Calc {
    /// Saída do jogador, com os nomes de campo do PoB (Life, Mana, TotalDPS...).
    pub fn player(&self) -> BTreeMap<String, f64> {
        self.env.output_of(self.env.player)
    }

    /// Saída de cada minion/companion, na ordem em que foram criados: (nome, quantidade, saída).
    pub fn minions(&self) -> Vec<(String, u32, BTreeMap<String, f64>)> {
        self.env
            .minions
            .iter()
            .map(|&id| (self.env.actor(id).name.clone(), self.env.actor(id).count, self.env.output_of(id)))
            .collect()
    }
}

pub fn calculate(data: Arc<GameData>, mut build: Build, pipeline: &Pipeline) -> Result<Calc, String> {
    // Amuleto ungido e uniques que alocam um notável: o nó entra na árvore antes de tudo, como no PoB.
    let granted = calc_items::granted_passives(&data, &build);
    build.passives.extend(granted);
    let mut env = build_env(data.clone(), build)?;
    pipeline.run(&mut env);
    // Acréscimo da parte Ataque 3: Full DPS (`calcs.calcFullDPS`), um cálculo inteiro por grupo marcado.
    let full = calc_offence::full_dps(&env, |other| {
        let mut e = build_env(data.clone(), other)?;
        e.track_reads = false;
        pipeline.run(&mut e);
        Ok(e)
    });
    calc_offence::write_full_dps(&mut env, full);
    env.note_unread();
    env.unmodelled.sort();
    env.unmodelled.dedup();
    Ok(Calc { env })
}

/// Uma linha do detalhamento: o modificador como está no banco e o que ele valeu na consulta.
#[derive(Clone, Debug)]
pub struct BreakdownLine {
    pub modifier: calc_core::Mod,
    /// Valor efetivo (com o "por X" aplicado); `None` quando alguma condição não valeu.
    pub effective: Option<f64>,
}

/// De onde vem um número: parcelas de `base × (1 + inc/100) × more` e cada modificador do stat.
/// A consulta usa o estado final do ator; um módulo que leu o stat antes de outro escrever pode ter visto menos.
#[derive(Clone, Debug)]
pub struct Breakdown {
    pub stat: String,
    pub base: f64,
    pub inc: f64,
    /// Produto dos `more` (1.0 sem nenhum).
    pub more: f64,
    pub override_value: Option<f64>,
    /// `ModDb::total`, sem arredondar.
    pub total: f64,
    /// O que algum módulo gravou na saída com este nome; `None` = nenhum módulo escreveu.
    pub output: Option<f64>,
    pub lines: Vec<BreakdownLine>,
}

impl Calc {
    /// Detalhamento de um stat de um ator (acréscimo da parte Interface).
    pub fn breakdown(&self, actor: calc_core::ActorId, stat: &str) -> Breakdown {
        use calc_core::{ModKind, StatId};
        let id = StatId::of(stat);
        let a = self.env.actor(actor);
        let q = self.env.query(actor);
        Breakdown {
            stat: stat.to_string(),
            base: a.mods.sum(id, ModKind::Base, &q),
            inc: a.mods.sum(id, ModKind::Inc, &q),
            more: a.mods.more(id, &q),
            override_value: a.mods.override_value(id, &q),
            total: a.mods.total(id, &q),
            output: a.output.get(&id).copied(),
            lines: a.mods.peek(id).iter().map(|m| BreakdownLine { modifier: m.clone(), effective: q.value_in(m, Some(&a.mods)) }).collect(),
        }
    }

    /// Nomes, em ordem, de todos os stats do ator que têm modificadores (com ou sem saída calculada).
    pub fn stats_with_mods(&self, actor: calc_core::ActorId) -> Vec<String> {
        let mut names: Vec<String> = self.env.actor(actor).mods.stats().map(|s| s.name()).collect();
        names.sort();
        names
    }
}
