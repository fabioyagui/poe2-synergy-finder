//! Atores (jogador, inimigo, minions, totens) e o ambiente de um cálculo.
use crate::{Build, GameData, Mod, ModDb, ModKind, Query, StatId};
use crate::fast::FastSet as HashSet;
use std::collections::BTreeMap;
use std::sync::Arc;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum ActorKind {
    Player,
    Enemy,
    /// Minion, companion ou totem: ator completo, com `parent` apontando para o dono.
    Minion,
}

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub struct ActorId(pub usize);

#[derive(Clone, Debug)]
pub struct Actor {
    pub kind: ActorKind,
    pub name: String,
    pub level: u32,
    pub parent: Option<ActorId>,
    /// Quantos iguais a este existem (bando de minions). O total do bando é saída própria, nunca implícita.
    pub count: u32,
    pub mods: ModDb,
    pub conditions: crate::fast::FastSet<StatId>,
    pub output: crate::fast::FastMap<StatId, f64>,
}

impl Actor {
    pub fn new(kind: ActorKind, name: &str, level: u32) -> Actor {
        Actor {
            kind,
            name: name.to_string(),
            level,
            parent: None,
            count: 1,
            mods: ModDb::default(),
            conditions: Default::default(),
            output: Default::default(),
        }
    }
}

/// O que o motor leu mas não soube transformar em modificador. Nunca vira zero em silêncio.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Unmodelled {
    pub source: String,
    pub what: String,
}

pub struct Env {
    pub data: Arc<GameData>,
    pub build: Arc<Build>,
    pub actors: Vec<Actor>,
    pub player: ActorId,
    pub enemy: ActorId,
    pub minions: Vec<ActorId>,
    /// Tipos da skill selecionada ("Attack", "Melee", "Spell"...), preenchidos por quem monta a skill.
    pub skill_types: HashSet<String>,
    /// `ModFlag` do PoB do cálculo em curso ("Attack", "Hit", "Melee"...), para `Cond::ModFlag`. Quem calcula a
    /// skill preenche (e troca entre passes: hit, DoT); vazio = nenhum modificador com flag vale.
    pub skill_flags: HashSet<String>,
    /// `KeywordFlag` do PoB do cálculo em curso ("Fire", "Minion"...), para `Cond::Keyword`.
    pub skill_keywords: HashSet<String>,
    pub unmodelled: Vec<Unmodelled>,
    /// Registro de leitura ligado (padrão): `note_unread` escreve o que foi lido e ninguém usou. Desligue para
    /// buscas em massa que não olham `unmodelled`.
    pub track_reads: bool,
}

impl Env {
    pub fn actor(&self, id: ActorId) -> &Actor {
        &self.actors[id.0]
    }

    pub fn actor_mut(&mut self, id: ActorId) -> &mut Actor {
        &mut self.actors[id.0]
    }

    pub fn add_actor(&mut self, actor: Actor) -> ActorId {
        self.actors.push(actor);
        let id = ActorId(self.actors.len() - 1);
        if self.actors[id.0].kind == ActorKind::Minion {
            self.minions.push(id);
        }
        id
    }

    pub fn query(&self, id: ActorId) -> Query<'_> {
        let a = self.actor(id);
        Query {
            conditions: &a.conditions,
            skill_types: &self.skill_types,
            output: &a.output,
            flags: &self.skill_flags,
            keywords: &self.skill_keywords,
            enemy_conditions: &self.actor(self.enemy).conditions,
        }
    }

    pub fn add_mod(&mut self, id: ActorId, m: Mod) {
        self.actor_mut(id).mods.add(m);
    }

    pub fn total(&self, id: ActorId, stat: StatId) -> f64 {
        self.actor(id).mods.total(stat, &self.query(id))
    }

    pub fn sum(&self, id: ActorId, stat: StatId, kind: ModKind) -> f64 {
        self.actor(id).mods.sum(stat, kind, &self.query(id))
    }

    pub fn more(&self, id: ActorId, stat: StatId) -> f64 {
        self.actor(id).mods.more(stat, &self.query(id))
    }

    pub fn flag(&self, id: ActorId, stat: StatId) -> bool {
        self.actor(id).mods.flag(stat, &self.query(id))
    }

    /// Valor já calculado; `None` quando nenhum módulo o escreveu (não é zero).
    pub fn get(&self, id: ActorId, stat: StatId) -> Option<f64> {
        self.actor(id).output.get(&stat).copied()
    }

    pub fn set(&mut self, id: ActorId, stat: StatId, value: f64) {
        self.actor_mut(id).output.insert(stat, value);
    }

    /// `env.enemyLevel` do PoB (`ConfigTab:UpdateLevel`): `config.enemyLevel`, senão o que o tipo de inimigo
    /// sugere (`enemyIsBoss`: nível do personagem para None/Boss, 82 para Pinnacle, que é o padrão, e Uber), até
    /// `MaxEnemyLevel` de `data.misc` (85 no PoB 0.27.0). Regra única: Defesa e Ataque chamam aqui.
    pub fn enemy_level(&self) -> u32 {
        let cap = self.data.monster.misc.get("MaxEnemyLevel").copied().unwrap_or(85.0);
        let config = self.build.config.get("enemyLevel");
        let given = config.and_then(|v| v.as_f64().or_else(|| v.as_str().and_then(|s| s.trim().parse().ok())));
        let level = match given {
            Some(v) if v > 0.0 => v,
            _ => match self.build.config.get("enemyIsBoss").and_then(|v| v.as_str()) {
                Some("None") | Some("Boss") => self.actor(self.player).level as f64,
                _ => 82.0,
            },
        };
        level.min(cap).max(1.0) as u32
    }

    pub fn note_unmodelled(&mut self, source: &str, what: &str) {
        self.unmodelled.push(Unmodelled { source: source.to_string(), what: what.to_string() });
    }

    /// Saída de um ator por nome, em ordem, para JSON.
    pub fn output_of(&self, id: ActorId) -> BTreeMap<String, f64> {
        self.actor(id).output.iter().map(|(k, v)| (k.name(), *v)).collect()
    }
}
