//! O motor no navegador. Tudo entra e sai como texto JSON: a página não depende do formato interno.
//! A lógica fica em `Session` (Rust puro, testável fora do navegador); `Engine` é só a casca do wasm-bindgen.
use calc_engine::calc_core::{ActorId, Build, GameData, Gem, Pipeline, SkillGroup};
use calc_engine::{Breakdown, Calc};
use serde_json::{json, Value};
use std::sync::Arc;
use wasm_bindgen::prelude::*;

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen]
extern "C" {
    /// `performance.now()`: existe no navegador e no Node.
    #[wasm_bindgen(js_namespace = performance, js_name = now)]
    fn performance_now() -> f64;
}

#[cfg(target_arch = "wasm32")]
fn now_ms() -> f64 {
    performance_now()
}

#[cfg(not(target_arch = "wasm32"))]
fn now_ms() -> f64 {
    use std::sync::OnceLock;
    static START: OnceLock<std::time::Instant> = OnceLock::new();
    START.get_or_init(std::time::Instant::now).elapsed().as_secs_f64() * 1e3
}

pub struct Session {
    data: Arc<GameData>,
    pipeline: Pipeline,
    last: Option<Calc>,
}

impl Session {
    /// `parts`: (nome do arquivo de `gamedata/<versão>/`, conteúdo). Só `character.json` é obrigatório.
    pub fn new(version: &str, parts: &[(&str, &str)]) -> Result<Session, String> {
        Ok(Session {
            data: Arc::new(GameData::from_json_parts(version, parts)?),
            pipeline: calc_engine::pipeline()?,
            last: None,
        })
    }

    pub fn info(&self) -> Value {
        json!({
            "data_version": self.data.version,
            "modules": self.pipeline.names(),
            "classes": self.data.character.classes,
            "passives": self.data.passives.len(),
            "statmap": self.data.statmap.len(),
        })
    }

    /// Calcula `repeat` vezes (para medir o tempo com o relógio grosso do navegador) e guarda o último
    /// resultado para `breakdown`. `micros` é a média por cálculo, sem ler nem escrever JSON.
    pub fn calculate(&mut self, build_json: &str, repeat: u32) -> Result<Value, String> {
        let build: Build = serde_json::from_str(build_json).map_err(|e| format!("build: {e}"))?;
        let repeat = repeat.max(1);
        let start = now_ms();
        let mut calc = calc_engine::calculate(self.data.clone(), build.clone(), &self.pipeline)?;
        for _ in 1..repeat {
            calc = calc_engine::calculate(self.data.clone(), build.clone(), &self.pipeline)?;
        }
        let micros = (now_ms() - start) * 1e3 / repeat as f64;
        let env = &calc.env;
        let actor = |id: ActorId| {
            let a = env.actor(id);
            json!({"name": a.name, "level": a.level, "count": a.count,
                   "output": env.output_of(id), "stats": calc.stats_with_mods(id)})
        };
        let out = json!({
            "output": calc.player(),
            "player": actor(env.player),
            "enemy": actor(env.enemy),
            "minions": env.minions.iter().map(|&id| actor(id)).collect::<Vec<_>>(),
            "unmodelled": env.unmodelled.iter()
                .map(|u| json!({"source": u.source, "what": u.what})).collect::<Vec<_>>(),
            "micros": micros,
            "repeat": repeat,
            "data_version": self.data.version,
            "modules": self.pipeline.names(),
        });
        self.last = Some(calc);
        Ok(out)
    }

    /// Importa uma build do PoB 2: o XML ou o código de importação (decide pelo primeiro caractere).
    /// Devolve `{build, warnings, tree_version, pinned}`; os avisos são os do importador (`calc-import`).
    /// Único ponto de ligação com a crate `calc-import`.
    pub fn import_pob(&self, text: &str) -> Result<Value, String> {
        let mut imported = calc_import::import_any(text)?;
        // Nome de gem repetido nos dados: fixa pelo id do efeito, quando os dados de skills estão carregados.
        let pinned = imported.pin_ambiguous_with(&self.data);
        Ok(json!({
            "build": imported.build,
            "warnings": imported.warnings,
            "tree_version": imported.tree_version,
            "pinned": pinned,
        }))
    }

