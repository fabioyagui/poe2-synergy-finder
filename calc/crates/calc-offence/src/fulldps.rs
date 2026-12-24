//! Full DPS: a soma das skills marcadas `includeInFullDPS` (PoB `Modules/Calcs.lua`, `calcs.calcFullDPS` e
//! `mergeFullDPSPass`; a contagem de cada skill é `calcs.getActiveSkillCount`, em `CalcDefence.lua`).
//!
//! O PoB refaz o cálculo inteiro com cada skill marcada como skill principal, colhe os campos de DPS da saída e junta:
//! `TotalDPS × contagem` somado; Bleed, Ignite, Burning Ground, Poison, Gas Cloud e Caustic Ground pelo maior;
//! Impale e Necrotic Poison somados com a contagem; Decay somado; `TotalDot` somado (com a contagem se o dano ao longo
//! do tempo da skill acumula); o total de dano ao longo do tempo preso a `DotDpsCap`; Culling Strike por cima de tudo.
//! Aqui fica a junção e o roteiro; quem roda cada cálculo é `calc_engine::calculate`, que passa a função.
//! Path of Building Community, licença MIT.
use calc_core::{stat, Build, Env, StatId};

/// O que o PoB colhe da saída de um ator (`harvestFields` + `captureFields`).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Harvest {
    pub total_dps: Option<f64>,
    pub bleed: Option<f64>,
    pub ignite: Option<f64>,
    pub burning_ground: Option<f64>,
    pub poison: Option<f64>,
    pub gas_cloud_poison: Option<f64>,
    pub necrotic_poison: Option<f64>,
    pub caustic_ground: Option<f64>,
    pub impale: Option<f64>,
    pub decay: Option<f64>,
    pub total_dot: Option<f64>,
    pub cull_multiplier: Option<f64>,
    /// `skillFlags.DotCanStack` da skill medida: o `TotalDot` conta uma vez por cópia.
    pub dot_can_stack: bool,
}

