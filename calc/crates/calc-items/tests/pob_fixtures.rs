//! Itens contra o PoB: `fixtures.json` é o que o `Classes/Item.lua` do PoB instalado monta para cada item de
//! `tools/items/test_items.py` (gerado por `tools/items/make_fixtures.py`; a fonte e a versão estão no arquivo).
//! O motor tem de dar a mesma base, qualidade, dados de arma, dados de armadura, Spirit e os mesmos mods que sobram.
use calc_core::GameData;
use calc_items::{item_stats, parse_item};
use serde_json::{json, Value};
use std::path::PathBuf;

fn data() -> GameData {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../gamedata/1.0");
    GameData::load(&dir).expect("gamedata/1.0")
}

fn fixtures() -> Vec<Value> {
    let text = std::fs::read_to_string(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures.json")).unwrap();
    let all: Value = serde_json::from_str(&text).unwrap();
    all["items"].as_array().unwrap().clone()
}

fn num(v: f64) -> String {
    format!("{:.4}", v)
}

fn key(stat: &str, kind: &Value, value: f64, when: &Value, per: &Value, target: &Value) -> String {
    let mut conds: Vec<String> = when.as_array().map(|a| a.iter().map(|c| c.to_string()).collect()).unwrap_or_default();
    conds.sort();
    let per = if per.is_null() { "".to_string() } else { format!("{} /{} <{}", per["stat"], num(per["div"].as_f64().unwrap_or(1.0)), per["limit"]) };
    format!("{stat} {kind} {} when[{}] per[{per}] {target}", num(value), conds.join(","))
}

fn close(a: f64, b: f64) -> bool {
    (a - b).abs() < 1e-6
}

#[test]
fn items_match_pob() {
    let data = data();
    let mut failures: Vec<String> = Vec::new();
    let mut checked = 0;
    for f in fixtures() {
        let name = f["name"].as_str().unwrap();
        let mut fail = |what: String| failures.push(format!("{name}: {what}"));
        let item = match parse_item(&data, f["text"].as_str().unwrap()) {
            Ok(item) => item,
            Err(why) => {
                fail(why);
                continue;
            }
        };
        if item.base.id != f["base_id"].as_str().unwrap() {
            fail(format!("base {} != {}", item.base.id, f["base_id"]));
        }
        if !close(item.quality, f["quality"].as_f64().unwrap()) {
            fail(format!("qualidade {} != {}", item.quality, f["quality"]));
        }
        if item.rarity != f["rarity"].as_str().unwrap() {
            fail(format!("raridade {} != {}", item.rarity, f["rarity"]));
        }
        if item.corrupted != f["corrupted"].as_bool().unwrap() {
            fail(format!("corrupted {}", item.corrupted));
        }
        let slot_num = f["slot_num"].as_u64().map(|n| n as u32);
        let stats = item_stats(&data, &item, f["slot"].as_str().unwrap(), slot_num, f["bonded"].as_bool().unwrap(), 1);

        match (&stats.weapon, f.get("weapon")) {
            (Some(w), Some(p)) => {
                for t in 0..5 {
                    let ours = w.damage[t];
                    let theirs = p["damage"][t].as_array().map(|a| (a[0].as_f64().unwrap(), a[1].as_f64().unwrap()));
                    if ours.map(|(a, b)| (num(a), num(b))) != theirs.map(|(a, b)| (num(a), num(b))) {
                        fail(format!("dano {}: {ours:?} != {theirs:?}", calc_items::DAMAGE_TYPES[t]));
                    }
                }
                for (what, ours, theirs) in [("crit", w.crit_chance, &p["crit_chance"]), ("aps", w.attack_rate, &p["attack_rate"]), ("range", w.range, &p["range"])] {
                    if !close(ours, theirs.as_f64().unwrap()) {
                        fail(format!("{what} {ours} != {theirs}"));
                    }
                }
                if w.reload_time.map(num) != p["reload_time"].as_f64().map(num) {
                    fail(format!("reload {:?} != {}", w.reload_time, p["reload_time"]));
                }
            }
            (None, None) => {}
            (ours, theirs) => fail(format!("arma: {ours:?} != {theirs:?}")),
        }
        match (&stats.armour, f.get("armour")) {
            (Some(a), Some(p)) => {
                for (what, ours, theirs) in [("armour", a.armour, &p["armour"]), ("evasion", a.evasion, &p["evasion"]), ("es", a.energy_shield, &p["energy_shield"]), ("ward", a.ward, &p["ward"])] {
                    if !close(ours, theirs.as_f64().unwrap()) {
                        fail(format!("{what} {ours} != {theirs}"));
                    }
                }
                if a.block_chance.map(num) != p["block_chance"].as_f64().map(num) {
                    fail(format!("block {:?} != {}", a.block_chance, p["block_chance"]));
                }
            }
            (None, None) => {}
            (ours, theirs) => fail(format!("armadura: {ours:?} != {theirs:?}")),
        }
        let pob_spirit = f["spirit"].as_f64().filter(|v| *v != 0.0);
        if stats.spirit.filter(|v| *v != 0.0).map(num) != pob_spirit.map(num) {
            fail(format!("spirit {:?} != {:?}", stats.spirit, pob_spirit));
        }

        // Os mods que sobram: os do PoB que o motor representa (os `unfit` são tipos que o motor não tem, como LIST).
        let mut ours: Vec<String> = stats
            .mods
            .iter()
            // Acréscimo da parte Buffs: `ExtraSkill:<nome>` é o `ExtraSkill` (LIST) do PoB, fora dos mods comparados.
            .filter(|m| !m.stat.name().starts_with("ExtraSkill:"))
            .map(|m| key(&m.stat.name(), &json!(m.kind), m.value, &json!(m.when), &json!(m.per), &json!(m.target)))
            .collect();
        let mut theirs: Vec<String> = f["mods"]
            .as_array()
            .unwrap()
            .iter()
            .map(|m| key(m["stat"].as_str().unwrap(), &m["kind"], m["value"].as_f64().unwrap(), &m["when"], &m["per"], &m["target"]))
            .collect();
        // Linha que o motor deixa inteira de fora por ter um mod que ele não representa: desconta os outros mods dela.
        for partial in f["partial"].as_array().unwrap() {
            let line = partial["line"].as_str().unwrap();
            if stats.unmodelled.iter().any(|u| u == line || u.strip_prefix("Bonded: ") == Some(line)) {
                for m in partial["mods"].as_array().unwrap() {
                    let k = key(m["stat"].as_str().unwrap(), &m["kind"], m["value"].as_f64().unwrap(), &m["when"], &m["per"], &m["target"]);
                    if let Some(at) = theirs.iter().position(|t| *t == k) {
                        theirs.remove(at);
                    }
                }
            }
        }
        // tools/items/manual.json: linha que o PoB 0.27.0 não lê e o motor lê. Tem de dar a flag, e só ela.
        if f["text"].as_str().unwrap().contains("Cold Damage from Hits also Contributes to Flammability and Ignite Magnitudes") {
            match ours.iter().position(|m| m.starts_with("ColdCanIgnite ")) {
                Some(at) => drop(ours.remove(at)),
                None => fail("sem ColdCanIgnite da linha das Blueflame Bracers".to_string()),
            }
        }
        ours.sort();
        theirs.sort();
        if ours != theirs {
            let missing: Vec<&String> = theirs.iter().filter(|t| !ours.contains(t)).collect();
            let extra: Vec<&String> = ours.iter().filter(|t| !theirs.contains(t)).collect();
            fail(format!("mods: faltam {missing:?}; sobram {extra:?}; não modelado {:?}", stats.unmodelled));
        }
        checked += 1;
    }
    assert!(checked > 50, "poucos itens conferidos: {checked}");
    assert!(failures.is_empty(), "{} divergências do PoB:\n{}", failures.len(), failures.join("\n"));
}