    /// O caminho de volta: a build como XML do PoB 2 e como código de importação, com o que não coube nos avisos.
    pub fn export_pob(&self, build_json: &str) -> Result<Value, String> {
        let build: Build = serde_json::from_str(build_json).map_err(|e| format!("build: {e}"))?;
        let out = calc_import::export_build(&build, &self.data)?;
        Ok(json!({"xml": out.xml, "code": out.code, "warnings": out.warnings}))
    }

    /// Várias builds de uma vez, cada uma a build dada mais um conjunto de nós: é o que "Melhor próximo nó" usa.
    /// `sets_json`: `[{"add": [ids], "choices": {"<id>": "Str"}}]`. Devolve, na mesma ordem, os campos pedidos do
    /// jogador (`null` onde o motor recusou), quantas builds calculou e o tempo total, sem contar o JSON.
    pub fn preview_many(&self, build_json: &str, sets_json: &str, fields: &[String]) -> Result<Value, String> {
        let base: Build = serde_json::from_str(build_json).map_err(|e| format!("build: {e}"))?;
        let sets: Vec<Value> = serde_json::from_str(sets_json).map_err(|e| format!("conjuntos: {e}"))?;
        let have: std::collections::HashSet<u32> = base.passives.iter().copied().collect();
        let start = now_ms();
        let mut out = Vec::with_capacity(sets.len());
        for set in &sets {
            let mut build = base.clone();
            for id in set["add"].as_array().into_iter().flatten().filter_map(|v| v.as_u64()) {
                if !have.contains(&(id as u32)) {
                    build.passives.push(id as u32);
                }
            }
            if let Some(choices) = set["choices"].as_object() {
                for (id, choice) in choices {
                    if let (Ok(id), Some(choice)) = (id.parse::<u32>(), choice.as_str()) {
                        build.attribute_choices.insert(id, choice.to_string());
                    }
                }
            }
            out.push(match calc_engine::calculate(self.data.clone(), build, &self.pipeline) {
                Ok(calc) => {
                    let all = calc.env.output_of(calc.env.player);
                    Value::Object(fields.iter().filter_map(|f| all.get(f).map(|v| (f.clone(), json!(v)))).collect())
                }
                Err(_) => Value::Null,
            });
        }
        Ok(json!({"results": out, "count": sets.len(), "ms": now_ms() - start}))
    }

    /// Detalhamento de um campo em outra build (a comparação lado a lado), sem trocar o último cálculo.
    pub fn breakdown_of(&self, build_json: &str, actor: &str, stat: &str) -> Result<Value, String> {
        let build: Build = serde_json::from_str(build_json).map_err(|e| format!("build: {e}"))?;
        let calc = calc_engine::calculate(self.data.clone(), build, &self.pipeline)?;
        Self::breakdown_in(&calc, actor, stat)
    }

    /// Calcula sem guardar nada (o detalhamento continua no último `calculate`) e devolve só os campos pedidos:
    /// é o que a árvore usa para mostrar o que um nó mudaria. `fields` vazio = todos.
    pub fn preview(&self, build_json: &str, fields: &[String]) -> Result<Value, String> {
        let build: Build = serde_json::from_str(build_json).map_err(|e| format!("build: {e}"))?;
        let calc = calc_engine::calculate(self.data.clone(), build, &self.pipeline)?;
        let env = &calc.env;
        let pick = |id: ActorId| -> Value {
            let all = env.output_of(id);
            if fields.is_empty() {
                return json!(all);
            }
            Value::Object(fields.iter().filter_map(|f| all.get(f).map(|v| (f.clone(), json!(v)))).collect())
        };
        Ok(json!({
            "player": pick(env.player),
            "enemy": {"Armour": env.total(env.enemy, calc_engine::calc_core::stat!("Armour"))},
            "minions": env.minions.iter().map(|&id| json!({"name": env.actor(id).name, "output": pick(id)})).collect::<Vec<_>>(),
        }))
    }

