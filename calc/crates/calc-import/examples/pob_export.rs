//! Importa um XML (ou código) do PoB e grava a build exportada de volta.
//! Uso: cargo run --release -p calc-import --example pob_export -- <gamedata/versão> <entrada> <saída.xml> [...pares]
use calc_core::GameData;
use std::path::Path;

fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.len() < 3 || args.len() % 2 == 0 {
        return Err("uso: pob_export <gamedata/versão> <entrada> <saída.xml> [<entrada> <saída.xml> ...]".to_string());
    }
    let data = GameData::load(Path::new(&args[0]))?;
    for pair in args[1..].chunks(2) {
        let text = std::fs::read_to_string(&pair[0]).map_err(|e| format!("{}: {e}", pair[0]))?;
        let mut imported = calc_import::import_any(&text)?;
        imported.resolve_gems(&data);
        let out = calc_import::export_build(&imported.build, &data)?;
        std::fs::write(&pair[1], &out.xml).map_err(|e| format!("{}: {e}", pair[1]))?;
        for w in &out.warnings {
            eprintln!("{}: {w}", pair[0]);
        }
    }
    Ok(())
}
