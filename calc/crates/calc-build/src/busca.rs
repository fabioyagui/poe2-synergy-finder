//! Os métodos comparados, todos com o mesmo teto de avaliações e a mesma nota.
use crate::genoma::*;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

type Par = (Genoma, Medida);
#[derive(Clone, Copy, Debug)]
enum Pe { S(usize), B(usize), N(u32) }

pub struct Busca<'a> {
    c: &'a Ctx, teto: usize, threads: usize, r: Rng,
    pub usadas: usize, pub melhor: Option<Par>, pub curva: Vec<(usize, f64)>, arquivo: HashMap<(usize, usize, usize), Par>,
    pub blocos: Vec<Value>,
    /// Guloso rápido: quantos candidatos sorteia por rodada (o puro mede todos).
    amostra: usize,
}

fn vence(a: &Medida, b: &Medida) -> bool { if a.viavel != b.viavel { a.viavel } else { a.nota > b.nota } }

impl<'a> Busca<'a> {
    pub fn new(c: &'a Ctx, teto: usize, threads: usize, s: u64) -> Self {
        Busca { c, teto, threads, r: Rng::new(s), usadas: 0, melhor: None, curva: Vec::new(), arquivo: HashMap::new(), blocos: Vec::new(), amostra: usize::MAX }
    }
    fn acabou(&self) -> bool { self.usadas >= self.teto }
    /// Mede um lote (cortado no teto) e atualiza o melhor. A ordem do resultado é a da entrada.
    fn medir(&mut self, mut l: Vec<Genoma>) -> Vec<Par> {
        self.mede(&mut l, true)
    }
    fn mede(&mut self, l: &mut Vec<Genoma>, conta: bool) -> Vec<Par> {
        l.truncate(self.teto.saturating_sub(self.usadas));
        let c = self.c;
        let prox = std::sync::atomic::AtomicUsize::new(0);
        let gs = &*l;
        let mut v: Vec<(usize, Medida)> = std::thread::scope(|s| {
            let hs: Vec<_> = (0..self.threads.min(gs.len().max(1))).map(|_| s.spawn(|| {
                let mut o = Vec::new();
                loop { let i = prox.fetch_add(1, std::sync::atomic::Ordering::Relaxed); if i >= gs.len() { return o } o.push((i, c.medir(&gs[i]))) }
            })).collect();
            hs.into_iter().flat_map(|h| h.join().expect("thread")).collect()
        });
        v.sort_by_key(|x| x.0);
        self.usadas += v.len();
        let r: Vec<Par> = l.drain(..).zip(v.into_iter().map(|x| x.1)).collect();
        if conta { for p in &r { if self.melhor.as_ref().is_none_or(|m| vence(&p.1, &m.1)) { self.melhor = Some(p.clone()); if p.1.viavel { self.curva.push((self.usadas, p.1.dps)); } } } }
        r
    }
    fn topo(&mut self, l: Vec<Genoma>) -> Option<Par> { self.medir(l).into_iter().max_by(|a, b| a.1.nota.total_cmp(&b.1.nota)) }

    pub fn rodar(&mut self, m: &str) -> Result<(), String> {
        match m {
            "guloso" => { let mut i = 0; while !self.acabou() { let g = self.c.vazio(); self.guloso(g, i); i += 1; } }
            "trocas" => { self.amostra = 40; let g = self.c.vazio(); let p = self.guloso(g, 0); self.recoze(p) }
            "evolutivo" => { let l = (0..64).map(|_| self.c.acaso(&mut self.r)).collect(); let p = self.medir(l); self.evolui(p) }
            "memetico" => {
                self.amostra = 40;
                let g = self.c.vazio(); let p = self.guloso(g, 0);
                let mut l: Vec<Genoma> = (0..32).map(|_| self.c.acaso(&mut self.r)).collect();
                for _ in 0..31 { let x = self.c.muta(&p.0, &p.1, &mut self.r); l.push(x) }
                let mut q = self.medir(l); q.push(p); self.evolui(q)
            }
            "mapa" => self.mapa(),
            "ref" | "refbusca" => {
                let mut g = self.c.ref_genoma.clone().ok_or("sem referência")?;
                g.gear = self.c.vazio().gear;
                let mut p = self.topo(vec![g]).ok_or("teto")?;
                for _ in 0..2 { p = self.g_gear(p); }
                self.recoze(p)
            }
            _ => return Err(format!("método {m}?")),
        }
        Ok(())
    }

