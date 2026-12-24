//! Mod do PoB como está nos dados da skill (`statMap`, `baseMods`, `Data/SkillStatMap.lua`) -> modificador do motor.
//! Porta o que `ModStore:EvalMod` (PoB `Classes/ModStore.lua`) faz com as tags, para as tags que o motor tem.
use calc_core::{Cond, Mod, ModKind, Per, PobMod, StatId};
use serde_json::Value;

pub enum Converted {
    Mod(Mod),
    /// `skill("chave", valor)` do PoB: entra em `skillData`.
    Data(StatId, f64),
    /// Mod de efeito global (buff, aura, debuff no inimigo): o PoB o tira da lista da skill.
    Global(String),
    /// O motor não tem como representar: vai para `unmodelled` com este motivo.
    Skip(String),
}

fn tag_str<'a>(tag: &'a Value, key: &str) -> Option<&'a str> {
    tag.get(key).and_then(|v| v.as_str())
}

fn tag_num(tag: &Value, key: &str) -> Option<f64> {
    tag.get(key).and_then(|v| v.as_f64())
}

fn tag_list<'a>(tag: &'a Value, key: &str) -> Vec<&'a str> {
    tag.get(key).and_then(|v| v.as_array()).map(|l| l.iter().filter_map(|v| v.as_str()).collect()).unwrap_or_default()
}

fn negate(cond: Cond, tag: &Value) -> Cond {
    if tag.get("neg").and_then(|v| v.as_bool()).unwrap_or(false) {
        Cond::Not(Box::new(cond))
    } else {
        cond
    }
}

fn one_or_any(mut list: Vec<Cond>) -> Option<Cond> {
    match list.len() {
        0 => None,
        1 => list.pop(),
        _ => Some(Cond::Any(list)),
    }
}