    /// Como o motor lê o texto de um item num slot: base, propriedades calculadas e cada linha (modelada ou não).
    /// Sem `CanUseBonded`: as linhas Bonded aparecem como inativas.
    pub fn inspect_item(&self, slot: &str, text: &str, level: u32) -> Result<Value, String> {
        use calc_items::{item_stats, parse_item, socket_info, translate, DAMAGE_TYPES};
        let data = &self.data;
        let item = parse_item(data, text)?;
        let base = &item.base;
        let per_hand = base.weapon.is_some() || matches!(base.item_type.as_str(), "Wand" | "Sceptre" | "Staff" | "Ring");
        let slot_num = if per_hand { slot.chars().find(|c| c.is_ascii_digit()).and_then(|c| c.to_digit(10)) } else { None };
        let stats = item_stats(data, &item, slot, slot_num, false, level.max(1));
        let mut left: Vec<String> = stats.unmodelled.clone();
        let lines: Vec<Value> = item
            .lines
            .iter()
            .map(|l| {
                let hit = left.iter().position(|u| u == &l.text || u.starts_with(&format!("{}:", l.text)) || u.starts_with(&format!("{} (", l.text)));
                let note = hit.map(|i| left.remove(i));
                let state = if l.bonded {
                    "bonded"
                } else if note.is_some() || translate(data, &l.text).is_none() {
                    "unmodelled"
                } else {
                    "modelled"
                };
                json!({"text": l.text, "kind": format!("{:?}", l.kind), "bonded": l.bonded, "augment": l.augment,
                       "state": state, "note": note.filter(|n| n != &l.text)})
            })
            .collect();
        let (socket_types, socketed) = socket_info(data, &item);
        let weapon = stats.weapon.as_ref().map(|w| {
            let damage: serde_json::Map<String, Value> = DAMAGE_TYPES
                .iter()
                .enumerate()
                .filter_map(|(i, t)| w.damage[i].map(|(a, b)| (t.to_string(), json!([a, b]))))
                .collect();
            json!({"type": w.item_type, "damage": damage, "crit_chance": w.crit_chance, "attack_rate": w.attack_rate,
                   "range": w.range, "reload_time": w.reload_time})
        });
        let armour = stats.armour.as_ref().map(|a| {
            json!({"armour": a.armour, "evasion": a.evasion, "energy_shield": a.energy_shield, "ward": a.ward,
                   "block_chance": a.block_chance, "movement_penalty": a.movement_penalty})
        });
        Ok(json!({
            "rarity": item.rarity, "name": item.name,
            "base": {"id": base.id, "name": base.name, "type": base.item_type, "sub_type": base.sub_type},
            "tied_bases": item.tied_bases.iter().map(|b| b.id.clone()).collect::<Vec<_>>(),
            "quality": item.quality, "corrupted": item.corrupted, "item_level": item.item_level,
            "sockets": item.socket_count, "runes": item.runes,
            "socketed": socketed, "socket_types": socket_types, "socket_limit": base.socket_limit,
            "weapon": weapon, "armour": armour, "spirit": stats.spirit,
            "lines": lines,
            "mods": stats.mods.iter().map(|m| json!({"stat": m.stat.name(), "kind": m.kind, "value": m.value,
                "conditional": !m.when.is_empty() || m.per.is_some()})).collect::<Vec<_>>(),
            "other_unmodelled": left,
        }))
    }

    /// Como o motor montou cada grupo de gems no último cálculo: a skill ativa, as partes dela e, por gem, se o
    /// support serve (com o motivo quando não serve). Grupos do jogador e de cada companion.
    pub fn skills_info(&self) -> Result<Value, String> {
        Ok(self.skills_of(self.last.as_ref().ok_or("nenhum cálculo feito ainda")?))
    }