    // ---------- guloso ----------
    fn guloso(&mut self, g: Genoma, rodada: u64) -> Par {
        let mut p = self.topo(vec![g.clone()]).unwrap_or((g, Medida { nota: -99.0, ..Default::default() }));
        p = self.g_gear(p);
        // A 1ª semente usa a ordem do brainstorm (supports, ascendência, árvore, buffs); as outras embaralham.
        let mut o = vec![0, 1, 2, 3];
        if rodada > 0 || self.r.n(1000) % 3 != 0 { for i in (1..4).rev() { let j = self.r.n(i + 1); o.swap(i, j); } }
        for f in o { p = match f { 0 => self.g_sup(p), 1 => self.g_arv(p, true), 2 => self.g_arv(p, false), _ => self.g_buff(p) }; }
        self.g_gear(p)
    }
    fn sobe(&mut self, p: Par, l: Vec<Genoma>) -> (Par, bool) {
        match self.topo(l) { Some(q) if q.1.nota > p.1.nota + 1e-6 => (q, true), _ => (p, false) }
    }
    fn g_gear(&mut self, mut p: Par) -> Par {
        for i in 0..self.c.slots.len() {
            let c = self.c;
            let com = |g: &Genoma, x: Peca| { let mut g = g.clone(); g.gear[i] = x; g };
            let a = p.0.gear[i];
            let l = (0..c.slots[i].bases.len()).filter(|&b| b != a.base).map(|b| com(&p.0, c.troca_base(i, &a, b))).collect();
            p = self.sobe(p, l).0;
            let a = p.0.gear[i];
            let l = (0..c.slots[i].bases[a.base].pre.len()).map(|x| com(&p.0, Peca { pre: Some(x), ..a })).collect();
            p = self.sobe(p, l).0;
            for v in 0..2 {
                let a = p.0.gear[i];
                let l = (0..c.slots[i].bases[a.base].suf.len()).filter(|&s| c.cabe_suf(i, &a, v, s)).map(|s| { let mut x = a; x.suf[v] = Some(s); com(&p.0, x) }).collect();
                p = self.sobe(p, l).0;
            }
        }
        p
    }
    fn g_sup(&mut self, mut p: Par) -> Par {
        while p.0.sup.len() < 5 {
            let c = self.c;
            let mut l: Vec<usize> = (0..c.sups.len()).filter(|&s| !p.0.sup.iter().any(|&a| c.sups[a].fam.iter().any(|f| c.sups[s].fam.contains(f)))).collect();
            while l.len() > self.amostra.saturating_mul(2) { let i = self.r.n(l.len()); l.swap_remove(i); }
            let l = l.into_iter().map(|s| { let mut g = p.0.clone(); g.sup.push(s); g }).collect();
            let (q, ok) = self.sobe(p, l); p = q;
            if !ok { break }
        }
        p
    }
    fn g_buff(&mut self, mut p: Par) -> Par {
        for _ in 0..6 {
            let l = (0..self.c.buffs.len()).filter(|b| !p.0.buffs.contains(b)).map(|b| { let mut g = p.0.clone(); self.c.poe_buff(&mut g, b); g }).collect();
            let (q, ok) = self.sobe(p, l); p = q;
            if !ok { break }
        }
        p
    }
    /// Como `tree.py`: maior ganho por ponto, notável a até 6 passos, pequeno a até 2, sem keystone, sem devolver ponto.
    fn g_arv(&mut self, mut p: Par, asc: bool) -> Par {
        while self.c.livres(&p.0, asc) > 0 && !self.acabou() {
            let c = self.c;
            let d = c.alcance(&p.0, asc, c.livres(&p.0, asc).min(6));
            let mut l = Vec::new();
            for (&n, &(k, _)) in &d {
                match c.tipo.get(&n) { Some('n') => {} Some('s' | 'a') if k <= 2 => {} _ => continue }
                l.push((n, k));
            }
            l.sort();
            while l.len() > self.amostra { let i = self.r.n(l.len()); l.swap_remove(i); }
            let mut gs = Vec::new(); let mut ks = Vec::new();
            for (n, k) in l {
                let mut g = p.0.clone();
                c.poe(&mut g, &c.trilha(&d, n), asc);
                match c.opcoes.get(&n).filter(|_| c.tipo.get(&n) != Some(&'a')) {
                    Some(o) => for x in o { let mut h = g.clone(); h.escolha.insert(n, x.clone()); gs.push(h); ks.push(k) },
                    None => { gs.push(g); ks.push(k) }
                }
            }
            let r = self.medir(gs);
            let b = r.into_iter().zip(ks).max_by(|a, b| ((a.0 .1.nota - p.1.nota) / a.1 as f64).total_cmp(&((b.0 .1.nota - p.1.nota) / b.1 as f64)));
            match b { Some((q, _)) if q.1.nota > p.1.nota + 1e-6 => p = q, _ => break }
        }
        p
    }

