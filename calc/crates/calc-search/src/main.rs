//! calc-search --data <pasta> --build <contexto.json> --field <campo> [--field <outro>] [opções]
//! Mede em massa o que acrescentar a uma build: cada peça sozinha, todos os pares e, se pedido, trios e quartetos.
mod cands;
mod eval;
mod workers;

use calc_engine::calc_core::{Build, Env, GameData, StatId};
use cands::{apply, Act, Cand, Context, SOCKETS};
use eval::{state, Engine};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Instant;
use workers::{Job, Workers};

const USAGE: &str = "uso: calc-search --data <gamedata/versão> --build <contexto.json> [opções]
  --index <pasta>      gear.json e tree.json (padrão: <data>/../../ui/data/index)
  --field <campo>      pode repetir; o primeiro ordena (padrão TotalDPS). minion:<campo> soma os minions
  --kinds <lista>      support,gem,skill,unique,notable,keystone,ascendancy,small,node (padrão: tudo menos skill e small)
  --threads <n>        1 a 8 (padrão 8); nos pares e cadeias são processos, não threads
  --pairs all|none     todos os pares que cabem (padrão) ou só as peças sozinhas
  --seconds <n>        teto de tempo dos pares (padrão 600); o que faltar aparece em pares.medidos/total
  --all-tiers          mantém todos os tiers de cada família de support
  --beam <n>           trios e quartetos a partir dos n melhores pares (padrão 0)
  --top <n>            tamanho das listas de pares (padrão 50)
  --bench <n>          só mede a velocidade (n cálculos) e o perfil por fase
  --exclude <arquivo>  lista JSON de gems que saíram do jogo: não entram
  --sets <arquivo>     só mede os conjuntos pedidos: [{\"pecas\": [\"support:X\", \"node:Y#id\"], \"build\": true}], sem pares
  --out <arquivo>      padrão: saída";

fn args_of(args: &[String], name: &str) -> Vec<String> {
    args.iter().enumerate().filter(|(_, a)| *a == name).filter_map(|(i, _)| args.get(i + 1).cloned()).collect()
}

fn num(args: &[String], name: &str, default: usize) -> Result<usize, String> {
    match args_of(args, name).pop() {
        Some(v) => v.parse().map_err(|_| format!("{name}: número inválido: {v}")),
        None => Ok(default),
    }
}

/// `f(i)` para i em 0..n em várias threads; `None` onde o prazo acabou antes.
fn par_map<T: Send>(n: usize, threads: usize, deadline: Option<Instant>, f: impl Fn(usize) -> T + Sync) -> Vec<Option<T>> {
    let next = AtomicUsize::new(0);
    let block = (n / (threads * 64)).clamp(1, 64);
    let mut out: Vec<Option<T>> = (0..n).map(|_| None).collect();
    let parts: Vec<Vec<(usize, T)>> = std::thread::scope(|s| {
        let work = || {
            let mut mine = Vec::new();
            loop {
                let at = next.fetch_add(block, Ordering::Relaxed);
                if at >= n || deadline.is_some_and(|d| Instant::now() > d) {
                    return mine;
                }
                for i in at..(at + block).min(n) {
                    mine.push((i, f(i)));
                }
            }
        };
        let hs: Vec<_> = (0..threads).map(|_| s.spawn(work)).collect();
        hs.into_iter().map(|h| h.join().expect("thread de busca")).collect()
    });
    for (i, v) in parts.into_iter().flatten() {
        out[i] = Some(v);
    }
    out
}

fn get(env: &Env, stat: &str) -> f64 {
    env.get(env.player, StatId::of(stat)).unwrap_or(0.0)
}

/// O que a build gasta: custo da skill medida, reserva e Spirit.
fn resources(env: &Env) -> [f64; 5] {
    ["ManaCost", "LifeCost", "ManaUnreserved", "LifeUnreserved", "SpiritUnreserved"].map(|s| get(env, s))
}

fn cost_json(now: &[f64; 5], base: &[f64; 5]) -> Value {
    let mut out = serde_json::Map::new();
    for (i, k) in ["custo_mana", "custo_life", "mana_livre", "life_livre"].iter().enumerate() {
        if (now[i] - base[i]).abs() > 0.05 {
            out.insert(k.to_string(), json!([round(base[i]), round(now[i])]));
        }
    }
    if (now[4] - base[4]).abs() > 0.05 {
        out.insert("spirit_gasto".into(), json!(round(base[4] - now[4])));
    }
    let paid = |r: &[f64; 5]| r[0] <= r[2] + 1e-6 && r[1] <= (r[3] - 1.0).max(0.0) + 1e-6;
    if !paid(now) {
        out.insert(if paid(base) { "nao_paga" } else { "contexto_ja_nao_pagava" }.into(), json!(true));
    }
    if now[4] < -0.05 && now[4] < base[4] - 0.05 {
        out.insert("spirit_insuficiente".into(), json!(round(now[4])));
    }
    Value::Object(out)
}

fn round(v: f64) -> f64 {
    (v * 1e4).round() / 1e4
}

fn jnum(v: f64) -> Value {
    if v.is_finite() { json!(round(v)) } else { Value::Null }
}

struct Single {
    values: Vec<Option<f64>>,
    res: [f64; 5],
    changes_state: bool,
    unmodelled: Vec<String>,
}

fn unmodelled_set(env: &Env) -> HashSet<(String, String)> {
    env.unmodelled.iter().map(|u| (u.source.clone(), u.what.clone())).collect()
}

fn run() -> Result<Value, String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.first().is_some_and(|a| a == "--worker") {
        workers::serve()?;
        std::process::exit(0);
    }
    if args.is_empty() || args.iter().any(|a| a == "--help") {
        return Err(USAGE.into());
    }
    let one = |k: &str| args_of(&args, k).pop();
    let data_dir = PathBuf::from(one("--data").ok_or(USAGE)?);
    let build_path = one("--build").ok_or("falta --build")?;
    let index = one("--index").map(PathBuf::from).unwrap_or_else(|| data_dir.join("../../ui/data/index"));
    let mut fields = args_of(&args, "--field");
    if fields.is_empty() {
        fields.push("TotalDPS".into());
    }
    let threads = num(&args, "--threads", 8)?.clamp(1, 8);
    let top = num(&args, "--top", 50)?;
    let mut kinds: calc_engine::calc_core::fast::FastSet<String> = one("--kinds").unwrap_or_else(|| "support,gem,unique,node".into()).split(',').map(|s| s.trim().to_string()).collect();
    const KNOWN: [&str; 9] = ["support", "gem", "skill", "unique", "notable", "keystone", "ascendancy", "small", "node"];
    if let Some(k) = kinds.iter().find(|k| !KNOWN.contains(&k.as_str())) {
        return Err(format!("--kinds: tipo desconhecido {k}"));
    }
    if kinds.contains("node") {
        kinds.extend(["notable", "keystone", "ascendancy"].map(String::from));
    }
    let pair_mode = one("--pairs").unwrap_or_else(|| "all".into());
    if !["all", "none"].contains(&pair_mode.as_str()) {
        return Err("--pairs: all ou none".into());
    }

    let t0 = Instant::now();
    let data = Arc::new(GameData::load(&data_dir)?);
    let engine = Engine::new(data.clone(), &fields)?;
    let text = std::fs::read_to_string(&build_path).map_err(|e| format!("{build_path}: {e}"))?;
    let input: Value = serde_json::from_str(&text).map_err(|e| format!("build: {e}"))?;
    let build: Build = serde_json::from_value(input).map_err(|e| format!("build: {e}"))?;
    let load_s = t0.elapsed().as_secs_f64();

    let reference = calc_engine::calculate(data.clone(), build.clone(), &engine.pipeline)?;
    let base_env = engine.env(build.clone())?;
    let same = base_env.actors.len() == reference.env.actors.len()
        && base_env.actors.iter().zip(&reference.env.actors).all(|(a, b)| {
            a.output.iter().all(|(k, v)| b.output.get(k).is_some_and(|w| v.to_bits() == w.to_bits() || (v - w).abs() <= 1e-9 * w.abs()))
        });
    if !same {
        return Err("a avaliação rápida não repete calc_engine::calculate nesta build".into());
    }
    if let Some(n) = one("--bench") {
        return bench(&engine, &build, n.parse().map_err(|_| "--bench: número inválido")?);
    }

    let f0 = engine.field(&base_env, 0).filter(|v| v.is_finite()).ok_or_else(|| format!("o motor não escreve {} nesta build", fields[0]))?;
    let mut ctx = Context::new(&data, &build)?;
    if let Some(p) = one("--exclude") {
        let text = std::fs::read_to_string(&p).map_err(|e| format!("{p}: {e}"))?;
        ctx.excluded = serde_json::from_str(&text).map_err(|e| format!("{p}: {e}"))?;
    }
    order_removals(&engine, &mut ctx, &build);
    let (mut list, skipped) = cands::build_list(&data, &index, &build, &ctx, &kinds)?;
    let total = list.len();
    let base_state = state(&base_env);
    let base_res = resources(&base_env);
    let base_unm = unmodelled_set(&reference.env);
    let bases: Vec<Build> = (0..=SOCKETS).map(|k| ctx.trimmed(&build, k)).collect();
    let f_base: Vec<f64> = bases.iter().map(|b| engine.main(b.clone())).collect();

    if let Some(p) = one("--sets") {
        let text = std::fs::read_to_string(&p).map_err(|e| format!("{p}: {e}"))?;
        let sets: Vec<Value> = serde_json::from_str(&text).map_err(|e| format!("{p}: {e}"))?;
        return Ok(measure_sets(&engine, &ctx, &bases, &list, &fields, &sets, threads));
    }

    // Passo 1: cada peça sozinha, com o cálculo completo (para saber o que ficou sem modelo).
    let t1 = Instant::now();
    let is_support = |c: &Cand| matches!(c.act, Act::Support(_)) as usize;
    let singles: Vec<Option<Single>> = par_map(list.len(), threads, None, |i| {
        let c = &list[i];
        if c.rejected {
            return None;
        }
        let b = apply(&data, &ctx, &bases[is_support(c)], &[c])?;
        let calc = calc_engine::calculate(data.clone(), b, &engine.pipeline).ok()?;
        let env = &calc.env;
        let new = unmodelled_set(env);
        let mut lines: Vec<String> = new.difference(&base_unm).filter(|(s, _)| c.sources.iter().any(|x| s.contains(x.as_str()))).map(|(_, w)| w.clone()).collect();
        lines.sort();
        Some(Single {
            values: (0..fields.len()).map(|k| engine.field(env, k).filter(|v| v.is_finite())).collect(),
            res: resources(env),
            changes_state: state(env) != base_state,
            unmodelled: lines,
        })
    }).into_iter().map(Option::flatten).collect();
    let singles_s = t1.elapsed().as_secs_f64();
    let mut single: Vec<Single> = Vec::new();
    let mut keep = Vec::new();
    let mut failed = 0;
    for (c, s) in list.drain(..).zip(singles) {
        match s {
            Some(s) => {
                keep.push(c);
                single.push(s);
            }
            None if c.rejected => {
                keep.push(c);
                single.push(Single { values: vec![None; fields.len()], res: base_res, changes_state: false, unmodelled: Vec::new() });
            }
            None => failed += 1,
        }
    }
    let list = keep;
    let f1: Vec<f64> = single.iter().map(|s| s.values[0].unwrap_or(f64::NAN)).collect();
    let status = |i: usize| -> &'static str {
        let s = &single[i];
        let moved = (f1[i] / f0 - 1.0).abs() > 1e-6 || (f0 == 0.0 && f1[i] != 0.0);
        match (list[i].rejected, s.values[0].is_none(), moved, s.changes_state, s.unmodelled.is_empty()) {
            (true, ..) => "recusado pela skill",
            (_, true, ..) => "campo ausente",
            (_, _, true, ..) => "muda o campo",
            (_, _, _, _, false) => "não modelado (ao menos em parte)",
            (_, _, _, true, true) => "muda só outros campos",
            _ => "sem efeito no contexto",
        }
    };

    // Quem entra nos pares: de cada família de support, o melhor tier (o lineage conta à parte).
    let mut pool: Vec<usize> = (0..list.len()).collect();
    if !args.iter().any(|a| a == "--all-tiers") {
        let mut best: HashMap<String, usize> = HashMap::new();
        for i in pool.iter().copied().filter(|&i| is_support(&list[i]) == 1) {
            let key = if list[i].lineage { list[i].name.clone() } else { list[i].family.join("+") };
            let rank = |j: usize| (if f1[j].is_nan() { f0 } else { f1[j] }, list[j].tier);
            let e = best.entry(key).or_insert(i);
            if rank(i) > rank(*e) {
                *e = i;
            }
        }
        let best: HashSet<usize> = best.into_values().collect();
        pool.retain(|&i| is_support(&list[i]) == 0 || best.contains(&i));
    }

    let ratio = |a: f64, b: f64| if b > 0.0 { a / b } else { f64::NAN };
    let mut out = serde_json::Map::new();
    out.insert("build".into(), json!(build_path));
    out.insert("campos".into(), json!(fields));
    out.insert("skill".into(), json!(build.skills[ctx.group].gems.first().map(|g| &g.name)));
    out.insert("contexto".into(), json!({
        "valor": (0..fields.len()).map(|k| engine.field(&base_env, k)).collect::<Vec<_>>(),
        "supports": ctx.removal.len(), "vagas": SOCKETS.saturating_sub(ctx.removal.len()),
        "sai_primeiro": ctx.removal.first().map(|&i| &build.skills[ctx.group].gems[i].name),
        "mana": [base_res[0], base_res[2]], "life": [base_res[1], base_res[3]], "spirit_livre": base_res[4],
    }));
    let mut counts: BTreeMap<&str, BTreeMap<&str, u32>> = BTreeMap::new();
    for i in 0..list.len() {
        *counts.entry(list[i].kind).or_default().entry(status(i)).or_default() += 1;
    }
    out.insert("candidatos".into(), json!({"por_tipo": counts, "fora": skipped, "falharam": failed, "nos_pares": pool.len()}));

    let mut order: Vec<usize> = (0..list.len()).collect();
    order.sort_by(|&a, &b| f1[b].is_finite().cmp(&f1[a].is_finite()).then(f1[b].total_cmp(&f1[a])));
    let singles_json: Vec<Value> = order.iter().map(|&i| json!({
        "tipo": list[i].kind, "nome": list[i].name, "chave": list[i].key(), "valores": single[i].values.iter().map(|v| v.map(round)).collect::<Vec<_>>(),
        "ganho": jnum(ratio(f1[i], f0) - 1.0), "estado": status(i), "gasto": cost_json(&single[i].res, &base_res),
        "nao_modelado": single[i].unmodelled, "info": list[i].info,
    })).collect();

    // Passo 2: pares. Cada par de supports é medido com duas vagas livres, e a sinergia usa a mesma base nas quatro contas.
    let mut pair_part = Value::Null;
    let mut beam_part = Value::Null;
    let mut score: Vec<f64> = f1.iter().map(|&v| ratio(v, f0).max(1.0).ln()).collect();
    if pair_mode != "none" {
        let mut w = Workers::start(threads, &data_dir, &index, &fields[0], kinds.iter().collect(), &build, &ctx, total)?;
        // Cada support de novo nas bases com mais vagas livres. Se a base é a mesma, o valor já está medido.
        let mut fk: Vec<[f64; 3]> = f1.iter().map(|&v| [v; 3]).collect();
        let mut again: Vec<(usize, usize)> = Vec::new();
        for &i in pool.iter().filter(|&&i| !list[i].rejected) {
            let own = is_support(&list[i]);
            let gems = |k: usize| bases[k].skills[ctx.group].gems.len();
            again.extend((own + 1..3).filter(|&k| gems(k) != gems(own)).map(|k| (i, k)));
        }
        let jobs: Vec<Job> = again.iter().map(|&(i, k)| (k, vec![list[i].idx])).collect();
        for (&(i, k), v) in again.iter().zip(w.run(&jobs, None)?) {
            fk[i][k] = v.flatten().unwrap_or(f64::NAN);
        }
        // Os que mais mexem primeiro: se o prazo cortar, corta o fim da fila.
        let mut ranked = pool.clone();
        let weight = |i: usize| (!list[i].rejected as u8, ratio(f1[i], f0).ln().abs());
        ranked.sort_by(|&a, &b| weight(b).0.cmp(&weight(a).0).then(weight(b).1.total_cmp(&weight(a).1)));
        let mut pairs: Vec<(u32, u32)> = Vec::new();
        for hi in 1..ranked.len() {
            for lo in 0..hi {
                let (a, b) = (ranked[lo], ranked[hi]);
                if list[a].rejected || list[b].rejected {
                    let (r, other) = if list[a].rejected { (a, b) } else { (b, a) };
                    if list[other].rejected || !list[other].adds_types || r == other {
                        continue;
                    }
                }
                pairs.push((a as u32, b as u32));
            }
        }
        let t2 = Instant::now();
        let deadline = t2 + std::time::Duration::from_secs(num(&args, "--seconds", 600)? as u64);
        let jobs: Vec<Job> = pairs.iter().map(|&(a, b)| {
            let (a, b) = (&list[a as usize], &list[b as usize]);
            (is_support(a) + is_support(b), vec![a.idx, b.idx])
        }).collect();
        let values = w.run(&jobs, Some(deadline))?;
        let secs = t2.elapsed().as_secs_f64();
        let mut measured = 0usize;
        let mut done: Vec<(usize, usize, f64, f64, f64)> = Vec::new(); // a, b, valor, ganho, sinergia
        for (p, v) in values.iter().enumerate() {
            let Some(Some(v)) = v else { continue };
            measured += 1;
            if !v.is_finite() {
                continue;
            }
            let (a, b) = (pairs[p].0 as usize, pairs[p].1 as usize);
            let k = is_support(&list[a]) + is_support(&list[b]);
            let alone = |i: usize| if list[i].rejected { f_base[k] } else { fk[i][k] };
            let syn = ratio(v * f_base[k], alone(a) * alone(b));
            done.push((a, b, *v, ratio(*v, f0), syn));
        }
        // Nota da peça: o maior entre o ganho sozinha e a parte dela (Shapley) no melhor par.
        for &(a, b, v, _, _) in &done {
            let k = is_support(&list[a]) + is_support(&list[b]);
            let l = |x: f64| ratio(x, f_base[k]).max(1e-9).ln();
            let alone = |i: usize| if list[i].rejected || !fk[i][k].is_finite() { 0.0 } else { l(fk[i][k]) };
            let (la, lb, lab) = (alone(a), alone(b), ratio(v, f0).max(1e-9).ln());
            for (i, own, other) in [(a, la, lb), (b, lb, la)] {
                // Desfazer o estrago da outra peça não é mérito: ela vale no mínimo o contexto.
                let share = (own + lab - other.max(0.0)) / 2.0;
                if share.is_finite() && lab > other && share > score[i] {
                    score[i] = share;
                }
            }
        }
        let describe = |list_of: &[(usize, usize, f64, f64, f64)]| -> Vec<Value> {
            par_map(list_of.len(), threads, None, |x| {
                let (a, b, v, gain, syn) = list_of[x];
                let k = is_support(&list[a]) + is_support(&list[b]);
                let built = apply(&data, &ctx, &bases[k], &[&list[a], &list[b]]).and_then(|b| engine.env(b).ok());
                let mut unm: Vec<String> = single[a].unmodelled.iter().map(|u| format!("{}: {u}", list[a].name)).collect();
                unm.extend(single[b].unmodelled.iter().map(|u| format!("{}: {u}", list[b].name)));
                json!({
                    "pecas": [&list[a].name, &list[b].name], "chaves": [list[a].key(), list[b].key()], "tipos": [list[a].kind, list[b].kind],
                    "valor": round(v), "ganho": jnum(gain - 1.0), "sinergia": jnum(syn),
                    "sozinhas": [jnum(ratio(f1[a], f0) - 1.0), jnum(ratio(f1[b], f0) - 1.0)],
                    "valores": built.as_ref().map(|e| (0..fields.len()).map(|k| engine.field(e, k).map(round)).collect::<Vec<_>>()),
                    "gasto": built.as_ref().map(|e| cost_json(&resources(e), &base_res)),
                    "pontos": [list[a].info["pontos"].clone(), list[b].info["pontos"].clone()], "nao_modelado": unm,
                })
            }).into_iter().map(Option::unwrap).collect()
        };
        let take = |mut v: Vec<(usize, usize, f64, f64, f64)>, key: fn(&(usize, usize, f64, f64, f64)) -> f64, per_piece: usize| {
            v.retain(|p| key(p).is_finite());
            v.sort_by(|x, y| key(y).total_cmp(&key(x)));
            let mut seen: HashMap<usize, usize> = HashMap::new();
            v.retain(|p| {
                let (na, nb) = (seen.get(&p.0).copied().unwrap_or(0), seen.get(&p.1).copied().unwrap_or(0));
                if na >= per_piece || nb >= per_piece {
                    return false;
                }
                *seen.entry(p.0).or_default() += 1;
                *seen.entry(p.1).or_default() += 1;
                true
            });
            v.truncate(top);
            v
        };
        let by_gain = take(done.clone(), |p| p.3, usize::MAX);
        let useful: Vec<_> = done.iter().copied().filter(|p| p.3 > 1.01 && p.2 > 1.01 * f1[p.0].max(f1[p.1]).max(f0)).collect();
        // Uma peça que habilita muitas encheria a lista: no máximo 3 pares por peça.
        let by_syn = take(useful.clone(), |p| p.4, 3);
        let zero = |i: usize| list[i].rejected || (ratio(f1[i], f0) - 1.0).abs() < 1e-6;
        let chains = take(useful.iter().copied().filter(|p| zero(p.0) && zero(p.1)).collect(), |p| p.3, 3);
        let one_zero = take(useful.iter().copied().filter(|p| zero(p.0) != zero(p.1)).collect(), |p| p.4, 3);
        let best_pairs: Vec<(usize, usize, f64)> = by_gain.iter().chain(&by_syn).map(|p| (p.0, p.1, p.2)).collect();
        let beam = num(&args, "--beam", 0)?;
        if beam > 0 && !best_pairs.is_empty() {
            beam_part = run_beam(&mut w, &list, &best_pairs, &score, f0, beam)?;
        }
        pair_part = json!({
            "total": pairs.len(), "medidos": measured, "nao_cabem": values.iter().flatten().filter(|v| v.is_none()).count(),
            "completo": values.iter().all(Option::is_some),
            "segundos": round(secs), "por_segundo": round(measured as f64 / secs),
            "por_ganho": describe(&by_gain), "por_sinergia": describe(&by_syn),
            "duas_zeradas": describe(&chains), "uma_zerada": describe(&one_zero),
        });
    }

    let mut rank: Vec<usize> = (0..list.len()).filter(|&i| score[i] > 1e-6).collect();
    rank.sort_by(|&a, &b| score[b].total_cmp(&score[a]));
    out.insert("ordem".into(), json!(rank.iter().map(|&i| json!({"nome": list[i].name, "tipo": list[i].kind, "nota": round(score[i])})).collect::<Vec<_>>()));
    out.insert("sozinhas".into(), json!(singles_json));
    out.insert("pares".into(), pair_part);
    out.insert("cadeias".into(), beam_part);
    out.insert("tempo".into(), json!({"carga_s": round(load_s), "sozinhas_s": round(singles_s), "total_s": round(t0.elapsed().as_secs_f64()), "threads": threads}));
    Ok(Value::Object(out))
}

