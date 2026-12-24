//! Vários processos em vez de várias threads. Numa build simples, 8 processos somam ~10,4 mil cálculos/s e 8 threads
//! ~6,3 mil (2026-12-24); numa build real as duas formas empataram. Causa provável, não isolada: a tabela global de
//! nomes de stat (`StatId`, `RwLock`), que cada processo tem só para si.
//! O processo filho é este mesmo binário com `--worker`: monta a mesma lista de candidatos e devolve só números.
use crate::cands::{apply, build_list, Cand, Context};
use crate::eval::Engine;
use calc_engine::calc_core::{Build, GameData};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Instant;

/// Vagas de support a abrir na base e índices das peças na lista original.
pub type Job = (usize, Vec<usize>);

pub struct Workers(Vec<(Child, ChildStdin, BufReader<ChildStdout>)>);

impl Workers {
    #[allow(clippy::too_many_arguments)]
    pub fn start(n: usize, data: &Path, index: &Path, field: &str, kinds: Vec<&String>, build: &Build, ctx: &Context, count: usize) -> Result<Workers, String> {
        let init = json!({"data": data, "index": index, "field": field, "kinds": kinds, "build": build, "removal": ctx.removal,
            "rings": ctx.rings, "excluded": ctx.excluded, "count": count});
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let mut all = Vec::new();
        for _ in 0..n {
            let mut child = Command::new(&exe).arg("--worker").stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().map_err(|e| format!("processo de busca: {e}"))?;
            let mut stdin = child.stdin.take().ok_or("processo sem stdin")?;
            let stdout = BufReader::new(child.stdout.take().ok_or("processo sem stdout")?);
            writeln!(stdin, "{init}").map_err(|e| e.to_string())?;
            all.push((child, stdin, stdout));
        }
        Ok(Workers(all))
    }

    /// O campo principal de cada trabalho: `None` = o prazo acabou antes; `Some(None)` = as peças não cabem juntas.
    pub fn run(&mut self, jobs: &[Job], deadline: Option<Instant>) -> Result<Vec<Option<Option<f64>>>, String> {
        let next = AtomicUsize::new(0);
        let block = (jobs.len() / (self.0.len() * 32)).clamp(1, 128);
        let mut out = vec![None; jobs.len()];
        type Part = Result<Vec<(usize, Option<f64>)>, String>;
        let parts: Vec<Part> = std::thread::scope(|s| {
            let next = &next;
            let hs: Vec<_> = self.0.iter_mut().map(|(_, stdin, stdout)| s.spawn(move || -> Part {
                let mut mine = Vec::new();
                let mut line = String::new();
                loop {
                    let at = next.fetch_add(block, Ordering::Relaxed);
                    if at >= jobs.len() || deadline.is_some_and(|d| Instant::now() > d) {
                        return Ok(mine);
                    }
                    let end = (at + block).min(jobs.len());
                    let text: Vec<String> = jobs[at..end].iter().map(|(k, set)| {
                        let ids: Vec<String> = set.iter().map(usize::to_string).collect();
                        format!("{k}:{}", ids.join(","))
                    }).collect();
                    writeln!(stdin, "{}", text.join(" ")).and_then(|_| stdin.flush()).map_err(|e| format!("processo de busca: {e}"))?;
                    line.clear();
                    stdout.read_line(&mut line).map_err(|e| format!("processo de busca: {e}"))?;
                    let values: Vec<&str> = line.split_whitespace().collect();
                    if values.len() != end - at {
                        return Err("processo de busca parou no meio".into());
                    }
                    mine.extend(values.iter().enumerate().map(|(i, v)| (at + i, u64::from_str_radix(v, 16).ok().map(f64::from_bits))));
                }
            })).collect();
            hs.into_iter().map(|h| h.join().unwrap_or_else(|_| Err("thread de busca".into()))).collect()
        });
        for part in parts {
            for (i, v) in part? {
                out[i] = Some(v);
            }
        }
        Ok(out)
    }
}

impl Drop for Workers {
    fn drop(&mut self) {
        for (child, _, _) in &mut self.0 {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

/// O lado do processo filho: uma linha de abertura, depois um lote por linha até a entrada fechar.
pub fn serve() -> Result<(), String> {
    let mut lines = std::io::stdin().lock().lines();
    let first = lines.next().ok_or("sem abertura")?.map_err(|e| e.to_string())?;
    let init: Value = serde_json::from_str(&first).map_err(|e| e.to_string())?;
    let text = |k: &str| init[k].as_str().map(str::to_string).ok_or(format!("abertura sem {k}"));
    let data = Arc::new(GameData::load(Path::new(&text("data")?))?);
    let engine = Engine::new(data.clone(), &[text("field")?])?;
    let build: Build = serde_json::from_value(init["build"].clone()).map_err(|e| e.to_string())?;
    let mut ctx = Context::new(&data, &build)?;
    ctx.removal = serde_json::from_value(init["removal"].clone()).map_err(|e| e.to_string())?;
    ctx.rings = serde_json::from_value(init["rings"].clone()).map_err(|e| e.to_string())?;
    ctx.excluded = serde_json::from_value(init["excluded"].clone()).map_err(|e| e.to_string())?;
    let kinds = serde_json::from_value(init["kinds"].clone()).map_err(|e| e.to_string())?;
    let (list, _) = build_list(&data, Path::new(&text("index")?), &build, &ctx, &kinds)?;
    if init["count"] != json!(list.len()) {
        return Err("a lista de candidatos do processo filho difere".into());
    }
    let bases: Vec<Build> = (0..=crate::cands::SOCKETS).map(|k| ctx.trimmed(&build, k)).collect();
    let mut stdout = std::io::stdout().lock();
    for line in lines {
        let line = line.map_err(|e| e.to_string())?;
        let mut out = String::new();
        for job in line.split(' ') {
            let (k, ids) = job.split_once(':').ok_or("trabalho malformado")?;
            let k: usize = k.parse().map_err(|_| "trabalho malformado")?;
            let set: Vec<&Cand> = ids.split(',').filter_map(|i| list.get(i.parse::<usize>().ok()?)).collect();
            match apply(&data, &ctx, &bases[k], &set) {
                Some(b) => out.push_str(&format!("{:x} ", engine.main(b).to_bits())),
                None => out.push_str("x "),
            }
        }
        writeln!(stdout, "{out}").and_then(|_| stdout.flush()).map_err(|e| e.to_string())?;
    }
    Ok(())
}
