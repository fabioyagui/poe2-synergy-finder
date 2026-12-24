//! Opções da aba Configuration do PoB (`Modules/ConfigOptions.lua`), aplicadas a partir de `skillstatmap.json`,
//! seção `config` (gerada por `tools/offence/export_skillstatmap.py`, que executa o `apply` de cada opção).
//! Porta `ConfigTabClass:BuildModList` (PoB `Classes/ConfigTab.lua`): `check` vale ligada; numérica vale com valor
//! diferente de zero (ou o `placeholder`); `list` vale com o valor escolhido; `default` é o valor de quem não mexeu.
//! Path of Building Community, licença MIT.
//!
//! O que cada mod vira no motor:
//! - `Condition:X` (FLAG) sem outra tag -> condição `X` do ator (jogador ou inimigo);
//! - `Multiplier:X` (BASE) sem outra tag -> saída `Multiplier:X` do ator (é o que `per` lê) e modificador `Base`;
//! - o resto -> modificador comum, pelo mesmo conversor das skills.
//! As tags `Condition Combat/Effective/Buffed` e `IgnoreCond` saem: o motor calcula no modo "Effective" do PoB.
//! Mod `opaque` (lê `data` ou a build) ou com tag que o motor não tem: aviso em `unmodelled`, nada aplicado.
//! Opção que a build não mexeu (vale pelo padrão do PoB) entra com a fonte interna `Config`, e o que dela não se
//! aplica sai numa linha só (`Config`, "padrões do PoB não aplicados: ..."), para não encher o relatório.
use crate::convert::{convert, Converted};
use calc_core::{ActorId, Env, Mod, PobMod, StatId};
use std::sync::{Arc, Mutex};
use serde_json::Value;

/// Opções que outro trecho do motor já lê direto da config (não aplicar de novo aqui).
const HANDLED_ELSEWHERE: &[&str] = &[
    "enemyIsBoss",
    "enemyLevel",
    "enemyCritChance",
    "enemyCritDamage",
    "enemySpeed",
    "enemyPhysicalReduction",
    "enemyDamageType",
    "enemyBlockChance",
    "enemyArmour",
    "enemyEvasion",
    "enemyFireResist",
    "enemyColdResist",
    "enemyLightningResist",
    "enemyChaosResist",
    "conditionLowLife",
    "conditionLowEnergyShield",
    "conditionEnemyRareOrUnique",
    "bannerPlanted",
    "windDancerStacks",
    "usePowerCharges",
    "useFrenzyCharges",
    "useEnduranceCharges",
    "overridePowerCharges",
    "overrideFrenzyCharges",
    "overrideEnduranceCharges",
    "resistancePenalty",
    "ailmentMode",
];

fn always_true(tag: &Value) -> bool {
    match tag.get("type").and_then(|v| v.as_str()) {
        Some("IgnoreCond") => true,
        Some("Condition") => {
            matches!(tag.get("var").and_then(|v| v.as_str()), Some("Combat" | "Effective" | "Buffed"))
                && tag.get("neg").and_then(|v| v.as_bool()) != Some(true)
        }
        _ => false,
    }
}

/// Valor da opção para o `apply`: `None` = a opção não vale.
enum Input {
    On,
    Number(f64),
    Choice(String),
}

fn input(option: &Value, given: Option<&Value>) -> Option<Input> {
    let kind = option.get("type").and_then(|v| v.as_str()).unwrap_or("");
    let value = given.or_else(|| option.get("default"));
    match kind {
        "check" => (value.and_then(|v| v.as_bool()) == Some(true)).then_some(Input::On),
        "list" => value.map(|v| Input::Choice(v.as_str().map(|s| s.to_string()).unwrap_or_else(|| v.to_string()))),
        "count" | "integer" | "countAllowZero" | "float" => {
            let num = |v: &Value| v.as_f64().or_else(|| v.as_str().and_then(|s| s.trim().parse().ok()));
            let valid = |n: f64| n != 0.0 || kind != "count";
            value.and_then(num).filter(|&n| valid(n)).or_else(|| option.get("placeholder").and_then(num).filter(|&n| valid(n))).map(Input::Number)
        }
        _ => None,
    }
}

