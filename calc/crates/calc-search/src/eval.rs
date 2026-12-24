//! Avaliação: um cálculo do motor sem o registro de leitura, e a leitura direta dos campos pedidos.
use calc_engine::calc_core::{build_env, Build, Env, GameData, ModKind, Module, Pipeline, StatId};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Instant;

pub struct Field {
    pub name: String,
    id: StatId,
    minion: bool,
}

pub struct Engine {
    pub data: Arc<GameData>,
    pub pipeline: Pipeline,
    pub fields: Vec<Field>,
    full: bool,
}

/// Os mesmos números de `calc_engine::calculate`, sem `note_unread`/`tidy` (que só escrevem `unmodelled`).
impl Engine {
    pub fn new(data: Arc<GameData>, fields: &[String]) -> Result<Engine, String> {
        let fields: Vec<Field> = fields
            .iter()
            .map(|f| {
                let (minion, name) = match f.strip_prefix("minion:") {
                    Some(n) => (true, n),
                    None => (false, f.as_str()),
                };
                Field { name: f.clone(), id: StatId::of(name), minion }
            })
            .collect();
        let full = fields.iter().any(|f| f.name.starts_with("Full"));
        Ok(Engine { data, pipeline: calc_engine::pipeline()?, fields, full })
    }

    pub fn env(&self, mut build: Build) -> Result<Env, String> {
        let granted = calc_items::granted_passives(&self.data, &build);
        build.passives.extend(granted);
        let mut env = build_env(self.data.clone(), build)?;
        env.track_reads = false;
        self.pipeline.run(&mut env);
        if self.full {
            let full = calc_offence::full_dps(&env, |other| {
                let mut e = build_env(self.data.clone(), other)?;
                e.track_reads = false;
                self.pipeline.run(&mut e);
                Ok(e)
            });
            calc_offence::write_full_dps(&mut env, full);
        }
        Ok(env)
    }

    /// Campo do jogador, ou a soma dos minions (valor × quantidade) com `minion:`. Ausente = `None`, nunca zero.
    pub fn field(&self, env: &Env, i: usize) -> Option<f64> {
        let f = &self.fields[i];
        if !f.minion {
            return env.get(env.player, f.id);
        }
        let v: Vec<f64> = env.minions.iter().filter_map(|&m| env.get(m, f.id).map(|v| v * env.actor(m).count as f64)).collect();
        (!v.is_empty()).then(|| v.iter().sum())
    }

    /// Campo principal; ausente ou não finito vira NaN (a peça não é ordenada por ele).
    pub fn main(&self, build: Build) -> f64 {
        self.env(build).ok().and_then(|e| self.field(&e, 0)).filter(|v| v.is_finite()).unwrap_or(f64::NAN)
    }
}

/// O que outra peça poderia ler: saídas, condições, tipos da skill e flags de todos os atores.
pub fn state(env: &Env) -> HashMap<(usize, StatId, u8), u64> {
    let mut out = HashMap::new();
    for (i, a) in env.actors.iter().enumerate() {
        out.extend(a.output.iter().map(|(k, v)| ((i, *k, 0u8), v.to_bits())));
        out.extend(a.conditions.iter().map(|k| ((i, *k, 1u8), 1)));
        for s in a.mods.stats() {
            let flags = a.mods.peek(s).iter().filter(|m| m.kind == ModKind::Flag && m.when.is_empty()).count();
            if flags > 0 {
                out.insert((i, s, 2u8), 1);
            }
        }
    }
    out.extend(env.skill_types.iter().map(|t| ((usize::MAX, StatId::of(t), 3u8), 1)));
    out
}

/// Tempo médio (microssegundos) de cada fase de um cálculo, da mais cara para a mais barata.
pub fn profile(engine: &Engine, build: &Build, rounds: u32) -> Vec<(String, f64)> {
    let mut all: Vec<Box<dyn Module>> = calc_base::modules();
    all.extend(calc_items::modules());
    all.extend(calc_defence::modules());
    all.extend(calc_offence::modules());
    all.extend(calc_minion::modules());
    all.extend(calc_buffs::modules());
    let order = engine.pipeline.names();
    all.sort_by_key(|m| order.iter().position(|n| *n == m.name()));
    let mut t: HashMap<String, f64> = HashMap::new();
    let mut lap = |name: String, start: Instant| *t.entry(name).or_default() += start.elapsed().as_secs_f64() * 1e6 / rounds as f64;
    for _ in 0..rounds {
        let s = Instant::now();
        let mut b = build.clone();
        lap("clone da build".into(), s);
        let s = Instant::now();
        let granted = calc_items::granted_passives(&engine.data, &b);
        b.passives.extend(granted);
        lap("granted_passives".into(), s);
        let s = Instant::now();
        let Ok(mut env) = build_env(engine.data.clone(), b) else { return Vec::new() };
        env.track_reads = false;
        lap("build_env (árvore)".into(), s);
        for m in &all {
            let s = Instant::now();
            m.setup(&mut env);
            lap(format!("setup {}", m.name()), s);
        }
        for a in env.actors.iter_mut() {
            let on = a.mods.unconditional_conditions();
            a.conditions.extend(on);
        }
        let mut actors = vec![env.enemy, env.player];
        actors.extend(env.minions.iter().copied());
        for id in actors {
            let kind = env.actor(id).kind;
            for m in all.iter().filter(|m| m.applies_to(kind)) {
                let s = Instant::now();
                m.run(&mut env, id);
                lap(format!("run {}", m.name()), s);
            }
        }
        let s = Instant::now();
        drop(env);
        lap("drop do Env".into(), s);
    }
    let mut v: Vec<_> = t.into_iter().collect();
    v.sort_by(|a, b| b.1.total_cmp(&a.1));
    v
}