    // ---------- trocas e devolução (recozimento simulado sobre a build do guloso) ----------
    fn recoze(&mut self, p: Par) {
        let mut a = p;
        let ini = self.usadas;
        while !self.acabou() {
            let t = 0.04 * (1.0 - (self.usadas - ini) as f64 / (self.teto - ini) as f64).powi(2) + 0.0005;
            let l = (0..8).map(|_| self.c.muta(&a.0, &a.1, &mut self.r)).collect();
            if let Some(q) = self.topo(l) { if q.1.nota >= a.1.nota || self.r.p(((q.1.nota - a.1.nota) / t).exp()) { a = q } }
        }
    }

    fn evolui(&mut self, mut pop: Vec<Par>) {
        const MU: usize = 48;
        while !self.acabou() {
            let mut l = Vec::new();
            for _ in 0..MU {
                let t = |r: &mut Rng| (0..3).map(|_| r.n(pop.len())).max_by(|&a, &b| pop[a].1.nota.total_cmp(&pop[b].1.nota)).unwrap();
                let i = t(&mut self.r);
                l.push(if self.r.p(0.4) { let j = t(&mut self.r); let g = self.c.cruza(&pop[i].0, &pop[j].0, &mut self.r); if self.r.p(0.5) { self.c.muta(&g, &pop[i].1, &mut self.r) } else { g } }
                    else { self.c.muta(&pop[i].0, &pop[i].1, &mut self.r) });
            }
            pop.extend(self.medir(l));
            pop.sort_by(|a, b| b.1.nota.total_cmp(&a.1.nota));
            let mut v = HashSet::new();
            pop.retain(|p| v.insert(p.1.nota.to_bits()));
            pop.truncate(MU);
        }
    }

