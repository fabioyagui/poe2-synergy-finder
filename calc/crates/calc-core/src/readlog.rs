//! Registro de leitura: o que foi lido (virou modificador) e nenhum módulo usou tem de aparecer em `unmodelled`.
//!
//! Como funciona: cada stat de um `ModDb` tem uma marca "consultado", ligada por `ModDb::list` (por onde passam
//! `sum`, `more`, `flag`, `total`, `override_value` e quem percorre a lista à mão). No fim do cálculo,
//! `Env::note_unread` percorre os bancos e escreve uma linha por stat que tem modificador e nunca foi consultado.
//!
//! - Condição que não valeu não é "não usado": basta alguém ter perguntado pelo stat.
//! - Modificador com `target` (minion, inimigo) conta como usado em quem o carrega só se alguém o entregou
//!   (`ModDb::for_target`); a cópia entregue é modificador próprio de quem recebe e entra no registro de lá.
//!   Sem minion nenhum na build, os modificadores para minions não têm para quem valer: não é falha.
//! - `EXCEPTIONS`: stats que são só informação para outra parte, cada um com o motivo. Lista curta de propósito.
use crate::{ActorId, ActorKind, Env, Mod, ModDb, StatId, Target, Unmodelled};

/// Prefixo de linha em `unmodelled` (o relatório das builds reais procura por ele).
pub const UNREAD: &str = "lido e não usado";

/// (nome exato ou prefixo terminado em ':', motivo). Só entra aqui o que não é número de cálculo.
pub const EXCEPTIONS: &[(&str, &str)] = &[
    ("ItemAttributeRequirement:", "requisito de atributo de cada item: o módulo item-requirements lê do item, o mod é só registro (CONTRATO, Itens 2)"),
    ("WeaponAttributeRequirement:", "idem, requisito das armas"),
    ("MeleeWeaponAttributeRequirement:", "idem, requisito das armas melee"),
    ("ReservationModelled", "marca da parte Buffs: diz que a reserva das skills já está nos mods Reserved:*"),
    ("All", "marca que o ModParser do PoB põe ao lado de Str, Dex e Int em \"+# to all Attributes\"; nenhum cálculo a lê"),
    ("StrDex", "idem, ao lado de Str e Dex em \"+# to Strength and Dexterity\""),
    ("StrInt", "idem, ao lado de Str e Int"),
    ("DexInt", "idem, ao lado de Dex e Int"),
    ("LootRarity", "raridade dos itens que caem: não entra em nenhum campo de cálculo"),
    ("LootQuantity", "idem, quantidade de itens"),
    ("LightRadius", "só entra no cálculo quando há conversão para área ou magnitude de Ignite"),
    ("GemLevel", "nível da gem que a montagem da skill deixa na lista dela como registro (PoB: skillModList GemLevel); o nível já entrou nos stats"),
    ("GemQuality", "idem, qualidade da gem"),
    ("Multiplier:SupportCount", "contador de supports ligados que a montagem da skill deixa na lista; quem depende dele usa `per` (lê a saída)"),
    ("SmallPassiveSkillEffect", "lido na montagem da árvore (`setup::small_passive_effect`), antes de existir o banco do ator"),
    ("Dummy", "mod vazio que o PoB usa para carregar uma condição ou um texto; não tem valor"),
    // Acréscimo da parte Ataque 4 (2026-12-24): stats que o PoB 0.27.0 também só guarda.
    ("ImpaleEffect", "sem efeito no PoB: CalcOffence.lua:5463 zera ImpaleChance e nada mais a escreve, o bloco de Impale nunca roda"),
    ("LightningCanElectrocution", "sem efeito no PoB: nome gerado pelo ModParser; CalcOffence só consulta <Tipo>CanElectrocute"),
    ("UsesMonsterPower", "sem efeito no PoB: só o ifFlag de ConfigOptions.lua (mostra uma opção na tela)"),
    ("CanPerformSkillWhileMoving", "sem efeito no PoB: marca da skill, nenhum módulo de cálculo a consulta"),
    ("EnemyKnockbackChance", "sem efeito no PoB: só aparece em CalcSections.lua (tela); o cálculo usa a flag Knockback"),
    ("Multiplier:WhirlwindStages", "sem efeito no PoB sozinho: contador da config, só age pela tag Multiplier de outro mod"),
    ("Multiplier:WhirlwindStageAfterFirst", "idem"),
    ("Multiplier:NearbyEnemies", "idem"),
    ("Multiplier:NearbyRareOrUniqueEnemies", "idem"),
    ("Multiplier:RageStack", "idem; com CanGainRage o módulo de Rage lê"),
    // Acréscimo da parte Núcleo e Itens 3 (2026-12-24): contas de pontos e de conjuntos de armas, fora do painel.
    ("ExtraPoints", "sem efeito no cálculo do PoB: Calcs.lua:577 só soma em output.ExtraPoints, que Build.lua usa na contagem de pontos da árvore"),
    ("PassivePointsToWeaponSetPoints", "idem: Calcs.lua:579 e Build.lua:1028, pontos da árvore que viram pontos de conjunto de armas"),
    ("AdditionalWeaponSet", "sem efeito no cálculo do PoB: só ItemsTab.lua:1710 a consulta, para mostrar o terceiro conjunto de armas na tela"),
    ("NonUniqueTimeLostJewelRadius", "lido pelas joias de raio (calc-items, radius.rs) só quando há uma Time-Lost não única encaixada"),
];

/// Fontes de modificador que o próprio motor põe (inerentes da classe, desarmado, config do inimigo): não são
/// leitura da build, então ficar sem leitor (ex.: accuracy de base numa build sem skill de dano) não é falha.
pub const INTERNAL_SOURCES: &[&str] = &["Base", "Unarmed", "Config", "EnemyConfig", "Strength", "Dexterity", "Intelligence", "Unique"];

