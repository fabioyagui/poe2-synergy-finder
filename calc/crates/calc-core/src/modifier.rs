//! Modificador compilado e o banco de modificadores de um ator.
use crate::StatId;
use serde::{Deserialize, Serialize};
use crate::fast::FastSet as HashSet;
use std::sync::atomic::{AtomicBool, Ordering};

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum ModKind {
    /// Soma ao valor base.
    Base,
    /// "increased"/"reduced": percentuais somados entre si.
    Inc,
    /// "more"/"less": percentuais multiplicados entre si.
    More,
    /// Substitui o resultado; o primeiro que vale ganha.
    Override,
    /// Liga uma regra; o valor é ignorado.
    Flag,
}

/// Condição para o modificador valer. Todas as de `Mod::when` têm de ser verdadeiras.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Cond {
    /// Condição ligada no ator ("Shocked", "UsingShield", "FullLife").
    Flag(StatId),
    Not(Box<Cond>),
    /// A skill selecionada tem este tipo ("Attack", "Spell", "Minion").
    SkillType(String),
    /// Um valor já calculado do ator é pelo menos `value`.
    StatAtLeast { stat: StatId, value: f64 },
    /// Um valor já calculado do ator é no máximo `value` (`MultiplierThreshold`/`StatThreshold` com `upper` do PoB).
    StatAtMost { stat: StatId, value: f64 },
    /// O cálculo em curso tem esta `ModFlag` do PoB ("Attack", "Hit", "Melee", "Bow"...): `Query::flags`.
    /// Sem cálculo de skill em curso (Life, atributos) nenhuma vale, como no PoB sem `cfg`.
    ModFlag(String),
    /// O cálculo em curso tem esta `KeywordFlag` do PoB ("Fire", "Minion", "Poison"...): `Query::keywords`.
    Keyword(String),
    /// Pelo menos uma vale (`varList`, `skillTypeList` e `KeywordFlag` sem `MatchAll` do PoB).
    Any(Vec<Cond>),
    /// Condição ligada no inimigo (`ActorCondition` com `actor = "enemy"` do PoB).
    EnemyFlag(StatId),
}

/// Para quem o modificador vale. `Minion` e `Enemy` são o `MinionModifier` e o `EnemyModifier` do PoB: ficam no
/// banco de quem os carrega, não entram nas contas dele (`Query::value` devolve `None`) e quem monta os minions ou
/// o inimigo os copia com `ModDb::for_target`. As condições de `when` são avaliadas em quem recebe.
#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug, Default)]
#[serde(rename_all = "lowercase")]
pub enum Target {
    #[default]
    Own,
    Minion,
    Enemy,
}

impl Target {
    fn is_own(&self) -> bool {
        *self == Target::Own
    }
}

/// "por X": o valor é multiplicado por `floor(saída[stat] / div)`, com teto opcional.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Per {
    pub stat: StatId,
    #[serde(default = "one")]
    pub div: f64,
    #[serde(default)]
    pub limit: Option<f64>,
}

fn one() -> f64 {
    1.0
}

/// Tag `PercentStat` do PoB: o valor vira `ceil(valor × Σ saída[stats] × percent / 100)` ("Add 12% of maximum
/// Energy Shield to your Stun Threshold"). `floor` arredonda o fator para baixo antes; `limit` é o teto do fator.
/// Como no `per`, lê a **saída** do ator: o módulo dono do stat tem de ter rodado antes de quem lê o modificador.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct PercentOf {
    pub stats: Vec<StatId>,
    pub percent: f64,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub floor: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit: Option<f64>,
}

/// Ajustes do valor que o `per` simples não cobre. Aplicados depois do `per`, nesta ordem.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Scale {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub percent_of: Option<PercentOf>,
    /// `limitTotal` do PoB: teto do valor já multiplicado pelo "por X" (o `Per::limit` é teto do contador).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit_total: Option<f64>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Mod {
    pub stat: StatId,
    pub kind: ModKind,
    #[serde(default)]
    pub value: f64,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub when: Vec<Cond>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub per: Option<Per>,
    /// De onde veio ("Base", "Tree:12345", "Item:Weapon 1", "Skill:FallingThunder"): aparece no detalhamento.
    #[serde(default)]
    pub source: String,
    /// Para quem vale; o padrão é o próprio ator.
    #[serde(default, skip_serializing_if = "Target::is_own")]
    pub target: Target,
    /// `PercentStat` e `limitTotal` do PoB (ver `Scale`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scale: Option<Scale>,
}

impl Mod {
    pub fn new(stat: StatId, kind: ModKind, value: f64, source: &str) -> Mod {
        Mod { stat, kind, value, when: Vec::new(), per: None, source: source.to_string(), target: Target::Own, scale: None }
    }
}