/// Uma linha da lista de skills do Full DPS (`fullDPS.skills`): nome, DPS e contagem.
#[derive(Clone, Debug, PartialEq)]
pub struct FullDpsLine {
    pub name: String,
    pub dps: f64,
    pub count: u32,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct FullDps {
    /// `output.FullDPS` (`fullDPS.combinedDPS`).
    pub combined: f64,
    /// `output.FullDotDPS` (`fullDPS.TotalDotDPS`).
    pub total_dot: f64,
    pub skills: Vec<FullDpsLine>,
    /// Avisos do que ficou fora da soma; com algum, `write` não grava valor (soma incompleta não é resultado).
    pub missing: Vec<String>,
    /// Avisos dos cálculos das outras skills (o que cada uma não modela), já com o grupo no texto.
    pub notes: Vec<(String, String)>,
}

/// Colhe os campos de DPS da saída do jogador depois de um cálculo.
pub fn harvest(env: &Env) -> Harvest {
    let out = &env.actor(env.player).output;
    let get = |id: StatId| out.get(&id).copied();
    let mut h = Harvest {
        total_dps: get(stat!("TotalDPS")),
        bleed: get(stat!("BleedDPS")),
        ignite: get(stat!("IgniteDPS")),
        burning_ground: get(stat!("BurningGroundDPS")),
        poison: get(stat!("PoisonDPS")),
        caustic_ground: get(stat!("CausticGroundDPS")),
        impale: get(stat!("ImpaleDPS")),
        decay: get(stat!("DecayDPS")),
        total_dot: get(stat!("TotalDot")),
        cull_multiplier: get(stat!("CullMultiplier")),
        dot_can_stack: get(stat!("SkillFlag.DotCanStack")).is_some_and(|v| v != 0.0),
        ..Harvest::default()
    };
    // captureFields: com Gas Cloud ou Necrotic Poison, o PoisonDPS muda de coluna.
    if get(stat!("GasCloudPoison")).is_some_and(|v| v != 0.0) {
        h.gas_cloud_poison = h.poison.take();
    } else if get(stat!("NecroticPoison")).is_some_and(|v| v != 0.0) {
        h.necrotic_poison = h.poison.take();
    }
    h
}

#[derive(Default)]
struct Acc {
    combined: f64,
    bleed: f64,
    ignite: f64,
    burning_ground: f64,
    poison: f64,
    gas_cloud_poison: f64,
    necrotic_poison: f64,
    caustic_ground: f64,
    impale: f64,
    decay: f64,
    dot: f64,
    culling: f64,
}

/// Junta as skills colhidas (`mergeFullDPSPass` e o fecho de `calcFullDPS`). `dot_cap` = `data.misc.DotDpsCap`.
pub fn merge(skills: &[(String, u32, Harvest)], dot_cap: f64) -> FullDps {
    let mut acc = Acc::default();
    let mut lines = Vec::new();
    let max = |slot: &mut f64, value: Option<f64>| {
        if let Some(v) = value {
            if v > *slot {
                *slot = v;
            }
        }
    };
    for (name, count, h) in skills {
        let n = *count as f64;
        if let Some(dps) = h.total_dps.filter(|d| *d > 0.0) {
            lines.push(FullDpsLine { name: name.clone(), dps, count: *count });
            acc.combined += dps * n;
        }
        max(&mut acc.bleed, h.bleed);
        max(&mut acc.ignite, h.ignite);
        max(&mut acc.burning_ground, h.burning_ground);
        max(&mut acc.poison, h.poison);
        max(&mut acc.gas_cloud_poison, h.gas_cloud_poison);
        if let Some(v) = h.necrotic_poison.filter(|v| *v > 0.0) {
            acc.necrotic_poison += v * n;
        }
        max(&mut acc.caustic_ground, h.caustic_ground);
        if let Some(v) = h.impale.filter(|v| *v > 0.0) {
            acc.impale += v * n;
        }
        if let Some(v) = h.decay.filter(|v| *v > 0.0) {
            acc.decay += v;
        }
        if let Some(v) = h.cull_multiplier.filter(|v| *v > 1.0 && *v > acc.culling) {
            acc.culling = v;
        }
        if let Some(v) = h.total_dot.filter(|v| *v > 0.0) {
            acc.dot += v * if h.dot_can_stack { n } else { 1.0 };
        }
    }
    let mut total_dot = 0.0;
    let mut combined = acc.combined;
    let mut line = |name: &str, dps: f64| lines.push(FullDpsLine { name: name.to_string(), dps, count: 1 });
    // A ordem das parcelas é a do PoB (a soma em ponto flutuante depende dela).
    for (name, v) in [
        ("Best Bleed DPS", acc.bleed),
        ("Best Ignite DPS", acc.ignite),
        ("Best Burning Ground DPS", acc.burning_ground),
        ("Best Poison DPS", acc.poison),
        ("Best Gas Cloud DPS", acc.gas_cloud_poison),
        ("Necrotic Poison DPS", acc.necrotic_poison),
        ("Best Caustic Ground DPS", acc.caustic_ground),
    ] {
        if v > 0.0 {
            line(name, v);
            total_dot += v;
        }
    }
    if acc.impale > 0.0 {
        line("Full Impale DPS", acc.impale);
        combined += acc.impale;
    }
    if acc.decay > 0.0 {
        line("Full Decay DPS", acc.decay);
        total_dot += acc.decay;
    }
    if acc.dot > 0.0 {
        line("Full DoT DPS", acc.dot);
        total_dot += acc.dot;
    }
    total_dot = total_dot.min(dot_cap);
    combined += total_dot;
    if acc.culling > 0.0 {
        let culling = combined * (acc.culling - 1.0);
        line("Full Culling DPS", culling);
        combined += culling;
    }
    FullDps { combined, total_dot, skills: lines, missing: Vec::new(), notes: Vec::new() }
}

/// Faz o Full DPS de `main` (o cálculo da skill principal, já pronto). `run` refaz o cálculo inteiro com outra build
/// (a mesma, com outro grupo como principal); o grupo principal com a mesma parte reaproveita `main`.
pub fn full_dps(main: &Env, mut run: impl FnMut(Build) -> Result<Env, String>) -> FullDps {
    let build = &*main.build;
    let mut harvested: Vec<(String, u32, Harvest)> = Vec::new();
    let mut missing = Vec::new();
    let mut notes = Vec::new();
    // O PoB percorre a lista de skills ativas, que segue a ordem dos grupos.
    let mut entries: Vec<&calc_core::FullDpsGroup> = build.full_dps.iter().collect();
    entries.sort_by_key(|e| e.group);
    entries.dedup_by_key(|e| e.group);
    for entry in entries {
        let Some(group) = build.skills.get(entry.group.max(1) as usize - 1) else {
            missing.push(format!("grupo {} marcado para o Full DPS não existe na build", entry.group));
            continue;
        };
        // Grupo desligado não entra na lista de skills ativas do PoB.
        if !group.enabled {
            continue;
        }
        let actives = active_gems(main, group);
        if actives.is_empty() {
            continue;
        }
        if actives.len() > 1 {
            // No PoB cada skill ativa do grupo entra na soma; a build mede uma skill ativa por grupo.
            missing.push(format!("grupo {}: {} skills ativas no grupo, o motor mede uma por grupo", entry.group, actives.len()));
            continue;
        }
        let is_main = entry.group == build.main.group.max(1);
        let chosen = entry.part.unwrap_or(if is_main { build.main.part } else { 1 }).max(1);
        // Cada skill ativa da gem é uma skill da lista do PoB (a colocação e o tiro de uma balista): a escolhida vai
        // com a parte pedida, as outras com o primeiro statSet.
        for (name, part) in gem_parts(main, &actives[0], chosen) {
            let h = if is_main && part == build.main.part.max(1) {
                if minion_skill(main) {
                    missing.push(format!("grupo {} ({name}): dano de minion não somado ao Full DPS", entry.group));
                    continue;
                }
                harvest(main)
            } else {
                let mut other = build.clone();
                other.main = calc_core::MainSkill { group: entry.group, part };
                other.full_dps.clear();
                match run(other) {
                    Ok(env) => {
                        if minion_skill(&env) {
                            missing.push(format!("grupo {} ({name}): dano de minion não somado ao Full DPS", entry.group));
                            continue;
                        }
                        for u in &env.unmodelled {
                            // Só o que é da skill daquele cálculo: o resto já está nos avisos do cálculo principal.
                            if !main.unmodelled.iter().any(|m| m.source == u.source && m.what == u.what) {
                                notes.push((u.source.clone(), format!("Full DPS, grupo {}: {}", entry.group, u.what)));
                            }
                        }
                        harvest(&env)
                    }
                    Err(e) => {
                        missing.push(format!("grupo {} ({name}): {e}", entry.group));
                        continue;
                    }
                }
            };
            harvested.push((name, entry.count.max(1), h));
        }
    }
    let cap = crate::db::misc(main, "DotDpsCap", 35791394.0);
    let mut out = merge(&harvested, cap);
    out.missing = missing;
    out.notes = notes;
    out
}

/// Grava `FullDPS` e `FullDotDPS` no jogador. Com parte da soma de fora, nenhum valor é gravado: fica o aviso.
pub fn write(env: &mut Env, full: FullDps) {
    for (source, what) in &full.notes {
        env.note_unmodelled(source, what);
    }
    if !full.missing.is_empty() {
        for what in &full.missing {
            env.note_unmodelled("Full DPS", what);
        }
        env.note_unmodelled("Full DPS", "FullDPS e FullDotDPS sem valor: parte das skills marcadas não foi somada");
        return;
    }
    let player = env.player;
    let out = &mut env.actor_mut(player).output;
    out.insert(stat!("FullDPS"), full.combined);
    out.insert(stat!("FullDotDPS"), full.total_dot);
}

/// (nome, parte) de cada skill ativa da gem, na ordem do PoB.
fn gem_parts(env: &Env, gem: &str, chosen: u32) -> Vec<(String, u32)> {
    let effect = env.data.skill(gem).map(|s| s.id.clone()).or_else(|| {
        let named = env.data.skills.gems_named(gem);
        named.iter().map(|g| &g.granted_effect_id).find(|id| env.data.skill(id).is_some_and(|s| !s.support)).cloned()
    });
    let actives = effect.map_or(Vec::new(), |id| calc_core::gem_actives(&env.data, gem, &id));
    let Some((_, _, chosen_at)) = calc_core::resolve_part(&actives, chosen) else { return vec![(gem.to_string(), chosen)] };
    let mut before = 0;
    let mut out = Vec::new();
    for (i, s) in actives.iter().enumerate() {
        let part = if before == chosen_at { chosen } else { before as u32 + 1 };
        out.push((if i == 0 { gem.to_string() } else { s.name.clone() }, part));
        before += s.stat_sets.len().max(1);
    }
    out
}

/// Nomes das gems de skill ativa ligadas do grupo.
fn active_gems(env: &Env, group: &calc_core::SkillGroup) -> Vec<String> {
    group
        .gems
        .iter()
        .filter(|g| g.enabled)
        .filter(|g| {
            env.data.skill(&g.name).map(|s| !s.support).unwrap_or_else(|| {
                env.data.skills.gems_named(&g.name).iter().filter_map(|gem| env.data.skill(&gem.granted_effect_id)).any(|s| !s.support)
            })
        })
        .map(|g| g.name.clone())
        .collect()
}

/// A skill medida invoca minions: no PoB a saída do minion entra na soma (não portado aqui).
fn minion_skill(env: &Env) -> bool {
    !env.minions.is_empty() && (env.skill_types.contains("Minion") || env.skill_types.contains("CreatesMinion"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn h(total: f64) -> Harvest {
        Harvest { total_dps: Some(total), ..Harvest::default() }
    }

    #[test]
    fn soma_com_contagem_e_maior_ailment() {
        let a = Harvest { ignite: Some(5.0), ..h(100.0) };
        let b = Harvest { ignite: Some(8.0), bleed: Some(2.0), ..h(10.0) };
        let full = merge(&[("A".into(), 2, a), ("B".into(), 1, b)], 1e9);
        assert_eq!(full.total_dot, 10.0);
        assert_eq!(full.combined, 220.0);
    }

    #[test]
    fn total_dot_conta_copias_so_se_acumula() {
        let one = Harvest { total_dot: Some(7.0), ..Harvest::default() };
        let stacks = Harvest { total_dot: Some(7.0), dot_can_stack: true, ..Harvest::default() };
        assert_eq!(merge(&[("A".into(), 3, one)], 1e9).combined, 7.0);
        assert_eq!(merge(&[("A".into(), 3, stacks)], 1e9).combined, 21.0);
    }

    #[test]
    fn culling_por_cima_e_teto_do_dot() {
        let a = Harvest { cull_multiplier: Some(1.1), total_dot: Some(50.0), ..h(100.0) };
        let full = merge(&[("A".into(), 1, a)], 20.0);
        assert_eq!(full.total_dot, 20.0);
        assert!((full.combined - 132.0).abs() < 1e-9);
    }

    #[test]
    fn nada_marcado_da_zero() {
        let full = merge(&[], 1e9);
        assert_eq!((full.combined, full.total_dot), (0.0, 0.0));
    }
}