    /// Um teste de "e se": a build inteira com a peça nova. Como `preview`, não troca o último cálculo, e devolve também
    /// o que o motor não calculou e como montou os grupos de gems (para dizer por que uma peça não mudou nada).
    pub fn trial(&self, build_json: &str, fields: &[String]) -> Result<Value, String> {
        let build: Build = serde_json::from_str(build_json).map_err(|e| format!("build: {e}"))?;
        let calc = calc_engine::calculate(self.data.clone(), build, &self.pipeline)?;
        let env = &calc.env;
        let pick = |id: ActorId| -> Value {
            let all = env.output_of(id);
            Value::Object(fields.iter().filter_map(|f| all.get(f).map(|v| (f.clone(), json!(v)))).collect())
        };
        Ok(json!({
            "player": pick(env.player),
            "minions": env.minions.iter().map(|&id| json!({"name": env.actor(id).name, "output": pick(id)})).collect::<Vec<_>>(),
            "unmodelled": env.unmodelled.iter().map(|u| json!({"source": u.source, "what": u.what})).collect::<Vec<_>>(),
            "skills": self.skills_of(&calc),
        }))
    }

    fn skills_of(&self, calc: &Calc) -> Value {
        let env = &calc.env;
        let build = &env.build;
        let main_group = build.main.group.max(1) as usize;
        let player: Vec<Value> = build
            .skills
            .iter()
            .enumerate()
            .map(|(i, g)| self.group_info(calc, env.player, g, if i + 1 == main_group { build.main.part } else { 1 }))
            .collect();
        let index_stat = calc_engine::calc_core::StatId::of("CompanionIndex");
        let companions: Vec<Value> = build
            .companions
            .iter()
            .enumerate()
            .map(|(ci, c)| {
                let actor = env.minions.iter().copied().find(|&m| env.get(m, index_stat) == Some((ci + 1) as f64));
                let groups: Vec<Value> = c.skills.iter().map(|g| self.group_info(calc, actor.unwrap_or(env.player), g, 1)).collect();
                json!({"skill": c.skill, "has_actor": actor.is_some(), "groups": groups})
            })
            .collect();
        json!({"player": player, "companions": companions})
    }