/// O que uma consulta enxerga do ator.
pub struct Query<'a> {
    pub conditions: &'a crate::fast::FastSet<StatId>,
    pub skill_types: &'a HashSet<String>,
    pub output: &'a crate::fast::FastMap<StatId, f64>,
    /// `ModFlag` do cálculo em curso (vazio fora do cálculo de uma skill).
    pub flags: &'a HashSet<String>,
    /// `KeywordFlag` do cálculo em curso.
    pub keywords: &'a HashSet<String>,
    /// Condições ligadas no inimigo.
    pub enemy_conditions: &'a crate::fast::FastSet<StatId>,
}

impl Query<'_> {
    /// `db` = o banco em que o modificador está: uma flag `Condition:<X>` desse banco também liga a condição `<X>`
    /// (`ModDB:GetCondition` do PoB). As condições da própria flag são avaliadas sem o banco (sem recursão).
    fn holds(&self, c: &Cond, db: Option<&ModDb>) -> bool {
        match c {
            // A flag do banco é consultada mesmo com a condição já ligada no ator: é o que a marca como lida.
            Cond::Flag(id) => db.is_some_and(|db| db.condition_flag(*id, self)) || self.conditions.contains(id),
            Cond::Not(inner) => !self.holds(inner, db),
            Cond::SkillType(t) => self.skill_types.contains(t),
            Cond::StatAtLeast { stat, value } => self.out(*stat, db) >= *value,
            Cond::StatAtMost { stat, value } => self.out(*stat, db) <= *value,
            Cond::ModFlag(f) => self.flags.contains(f),
            Cond::Keyword(k) => self.keywords.contains(k),
            Cond::Any(list) => list.iter().any(|c| self.holds(c, db)),
            Cond::EnemyFlag(id) => self.enemy_conditions.contains(id),
        }
    }

    /// Saída do ator usada por `per`, `percent_of` e pelos limiares. Um contador `Multiplier:<X>` que nenhum módulo
    /// gravou na saída vale a soma dos `Base` dele no banco (`GetMultiplier` do PoB soma os mods `Multiplier:<X>`);
    /// com a saída gravada vale só ela, para não contar duas vezes o que um módulo já copiou.
    fn out(&self, stat: StatId, db: Option<&ModDb>) -> f64 {
        if let Some(v) = self.output.get(&stat) {
            return *v;
        }
        match db {
            Some(db) if db.has(stat) && stat.is_multiplier() => {
                db.list(stat).iter().filter(|m| m.kind == ModKind::Base).filter_map(|m| self.value(m)).sum()
            }
            _ => 0.0,
        }
    }

    /// Valor efetivo do modificador nesta consulta; `None` quando alguma condição falha.
    pub fn value(&self, m: &Mod) -> Option<f64> {
        self.value_in(m, None)
    }

    /// Como `value`, com o banco do modificador para as flags `Condition:<X>` (é o que `ModDb` usa nas leituras).
    pub fn value_in(&self, m: &Mod, db: Option<&ModDb>) -> Option<f64> {
        if m.target != Target::Own || !m.when.iter().all(|c| self.holds(c, db)) {
            return None;
        }
        let mult = match &m.per {
            None => 1.0,
            Some(p) => {
                let n = (self.out(p.stat, db) / p.div).floor();
                p.limit.map_or(n, |l| n.min(l))
            }
        };
        let mut v = m.value * mult;
        if let Some(scale) = &m.scale {
            if let Some(p) = &scale.percent_of {
                let base: f64 = p.stats.iter().map(|s| self.out(*s, db)).sum();
                let mut factor = base * p.percent / 100.0;
                if p.floor {
                    factor = factor.floor();
                }
                if let Some(l) = p.limit {
                    factor = factor.min(l);
                }
                v = (v * factor).ceil();
            }
            if let Some(l) = scale.limit_total {
                v = v.min(l);
            }
        }
        Some(v)
    }
}

/// Modificadores de um stat mais a marca "alguém consultou este stat" (o registro de leitura: ver `ModDb::unread`).
#[derive(Default, Debug)]
struct Slot {
    mods: crate::fast::Shared<Vec<Mod>>,
    read: AtomicBool,
}

impl Clone for Slot {
    fn clone(&self) -> Slot {
        Slot { mods: self.mods.clone(), read: AtomicBool::new(self.read.load(Ordering::Relaxed)) }
    }
}