/// Conjuntos pedidos por fora (ablação, substitutos, a mesma peça em outra build). `base` = as mesmas vagas abertas sem
/// as peças. Sem `valores`, `motivo` diz por quê.
fn measure_sets(engine: &Engine, ctx: &Context, bases: &[Build], list: &[Cand], fields: &[String], sets: &[Value], threads: usize) -> Value {
    let mut by_key: HashMap<String, usize> = HashMap::new();
    for (i, c) in list.iter().enumerate() {
        by_key.insert(c.key(), i);
        by_key.entry(format!("{}:{}", c.kind, c.name)).or_insert(i);
    }
    let read = |b: Build| -> Option<Vec<Option<f64>>> {
        let env = engine.env(b).ok()?;
        Some((0..fields.len()).map(|k| engine.field(&env, k).filter(|v| v.is_finite())).collect())
    };
    let base: Vec<_> = bases.iter().map(|b| read(b.clone())).collect();
    let rows = par_map(sets.len(), threads, None, |i| {
        let mut chosen: Vec<&Cand> = Vec::new();
        for key in sets[i]["pecas"].as_array().into_iter().flatten().filter_map(Value::as_str) {
            let bare = key.rsplit_once('#').map_or(key, |x| x.0);
            let Some(&at) = by_key.get(key).or_else(|| by_key.get(bare)) else {
                return json!({"motivo": format!("não é candidata nesta build: {key}")});
            };
            chosen.push(&list[at]);
        }
        let k = chosen.iter().filter(|c| matches!(c.act, Act::Support(_))).count();
        if k >= bases.len() {
            return json!({"motivo": "supports demais"});
        }
        let adds = chosen.iter().any(|c| c.adds_types);
        if let Some(c) = chosen.iter().find(|c| c.rejected && !adds) {
            return json!({"motivo": format!("a skill recusa: {}", c.key())});
        }
        let Some(b) = apply(&engine.data, ctx, &bases[k], &chosen) else {
            return json!({"motivo": "não cabem juntas"});
        };
        let kept = sets[i]["build"].as_bool().unwrap_or(false).then(|| b.clone());
        json!({"valores": read(b), "base": base[k], "build": kept})
    });
    json!({"contexto": base[0], "conjuntos": rows})
}

