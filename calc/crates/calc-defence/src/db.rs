//! Leitura do banco de modificadores do jeito que o PoB lê (`Classes/ModStore.lua`, `Classes/ModDB.lua`,
//! `Modules/CalcTools.lua`): somas e produtos sobre vários nomes de stat, e os arredondamentos do PoB.
use calc_core::{ActorId, Env, ModKind, StatId};

/// `round(val)` do PoB (`Modules/Common.lua`): metade para cima.
pub fn round(v: f64) -> f64 {
    (v + 0.5).floor()
}

/// `round(val, dec)` do PoB.
pub fn round_dec(v: f64, dec: i32) -> f64 {
    let p = 10f64.powi(dec);
    (v * p + 0.5).floor() / p
}

/// `modDB:Sum("BASE", nil, ...)`.
pub fn base(env: &Env, a: ActorId, stats: &[StatId]) -> f64 {
    stats.iter().map(|&s| env.sum(a, s, ModKind::Base)).sum()
}

/// `modDB:Sum("INC", nil, ...)`.
pub fn inc(env: &Env, a: ActorId, stats: &[StatId]) -> f64 {
    stats.iter().map(|&s| env.sum(a, s, ModKind::Inc)).sum()
}

/// `modDB:More(nil, ...)`: o PoB arredonda o produto de cada nome a 2 casas (`ModDB:MoreInternalMulti`).
pub fn more(env: &Env, a: ActorId, stats: &[StatId]) -> f64 {
    stats.iter().map(|&s| round_dec(env.more(a, s), 2)).product()
}

/// `calcLib.mod(modDB, nil, ...)` = (1 + inc/100) × more.
pub fn modf(env: &Env, a: ActorId, stats: &[StatId]) -> f64 {
    (1.0 + inc(env, a, stats) / 100.0) * more(env, a, stats)
}

/// `calcLib.val(modDB, name)`: 0 quando a base é 0.
pub fn val(env: &Env, a: ActorId, stat: StatId) -> f64 {
    let b = env.sum(a, stat, ModKind::Base);
    if b != 0.0 {
        b * modf(env, a, &[stat])
    } else {
        0.0
    }
}

/// `modDB:Flag(nil, ...)`.
pub fn flag(env: &Env, a: ActorId, stat: StatId) -> bool {
    env.flag(a, stat)
}

/// `modDB:Override(nil, ...)`: o primeiro que vale.
pub fn over(env: &Env, a: ActorId, stats: &[StatId]) -> Option<f64> {
    let q = env.query(a);
    stats.iter().find_map(|&s| env.actor(a).mods.override_value(s, &q))
}

/// `modDB:Max(nil, name)`. O motor não tem o tipo MAX do PoB: um modificador MAX entra como `Override` no mesmo
/// stat e aqui vale o maior deles (só para os stats que o PoB lê com `Max`).
pub fn max_mod(env: &Env, a: ActorId, stat: StatId) -> Option<f64> {
    let q = env.query(a);
    let mut best: Option<f64> = None;
    for m in env.actor(a).mods.list(stat) {
        if m.kind == ModKind::Override {
            if let Some(v) = q.value(m) {
                if v > best.unwrap_or(0.0) {
                    best = Some(v);
                }
            }
        }
    }
    best
}

/// Soma dos BASE do stat cuja fonte não é "Base" (`Tabulate` + `mod.source ~= "Base"` do PoB).
pub fn base_not_inherent(env: &Env, a: ActorId, stat: StatId) -> f64 {
    let q = env.query(a);
    env.actor(a)
        .mods
        .list(stat)
        .iter()
        .filter(|m| m.kind == ModKind::Base && m.source != "Base")
        .filter_map(|m| q.value(m))
        .sum()
}

/// `env.configInput[key]` numérico.
pub fn cfg_num(env: &Env, key: &str) -> Option<f64> {
    let v = env.build.config.get(key)?;
    v.as_f64().or_else(|| v.as_str().and_then(|s| s.trim().parse().ok()))
}

pub fn cfg_str<'a>(env: &'a Env, key: &str) -> Option<&'a str> {
    env.build.config.get(key)?.as_str()
}

pub fn cfg_bool(env: &Env, key: &str) -> bool {
    env.build.config.get(key).and_then(|v| v.as_bool()).unwrap_or(false)
}

/// Constante de `data.misc` do PoB (`monster.json`), com o valor do PoB 0.27.0 quando o arquivo não existe.
pub fn misc(env: &Env, key: &str, fallback: f64) -> f64 {
    env.data.monster.misc.get(key).copied().unwrap_or(fallback)
}

/// Efeito de "lucky"/"unlucky" numa chance em % (`while luck ~= 1` de `calcs.defence`).
pub fn apply_luck(mut chance: f64, mut luck: f64) -> f64 {
    let mut guard = 0;
    while luck != 1.0 && guard < 8 {
        if luck > 1.0 {
            luck /= 2.0;
            chance = (1.0 - (1.0 - chance / 100.0).powi(2)) * 100.0;
        } else {
            luck *= 2.0;
            chance = chance / 100.0 * chance;
        }
        guard += 1;
    }
    chance
}

/// Saídas que um `PercentStat` de limiar pode ler (as mesmas de `tools/items/build_statmap_defesa2.py`).
const PERCENT_SOURCES: [&str; 9] =
    ["EnergyShield", "Life", "Mana", "Armour", "Evasion", "ArmourOnHelmet", "ArmourOnGloves", "ArmourOnBoots", "ArmourOnBody Armour"];

/// Soma dos modificadores "igual a N% de <saída>" de um limiar (`target` = "StunThreshold" ou "AilmentThreshold"):
/// tag `PercentStat` do PoB (`Classes/ModStore.lua`, `EvalMod`), que vale `ceil(valor × saída × percent / 100)` em
/// cada modificador. No motor são `Base` em `PercentStat:<target>:<saída>` com o percent no valor.
pub fn percent_stat(env: &Env, a: ActorId, target: &str) -> f64 {
    static IDS: std::sync::OnceLock<std::collections::HashMap<String, Vec<(StatId, StatId)>>> = std::sync::OnceLock::new();
    let ids = IDS.get_or_init(|| {
        ["StunThreshold", "AilmentThreshold"]
            .iter()
            .map(|t| (t.to_string(), PERCENT_SOURCES.iter().map(|s| (StatId::fmt(format_args!("PercentStat:{t}:{s}")), StatId::of(s))).collect()))
            .collect()
    });
    let Some(list) = ids.get(target) else { return 0.0 };
    let q = env.query(a);
    let db = &env.actor(a).mods;
    let mut total = 0.0;
    for &(stat, source) in list {
        let mods = db.list(stat);
        if mods.is_empty() {
            continue;
        }
        let out = env.get(a, source).unwrap_or(0.0);
        for m in mods {
            if m.kind == ModKind::Base {
                if let Some(percent) = q.value_in(m, Some(db)) {
                    total += (out * (percent / 100.0)).ceil();
                }
            }
        }
    }
    total
}