/// `Condition:X` ou `Multiplier:X` que depende de outra condição ou de um valor calculado (`Condition`,
/// `ActorCondition` do inimigo, `StatThreshold`): fica para `apply_late`, quando Life e as condições já existem.
fn deferred(name: &str, kind: &str, tags: &[Value]) -> bool {
    let target = (name.starts_with("Condition:") && kind == "FLAG") || (name.starts_with("Multiplier:") && kind == "BASE");
    target
        && !tags.is_empty()
        && tags.iter().all(|t| match t.get("type").and_then(|v| v.as_str()) {
            Some("Condition") => true,
            Some("ActorCondition") => t.get("actor").and_then(|v| v.as_str()) == Some("enemy"),
            Some("StatThreshold") => t.get("threshold").and_then(|v| v.as_f64()).is_some() && t.get("upper").is_none() && t.get("actor").is_none(),
            _ => false,
        })
}

/// Tag de um mod adiado, já com os ids resolvidos.
enum Hold {
    Cond(Vec<StatId>, bool),
    EnemyCond(Vec<StatId>, bool),
    Stat(StatId, f64),
}

fn hold_of(tag: &Value) -> Option<Hold> {
    let vars = |t: &Value| -> Vec<StatId> {
        let mut out: Vec<StatId> =
            t.get("varList").and_then(|v| v.as_array()).map(|l| l.iter().filter_map(|x| x.as_str().map(StatId::of)).collect()).unwrap_or_default();
        if let Some(v) = t.get("var").and_then(|v| v.as_str()) {
            out.push(StatId::of(v));
        }
        out
    };
    let neg = tag.get("neg").and_then(|v| v.as_bool()) == Some(true);
    match tag.get("type").and_then(|v| v.as_str()) {
        Some("Condition") => Some(Hold::Cond(vars(tag), neg)),
        Some("ActorCondition") => Some(Hold::EnemyCond(vars(tag), neg)),
        Some("StatThreshold") => Some(Hold::Stat(
            StatId::of(tag.get("stat").and_then(|v| v.as_str()).unwrap_or("")),
            tag.get("threshold").and_then(|v| v.as_f64()).unwrap_or(f64::INFINITY),
        )),
        _ => None,
    }
}

fn holds(env: &Env, actor: ActorId, hold: &Option<Hold>) -> bool {
    match hold {
        Some(Hold::Cond(ids, neg)) => ids.iter().any(|v| env.actor(actor).conditions.contains(v)) != *neg,
        Some(Hold::EnemyCond(ids, neg)) => ids.iter().any(|v| env.actor(env.enemy).conditions.contains(v)) != *neg,
        Some(Hold::Stat(stat, threshold)) => env.get(actor, *stat).unwrap_or(0.0) >= *threshold,
        None => false,
    }
}

/// O que uma opção faz no ambiente, já convertido (nada aqui depende do ator: só de `skillstatmap.json` e da
/// config da build). `true` = no inimigo.
#[derive(Clone)]
enum Action {
    Cond(bool, StatId),
    OutAdd(bool, StatId, f64),
    Mod(bool, Mod),
    Note(String, String),
}

/// Mod adiado para a segunda passada: vale quando todas as tags valem.
struct Late {
    enemy: bool,
    holds: Vec<Option<Hold>>,
    actions: Vec<Action>,
    /// Opção que a build não mexeu: os avisos dela viram uma linha só.
    default_var: Option<String>,
}

#[derive(Default)]
struct Plan {
    early: Vec<Action>,
    late: Vec<Late>,
}

fn execute(env: &mut Env, action: &Action) {
    let actor = |env: &Env, enemy: bool| if enemy { env.enemy } else { env.player };
    match action {
        Action::Cond(enemy, id) => {
            let a = actor(env, *enemy);
            env.actor_mut(a).conditions.insert(*id);
        }
        Action::OutAdd(enemy, id, v) => {
            let a = actor(env, *enemy);
            let old = env.get(a, *id).unwrap_or(0.0);
            env.set(a, *id, old + v);
        }
        Action::Mod(enemy, m) => {
            let a = actor(env, *enemy);
            env.add_mod(a, m.clone());
        }
        Action::Note(source, what) => env.note_unmodelled(source, what),
    }
}