/// Mede a falta que cada support e cada anel faz: o que menos falta sai primeiro.
fn order_removals(engine: &Engine, ctx: &mut Context, build: &Build) {
    let mut left = ctx.supports(&engine.data, build);
    let mut gone: Vec<usize> = Vec::new();
    while !left.is_empty() {
        let value = |i: usize| {
            let mut b = build.clone();
            let mut at = 0;
            b.skills[ctx.group].gems.retain(|_| {
                at += 1;
                at - 1 != i && !gone.contains(&(at - 1))
            });
            engine.main(b)
        };
        let best = left.iter().copied().map(|i| (value(i), i)).max_by(|a, b| a.0.total_cmp(&b.0)).unwrap().1;
        left.retain(|i| *i != best);
        gone.push(best);
    }
    ctx.removal = gone;
    let mut rings: Vec<(f64, String)> = ["Ring 1", "Ring 2"].iter().map(|slot| {
        let mut b = build.clone();
        let had = b.items.len();
        b.items.retain(|i| i.slot != *slot);
        (if b.items.len() == had { f64::INFINITY } else { engine.main(b) }, slot.to_string())
    }).collect();
    rings.sort_by(|a, b| b.0.total_cmp(&a.0));
    ctx.rings = rings.into_iter().map(|r| r.1).collect();
}

