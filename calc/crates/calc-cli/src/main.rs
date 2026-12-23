//! calc-cli --data <pasta da versão> --build <arquivo|-> [--repeat N]
//! calc-cli --data <pasta da versão> --xml <build do PoB: XML ou código> [--xml <outra> ...] [--repeat N]
//! Lê uma build (ou uma lista de builds) em JSON e escreve o resultado em JSON na saída.
use calc_engine::calc_core::{Build, GameData};
use serde_json::{json, Value};
use std::io::Read;
use std::path::Path;
use std::sync::Arc;
use std::time::Instant;

fn arg(args: &[String], name: &str) -> Option<String> {
    args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned()
}

fn run() -> Result<Value, String> {
    let args: Vec<String> = std::env::args().collect();
    let data_dir = arg(&args, "--data").ok_or("uso: calc-cli --data <pasta> --build <arquivo|-> [--repeat N]")?;
    let repeat: u32 = arg(&args, "--repeat").and_then(|r| r.parse().ok()).unwrap_or(1).max(1);
    // --xml <arquivo> (pode repetir): build do PoB em XML ou código de importação, no lugar de --build.
    let xml_paths: Vec<String> =
        args.iter().enumerate().filter(|(_, a)| *a == "--xml").filter_map(|(i, _)| args.get(i + 1).cloned()).collect();
    if !xml_paths.is_empty() {
        return run_xml(&data_dir, &xml_paths, repeat);
    }
    let build_path = arg(&args, "--build").ok_or("falta --build ou --xml")?;

    let data = Arc::new(GameData::load(Path::new(&data_dir))?);
    let text = if build_path == "-" {
        let mut s = String::new();
        std::io::stdin().read_to_string(&mut s).map_err(|e| e.to_string())?;
        s
    } else {
        std::fs::read_to_string(&build_path).map_err(|e| format!("{build_path}: {e}"))?
    };
    let input: Value = serde_json::from_str(&text).map_err(|e| format!("build: {e}"))?;
    let many = input.is_array();
    let builds: Vec<Build> = if many {
        serde_json::from_value(input).map_err(|e| format!("build: {e}"))?
    } else {
        vec![serde_json::from_value(input).map_err(|e| format!("build: {e}"))?]
    };

    let pipeline = calc_engine::pipeline()?;
    let mut results = Vec::new();
    for build in builds {
        let start = Instant::now();
        let mut calc = calc_engine::calculate(data.clone(), build.clone(), &pipeline)?;
        for _ in 1..repeat {
            calc = calc_engine::calculate(data.clone(), build.clone(), &pipeline)?;
        }
        let micros = start.elapsed().as_secs_f64() * 1e6 / repeat as f64;
        results.push(json!({
            "output": calc.player(),
            "minions": calc.minions().into_iter()
                .map(|(name, count, output)| json!({"name": name, "count": count, "output": output}))
                .collect::<Vec<_>>(),
            "unmodelled": calc.env.unmodelled.iter()
                .map(|u| json!({"source": u.source, "what": u.what})).collect::<Vec<_>>(),
            "micros": micros,
            "data_version": data.version,
            "modules": pipeline.names(),
        }));
    }
    Ok(if many { Value::Array(results) } else { results.remove(0) })
}

/// Builds do PoB (acréscimo da parte Importador): cada resultado leva `import` com a build lida e os avisos.
/// Um arquivo que não importa ou não calcula devolve `{"error": ...}` sem derrubar os outros.
fn run_xml(data_dir: &str, paths: &[String], repeat: u32) -> Result<Value, String> {
    let data = Arc::new(GameData::load(Path::new(data_dir))?);
    let pipeline = calc_engine::pipeline()?;
    let mut results = Vec::new();
    for path in paths {
        let one = (|| -> Result<Value, String> {
            let text = std::fs::read_to_string(path).map_err(|e| format!("{path}: {e}"))?;
            let mut imported = calc_import::import_any(&text)?;
            let pinned = imported.resolve_gems(&data);
            let mut warnings = imported.warnings.clone();
            if let Some(v) = imported.tree_version.as_deref().filter(|v| v.replace('_', ".") != data.version) {
                warnings.push(format!(
                    "árvore do XML na versão {v}; os dados do motor são {}: os nós valem pelo que são nos dados do motor",
                    data.version
                ));
            }
            let build = imported.build;
            let start = Instant::now();
            let mut calc = calc_engine::calculate(data.clone(), build.clone(), &pipeline)?;
            for _ in 1..repeat {
                calc = calc_engine::calculate(data.clone(), build.clone(), &pipeline)?;
            }
            let micros = start.elapsed().as_secs_f64() * 1e6 / repeat as f64;
            Ok(json!({
                "output": calc.player(),
                "minions": calc.minions().into_iter()
                    .map(|(name, count, output)| json!({"name": name, "count": count, "output": output}))
                    .collect::<Vec<_>>(),
                "unmodelled": calc.env.unmodelled.iter()
                    .map(|u| json!({"source": u.source, "what": u.what})).collect::<Vec<_>>(),
                "micros": micros,
                "data_version": data.version,
                "modules": pipeline.names(),
                "import": {"file": path, "warnings": warnings, "build": build, "tree_version": imported.tree_version,
                           "weapon_set": imported.weapon_set, "granted_groups": imported.granted_groups,
                           "inactive_weapon_set_nodes": imported.inactive_weapon_set_nodes,
                           "gem_ids": imported.gem_refs.iter()
                               .map(|g| g.iter().map(|r| r.skill_id.clone()).collect::<Vec<_>>()).collect::<Vec<_>>(),
                           "gems_resolved": pinned},
            }))
        })();
        results.push(one.unwrap_or_else(|e| json!({"error": e, "import": {"file": path}})));
    }
    Ok(if paths.len() > 1 { Value::Array(results) } else { results.remove(0) })
}

fn main() {
    match run() {
        Ok(v) => println!("{v}"),
        Err(e) => {
            eprintln!("erro: {e}");
            std::process::exit(2);
        }
    }
}