/// Plano da config: montado uma vez por (dados, config da build) e reaproveitado entre cálculos. A conversão das
/// 542 opções custava mais que o cálculo da skill; a chave é o endereço dos dados mais a config serializada.
fn plan_for(env: &Env) -> Arc<Plan> {
    static CACHE: Mutex<Vec<(usize, usize, String, Arc<Plan>)>> = Mutex::new(Vec::new());
    let data_key = Arc::as_ptr(&env.data) as usize;
    let size = env.data.skillstatmap.config.len();
    // Chaves em ordem: dois mapas com o mesmo conteúdo dão a mesma chave.
    let sorted: std::collections::BTreeMap<&String, &Value> = env.build.config.iter().collect();
    let config_key = serde_json::to_string(&sorted).unwrap_or_default();
    let mut cache = CACHE.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(hit) = cache.iter().find(|(d, n, c, _)| *d == data_key && *n == size && *c == config_key) {
        return hit.3.clone();
    }
    let plan = Arc::new(build_plan(env));
    if cache.len() >= 8 {
        cache.remove(0);
    }
    cache.push((data_key, size, config_key, plan.clone()));
    plan
}

/// Aplica as opções da config no jogador e no inimigo. Chamado uma vez, no `setup` de `offence-inherent`.
pub fn apply(env: &mut Env) {
    run(env, false);
}

/// Segunda passada, no `run` de `offence-main-skill` (Life e Mana já calculadas): as condições e os multiplicadores
/// da config que dependem de outra condição ou de um valor do ator (ex.: `inDemonForm` pede Life >= 2, e
/// `demonFormStacks` pede a condição DemonForm). Quem roda antes disso (pools, reserva) não os vê.
pub fn apply_late(env: &mut Env) {
    run(env, true);
}

fn run(env: &mut Env, late: bool) {
    let plan = plan_for(env);
    if !late {
        for action in &plan.early {
            execute(env, action);
        }
        return;
    }
    // Na segunda passada uma condição pode ligar outra: repete até nada mudar (no máximo 4 voltas).
    let mut done = vec![false; plan.late.len()];
    let mut defaults_skipped: Vec<String> = Vec::new();
    for _round in 0..4 {
        let mut changed = false;
        for (i, item) in plan.late.iter().enumerate() {
            let actor = if item.enemy { env.enemy } else { env.player };
            if done[i] || !item.holds.iter().all(|h| holds(env, actor, h)) {
                continue;
            }
            done[i] = true;
            changed = true;
            for action in &item.actions {
                match (action, &item.default_var) {
                    (Action::Note(..), Some(var)) => {
                        if !defaults_skipped.contains(var) {
                            defaults_skipped.push(var.clone());
                        }
                    }
                    _ => execute(env, action),
                }
            }
        }
        if !changed {
            break;
        }
    }
    if !defaults_skipped.is_empty() {
        env.note_unmodelled("Config", &format!("padrões do PoB não aplicados (opções que a build não mexeu): {}", defaults_skipped.join(", ")));
    }
}