/// Trios e quartetos: estende os melhores pares com as peças de maior nota.
fn run_beam(w: &mut Workers, list: &[Cand], pairs: &[(usize, usize, f64)], score: &[f64], f0: f64, width: usize) -> Result<Value, String> {
    let mut pool: Vec<usize> = (0..list.len()).filter(|&i| score[i] > 1e-6 && !list[i].rejected).collect();
    pool.sort_by(|&a, &b| score[b].total_cmp(&score[a]));
    pool.truncate(300);
    let mut front: Vec<(Vec<usize>, f64)> = pairs.iter().map(|p| (vec![p.0, p.1], p.2)).collect();
    front.sort_by(|a, b| b.1.total_cmp(&a.1));
    front.truncate(width);
    let mut out = serde_json::Map::new();
    for size in 3..=4 {
        let start = Instant::now();
        let mut seen = HashSet::new();
        let mut sets: Vec<(Vec<usize>, f64)> = Vec::new();
        for (set, v) in &front {
            for &i in pool.iter().filter(|i| !set.contains(i)) {
                let mut s = set.clone();
                s.push(i);
                s.sort_unstable();
                if seen.insert(s.clone()) {
                    sets.push((s, *v));
                }
            }
        }
        let jobs: Vec<Job> = sets.iter().map(|(s, _)| {
            (s.iter().filter(|&&i| matches!(list[i].act, Act::Support(_))).count(), s.iter().map(|&i| list[i].idx).collect())
        }).collect();
        let values = w.run(&jobs, None)?;
        let measured = sets.len();
        front = sets.into_iter().zip(values).filter_map(|((s, _), v)| Some((s, v.flatten()?))).filter(|x| x.1.is_finite()).collect();
        front.sort_by(|a, b| b.1.total_cmp(&a.1));
        front.truncate(width);
        out.insert(format!("de_{size}"), json!({"medidas": measured, "segundos": round(start.elapsed().as_secs_f64()), "melhores": front.iter().take(20).map(|(s, v)| json!({
            "pecas": s.iter().map(|&i| &list[i].name).collect::<Vec<_>>(), "valor": round(*v), "ganho": jnum(v / f0 - 1.0),
        })).collect::<Vec<_>>()}));
    }
    Ok(Value::Object(out))
}