/// `value` = o valor que o stat da skill dá ao mod (`mergeLevelMod`); `None` = o valor do próprio mod (`baseMods`).
/// `dist` = distância até o inimigo (`skillCfg.skillDist` do PoB), para a tag `DistanceRamp`.
pub fn convert(m: &PobMod, value: Option<f64>, source: &str, dist: f64) -> Converted {
    if m.extra.contains_key("bad_flags") {
        return Converted::Skip(format!("{}: flags do mod ilegíveis no PoB", m.name));
    }
    if m.tags.iter().any(|t| tag_str(t, "type") == Some("GlobalEffect")) {
        return Converted::Global(m.name.clone());
    }
    if m.kind == "LIST" {
        if m.name != "SkillData" {
            return Converted::Skip(format!("{} (LIST)", m.name));
        }
        let table = match &m.value {
            Some(v) => v,
            None => return Converted::Skip("SkillData sem chave".to_string()),
        };
        let key = match tag_str(table, "key") {
            Some(k) => k,
            None => return Converted::Skip("SkillData sem chave".to_string()),
        };
        if !m.tags.is_empty() {
            return Converted::Skip(format!("SkillData {key} com condição"));
        }
        let v = match value.or_else(|| table.get("value").and_then(num_or_bool)) {
            Some(v) => v,
            None => return Converted::Skip(format!("SkillData {key} sem valor numérico")),
        };
        return Converted::Data(StatId::of(key), v);
    }
    let kind = match m.kind.as_str() {
        "BASE" => ModKind::Base,
        "INC" => ModKind::Inc,
        "MORE" => ModKind::More,
        "OVERRIDE" | "MAX" => ModKind::Override,
        "FLAG" => ModKind::Flag,
        other => return Converted::Skip(format!("{} do tipo {other}", m.name)),
    };
    let mut v = if kind == ModKind::Flag {
        1.0
    } else {
        match value.or_else(|| m.value.as_ref().and_then(num_or_bool)) {
            Some(v) => v,
            None => return Converted::Skip(format!("{} sem valor", m.name)),
        }
    };
    let mut when: Vec<Cond> = m.flags.iter().map(|f| Cond::ModFlag(f.clone())).collect();
    if let Some(c) = one_or_any(m.keyword_flags.iter().map(|k| Cond::Keyword(k.clone())).collect()) {
        when.push(c);
    }
    let mut per: Option<Per> = None;
    let mut scale: Option<calc_core::Scale> = None;
    for tag in &m.tags {
        let ty = tag_str(tag, "type").unwrap_or("");
        let skip = |what: &str| Converted::Skip(format!("{} com a tag {ty}{what}", m.name));
        match ty {
            "Condition" => {
                let mut vars: Vec<Cond> = tag_list(tag, "varList").into_iter().map(|v| Cond::Flag(StatId::of(v))).collect();
                if let Some(v) = tag_str(tag, "var") {
                    vars.push(Cond::Flag(StatId::of(v)));
                }
                match one_or_any(vars) {
                    Some(c) => when.push(negate(c, tag)),
                    None => return skip(""),
                }
            }
            "ActorCondition" => {
                if tag_str(tag, "actor") != Some("enemy") {
                    return skip(" (ator que não é o inimigo)");
                }
                let mut vars: Vec<Cond> =
                    tag_list(tag, "varList").into_iter().map(|v| Cond::EnemyFlag(StatId::of(v))).collect();
                if let Some(v) = tag_str(tag, "var") {
                    vars.push(Cond::EnemyFlag(StatId::of(v)));
                }
                match one_or_any(vars) {
                    Some(c) => when.push(negate(c, tag)),
                    None => return skip(""),
                }
            }
            "SkillType" => {
                let mut types: Vec<Cond> =
                    tag_list(tag, "skillTypeList").into_iter().map(|t| Cond::SkillType(t.to_string())).collect();
                if let Some(t) = tag_str(tag, "skillType") {
                    types.push(Cond::SkillType(t.to_string()));
                }
                match one_or_any(types) {
                    Some(c) => when.push(negate(c, tag)),
                    None => return skip(""),
                }
            }
            "Multiplier" | "PerStat" => {
                let name = if ty == "Multiplier" {
                    tag_str(tag, "var").map(|v| format!("Multiplier:{v}"))
                } else {
                    tag_str(tag, "stat").map(|s| s.to_string())
                };
                let name = match name {
                    Some(n) => n,
                    None => return skip(" (lista de variáveis)"),
                };
                if per.is_some() || tag_num(tag, "base").unwrap_or(0.0) != 0.0 || tag.get("limitTotal").is_some() {
                    return skip(" (base, limitTotal ou dois multiplicadores)");
                }
                if tag.get("actor").is_some() || tag.get("limitVar").is_some() || tag.get("limitStat").is_some() {
                    return skip(" (outro ator ou limite variável)");
                }
                per = Some(Per { stat: StatId::of(&name), div: tag_num(tag, "div").unwrap_or(1.0), limit: tag_num(tag, "limit") });
            }
            // ModStore.lua, EvalMod, "PercentStat": `ceil(valor × saída × percent / 100)` (o custo do Archmage).
            "PercentStat" => {
                let (Some(name), Some(percent)) = (tag_str(tag, "stat"), tag_num(tag, "percent")) else {
                    return skip(" (lista de stats ou percent variável)");
                };
                if per.is_some() || scale.is_some() || ["actor", "base", "limitTotal", "limitVar", "limitStat"].iter().any(|k| tag.get(k).is_some()) {
                    return skip(" (outro ator, base, teto variável ou dois multiplicadores)");
                }
                let floor = tag.get("floor").and_then(|f| f.as_bool()).unwrap_or(false);
                let percent_of = calc_core::PercentOf { stats: vec![StatId::of(name)], percent, floor, limit: tag_num(tag, "limit") };
                scale = Some(calc_core::Scale { percent_of: Some(percent_of), limit_total: None });
            }
            "MultiplierThreshold" | "StatThreshold" => {
                let name = if ty == "MultiplierThreshold" {
                    tag_str(tag, "var").map(|v| format!("Multiplier:{v}"))
                } else {
                    tag_str(tag, "stat").map(|s| s.to_string())
                };
                // `RefractionMinimumValour`: nada no PoB 0.27.0 escreve este multiplicador, então o limiar vale 0.
                let threshold = tag_num(tag, "threshold")
                    .or_else(|| (tag_str(tag, "thresholdVar") == Some("RefractionMinimumValour")).then_some(0.0));
                let (name, threshold) = match (name, threshold) {
                    (Some(n), Some(t)) => (n, t),
                    _ => return skip(" (limiar variável)"),
                };
                if tag.get("upper").is_some() || tag.get("actor").is_some() {
                    return skip(" (teto ou outro ator)");
                }
                when.push(Cond::StatAtLeast { stat: StatId::of(&name), value: threshold });
            }
            // ModStore.lua, EvalMod, "DistanceRamp": o valor é multiplicado pela rampa na distância do inimigo.
            "DistanceRamp" => {
                let ramp: Vec<(f64, f64)> = tag
                    .get("ramp")
                    .and_then(|r| r.as_array())
                    .map(|l| {
                        l.iter()
                            .filter_map(|p| Some((p.get(0)?.as_f64()?, p.get(1)?.as_f64()?)))
                            .collect()
                    })
                    .unwrap_or_default();
                let (first, last) = match (ramp.first(), ramp.last()) {
                    (Some(f), Some(l)) => (*f, *l),
                    _ => return skip(" (rampa vazia)"),
                };
                if dist <= first.0 {
                    v *= first.1;
                } else if dist >= last.0 {
                    v *= last.1;
                } else {
                    for w in ramp.windows(2) {
                        if dist <= w[1].0 {
                            v *= w[0].1 + (w[1].1 - w[0].1) * (dist - w[0].0) / (w[1].0 - w[0].0);
                            break;
                        }
                    }
                }
            }
            _ => return skip(""),
        }
    }
    let mut out = Mod::new(StatId::of(&m.name), kind, v, source);
    out.when = when;
    out.per = per;
    out.scale = scale;
    Converted::Mod(out)
}

fn num_or_bool(v: &Value) -> Option<f64> {
    v.as_f64().or_else(|| v.as_bool().map(|b| if b { 1.0 } else { 0.0 }))
}
