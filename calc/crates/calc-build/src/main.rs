//! Protótipo de criador de builds: busca uma build legal e completa no motor, com pisos de defesa e custo.
//! `calc-build --data D --index I --caso caso.json --metodo guloso|trocas|evolutivo|mapa|ref|refbusca --semente N --teto N --out F`
mod busca;
mod genoma;
use busca::*;
use genoma::*;
use serde_json::{json, Value};
use std::sync::Arc;

fn main() {
    if let Err(e) = run() {
        eprintln!("erro: {e}");
        std::process::exit(1);
    }
}

fn arg(a: &[String], k: &str, d: &str) -> String {
    a.iter().position(|x| x == k).and_then(|i| a.get(i + 1)).cloned().unwrap_or(d.to_string())
}

pub fn ler(p: &str) -> Result<Value, String> {
    serde_json::from_str(&std::fs::read_to_string(p).map_err(|e| format!("{p}: {e}"))?).map_err(|e| format!("{p}: {e}"))
}

fn run() -> Result<(), String> {
    let a: Vec<String> = std::env::args().collect();
    let data = Arc::new(calc_engine::calc_core::GameData::load(std::path::Path::new(&arg(&a, "--data", "calc/gamedata/1.0")))?);
    let tree = ler(&format!("{}/tree.json", arg(&a, "--index", "calc/ui/data/index")))?;
    let caso = ler(&arg(&a, "--caso", ""))?;
    let metodo = arg(&a, "--metodo", "trocas");
    let teto: usize = arg(&a, "--teto", "10000").parse().map_err(|_| "teto")?;
    let threads: usize = arg(&a, "--threads", "4").parse().map_err(|_| "threads")?;
    let sementes: Vec<u64> = arg(&a, "--semente", "1").split(',').filter_map(|s| s.parse().ok()).collect();
    let out = arg(&a, "--out", "saida");
    for metodo in metodo.split(',') {
        for &s in &sementes {
            let ctx = Ctx::new(data.clone(), &tree, &caso, metodo == "ref")?;
            let mut b = Busca::new(&ctx, teto, threads.clamp(1, 4), s);
            let t = std::time::Instant::now();
            b.rodar(metodo)?;
            let (g, e) = b.melhor.clone().ok_or("nada medido")?;
            let r = json!({"caso": ctx.nome, "metodo": metodo, "semente": s, "teto": teto, "avaliacoes": b.usadas, "segundos": t.elapsed().as_secs_f64(),
                "viavel": e.viavel, "dps": e.dps, "nota": e.nota, "medidas": e.json(), "curva": b.curva, "resumo": ctx.resumo(&g),
                "arquivo": b.arquivo_json(), "build": ctx.build(&g)});
            let f = format!("{out}/{}-{metodo}-{s}.json", ctx.nome);
            std::fs::write(&f, serde_json::to_string(&r).unwrap()).map_err(|e| e.to_string())?;
            println!("{} {metodo} s{s}: dps {:.0} viavel {} vida+es {:.0} ehp {:.0} | {} aval em {:.0}s", ctx.nome, e.dps, e.viavel, e.pool, e.ehp, b.usadas, t.elapsed().as_secs_f64());
        }
    }
    Ok(())
}