    fn group_info(&self, calc: &Calc, actor: ActorId, group: &SkillGroup, part: u32) -> Value {
        use std::collections::HashSet;
        let data = &self.data;
        let env = &calc.env;
        let lookup = |name: &str| {
            data.skill(name).or_else(|| data.skills.gems_named(name).iter().find_map(|g| data.skill(&g.granted_effect_id)))
        };
        let active = calc_offence::build_active_skill(env, actor, group, part);
        let effect = data.skill(&active.id);
        let types: &HashSet<String> = &active.types;
        // Uma gem pode ter mais de uma skill ativa, e um grupo mais de uma gem ativa: o support serve se servir em uma.
        let mut others: Vec<calc_offence::ActiveSkill> = Vec::new();
        for g in group.gems.iter().filter(|g| g.enabled && group.enabled) {
            let Some(s) = lookup(&g.name).filter(|s| !s.support) else { continue };
            for s in calc_offence::gem_actives(data, &g.name, &s.id).into_iter().filter(|s| s.id != active.id) {
                let mut alone = group.clone();
                alone.gems.retain(|x| lookup(&x.name).is_some_and(|x| x.support));
                alone.gems.insert(0, Gem { name: s.id.clone(), ..g.clone() });
                others.push(calc_offence::build_active_skill(env, actor, &alone, 1));
            }
        }
        let first_gem = group.gems.iter().filter(|g| g.enabled).find_map(|g| lookup(&g.name).filter(|s| !s.support).map(|s| (g, s)));
        let parts: Vec<String> = first_gem
            .map(|(g, s)| {
                let actives = calc_offence::gem_actives(data, &g.name, &s.id);
                let label = |s: &calc_engine::calc_core::Skill, l: &str| if l.is_empty() || l == s.name { s.name.clone() } else { format!("{}: {l}", s.name) };
                let mut out: Vec<String> = actives[0].stat_sets.iter().map(|x| x.label.clone()).collect();
                for e in &actives[1..] {
                    out.extend(e.stat_sets.iter().map(|x| label(e, &x.label)));
                }
                out
            })
            .unwrap_or_default();
        // Totem cuja colocação é uma skill à parte (Siege Ballista): a parte 1, como no PoB, não tem dano; o dano começa
        // na skill seguinte.
        let suggested_part = first_gem.map_or(1, |(g, s)| {
            let actives = calc_offence::gem_actives(data, &g.name, &s.id);
            let deploys = actives.len() > 1 && actives[0].skill_types.iter().any(|t| t == "SummonsTotem");
            if deploys { actives[0].stat_sets.len() as u32 + 1 } else { 1 }
        });
        let mut seen_active = false;
        let gems: Vec<Value> = group
            .gems
            .iter()
            .map(|g| {
                let Some(s) = lookup(&g.name) else {
                    return json!({"name": g.name, "role": "unknown", "reason": "gem que os dados do motor não conhecem"});
                };
                if !s.support {
                    let first = !seen_active && g.enabled && group.enabled;
                    if first {
                        seen_active = true;
                    }
                    return json!({"name": g.name, "id": s.id, "role": if first { "active" } else { "extra" },
                        "reason": if first || !g.enabled || !group.enabled { Value::Null } else { json!("o dano medido é o da primeira gem do grupo; buffs e curses desta também contam") }});
                }
                if !g.enabled || !group.enabled || active.disabled.is_some() && active.id.is_empty() {
                    return json!({"name": g.name, "id": s.id, "role": "support", "accepted": Value::Null});
                }
                let own = active.supports.iter().any(|x| x.id == s.id);
                let other = if own { None } else { others.iter().find(|o| o.supports.iter().any(|x| x.id == s.id)).map(|o| o.name.clone()) };
                let accepted = own || other.is_some();
                let reason = if accepted {
                    None
                } else if effect.is_some_and(|e| e.cannot_be_supported) {
                    Some("esta skill não aceita supports".to_string())
                } else {
                    let excluded: Vec<&str> = s.exclude_skill_types.iter().filter(|t| types.contains(*t)).map(String::as_str).collect();
                    if !excluded.is_empty() {
                        Some(format!("não suporta skills do tipo {}", excluded.join(", ")))
                    } else if !s.require_skill_types.is_empty() && !calc_offence::type_expression_matches(&s.require_skill_types, types) {
                        let wanted: Vec<&str> = s.require_skill_types.iter().filter(|t| !matches!(t.as_str(), "AND" | "OR" | "NOT")).map(String::as_str).collect();
                        Some(format!("pede uma skill do tipo {}", wanted.join(" / ")))
                    } else {
                        Some("o motor não aceitou este support nesta skill".to_string())
                    }
                };
                json!({"name": g.name, "id": s.id, "role": "support", "accepted": accepted, "applies_to": other, "reason": reason})
            })
            .collect();
        let mut type_list: Vec<&String> = types.iter().collect();
        type_list.sort();
        json!({
            "id": active.id, "name": active.name, "level": active.level, "part": active.part,
            "parts": parts, "suggested_part": suggested_part,
            "disabled": active.disabled, "custom_logic": active.custom_logic, "types": type_list,
            "gems": gems,
        })
    }

    /// Detalhamento no último cálculo. `actor`: "player", "enemy" ou "minion:N" (N na ordem de `minions`).
    pub fn breakdown(&self, actor: &str, stat: &str) -> Result<Value, String> {
        Self::breakdown_in(self.last.as_ref().ok_or("nenhum cálculo feito ainda")?, actor, stat)
    }