#[derive(Default, Debug)]
pub struct ModDb {
    by_stat: crate::fast::FastMap<StatId, Slot>,
    /// `for_target(Minion)` / `for_target(Enemy)` foi chamado: alguém entregou os modificadores com `target`.
    delivered: [AtomicBool; 2],
    /// Condição `<X>` -> stat `Condition:<X>`, para as flags próprias deste banco que ligam condições.
    cond_flags: crate::fast::FastMap<StatId, StatId>,
}

impl Clone for ModDb {
    fn clone(&self) -> ModDb {
        ModDb {
            by_stat: self.by_stat.clone(),
            cond_flags: self.cond_flags.clone(),
            delivered: [
                AtomicBool::new(self.delivered[0].load(Ordering::Relaxed)),
                AtomicBool::new(self.delivered[1].load(Ordering::Relaxed)),
            ],
        }
    }
}

fn target_slot(t: Target) -> Option<usize> {
    match t {
        Target::Own => None,
        Target::Minion => Some(0),
        Target::Enemy => Some(1),
    }
}

impl ModDb {
    pub fn add(&mut self, m: Mod) {
        if m.kind == ModKind::Flag && m.target == Target::Own {
            if let Some(cond) = m.stat.condition() {
                self.cond_flags.insert(cond, m.stat);
            }
        }
        self.by_stat.entry(m.stat).or_default().mods.push(m);
    }

    /// Alguma flag `Condition:<cond>` deste banco vale nesta consulta? (As condições da flag não olham outras
    /// flags `Condition:` do banco.)
    pub fn condition_flag(&self, cond: StatId, q: &Query) -> bool {
        match self.cond_flags.get(&cond) {
            None => false,
            Some(&stat) => self.list(stat).iter().any(|m| m.kind == ModKind::Flag && q.value(m).is_some()),
        }
    }

    /// Condições ligadas por flags `Condition:<X>` sem condição própria (para quem testa `Actor::conditions` direto).
    pub fn unconditional_conditions(&self) -> Vec<StatId> {
        self.cond_flags
            .iter()
            .filter(|(_, &stat)| {
                self.peek(stat).iter().any(|m| m.kind == ModKind::Flag && m.target == Target::Own && m.when.is_empty())
            })
            .map(|(&cond, _)| cond)
            .collect()
    }

    /// `ModList:ReplaceMod` do PoB: troca o primeiro modificador sem condição de mesmo stat, tipo e fonte; sem ele, soma
    /// um novo.
    pub fn replace(&mut self, m: Mod) {
        let same = self.by_stat.get_mut(&m.stat).and_then(|s| {
            s.mods.iter_mut().find(|o| o.kind == m.kind && o.target == m.target && o.source == m.source && o.when.is_empty())
        });
        match same {
            Some(old) => *old = m,
            None => self.add(m),
        }
    }

    pub fn extend(&mut self, mods: impl IntoIterator<Item = Mod>) {
        for m in mods {
            self.add(m);
        }
    }

    /// Todos os modificadores do stat, valendo ou não. Toda leitura do banco passa por aqui e marca o stat como
    /// consultado (registro de leitura); `peek` lê sem marcar (detalhamento, relatórios).
    pub fn list(&self, stat: StatId) -> &[Mod] {
        match self.by_stat.get(&stat) {
            Some(slot) => {
                if !slot.read.load(Ordering::Relaxed) {
                    slot.read.store(true, Ordering::Relaxed);
                }
                &slot.mods
            }
            None => &[],
        }
    }

    /// O banco tem algum modificador deste stat? (Não conta como consulta.)
    pub fn has(&self, stat: StatId) -> bool {
        self.by_stat.get(&stat).is_some_and(|s| !s.mods.is_empty())
    }

    /// Tira do banco todos os modificadores com esta fonte e os devolve (as joias de raio refazem a lista de um nó
    /// da árvore: `Tree:<id>`). As marcas de leitura dos stats ficam como estavam.
    pub fn remove_source(&mut self, source: &str) -> Vec<Mod> {
        let mut out = Vec::new();
        for slot in self.by_stat.values_mut() {
            if slot.mods.iter().any(|m| m.source == source) {
                let (gone, kept): (Vec<Mod>, Vec<Mod>) = std::mem::take(&mut slot.mods).into_inner().into_iter().partition(|m| m.source == source);
                slot.mods = kept.into();
                out.extend(gone);
            }
        }
        out
    }

    /// Como `list`, sem contar como consulta: para mostrar o banco (interface), não para calcular.
    pub fn peek(&self, stat: StatId) -> &[Mod] {
        self.by_stat.get(&stat).map_or(&[], |s| s.mods.as_slice())
    }

    /// Marca o stat como consultado sem ler (quem usa o modificador por outro caminho, ex.: copiou a lista).
    pub fn mark_read(&self, stat: StatId) {
        if let Some(slot) = self.by_stat.get(&stat) {
            slot.read.store(true, Ordering::Relaxed);
        }
    }

