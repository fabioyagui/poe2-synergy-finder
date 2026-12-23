//! `itemLib.applyRange` contra o PoB: `ranges.json` é o que o `Modules/ItemTools.lua` do PoB instalado devolve para
//! cada linha com faixa de `items.json`, dos uniques do PoB e das builds reais, em vários pontos da faixa e com
//! multiplicadores (gerado por `tools/items/make_range_fixtures.py`). O porte tem de devolver o mesmo texto.
use calc_core::GameData;
use calc_items::{apply_range, is_zero_value_line};
use serde_json::Value;
use std::path::PathBuf;

#[test]
fn apply_range_matches_pob() {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../gamedata/1.0");
    let data = GameData::load(&dir).expect("gamedata/1.0");
    let text = std::fs::read_to_string(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/ranges.json")).unwrap();
    let all: Value = serde_json::from_str(&text).unwrap();
    let cases = all["cases"].as_array().unwrap();
    assert!(cases.len() > 10000, "ranges.json curto demais: {}", cases.len());
    let mut failures = Vec::new();
    for c in cases {
        let line = c[0].as_str().unwrap();
        let range = c[1].as_f64().unwrap();
        let scalar = c[2].as_f64().unwrap_or(1.0);
        let base = c[3].as_f64();
        let ours = apply_range(&data.itemmap, line, range, scalar, base);
        if ours != c[4].as_str().unwrap() {
            failures.push(format!("{line} @ {range} x{scalar} base {base:?}: motor \"{ours}\", PoB {}", c[4]));
        } else if is_zero_value_line(&ours) != c[5].as_bool().unwrap() {
            failures.push(format!("{line} @ {range}: isZeroValueLine do motor {} != PoB {}", !c[5].as_bool().unwrap(), c[5]));
        }
    }
    assert!(failures.is_empty(), "{} de {} linhas diferem do PoB:\n{}", failures.len(), cases.len(), failures.iter().take(60).cloned().collect::<Vec<_>>().join("\n"));
}