    fn breakdown_in(calc: &Calc, actor: &str, stat: &str) -> Result<Value, String> {
        let env = &calc.env;
        let id = match actor {
            "player" => env.player,
            "enemy" => env.enemy,
            other => {
                let n: usize = other
                    .strip_prefix("minion:")
                    .and_then(|n| n.parse().ok())
                    .ok_or_else(|| format!("ator desconhecido: {other}"))?;
                *env.minions.get(n).ok_or_else(|| format!("não há minion {n}"))?
            }
        };
        let b: Breakdown = calc.breakdown(id, stat);
        Ok(json!({
            "actor": actor,
            "stat": b.stat,
            "base": b.base,
            "inc": b.inc,
            "more": b.more,
            "override": b.override_value,
            "total": b.total,
            "output": b.output,
            "mods": b.lines.iter().map(|l| json!({
                "kind": l.modifier.kind,
                "value": l.modifier.value,
                "effective": l.effective,
                "applies": l.effective.is_some(),
                "source": l.modifier.source,
                "when": l.modifier.when,
                "per": l.modifier.per.as_ref().map(|p| json!({
                    "stat": p.stat, "div": p.div, "limit": p.limit,
                    "current": env.get(id, p.stat),
                })),
            })).collect::<Vec<_>>(),
        }))
    }
}

/// Nomes dos arquivos de dados que o motor sabe ler (campos de `GameData`, menos `version`), para a página
/// não baixar o que o motor ignoraria.
#[wasm_bindgen]
pub fn data_files() -> Vec<String> {
    match serde_json::to_value(GameData::default()) {
        Ok(Value::Object(fields)) => fields.keys().filter(|k| *k != "version").map(|k| format!("{k}.json")).collect(),
        _ => Vec::new(),
    }
}

/// O motor lê este arquivo de dados? Além dos campos de `GameData` valem os `statmap_*.json`, que
/// `GameData::from_json_parts` junta ao `statmap` (linhas de Companion, custo e parte da defesa).
#[wasm_bindgen]
pub fn reads_data_file(name: &str) -> bool {
    (name.starts_with("statmap_") && name.ends_with(".json")) || data_files().iter().any(|f| f == name)
}

fn js_err(e: String) -> JsError {
    JsError::new(&e)
}

#[wasm_bindgen]
pub struct Engine {
    session: Session,
}

#[wasm_bindgen]
impl Engine {
    /// `names[i]` é o nome do arquivo de dados e `texts[i]` o conteúdo dele.
    #[wasm_bindgen(constructor)]
    pub fn new(version: &str, names: Vec<String>, texts: Vec<String>) -> Result<Engine, JsError> {
        if names.len() != texts.len() {
            return Err(js_err("names e texts com tamanhos diferentes".to_string()));
        }
        let parts: Vec<(&str, &str)> = names.iter().map(String::as_str).zip(texts.iter().map(String::as_str)).collect();
        Ok(Engine { session: Session::new(version, &parts).map_err(js_err)? })
    }

    pub fn info(&self) -> String {
        self.session.info().to_string()
    }

    pub fn calculate(&mut self, build_json: &str, repeat: u32) -> Result<String, JsError> {
        self.session.calculate(build_json, repeat).map(|v| v.to_string()).map_err(js_err)
    }

    pub fn breakdown(&self, actor: &str, stat: &str) -> Result<String, JsError> {
        self.session.breakdown(actor, stat).map(|v| v.to_string()).map_err(js_err)
    }

    /// `fields`: nomes de campo separados por vírgula ('' = todos).
    pub fn preview(&self, build_json: &str, fields: &str) -> Result<String, JsError> {
        let list: Vec<String> = fields.split(',').filter(|f| !f.is_empty()).map(str::to_string).collect();
        self.session.preview(build_json, &list).map(|v| v.to_string()).map_err(js_err)
    }

    pub fn inspect_item(&self, slot: &str, text: &str, level: u32) -> Result<String, JsError> {
        self.session.inspect_item(slot, text, level).map(|v| v.to_string()).map_err(js_err)
    }

    pub fn import_pob(&self, text: &str) -> Result<String, JsError> {
        self.session.import_pob(text).map(|v| v.to_string()).map_err(js_err)
    }

