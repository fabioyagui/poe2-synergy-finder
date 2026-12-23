//! Ferramenta de conferência da parte Itens: lê `[{"slot", "text", "slot_num"?, "saved"?}]` (JSON) e escreve o que
//! o motor monta para cada item: qualidade, as linhas depois de `applyRange`, armadura/arma e os mods que sobram.
//! Uso: cargo run --release -p calc-items --example dump_items -- <gamedata/1.0> <itens.json>
use calc_core::GameData;
use calc_items::{item_stats, parse_item, DEFAULT_ITEM_QUALITY};
use serde_json::{json, Value};
use std::path::PathBuf;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let data = GameData::load(&PathBuf::from(&args[1])).expect("gamedata");
    let items: Vec<Value> = serde_json::from_str(&std::fs::read_to_string(&args[2]).expect("itens")).expect("JSON");
    let mut out = Vec::new();
    for it in &items {
        let slot = it["slot"].as_str().unwrap_or("Helmet");
        let mut item = match parse_item(&data, it["text"].as_str().unwrap_or("")) {
            Ok(item) => item,
            Err(why) => {
                out.push(json!({"slot": slot, "error": why}));
                continue;
            }
        };
        if !it["saved"].as_bool().unwrap_or(false) {
            item.normalise_quality(DEFAULT_ITEM_QUALITY);
        }
        let slot_num = it["slot_num"].as_u64().map(|n| n as u32);
        let stats = item_stats(&data, &item, slot, slot_num, it["bonded"].as_bool().unwrap_or(false), it["level"].as_u64().unwrap_or(1) as u32);
        out.push(json!({
            "slot": slot, "name": item.name, "base": item.base.name, "quality": item.quality,
            "lines": item.lines.iter().map(|l| json!({"text": l.text, "raw": l.raw, "range": l.range, "scalar": l.value_scalar})).collect::<Vec<_>>(),
            "mods": stats.mods.iter().map(|m| json!({"stat": m.stat.name(), "kind": format!("{:?}", m.kind), "value": m.value})).collect::<Vec<_>>(),
            "armour": stats.armour.as_ref().map(|a| json!({"armour": a.armour, "evasion": a.evasion, "energy_shield": a.energy_shield, "ward": a.ward, "block": a.block_chance})),
            "weapon": stats.weapon.as_ref().map(|w| json!({"damage": w.damage, "crit": w.crit_chance, "aps": w.attack_rate})),
            "flask": stats.flask.as_ref().map(|f| json!({"life_total": f.life_total, "life_base": f.life_base, "mana_base": f.mana_base, "charges_max": f.charges_max, "duration": f.duration})),
            "spirit": stats.spirit,
            "unmodelled": stats.unmodelled,
        }));
    }
    println!("{}", serde_json::to_string_pretty(&out).unwrap());
}