    /// Alguém já consultou este stat neste banco?
    pub fn was_read(&self, stat: StatId) -> bool {
        self.by_stat.get(&stat).is_some_and(|s| s.read.load(Ordering::Relaxed))
    }

    /// Os modificadores com este `target` foram entregues (`for_target` chamado)?
    pub fn was_delivered(&self, target: Target) -> bool {
        target_slot(target).is_some_and(|i| self.delivered[i].load(Ordering::Relaxed))
    }

    /// Registro de leitura: modificadores próprios (`Target::Own`) cujo stat ninguém consultou, por stat.
    /// Condição que não valeu não conta: basta alguém ter perguntado pelo stat.
    pub fn unread(&self) -> impl Iterator<Item = (StatId, Vec<&Mod>)> {
        self.by_stat.iter().filter(|(_, s)| !s.read.load(Ordering::Relaxed)).filter_map(|(&id, s)| {
            let own: Vec<&Mod> = s.mods.iter().filter(|m| m.target == Target::Own).collect();
            (!own.is_empty()).then_some((id, own))
        })
    }

    /// Registro de leitura: modificadores com `target` que ninguém entregou (`for_target` nunca chamado), por stat.
    pub fn undelivered(&self, target: Target) -> impl Iterator<Item = (StatId, Vec<&Mod>)> {
        let skip = target == Target::Own || self.was_delivered(target);
        self.by_stat.iter().filter(move |_| !skip).filter_map(move |(&id, s)| {
            let given: Vec<&Mod> = s.mods.iter().filter(|m| m.target == target).collect();
            (!given.is_empty()).then_some((id, given))
        })
    }

    fn each<'a>(&'a self, stat: StatId, kind: ModKind, q: &'a Query) -> impl Iterator<Item = f64> + 'a {
        self.list(stat).iter().filter(move |m| m.kind == kind).filter_map(move |m| q.value_in(m, Some(self)))
    }

    /// Soma de `Base` ou de `Inc`.
    pub fn sum(&self, stat: StatId, kind: ModKind, q: &Query) -> f64 {
        self.each(stat, kind, q).sum()
    }

    /// Produto dos `More` (1.0 quando não há nenhum), arredondado a 2 casas como o PoB faz por nome de stat e por
    /// banco (`ModDB:MoreInternal`: `round(modResult, 2)`; `highPrecisionMods` só tem entradas BASE).
    pub fn more(&self, stat: StatId, q: &Query) -> f64 {
        let product: f64 = self.each(stat, ModKind::More, q).map(|v| 1.0 + v / 100.0).product();
        (product * 100.0 + 0.5).floor() / 100.0
    }

    pub fn flag(&self, stat: StatId, q: &Query) -> bool {
        self.each(stat, ModKind::Flag, q).next().is_some()
    }

    pub fn override_value(&self, stat: StatId, q: &Query) -> Option<f64> {
        self.each(stat, ModKind::Override, q).next()
    }

    /// base × (1 + inc/100) × more, ou o `Override` se houver. Sem arredondar: quem arredonda é o módulo.
    pub fn total(&self, stat: StatId, q: &Query) -> f64 {
        if let Some(v) = self.override_value(stat, q) {
            return v;
        }
        self.sum(stat, ModKind::Base, q) * (1.0 + self.sum(stat, ModKind::Inc, q) / 100.0) * self.more(stat, q)
    }

    /// Todos os stats que têm pelo menos um modificador (para detalhamento; ordem não definida).
    pub fn stats(&self) -> impl Iterator<Item = StatId> + '_ {
        self.by_stat.iter().filter(|(_, s)| !s.mods.is_empty()).map(|(id, _)| *id)
    }

    /// Modificadores carregados por este ator para os minions dele ou para o inimigo (`Mod::target`). Chamar isto
    /// é entregar: o registro de leitura passa a contar esses modificadores como usados aqui (em quem recebe a
    /// cópia eles são modificadores próprios, e o registro de lá diz se alguém os leu).
    pub fn for_target(&self, target: Target) -> impl Iterator<Item = &Mod> {
        if let Some(i) = target_slot(target) {
            self.delivered[i].store(true, Ordering::Relaxed);
        }
        self.by_stat.values().flat_map(|s| s.mods.iter()).filter(move |m| m.target == target)
    }

    pub fn len(&self) -> usize {
        self.by_stat.values().map(|s| s.mods.len()).sum()
    }

    pub fn is_empty(&self) -> bool {
        self.by_stat.values().all(|s| s.mods.is_empty())
    }
}
