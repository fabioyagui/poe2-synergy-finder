//! `PobMod` (mod do PoB como está nos dados, ex.: `modList` de `Data/Minions.lua`) -> `Mod` do motor.
use calc_core::{Cond, Mod, ModKind, PobMod, StatId};

/// `Err` traz o motivo: o chamador registra em `unmodelled`, nunca descarta calado.
pub fn pob_mod(m: &PobMod, source: &str) -> Result<Mod, String> {
    let kind = match m.kind.as_str() {
        "BASE" => ModKind::Base,
        "INC" => ModKind::Inc,
        "MORE" => ModKind::More,
        "OVERRIDE" => ModKind::Override,
        "FLAG" => ModKind::Flag,
        other => return Err(format!("{} do tipo {other}", m.name)),
    };
    let value = match (&m.value, kind) {
        (_, ModKind::Flag) => 1.0,
        (Some(v), _) => v.as_f64().ok_or_else(|| format!("{} com valor não numérico", m.name))?,
        (None, _) => return Err(format!("{} sem valor", m.name)),
    };
    let mut when: Vec<Cond> = m.flags.iter().map(|f| Cond::ModFlag(f.clone())).collect();
    match m.keyword_flags.len() {
        0 => {}
        1 => when.push(Cond::Keyword(m.keyword_flags[0].clone())),
        _ => when.push(Cond::Any(m.keyword_flags.iter().map(|k| Cond::Keyword(k.clone())).collect())),
    }
    for tag in &m.tags {
        let kind = tag.get("type").and_then(|t| t.as_str()).unwrap_or("");
        let var = tag.get("var").and_then(|v| v.as_str());
        let neg = tag.get("neg").and_then(|v| v.as_bool()).unwrap_or(false);
        let cond = match (kind, var, tag.get("actor").and_then(|a| a.as_str())) {
            ("Condition", Some(var), _) => Cond::Flag(StatId::of(var)),
            ("ActorCondition", Some(var), Some("enemy")) => Cond::EnemyFlag(StatId::of(var)),
            _ => return Err(format!("{} com a tag {kind}", m.name)),
        };
        when.push(if neg { Cond::Not(Box::new(cond)) } else { cond });
    }
    let mut out = Mod::new(StatId::of(&m.name), kind, value, source);
    out.when = when;
    Ok(out)
}