fn bench(engine: &Engine, build: &Build, n: usize) -> Result<Value, String> {
    let rate = |threads: usize| {
        let s = Instant::now();
        par_map(n, threads, None, |_| engine.main(build.clone()));
        n as f64 / s.elapsed().as_secs_f64()
    };
    rate(1); // aquece
    let single = rate(1);
    let s = Instant::now();
    for _ in 0..n.min(300) {
        calc_engine::calculate(engine.data.clone(), build.clone(), &engine.pipeline)?;
    }
    let full_ms = s.elapsed().as_secs_f64() * 1e3 / n.min(300) as f64;
    let by_threads: BTreeMap<usize, f64> = [2, 4, 8].into_iter().map(|t| (t, round(rate(t)))).collect();
    let profile = eval::profile(engine, build, 200);
    Ok(json!({
        "ms_por_calculo": round(1e3 / single), "ms_calculate_completo": round(full_ms), "por_segundo_1_thread": round(single), "por_segundo": by_threads,
        "perfil_us": profile.iter().take(25).map(|(k, v)| json!([k, round(*v)])).collect::<Vec<_>>(),
        "perfil_total_us": round(profile.iter().map(|p| p.1).sum()),
    }))
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    match run() {
        Ok(v) => match args_of(&args, "--out").pop() {
            Some(path) => {
                if let Err(e) = std::fs::write(Path::new(&path), serde_json::to_string_pretty(&v).unwrap_or_default()) {
                    eprintln!("erro: {path}: {e}");
                    std::process::exit(2);
                }
            }
            None => println!("{v}"),
        },
        Err(e) => {
            eprintln!("erro: {e}");
            std::process::exit(2);
        }
    }
}