    pub fn skills_info(&self) -> Result<String, JsError> {
        self.session.skills_info().map(|v| v.to_string()).map_err(js_err)
    }

    /// `fields`: nomes de campo separados por vírgula.
    pub fn trial(&self, build_json: &str, fields: &str) -> Result<String, JsError> {
        let list: Vec<String> = fields.split(',').filter(|f| !f.is_empty()).map(str::to_string).collect();
        self.session.trial(build_json, &list).map(|v| v.to_string()).map_err(js_err)
    }

    pub fn export_pob(&self, build_json: &str) -> Result<String, JsError> {
        self.session.export_pob(build_json).map(|v| v.to_string()).map_err(js_err)
    }

    /// `sets_json`: `[{"add": [ids], "choices": {...}}]`; `fields`: nomes separados por vírgula.
    pub fn preview_many(&self, build_json: &str, sets_json: &str, fields: &str) -> Result<String, JsError> {
        let list: Vec<String> = fields.split(',').filter(|f| !f.is_empty()).map(str::to_string).collect();
        self.session.preview_many(build_json, sets_json, &list).map(|v| v.to_string()).map_err(js_err)
    }

    pub fn breakdown_of(&self, build_json: &str, actor: &str, stat: &str) -> Result<String, JsError> {
        self.session.breakdown_of(build_json, actor, stat).map(|v| v.to_string()).map_err(js_err)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn session() -> Session {
        let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/../../gamedata/1.0/");
        let read = |f: &str| std::fs::read_to_string(format!("{dir}{f}")).unwrap();
        let (c, s) = (read("character.json"), read("statmap.json"));
        Session::new("1.0", &[("character.json", &c), ("statmap.json", &s)]).unwrap()
    }

    #[test]
    fn monk_14_and_life_breakdown() {
        let mut s = session();
        let r = s.calculate(r#"{"class":"Monk","level":14}"#, 3).unwrap();
        assert_eq!(r["output"]["Life"], 198.0);
        assert_eq!(r["output"]["Mana"], 108.0);
        let r = s
            .calculate(r#"{"class":"Monk","level":14,"mods":[{"stat":"Life","kind":"inc","value":20,"source":"Custom"}]}"#, 1)
            .unwrap();
        assert!(r["output"]["Life"].as_f64().unwrap() > 198.0);
        assert!(r["player"]["stats"].as_array().unwrap().iter().any(|n| n == "Life"));
        let b = s.breakdown("player", "Life").unwrap();
        assert_eq!(b["inc"], 20.0);
        assert_eq!(b["output"], r["output"]["Life"]);
        assert!(b["mods"].as_array().unwrap().iter().any(|m| m["source"] == "Custom" && m["kind"] == "inc" && m["applies"] == true));
        assert!(s.breakdown("minion:0", "Life").is_err());
        assert!(data_files().contains(&"character.json".to_string()));
    }

    fn full_session() -> Session {
        let dir = std::path::Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/../../gamedata/1.0"));
        let mut parts = Vec::new();
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            let name = path.file_name().unwrap().to_string_lossy().to_string();
            if reads_data_file(&name) {
                parts.push((name, std::fs::read_to_string(&path).unwrap()));
            }
        }
        let refs: Vec<(&str, &str)> = parts.iter().map(|(n, t)| (n.as_str(), t.as_str())).collect();
        Session::new("1.0", &refs).unwrap()
    }

    /// O que os editores da página chamam: prévia sem guardar, leitura de item, grupos de skill e importação.
    #[test]
    fn editors_api() {
        let mut s = full_session();
        let base = r#"{"class":"Warrior","level":40,"skills":[{"gems":[{"name":"Earthquake","level":10},{"name":"Spell Echo"}]}]}"#;
        let r = s.calculate(base, 1).unwrap();
        let life = r["output"]["Life"].as_f64().unwrap();

        // prévia: outra build, só os campos pedidos, e o detalhamento continua no último `calculate`
        let p = s.preview(r#"{"class":"Warrior","level":41}"#, &["Life".to_string(), "NaoExiste".to_string()]).unwrap();
        assert!(p["player"]["Life"].as_f64().unwrap() > life);
        assert_eq!(p["player"].as_object().unwrap().len(), 1);
        assert_eq!(s.breakdown("player", "Life").unwrap()["output"], life);

        // grupos: a ativa, e o support de spell recusado num ataque, com motivo
        let info = s.skills_info().unwrap();
        let gems = info["player"][0]["gems"].as_array().unwrap();
        assert_eq!(gems[0]["role"], "active");
        assert_eq!(gems[1]["role"], "support");
        assert_eq!(gems[1]["accepted"], false);
        assert!(gems[1]["reason"].as_str().unwrap().len() > 5);

        // item no formato do jogo (Ctrl+C)
        let text = "Rarity: Rare\nDoom Bane\nMorning Star\n--------\nPhysical Damage: 10-20\n--------\nItem Level: 60\n--------\n+21 to Strength\nUma linha que nao existe no jogo\n".replace("\\n", "\n");
        let item = s.inspect_item("Weapon 1", &text, 40).unwrap();
        assert_eq!(item["base"]["name"], "Morning Star");
        assert!(item["weapon"]["damage"]["Physical"].is_array());
        let lines = item["lines"].as_array().unwrap();
        assert!(lines.iter().any(|l| l["text"] == "+21 to Strength" && l["state"] == "modelled"));
        assert!(lines.iter().any(|l| l["state"] == "unmodelled"));
        assert!(s.inspect_item("Weapon 1", "isto nao e um item", 40).is_err());

        // importação do PoB: XML mínimo e texto inválido
        let xml = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../oracle/builds/squire.xml")).unwrap();
        let imported = s.import_pob(&xml).unwrap();
        assert_eq!(imported["build"]["class"], "Duelist");
        assert!(imported["build"]["passives"].as_array().unwrap().len() > 100);
        assert!(imported["warnings"].is_array());
        assert!(s.import_pob("isto não é um código").is_err());

        // exportação: XML e código que importam de volta na mesma build
        let build_json = imported["build"].to_string();
        let exported = s.export_pob(&build_json).unwrap();
        assert!(exported["xml"].as_str().unwrap().starts_with("<?xml"));
        let back = s.import_pob(exported["code"].as_str().unwrap()).unwrap();
        assert_eq!(back["build"], imported["build"]);

        // várias builds de uma vez e o detalhamento de outra build
        let many = s.preview_many(base, r#"[{"add":[]},{"add":[1],"choices":{"1":"Str"}}]"#, &["Life".to_string()]).unwrap();
        assert_eq!(many["count"], 2);
        assert_eq!(many["results"][0]["Life"], life);
        let other = s.breakdown_of(r#"{"class":"Warrior","level":41}"#, "player", "Life").unwrap();
        assert!(other["output"].as_f64().unwrap() > life);
        assert_eq!(s.breakdown("player", "Life").unwrap()["output"], life);
    }

    #[test]
    fn from_json_parts_matches_load() {
        let dir = std::path::Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/../../gamedata/1.0"));
        let loaded = GameData::load(dir).unwrap();
        let mut parts = Vec::new();
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.extension().is_some_and(|e| e == "json") {
                parts.push((path.file_name().unwrap().to_string_lossy().to_string(), std::fs::read_to_string(&path).unwrap()));
            }
        }
        let refs: Vec<(&str, &str)> = parts.iter().map(|(n, t)| (n.as_str(), t.as_str())).collect();
        let data = GameData::from_json_parts("1.0", &refs).unwrap();
        assert_eq!(data.passives.len(), loaded.passives.len());
        assert_eq!(data.statmap.len(), loaded.statmap.len());
        assert_eq!(serde_json::to_value(&data.character).unwrap(), serde_json::to_value(&loaded.character).unwrap());
    }
}