pub fn exception(name: &str) -> Option<&'static str> {
    EXCEPTIONS.iter().find(|(k, _)| if k.ends_with(':') { name.starts_with(k) } else { name == *k }).map(|(_, why)| *why)
}

fn line(prefix: &str, stat: StatId, mods: &[&Mod], tail: &str) -> Option<Unmodelled> {
    let name = stat.name();
    if exception(&name).is_some() {
        return None;
    }
    let mut sources: Vec<&str> =
        mods.iter().map(|m| m.source.as_str()).filter(|s| !INTERNAL_SOURCES.contains(s)).collect();
    if sources.is_empty() {
        return None;
    }
    let count = sources.len();
    sources.sort();
    sources.dedup();
    let shown = sources.iter().take(4).copied().collect::<Vec<_>>().join(", ");
    let more = if sources.len() > 4 { format!(" e mais {}", sources.len() - 4) } else { String::new() };
    Some(Unmodelled {
        source: sources.first().copied().unwrap_or("").to_string(),
        what: format!("{UNREAD}{prefix}: {name} ({} mod., de {shown}{more}){tail}", count),
    })
}

/// Linhas do registro de leitura de um banco qualquer (ex.: a lista de modificadores de uma skill).
pub fn unread_lines(db: &ModDb, prefix: &str) -> Vec<Unmodelled> {
    let mut out: Vec<Unmodelled> = db.unread().filter_map(|(stat, mods)| line(prefix, stat, &mods, "")).collect();
    out.sort();
    out
}

/// Modificadores cujo valor depende de uma saída (`per`, `percent_of`, limiar) que nenhum módulo escreveu neste
/// ator: valem zero sem ninguém ter decidido isso. Contadores `Multiplier:<X>` ficam de fora: sem a config ou a
/// mecânica que os liga eles valem zero também no PoB.
fn missing_outputs(a: &crate::Actor, prefix: &str) -> Vec<Unmodelled> {
    fn cond_stats(c: &crate::Cond, out: &mut Vec<StatId>) {
        match c {
            crate::Cond::StatAtLeast { stat, .. } | crate::Cond::StatAtMost { stat, .. } => out.push(*stat),
            crate::Cond::Not(inner) => cond_stats(inner, out),
            crate::Cond::Any(list) => list.iter().for_each(|c| cond_stats(c, out)),
            _ => {}
        }
    }
    let mut found: std::collections::BTreeMap<(String, String), Vec<&str>> = Default::default();
    for stat in a.mods.stats() {
        for m in a.mods.peek(stat).iter().filter(|m| m.target == Target::Own && !INTERNAL_SOURCES.contains(&m.source.as_str())) {
            let mut needs: Vec<StatId> = Vec::new();
            if let Some(p) = &m.per {
                needs.push(p.stat);
            }
            if let Some(p) = m.scale.as_ref().and_then(|s| s.percent_of.as_ref()) {
                needs.extend(p.stats.iter().copied());
            }
            m.when.iter().for_each(|c| cond_stats(c, &mut needs));
            for need in needs {
                if !a.output.contains_key(&need) && !need.is_multiplier() {
                    found.entry((need.name(), stat.name())).or_default().push(m.source.as_str());
                }
            }
        }
    }
    found
        .into_iter()
        .map(|((need, stat), mut sources)| {
            sources.sort();
            sources.dedup();
            let shown = sources.iter().take(4).copied().collect::<Vec<_>>().join(", ");
            Unmodelled {
                source: sources[0].to_string(),
                what: format!("{UNREAD}{prefix}: {stat} depende da saída {need}, que nenhum módulo escreveu (de {shown})"),
            }
        })
        .collect()
}

impl Env {
    /// Escreve em `unmodelled` todo modificador cujo stat ninguém consultou (uma linha por ator e stat). Chamado uma
    /// vez, depois de todos os módulos. Com `track_reads` desligado não faz nada.
    pub fn note_unread(&mut self) {
        if !self.track_reads {
            return;
        }
        let mut out = Vec::new();
        let has_minions = !self.minions.is_empty();
        for (i, a) in self.actors.iter().enumerate() {
            let prefix = match a.kind {
                ActorKind::Player => String::new(),
                ActorKind::Enemy => " [inimigo]".to_string(),
                ActorKind::Minion => format!(" [minion {}]", a.name),
            };
            out.extend(unread_lines(&a.mods, &prefix));
            out.extend(missing_outputs(a, &prefix));
            let _ = ActorId(i);
            for (target, who, exists) in [(Target::Minion, "minions", has_minions), (Target::Enemy, "o inimigo", true)] {
                if !exists {
                    continue;
                }
                let tail = format!(": modificador para {who} que ninguém entregou");
                let mut lines: Vec<Unmodelled> =
                    a.mods.undelivered(target).filter_map(|(stat, mods)| line(&prefix, stat, &mods, &tail)).collect();
                lines.sort();
                out.extend(lines);
            }
        }
        self.unmodelled.extend(out);
    }
}

#[cfg(test)]
mod tests {
    use super::exception;

    /// Contas de pontos e de conjuntos de armas não são número do painel (Calcs.lua:577-579, ItemsTab.lua:1710).
    #[test]
    fn pontos_e_conjuntos_de_armas_sao_excecao() {
        for name in ["ExtraPoints", "PassivePointsToWeaponSetPoints", "AdditionalWeaponSet"] {
            assert!(exception(name).is_some(), "{name} devia estar em EXCEPTIONS");
        }
        assert!(exception("ExtraPointsX").is_none());
        assert!(exception("Life").is_none());
    }
}