    // ---------- MAP-Elites com blocos ----------
    fn guarda(&mut self, l: Vec<Par>) {
        for p in l { let k = p.1.celula; if self.arquivo.get(&k).is_none_or(|m| vence(&p.1, &m.1)) { self.arquivo.insert(k, p); } }
    }
    fn com(&mut self, g: &Genoma, p: Pe, solto: bool) -> Genoma {
        let mut g = g.clone();
        match p { Pe::S(s) => self.c.poe_sup(&mut g, s, &mut self.r), Pe::B(b) => self.c.poe_buff(&mut g, b),
            Pe::N(n) => if solto { if self.c.asc_nos.contains(&n) { g.asc.insert(n); } else { g.tree.insert(n); } } else { let a = g.clone(); if !self.c.poe_no(&mut g, n, &mut self.r) { g = a } } }
        g
    }
    fn mapa(&mut self) {
        let c = self.c;
        let l = (0..self.teto / 12).map(|_| c.acaso(&mut self.r)).collect();
        let p = self.medir(l); self.guarda(p);
        // Pares medidos sobre o melhor do acaso (3 supports livres): nó solto aqui, com caminho pago ao entrar na build.
        let mut base = self.melhor.clone().unwrap().0; base.sup.truncate(2);
        let f0 = self.mede(&mut vec![base.clone()], false).first().map_or(0.0, |x| x.1.dps);
        let mut pes: Vec<Pe> = (0..c.sups.len()).map(Pe::S).chain((0..c.buffs.len()).map(Pe::B)).collect();
        let mut nos: Vec<u32> = c.tipo.iter().filter(|(n, k)| matches!(k, 'n' | 'k') && !base.tree.contains(n) && !base.asc.contains(n)).map(|x| *x.0).collect();
        nos.sort();
        for _ in 0..self.teto / 25 { if !nos.is_empty() { let i = self.r.n(nos.len()); pes.push(Pe::N(nos.swap_remove(i))) } }
        let mut gs: Vec<Genoma> = pes.iter().map(|&p| self.com(&base, p, true)).collect();
        let f: Vec<f64> = self.mede(&mut gs, false).iter().map(|x| x.1.dps).collect();
        let mut o: Vec<usize> = (0..f.len()).collect(); o.sort_by(|&a, &b| f[b].total_cmp(&f[a]));
        let mut pares = Vec::new();
        for _ in 0..self.teto / 10 { let a = o[self.r.n(o.len().min(60))]; let b = if self.r.p(0.6) { o[self.r.n(o.len().min(60))] } else { self.r.n(f.len()) }; if a != b { pares.push((a, b)) } }
        let mut gs: Vec<Genoma> = pares.iter().map(|&(a, b)| { let g = self.com(&base, pes[a], true); self.com(&g, pes[b], true) }).collect();
        let fp: Vec<f64> = self.mede(&mut gs, false).iter().map(|x| x.1.dps).collect();
        let mut bl: Vec<(f64, usize, usize)> = pares.iter().zip(&fp).filter(|((a, b), &x)| f0 > 0.0 && x > 1.02 * f[*a].max(f[*b]) && x * f0 > 1.02 * f[*a] * f[*b]).map(|((a, b), &x)| (x, *a, *b)).collect();
        bl.sort_by(|a, b| b.0.total_cmp(&a.0)); bl.truncate(40);
        let nome = |p: Pe| match p { Pe::S(s) => c.sups[s].nome.clone(), Pe::B(b) => c.buffs[b].gems[0].name.clone(), Pe::N(n) => c.data.passives[&n].name.clone() };
        self.blocos = bl.iter().map(|&(x, a, b)| json!([nome(pes[a]), nome(pes[b]), x / f0, x * f0 / (f[a] * f[b])])).collect();
        while !self.acabou() {
            let mut el: Vec<Par> = self.arquivo.values().cloned().collect();
            el.sort_by(|a, b| b.1.nota.total_cmp(&a.1.nota));
            let mut l = Vec::new();
            for _ in 0..32 {
                let e = |r: &mut Rng| if r.p(0.5) { r.n(el.len()) } else { r.n(el.len().min(4)) };
                let i = e(&mut self.r); let x = self.r.f();
                l.push(if x < 0.12 && !bl.is_empty() { let (_, a, b) = bl[self.r.n(bl.len())]; let g = self.com(&el[i].0, pes[a], false); self.com(&g, pes[b], false) }
                    else if x < 0.35 { let j = e(&mut self.r); c.cruza(&el[i].0, &el[j].0, &mut self.r) }
                    else { c.muta(&el[i].0, &el[i].1, &mut self.r) });
            }
            let p = self.medir(l); self.guarda(p);
        }
    }
    pub fn arquivo_json(&self) -> Value {
        let mut l: Vec<&Par> = self.arquivo.values().collect();
        l.sort_by(|a, b| vence(&b.1, &a.1).cmp(&vence(&a.1, &b.1)).then(b.1.nota.total_cmp(&a.1.nota)));
        json!({"celulas": l.iter().map(|p| json!({"m": p.1.json(), "viavel": p.1.viavel, "r": self.c.resumo(&p.0)})).collect::<Vec<_>>(), "blocos": self.blocos})
    }
}
