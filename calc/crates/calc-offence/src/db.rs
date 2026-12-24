//! Leitura dos modificadores durante o cálculo de uma skill, como o PoB lê `skillModList` com um `cfg`
//! (`Classes/ModList.lua`, `Classes/ModDB.lua`): a lista da skill mais o banco do ator, com as flags, palavras-chave,
//! tipos e condições da skill no lugar das do ambiente.
use calc_core::{ActorId, Env, ModDb, ModKind, Query, StatId};
use calc_core::fast::FastSet as HashSet;

/// `round(val)` do PoB (`Modules/Common.lua`): metade para cima.
pub fn round(v: f64) -> f64 {
    (v + 0.5).floor()
}

/// `round(val, dec)` do PoB.
pub fn round_dec(v: f64, dec: i32) -> f64 {
    let p = 10f64.powi(dec);
    (v * p + 0.5).floor() / p
}

/// `floor(val, dec)` do PoB (com a folga de 0.0001).
pub fn floor_dec(v: f64, dec: i32) -> f64 {
    let p = 10f64.powi(dec);
    (v * p + 0.0001).floor() / p
}

/// O `cfg` do PoB: o que o cálculo em curso é. `conds` = condições do ator mais as `skillCond` do passe
/// (`MainHandAttack`, `CriticalStrike`).
pub struct Cfg<'a> {
    pub conds: &'a calc_core::fast::FastSet<StatId>,
    pub types: &'a HashSet<String>,
    pub flags: &'a HashSet<String>,
    pub keywords: &'a HashSet<String>,
}

/// Os dois bancos que o `skillModList` do PoB enxerga (a lista da skill e, como `parent`, o banco do ator), mais o
/// inimigo.
pub struct Ctx<'a> {
    pub env: &'a Env,
    pub actor: ActorId,
    pub actor_mods: &'a ModDb,
    pub skill_mods: &'a ModDb,
    pub output: &'a calc_core::fast::FastMap<StatId, f64>,
    pub enemy_mods: &'a ModDb,
    pub enemy_conds: &'a calc_core::fast::FastSet<StatId>,
    pub enemy_output: &'a calc_core::fast::FastMap<StatId, f64>,
}

impl<'a> Ctx<'a> {
    pub fn new(env: &'a Env, actor: ActorId, skill_mods: &'a ModDb) -> Ctx<'a> {
        let a = env.actor(actor);
        let e = env.actor(env.enemy);
        Ctx {
            env,
            actor,
            actor_mods: &a.mods,
            skill_mods,
            output: &a.output,
            enemy_mods: &e.mods,
            enemy_conds: &e.conditions,
            enemy_output: &e.output,
        }
    }

    fn q<'b>(&'b self, cfg: &'b Cfg<'b>) -> Query<'b> {
        Query {
            conditions: cfg.conds,
            skill_types: cfg.types,
            output: self.output,
            flags: cfg.flags,
            keywords: cfg.keywords,
            enemy_conditions: self.enemy_conds,
        }
    }

    /// A consulta do ator com este `cfg` (para ler só o banco do ator, como `env.modDB` no PoB).
    pub fn query<'b>(&'b self, cfg: &'b Cfg<'b>) -> Query<'b> {
        self.q(cfg)
    }

    /// `skillModList:Sum(kind, cfg, ...)`.
    pub fn sum(&self, cfg: &Cfg, kind: ModKind, stats: &[StatId]) -> f64 {
        let q = self.q(cfg);
        stats.iter().map(|&s| self.skill_mods.sum(s, kind, &q) + self.actor_mods.sum(s, kind, &q)).sum()
    }

    pub fn base(&self, cfg: &Cfg, stats: &[StatId]) -> f64 {
        self.sum(cfg, ModKind::Base, stats)
    }

    pub fn inc(&self, cfg: &Cfg, stats: &[StatId]) -> f64 {
        self.sum(cfg, ModKind::Inc, stats)
    }

    /// `skillModList:More(cfg, ...)`: o PoB arredonda a 2 casas o produto de cada nome, em cada banco
    /// (`ModList:MoreInternal` vezes o do `parent`).
    pub fn more(&self, cfg: &Cfg, stats: &[StatId]) -> f64 {
        let q = self.q(cfg);
        stats
            .iter()
            .map(|&s| round_dec(self.skill_mods.more(s, &q), 2) * round_dec(self.actor_mods.more(s, &q), 2))
            .product()
    }

    /// `calcLib.mod(skillModList, cfg, ...)`.
    pub fn modf(&self, cfg: &Cfg, stats: &[StatId]) -> f64 {
        (1.0 + self.inc(cfg, stats) / 100.0) * self.more(cfg, stats)
    }

    pub fn flag(&self, cfg: &Cfg, stat: StatId) -> bool {
        let q = self.q(cfg);
        self.skill_mods.flag(stat, &q) || self.actor_mods.flag(stat, &q)
    }

    pub fn over(&self, cfg: &Cfg, stat: StatId) -> Option<f64> {
        let q = self.q(cfg);
        self.skill_mods.override_value(stat, &q).or_else(|| self.actor_mods.override_value(stat, &q))
    }

    fn enemy_q<'b>(&'b self, cfg: &'b Cfg<'b>) -> Query<'b> {
        Query {
            conditions: self.enemy_conds,
            skill_types: cfg.types,
            output: self.enemy_output,
            flags: cfg.flags,
            keywords: cfg.keywords,
            enemy_conditions: cfg.conds,
        }
    }

    /// `enemyDB:Sum(kind, cfg, ...)`.
    pub fn enemy_sum(&self, cfg: &Cfg, kind: ModKind, stats: &[StatId]) -> f64 {
        let q = self.enemy_q(cfg);
        stats.iter().map(|&s| self.enemy_mods.sum(s, kind, &q)).sum()
    }

    pub fn enemy_more(&self, cfg: &Cfg, stats: &[StatId]) -> f64 {
        let q = self.enemy_q(cfg);
        stats.iter().map(|&s| round_dec(self.enemy_mods.more(s, &q), 2)).product()
    }

    pub fn enemy_over(&self, cfg: &Cfg, stat: StatId) -> Option<f64> {
        self.enemy_mods.override_value(stat, &self.enemy_q(cfg))
    }

    pub fn enemy_flag(&self, cfg: &Cfg, stat: StatId) -> bool {
        self.enemy_mods.flag(stat, &self.enemy_q(cfg))
    }

    /// `calcLib.val(enemyDB, name)`.
    pub fn enemy_val(&self, cfg: &Cfg, stat: StatId) -> f64 {
        let b = self.enemy_sum(cfg, ModKind::Base, &[stat]);
        if b != 0.0 {
            b * (1.0 + self.enemy_sum(cfg, ModKind::Inc, &[stat]) / 100.0) * self.enemy_more(cfg, &[stat])
        } else {
            0.0
        }
    }
}

/// `env.configInput[key]` numérico.
pub fn cfg_num(env: &Env, key: &str) -> Option<f64> {
    let v = env.build.config.get(key)?;
    v.as_f64().or_else(|| v.as_str().and_then(|s| s.trim().parse().ok()))
}

pub fn cfg_str<'a>(env: &'a Env, key: &str) -> Option<&'a str> {
    env.build.config.get(key)?.as_str()
}

/// Constante de `data.misc` do PoB (`monster.json`), com o valor do PoB 0.27.0 quando o arquivo não existe.
pub fn misc(env: &Env, key: &str, fallback: f64) -> f64 {
    env.data.monster.misc.get(key).copied().unwrap_or(fallback)
}