fn build_plan(env: &Env) -> Plan {
    let data = &env.data;
    let build = &env.build;
    let mut plan = Plan::default();
    let mut vars: Vec<&String> = data.skillstatmap.config.keys().collect();
    vars.sort();
    let mut defaults_skipped: Vec<String> = Vec::new();
    for var in &vars {
        if HANDLED_ELSEWHERE.contains(&var.as_str()) {
            continue;
        }
        let option = &data.skillstatmap.config[var.as_str()];
        let given = build.config.get(var.as_str());
        let Some(inp) = input(option, given) else { continue };
        let mods: &[Value] = match &inp {
            Input::Choice(c) => option.get("values").and_then(|v| v.get(c)).and_then(|v| v.as_array()).map_or(&[], |v| v.as_slice()),
            _ => option.get("mods").and_then(|v| v.as_array()).map_or(&[], |v| v.as_slice()),
        };
        let source = if given.is_some() { format!("Config:{var}") } else { "Config".to_string() };
        let mut early: Vec<Action> = Vec::new();
        for m in mods.iter() {
            let enemy = m.get("target").and_then(|v| v.as_str()) == Some("enemy");
            let name = m.get("name").and_then(|v| v.as_str()).unwrap_or("?");
            if m.get("opaque").and_then(|v| v.as_bool()) == Some(true) {
                early.push(Action::Note(source.clone(), format!("{name}: a opção lê dados do PoB ou a build; não aplicada")));
                continue;
            }
            // Flag que só existe num valor (ou a partir dele).
            if let Input::Number(n) = inp {
                if m.get("only").and_then(|v| v.as_f64()).is_some_and(|o| o != n) || m.get("from").and_then(|v| v.as_f64()).is_some_and(|f| n < f) {
                    continue;
                }
            }
            let value = match (&inp, m.get("a").and_then(|v| v.as_f64())) {
                (Input::Number(n), Some(a)) => {
                    let mut v = m.get("b").and_then(|v| v.as_f64()).unwrap_or(0.0) + a * n;
                    if let Some(cap) = m.get("cap").and_then(|v| v.as_f64()) {
                        v = v.min(cap);
                    }
                    if let Some(floor) = m.get("floor").and_then(|v| v.as_f64()) {
                        v = v.max(floor);
                    }
                    Some(Value::from(v))
                }
                _ => m.get("value").cloned(),
            };
            if value.as_ref().and_then(|v| v.as_bool()) == Some(false) {
                continue;
            }
            let tags: Vec<Value> =
                m.get("tags").and_then(|v| v.as_array()).map(|l| l.iter().filter(|t| !always_true(t)).cloned().collect()).unwrap_or_default();
            let kind = m.get("kind").and_then(|v| v.as_str()).unwrap_or("");
            // A Armour da quebra é um debuff global: quem a aplica é `exposure::debuffs` (quebra total) ou aqui (parcial).
            if name == "Armour" && enemy && var.as_str() == "conditionEnemyArmourBroken" {
                continue;
            }
            let tags: Vec<Value> = if name == "Armour" && var.as_str() == "multiplierArmourBreak" {
                tags.into_iter().filter(|t| t.get("type").and_then(|v| v.as_str()) != Some("GlobalEffect")).collect()
            } else {
                tags
            };
            let is_deferred = deferred(name, kind, &tags);
            // Valor zero em BASE/INC não muda nada (opção numérica posta em 0). Num mod adiado o PoB também não
            // aplica nada, mas a tag é conferida antes (mantém a ordem da versão sem plano).
            let zero = matches!(kind, "BASE" | "INC") && value.as_ref().and_then(|v| v.as_f64()) == Some(0.0);
            if is_deferred {
                let mut actions = Vec::new();
                if !zero {
                    actions_of(&mut actions, enemy, &source, name, kind, value, Vec::new(), m);
                }
                plan.late.push(Late {
                    enemy,
                    holds: tags.iter().map(hold_of).collect(),
                    actions,
                    default_var: given.is_none().then(|| (*var).clone()),
                });
            } else if !zero {
                actions_of(&mut early, enemy, &source, name, kind, value, tags, m);
            }
        }
        if given.is_none() && early.iter().any(|a| matches!(a, Action::Note(..))) {
            early.retain(|a| !matches!(a, Action::Note(..)));
            defaults_skipped.push((*var).clone());
        }
        plan.early.extend(early);
    }
    if !defaults_skipped.is_empty() {
        plan.early.push(Action::Note(
            "Config".to_string(),
            format!("padrões do PoB não aplicados (opções que a build não mexeu): {}", defaults_skipped.join(", ")),
        ));
    }
    plan
}

#[allow(clippy::too_many_arguments)]
fn actions_of(out: &mut Vec<Action>, enemy: bool, source: &str, name: &str, kind: &str, value: Option<Value>, tags: Vec<Value>, raw: &Value) {
    if tags.is_empty() {
        if let (Some(cond), "FLAG") = (name.strip_prefix("Condition:"), kind) {
            out.push(Action::Cond(enemy, StatId::of(cond)));
            return;
        }
        if let (true, "BASE", Some(v)) = (name.starts_with("Multiplier:"), kind, value.as_ref().and_then(|v| v.as_f64())) {
            out.push(Action::OutAdd(enemy, StatId::of(name), v));
        }
    }
    let list = |key: &str| -> Vec<String> {
        raw.get(key).and_then(|v| v.as_array()).map(|l| l.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default()
    };
    let pob = PobMod { name: name.to_string(), kind: kind.to_string(), value, flags: list("flags"), keyword_flags: list("keyword_flags"), tags, ..PobMod::default() };
    out.push(match convert(&pob, None, source, 0.0) {
        Converted::Mod(m) => Action::Mod(enemy, m),
        Converted::Data(key, _) => Action::Note(source.to_string(), format!("SkillData {}: opção de skill não aplicada", key.name())),
        Converted::Global(n) => Action::Note(source.to_string(), format!("{n}: efeito global (buff/debuff) não aplicado")),
        Converted::Skip(why) => Action::Note(source.to_string(), why),
    });
}
