//! Registro de leitura (falha em silêncio): os casos `oracle/cases/12-silencio-*.json` dizem que linhas têm de
//! aparecer (`unmodelled_tem`) e quais não podem (`unmodelled_nao_tem`, por trecho) em `unmodelled`. Os campos dos
//! mesmos casos são conferidos contra o PoB por `oracle/parity.py`.
use calc_engine::calc_core::{Build, GameData};
use std::path::Path;
use std::sync::Arc;

#[test]
fn silence_cases() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let data = Arc::new(GameData::load(&root.join("gamedata/1.0")).expect("gamedata/1.0 carrega"));
    let pipeline = calc_engine::pipeline().unwrap();
    let mut seen = 0;
    for entry in std::fs::read_dir(root.join("oracle/cases")).unwrap() {
        let path = entry.unwrap().path();
        let name = path.file_name().unwrap().to_string_lossy().to_string();
        if !name.starts_with("12-silencio-") {
            continue;
        }
        let cases: Vec<serde_json::Value> = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        for case in cases {
            let build: Build = serde_json::from_value(case["build"].clone()).unwrap();
            let calc = calc_engine::calculate(data.clone(), build.clone(), &pipeline).unwrap();
            let lines: Vec<&str> = calc.env.unmodelled.iter().map(|u| u.what.as_str()).collect();
            let sources: Vec<&str> = calc.env.unmodelled.iter().map(|u| u.source.as_str()).collect();
            let list = |key: &str| -> Vec<String> {
                case[key].as_array().map(|l| l.iter().map(|v| v.as_str().unwrap().to_string()).collect()).unwrap_or_default()
            };
            for want in list("unmodelled_tem") {
                assert!(lines.contains(&want.as_str()), "{}: falta a linha {want:?}; tem {lines:?}", case["name"]);
            }
            for not in list("unmodelled_nao_tem") {
                let hit = lines.iter().zip(&sources).any(|(l, s)| l.contains(&not) || s.contains(&not));
                assert!(!hit, "{}: não devia ter {not:?}; tem {lines:?}", case["name"]);
            }
            // Com o registro desligado (buscas em massa) nenhuma linha do registro é escrita.
            let mut env = calc_engine::calc_core::build_env(data.clone(), build).unwrap();
            env.track_reads = false;
            pipeline.run(&mut env);
            env.note_unread();
            assert!(!env.unmodelled.iter().any(|u| u.what.starts_with(calc_engine::calc_core::readlog::UNREAD)));
            seen += 1;
        }
    }
    assert!(seen >= 4, "casos 12-silencio-* não encontrados");
}
