//! O genoma (sempre legal em pontos, caminho, família e vagas), os operadores e a avaliação no motor.
use calc_engine::calc_core::{build_env, Build, GameData, Gem, Item, MainSkill, Pipeline, SkillGroup, StatId};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet, VecDeque};
use std::sync::Arc;

pub struct Rng(u64);
impl Rng {
    pub fn new(s: u64) -> Rng { Rng(s.wrapping_mul(0x9E3779B97F4A7C15) ^ 0xD1B54A32D192ED03) }
    pub fn u(&mut self) -> u64 { let mut x = self.0; x ^= x << 13; x ^= x >> 7; x ^= x << 17; self.0 = x; x.wrapping_mul(0x2545F4914F6CDD1D) }
    pub fn f(&mut self) -> f64 { (self.u() >> 11) as f64 / (1u64 << 53) as f64 }
    pub fn n(&mut self, n: usize) -> usize { if n == 0 { 0 } else { (self.f() * n as f64) as usize % n } }
    pub fn p(&mut self, p: f64) -> bool { self.f() < p }
}

#[derive(Deserialize, Clone)]
pub struct Afixo { pub g: String, pub t: Vec<String> }
#[derive(Deserialize, Clone)]
pub struct Base { pub nome: String, #[serde(default)] pub imp: Vec<String>, #[serde(default)] pub pre: Vec<Afixo>, #[serde(default)] pub suf: Vec<Afixo>, #[serde(default)] pub texto: Option<String> }
#[derive(Deserialize, Clone)]
pub struct Slot { pub slot: String, pub bases: Vec<Base> }
#[derive(Deserialize, Clone)]
pub struct Sup { pub nome: String, pub fam: Vec<String>, #[serde(default)] pub rec: Vec<f64> }
#[derive(Clone)]
pub struct Buff { pub gems: Vec<Gem>, pub curse: bool, pub rec: Vec<f64> }

#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Peca { pub base: usize, pub pre: Option<usize>, pub suf: [Option<usize>; 2] }

#[derive(Clone)]
pub struct Genoma {
    pub tree: BTreeSet<u32>,
    pub asc: BTreeSet<u32>,
    pub escolha: BTreeMap<u32, String>,
    pub sup: Vec<usize>,
    pub buffs: Vec<usize>,
    pub gear: Vec<Peca>,
}

#[derive(Clone, Default)]
pub struct Medida {
    pub dps: f64, pub nota: f64, pub viavel: bool, pub res: [f64; 4], pub pool: f64, pub ehp: f64, pub spirit: f64,
    pub falta: [f64; 3], pub folego: f64, pub vida: f64, pub es: f64, pub mov: f64, pub recup: f64, pub hit: f64, pub crit: f64, pub vel: f64,
    pub media: f64, pub custo: f64, pub mana: f64, pub celula: (usize, usize, usize),
}
impl Medida {
    pub fn json(&self) -> Value {
        json!({"TotalDPS": self.dps, "Life": self.vida, "EnergyShield": self.es, "TotalEHP": self.ehp, "res": self.res, "SpiritUnreserved": self.spirit,
            "atributo_faltando": self.falta, "folego_s": if self.folego.is_finite() { json!(self.folego) } else { json!("infinito") }, "MovementSpeed": self.mov,
            "recuperacao_vida_es_s": self.recup, "HitChance": self.hit, "CritChance": self.crit, "Speed": self.vel, "AverageDamage": self.media,
            "ManaCost": self.custo, "Mana": self.mana, "celula": [ORIGEM[self.celula.0], RECURSO[self.celula.1], USO[self.celula.2]]})
    }
}
pub const ORIGEM: [&str; 5] = ["Physical", "Fire", "Cold", "Lightning", "Chaos"];
pub const RECURSO: [&str; 8] = ["mana", "life", "es", "charge", "curse", "ailment", "crit", "nenhum"];
pub const USO: [&str; 3] = ["lento", "medio", "rapido"];

/// Pisos da busca, iguais para todos: 75% nas três resistências, chaos >= 0, vida+ES, EHP, 8 s de fôlego de mana/vida.
pub struct Pisos { pub res: f64, pub chaos: f64, pub pool: f64, pub ehp: f64, pub folego: f64 }

pub struct Ctx {
    pub nome: String,
    pub data: Arc<GameData>,
    pub pipe: Pipeline,
    pub viz: HashMap<u32, Vec<u32>>,
    pub tipo: HashMap<u32, char>, // n notável, k keystone, s pequeno, a atributo, j socket
    pub opcoes: HashMap<u32, Vec<String>>,
    pub inicio: u32,
    pub asc_inicio: u32,
    pub asc_nos: HashSet<u32>,
    pub pontos: usize,
    pub pontos_asc: usize,
    pub sups: Vec<Sup>,
    pub buffs: Vec<Buff>,
    pub slots: Vec<Slot>,
    pub attr: String,
    pub no_rec: HashMap<u32, Vec<f64>>,
    pub trava_sup: HashSet<usize>,
    pub trava_buff: HashSet<usize>,
    pub trava_no: Vec<u32>,
    pub pisos: Pisos,
    pub reff: bool,
    pub ref_genoma: Option<Genoma>,
    molde: Build,
    missao: Vec<u32>,
    missao_esc: HashMap<u32, String>,
    ids: Vec<StatId>,
}
const CAMPOS: [&str; 44] = ["TotalDPS", "Life", "EnergyShield", "TotalEHP", "FireResist", "ColdResist", "LightningResist", "ChaosResist", "SpiritUnreserved",
    "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt", "Mana", "ManaCost", "ManaPerSecondCost", "ManaRegenRecovery", "ManaLeechGainRate", "ManaOnHitRate",
    "LifePerSecondCost", "LifeRegenRecovery", "LifeLeechGainRate", "LifeOnHitRate", "LifeCost", "EffectiveMovementSpeedMod", "EnergyShieldRecharge",
    "HitChance", "CritChance", "Speed", "AverageDamage", "PhysicalHitAverage", "FireHitAverage", "ColdHitAverage", "LightningHitAverage", "ChaosHitAverage",
    "ManaUnreserved", "LifeUnreserved", "MainHand.PhysicalHitAverage", "MainHand.FireHitAverage", "MainHand.ColdHitAverage", "MainHand.LightningHitAverage", "MainHand.ChaosHitAverage"];

fn de<T: serde::de::DeserializeOwned>(v: &Value) -> Result<T, String> { serde_json::from_value(v.clone()).map_err(|e| e.to_string()) }

impl Ctx {
    pub fn new(data: Arc<GameData>, tree: &Value, c: &Value, reff: bool) -> Result<Ctx, String> {
        let class = c["class"].as_str().ok_or("class")?;
        let asc = c["ascendancy"].as_str().ok_or("ascendancy")?;
        let ai = tree["ascendancies"].as_array().and_then(|l| l.iter().position(|x| x == asc)).ok_or("ascendência fora da árvore")? as u64;
        let proib: HashSet<u32> = de::<Vec<u32>>(&c["proibidos"])?.into_iter().collect();
        let inicio = tree["starts"][class].as_u64().ok_or("início")? as u32;
        let asc_inicio = tree["asc_starts"][asc].as_u64().ok_or("início asc")? as u32;
        let (mut tipo, mut asc_nos, mut opcoes, mut nomes) = (HashMap::new(), HashSet::new(), HashMap::new(), HashMap::new());
        for n in tree["nodes"].as_array().ok_or("nodes")? {
            let i = n["i"].as_u64().ok_or("i")? as u32;
            let k = match n["k"].as_str().unwrap_or("") { "notable" => 'n', "keystone" => 'k', "small" => 's', "attribute" => 'a', "socket" => 'j', "ascstart" => 'x', "start" if i == inicio => 'x', _ => continue };
            if proib.contains(&i) || !data.passives.contains_key(&i) && k != 'x' && k != 'j' { continue }
            match n["a"].as_u64() { None => {} Some(a) if a == ai => { asc_nos.insert(i); } _ => continue }
            if let Some(v) = n["v"].as_object() {
                let o: Vec<String> = v.keys().filter(|k| data.passives.get(&i).is_some_and(|p| p.options.contains_key(*k))).cloned().collect();
                if !o.is_empty() { opcoes.insert(i, o); }
            }
            tipo.insert(i, k);
            nomes.insert(i, n["n"].as_str().unwrap_or("").to_string());
        }
        let mut viz: HashMap<u32, Vec<u32>> = HashMap::new();
        for l in tree["links"].as_array().ok_or("links")? {
            let (a, b) = (l[0].as_u64().unwrap_or(0) as u32, l[1].as_u64().unwrap_or(0) as u32);
            if tipo.contains_key(&a) && tipo.contains_key(&b) && asc_nos.contains(&a) == asc_nos.contains(&b) {
                viz.entry(a).or_default().push(b);
                viz.entry(b).or_default().push(a);
            }
        }
        let sups: Vec<Sup> = de(&c["supports"])?;
        let gem = |n: &str, l: u64, q: u64| Gem { name: n.into(), level: l as u32, quality: q as u32, enabled: true };
        let mut buffs: Vec<Buff> = c["buffs"].as_array().ok_or("buffs")?.iter().map(|b| Buff {
            gems: vec![gem(b["nome"].as_str().unwrap_or(""), b["nivel"].as_u64().unwrap_or(1), 0)], curse: b["tipo"] == "curse", rec: de(&b["rec"]).unwrap_or_default() }).collect();
        let slots: Vec<Slot> = de(&c["slots"])?;
        let (mut ts, mut tb, mut tn) = (HashSet::new(), HashSet::new(), Vec::new());
        for p in c["bloco"].as_array().into_iter().flatten() {
            let n = p["nome"].as_str().unwrap_or("");
            match p["tipo"].as_str().unwrap_or("") {
                "support" => { ts.insert(sups.iter().position(|s| s.nome == n).ok_or(format!("bloco: support {n} não serve na skill"))?); }
                "gem" => { tb.insert(buffs.iter().position(|b| b.gems[0].name == n).ok_or(format!("bloco: gem {n} fora dos buffs"))?); }
                "node" => { let mut l: Vec<u32> = nomes.iter().filter(|(i, x)| *x == n && tipo[i] != 's').map(|x| *x.0).collect(); l.sort(); tn.push(*l.first().ok_or(format!("bloco: nó {n} não existe"))?); }
                "unique" => {} // o preparar.py fixa o unique como única base do slot
                t => return Err(format!("bloco: tipo {t} não coberto")),
            }
        }
        let gem_main = gem(c["skill"].as_str().ok_or("skill")?, c["skill_nivel"].as_u64().unwrap_or(20), c["skill_q"].as_u64().unwrap_or(0));
        let molde = Build { class: class.into(), ascendancy: Some(asc.into()), level: c["level"].as_u64().unwrap_or(90) as u32, main: MainSkill { group: 1, part: 1 },
            config: de(&c["config"])?, skills: vec![SkillGroup { gems: vec![gem_main], enabled: true, slot: None, source: None }], ..Build::default() };
        // A build de referência: árvore e supports de gente; gear do modelo; os outros grupos entram como buffs.
        let r = &c["ref"];
        let ref_genoma = if r.is_object() {
            let ps: Vec<u32> = de(&r["passives"])?;
            Some(Genoma {
                tree: ps.iter().copied().filter(|i| tipo.contains_key(i) && !asc_nos.contains(i)).collect(),
                asc: ps.iter().copied().filter(|i| asc_nos.contains(i)).collect(),
                escolha: de::<HashMap<u32, String>>(&r["choices"])?.into_iter().collect(),
                sup: Vec::new(), buffs: Vec::new(), gear: Vec::new(),
            })
        } else { None };
        let mut sups = sups;
        let mut ref_genoma = ref_genoma;
        if let Some(g) = ref_genoma.as_mut() {
            for n in de::<Vec<String>>(&r["supports"])? {
                let i = sups.iter().position(|s| s.nome == n).unwrap_or_else(|| { sups.push(Sup { nome: n.clone(), fam: vec![n.clone()], rec: vec![] }); sups.len() - 1 });
                if reff || i < sups.len() { g.sup.push(i); }
            }
            let outros: Vec<Vec<Gem>> = de(&r["outros"])?;
            if reff {
                buffs = outros.into_iter().map(|gems| Buff { gems, curse: false, rec: vec![] }).collect();
                g.buffs = (0..buffs.len()).collect();
            } else {
                g.buffs = outros.iter().filter_map(|o| buffs.iter().position(|b| b.gems[0].name == o[0].name)).collect();
            }
        }
        Ok(Ctx { nome: c["nome"].as_str().unwrap_or("caso").into(), pipe: calc_engine::pipeline()?, viz, tipo, opcoes, inicio, asc_inicio, asc_nos,
            pontos: c["pontos"].as_u64().unwrap_or(0) as usize, pontos_asc: c["pontos_asc"].as_u64().unwrap_or(8) as usize, sups, buffs, slots,
            attr: c["attr"].as_str().unwrap_or("Int").into(), no_rec: de(&c["no_rec"])?, trava_sup: ts, trava_buff: tb, trava_no: tn,
            pisos: Pisos { res: 75.0, chaos: 0.0, pool: c["pisos"]["pool"].as_f64().unwrap_or(3200.0), ehp: c["pisos"]["ehp"].as_f64().unwrap_or(9000.0), folego: 8.0 },
            reff, ref_genoma, molde, missao: de(&c["missao"])?, missao_esc: de(&c["missao_escolhas"])?, ids: CAMPOS.iter().map(|c| StatId::of(c)).collect(), data })
    }

    pub fn vazio(&self) -> Genoma {
        let mut g = Genoma { tree: BTreeSet::from([self.inicio]), asc: BTreeSet::from([self.asc_inicio]), escolha: BTreeMap::new(),
            sup: self.trava_sup.iter().copied().collect(), buffs: self.trava_buff.iter().copied().collect(),
            gear: self.slots.iter().map(|s| Peca { base: 0, pre: (s.slot == "Boots").then_some(0), suf: [None; 2] }).collect() };
        for &n in &self.trava_no { let asc = self.asc_nos.contains(&n); if let Some(p) = self.caminho(&g, n, asc) { self.poe(&mut g, &p, asc); } }
        g
    }

    pub fn texto(&self, i: usize, p: &Peca) -> String {
        let s = &self.slots[i];
        let b = &s.bases[p.base];
        if let Some(t) = &b.texto { return t.clone(); }
        let mut t = format!("Rarity: RARE\nMontador {}\n{}\nItem Level: 82\nQuality: 20\nImplicits: {}", s.slot, b.nome, b.imp.len());
        let mut push = |l: &String| { t.push('\n'); t.push_str(l) };
        b.imp.iter().for_each(&mut push);
        if let Some(a) = p.pre { b.pre[a].t.iter().for_each(&mut push) }
        for a in p.suf.iter().flatten() { b.suf[*a].t.iter().for_each(&mut push) }
        t
    }

    pub fn build(&self, g: &Genoma) -> Build {
        let mut b = self.molde.clone();
        b.passives = g.tree.iter().chain(&g.asc).chain(&self.missao).copied().collect();
        b.attribute_choices = g.escolha.iter().filter(|(k, _)| g.tree.contains(k) || g.asc.contains(k)).map(|(k, v)| (*k, v.clone())).collect();
        b.attribute_choices.extend(self.missao_esc.clone());
        b.items = g.gear.iter().enumerate().map(|(i, p)| Item { slot: self.slots[i].slot.clone(), text: self.texto(i, p), ..Item::default() }).collect();
        b.skills[0].gems.extend(g.sup.iter().map(|&s| Gem { name: self.sups[s].nome.clone(), level: 1, quality: 0, enabled: true }));
        b.skills.extend(g.buffs.iter().map(|&i| SkillGroup { gems: self.buffs[i].gems.clone(), enabled: true, slot: None, source: None }));
        b
    }

    pub fn medir(&self, g: &Genoma) -> Medida {
        let mut b = self.build(g);
        let granted = calc_items::granted_passives(&self.data, &b);
        b.passives.extend(granted);
        let Ok(mut env) = build_env(self.data.clone(), b) else { return Medida { nota: -99.0, ..Default::default() } };
        env.track_reads = false;
        self.pipe.run(&mut env);
        let v: Vec<f64> = self.ids.iter().map(|&i| env.get(env.player, i).filter(|x| x.is_finite()).unwrap_or(0.0)).collect();
        let k = |n: &str| v[CAMPOS.iter().position(|c| *c == n).unwrap()];
        let mut m = Medida { dps: k("TotalDPS"), vida: k("Life"), es: k("EnergyShield"), ehp: k("TotalEHP"), res: [v[4], v[5], v[6], v[7]], spirit: k("SpiritUnreserved"),
            mov: k("EffectiveMovementSpeedMod"), recup: k("LifeRegenRecovery") + k("LifeLeechGainRate") + k("LifeOnHitRate"),
            hit: k("HitChance"), crit: k("CritChance"), vel: k("Speed"), media: k("AverageDamage"), custo: k("ManaCost"), mana: k("Mana"), ..Default::default() };
        m.pool = m.vida + m.es;
        for i in 0..3 { m.falta[i] = (v[12 + i] - v[9 + i]).max(0.0); }
        let liq = k("ManaPerSecondCost") - k("ManaRegenRecovery").max(0.0) - k("ManaLeechGainRate") - k("ManaOnHitRate");
        let liqv = k("LifePerSecondCost") - m.recup;
        m.folego = f64::min(if liq > 0.0 { k("ManaUnreserved") / liq } else { f64::INFINITY }, if liqv > 0.0 { m.vida / liqv } else { f64::INFINITY });
        if m.custo > k("ManaUnreserved") || k("LifeCost") >= m.vida { m.folego = 0.0 }
        let p = &self.pisos;
        let mut d: f64 = m.res[..3].iter().map(|r| (p.res - r).max(0.0) / 75.0).sum();
        d += (p.chaos - m.res[3]).max(0.0) / 75.0 + (1.0 - m.pool / p.pool).max(0.0) + (1.0 - m.ehp / p.ehp).max(0.0);
        d += (-m.spirit).max(0.0) / 60.0 + m.falta.iter().sum::<f64>() / 100.0 + (1.0 - m.folego / p.folego).max(0.0) * 0.6;
        if k("ManaUnreserved") < 0.0 || k("LifeUnreserved") < 0.0 { d += 1.0 }
        m.viavel = d < 1e-9 && m.dps > 0.0;
        m.nota = if m.dps > 0.0 { m.dps.ln() } else { -5.0 } - 4.0 * d;
        let o = (0..5).max_by(|&a, &b| (v[32 + a] + v[39 + a]).total_cmp(&(v[32 + b] + v[39 + b]))).unwrap_or(0);
        let mut r = [0.0; 7];
        let mut soma = |x: &Vec<f64>, w: f64| x.iter().take(7).enumerate().for_each(|(i, y)| r[i] += w * y.min(2.0));
        g.sup.iter().for_each(|&s| soma(&self.sups[s].rec, 4.0));
        g.buffs.iter().for_each(|&s| soma(&self.buffs[s].rec, 3.0));
        g.tree.iter().chain(&g.asc).for_each(|n| if let Some(x) = self.no_rec.get(n) { soma(x, if self.tipo.get(n) == Some(&'n') { 1.5 } else { 0.5 }) });
        let rc = (0..7).max_by(|&a, &b| r[a].total_cmp(&r[b])).filter(|&i| r[i] > 0.0).unwrap_or(7);
        m.celula = (o, rc, if m.vel < 1.5 { 0 } else if m.vel < 2.5 { 1 } else { 2 });
        m
    }

    // ---------- árvore ----------
    fn conj<'a>(&self, g: &'a mut Genoma, asc: bool) -> &'a mut BTreeSet<u32> { if asc { &mut g.asc } else { &mut g.tree } }
    pub fn livres(&self, g: &Genoma, asc: bool) -> usize {
        let (n, t) = if asc { (g.asc.len(), self.pontos_asc) } else { (g.tree.len(), self.pontos) };
        (t + 1).saturating_sub(n)
    }
    /// Busca em largura a partir do conjunto: nó -> (distância, anterior).
    pub fn alcance(&self, g: &Genoma, asc: bool, max: usize) -> HashMap<u32, (usize, u32)> {
        let set = if asc { &g.asc } else { &g.tree };
        let mut d: HashMap<u32, (usize, u32)> = HashMap::new();
        let mut q: VecDeque<(u32, usize)> = set.iter().map(|&i| (i, 0)).collect();
        while let Some((n, k)) = q.pop_front() {
            if k == max { continue }
            for &m in self.viz.get(&n).into_iter().flatten() {
                if !set.contains(&m) && !d.contains_key(&m) { d.insert(m, (k + 1, n)); q.push_back((m, k + 1)); }
            }
        }
        d
    }
    pub fn trilha(&self, d: &HashMap<u32, (usize, u32)>, alvo: u32) -> Vec<u32> {
        let mut p = vec![alvo];
        while let Some(&(k, a)) = d.get(p.last().unwrap()) { if k <= 1 { break } p.push(a); }
        p.reverse();
        p
    }
    fn caminho(&self, g: &Genoma, alvo: u32, asc: bool) -> Option<Vec<u32>> {
        let d = self.alcance(g, asc, 200);
        d.contains_key(&alvo).then(|| self.trilha(&d, alvo))
    }
    pub fn poe(&self, g: &mut Genoma, p: &[u32], asc: bool) {
        for &n in p {
            self.conj(g, asc).insert(n);
            if self.tipo.get(&n) == Some(&'a') { g.escolha.entry(n).or_insert(self.attr.clone()); }
            else if let Some(o) = self.opcoes.get(&n) { g.escolha.entry(n).or_insert(o[0].clone()); }
        }
    }
    fn poda(&self, g: &mut Genoma, asc: bool) {
        let ini = if asc { self.asc_inicio } else { self.inicio };
        let set = self.conj(g, asc);
        let (mut v, mut q) = (BTreeSet::from([ini]), vec![ini]);
        while let Some(n) = q.pop() { for &m in self.viz.get(&n).into_iter().flatten() { if set.contains(&m) && v.insert(m) { q.push(m) } } }
        *set = v;
    }
    fn travado(&self, g: &Genoma) -> bool { self.trava_no.iter().all(|n| g.tree.contains(n) || g.asc.contains(n)) }
    /// Devolve pontos: um ramo até a junção, ou um nó qualquer com o que dependia dele (até `max` nós).
    pub fn devolve(&self, g: &mut Genoma, asc: bool, max: usize, r: &mut Rng) {
        let ini = if asc { self.asc_inicio } else { self.inicio };
        for _ in 0..12 {
            let mut c = g.clone();
            let set = self.conj(&mut c, asc);
            let nos: Vec<u32> = set.iter().copied().filter(|&n| n != ini).collect();
            if nos.is_empty() { return }
            let grau = |s: &BTreeSet<u32>, n: u32| self.viz.get(&n).into_iter().flatten().filter(|m| s.contains(m)).count();
            if r.p(0.6) {
                let folhas: Vec<u32> = nos.iter().copied().filter(|&n| grau(set, n) <= 1).collect();
                if folhas.is_empty() { continue }
                let mut n = folhas[r.n(folhas.len())];
                loop {
                    let prox = self.viz.get(&n).into_iter().flatten().copied().find(|m| set.contains(m));
                    set.remove(&n);
                    match prox { Some(p) if p != ini && grau(set, p) <= 1 && !matches!(self.tipo.get(&p), Some('n' | 'k')) => n = p, _ => break }
                }
            } else {
                set.remove(&nos[r.n(nos.len())]);
                self.poda(&mut c, asc);
            }
            let (a, b) = if asc { (g.asc.len(), c.asc.len()) } else { (g.tree.len(), c.tree.len()) };
            if a - b <= max && self.travado(&c) { *g = c; return }
        }
    }
    pub fn enche(&self, g: &mut Genoma, asc: bool, r: &mut Rng) {
        while self.livres(g, asc) > 0 {
            let d = self.alcance(g, asc, self.livres(g, asc).min(14));
            let mut l: Vec<(u32, f64)> = d.iter().filter_map(|(&n, &(k, _))| {
                let w = match self.tipo.get(&n) { Some('n') => 1.0, Some('k') => 0.3, Some('s') => 0.06, Some('a') => 0.03, _ => return None };
                Some((n, w / (k as f64).powf(1.6)))
            }).collect();
            if l.is_empty() { return }
            l.sort_by_key(|x| x.0);
            let mut x = r.f() * l.iter().map(|x| x.1).sum::<f64>();
            let alvo = l.iter().find(|y| { x -= y.1; x <= 0.0 }).unwrap_or(&l[0]).0;
            let p = self.trilha(&d, alvo);
            self.poe(g, &p, asc);
            for n in p {
                if self.tipo.get(&n) == Some(&'a') { if r.p(0.1) { g.escolha.insert(n, ["Str", "Dex", "Int"][r.n(3)].into()); } }
                else if let Some(o) = self.opcoes.get(&n) { g.escolha.insert(n, o[r.n(o.len())].clone()); }
            }
        }
    }
    /// Põe um nó obrigatório da peça: devolve ramos até caber.
    pub fn poe_no(&self, g: &mut Genoma, n: u32, r: &mut Rng) -> bool {
        let asc = self.asc_nos.contains(&n);
        for _ in 0..12 {
            if g.tree.contains(&n) || g.asc.contains(&n) { return true }
            let Some(p) = self.caminho(g, n, asc) else { return false };
            if p.len() <= self.livres(g, asc) { self.poe(g, &p, asc); return true }
            self.devolve(g, asc, 15, r);
        }
        false
    }

    // ---------- supports, buffs, gear ----------
    pub fn poe_sup(&self, g: &mut Genoma, s: usize, r: &mut Rng) {
        if g.sup.contains(&s) { return }
        let conf = |a: usize| self.sups[a].fam.iter().any(|f| self.sups[s].fam.contains(f));
        if g.sup.iter().any(|&a| conf(a) && self.trava_sup.contains(&a)) { return }
        g.sup.retain(|&a| !conf(a));
        while g.sup.len() >= 5 {
            let l: Vec<usize> = (0..g.sup.len()).filter(|&i| !self.trava_sup.contains(&g.sup[i])).collect();
            if l.is_empty() { return }
            g.sup.remove(l[r.n(l.len())]);
        }
        g.sup.push(s);
    }
    pub fn poe_buff(&self, g: &mut Genoma, b: usize) {
        if g.buffs.contains(&b) || (!self.reff && g.buffs.len() >= 6) { return }
        if self.buffs[b].curse {
            if g.buffs.iter().any(|&x| self.buffs[x].curse && self.trava_buff.contains(&x)) { return }
            g.buffs.retain(|&x| !self.buffs[x].curse);
        }
        g.buffs.push(b);
    }
    pub fn cabe_suf(&self, i: usize, p: &Peca, vaga: usize, s: usize) -> bool {
        let b = &self.slots[i].bases[p.base];
        p.suf[1 - vaga].is_none_or(|o| b.suf[o].g != b.suf[s].g)
    }
    pub fn troca_base(&self, i: usize, p: &Peca, base: usize) -> Peca {
        let (a, b) = (&self.slots[i].bases[p.base], &self.slots[i].bases[base]);
        let acha = |x: Option<usize>, de: &Vec<Afixo>, pa: &Vec<Afixo>| x.and_then(|x| pa.iter().position(|y| y.t == de[x].t));
        let pre = acha(p.pre, &a.pre, &b.pre).or((self.slots[i].slot == "Boots" && !b.pre.is_empty()).then_some(0));
        Peca { base, pre, suf: [acha(p.suf[0], &a.suf, &b.suf), acha(p.suf[1], &a.suf, &b.suf)] }
    }
    pub fn muda_gear(&self, g: &mut Genoma, r: &mut Rng) {
        let i = r.n(g.gear.len());
        let mut p = g.gear[i];
        let b = &self.slots[i].bases[p.base];
        match r.n(10) {
            0 | 1 => p = self.troca_base(i, &p, r.n(self.slots[i].bases.len())),
            2..=5 if !b.pre.is_empty() => p.pre = Some(r.n(b.pre.len())),
            _ if !b.suf.is_empty() => { let (v, s) = (r.n(2), r.n(b.suf.len())); if self.cabe_suf(i, &p, v, s) { p.suf[v] = Some(s) } }
            _ => {}
        }
        g.gear[i] = p;
    }
    fn poe_linha(&self, g: &mut Genoma, pal: &[&str], r: &mut Rng) {
        for _ in 0..8 {
            let i = r.n(g.gear.len());
            let b = &self.slots[i].bases[g.gear[i].base];
            let v = r.n(2);
            let ok = |a: &Afixo| a.t.iter().any(|l| pal.iter().any(|p| l.contains(p)));
            if let Some(s) = (0..b.suf.len()).filter(|&s| ok(&b.suf[s]) && self.cabe_suf(i, &g.gear[i], v, s)).nth(r.n(2)) { g.gear[i].suf[v] = Some(s); return }
            if self.slots[i].slot != "Boots" { if let Some(s) = (0..b.pre.len()).find(|&s| ok(&b.pre[s])) { g.gear[i].pre = Some(s); return } }
        }
    }
    /// Reparo dirigido: mexe no que o pai mediu como faltando.
    fn repara(&self, g: &mut Genoma, m: &Medida, r: &mut Rng) -> bool {
        let mut f: Vec<u8> = Vec::new();
        for i in 0..3 { if m.res[i] < self.pisos.res { f.push(i as u8) } if m.falta[i] > 0.0 { f.push(10 + i as u8) } }
        if m.res[3] < self.pisos.chaos { f.push(3) }
        if m.spirit < 0.0 { f.push(4) }
        if m.pool < self.pisos.pool || m.ehp < self.pisos.ehp { f.push(5) }
        if m.folego < self.pisos.folego { f.push(6) }
        if f.is_empty() { return false }
        match f[r.n(f.len())] {
            x @ 0..=3 => self.poe_linha(g, &[["Fire Resistance", "Cold Resistance", "Lightning Resistance", "Chaos Resistance"][x as usize], "all Elemental Resistances"][..if r.p(0.3) { 2 } else { 1 }], r),
            4 => { let l: Vec<usize> = (0..g.buffs.len()).filter(|&i| !self.trava_buff.contains(&g.buffs[i])).collect();
                if r.p(0.5) && !l.is_empty() { g.buffs.remove(l[r.n(l.len())]); } else { self.poe_linha(g, &["to Spirit"], r) } }
            5 => self.poe_linha(g, &["maximum Life", "Energy Shield", "Evasion"], r),
            6 => self.poe_linha(g, &["maximum Mana", "Mana Regeneration", "as Mana"], r),
            x => { let a = ["Str", "Dex", "Int"][x as usize - 10];
                if r.p(0.6) { let l: Vec<u32> = g.tree.iter().copied().filter(|n| self.tipo.get(n) == Some(&'a')).collect();
                    for _ in 0..1 + r.n(5) { if !l.is_empty() { g.escolha.insert(l[r.n(l.len())], a.into()); } } }
                else { self.poe_linha(g, &[["to Strength", "to Dexterity", "to Intelligence"][x as usize - 10]], r) } }
        }
        true
    }
    pub fn muta(&self, pai: &Genoma, m: &Medida, r: &mut Rng) -> Genoma {
        let mut g = pai.clone();
        loop {
            if !(m.nota != 0.0 && !m.viavel && r.p(0.5) && self.repara(&mut g, m, r)) {
                let x = r.f();
                if self.reff {
                    if x < 0.8 { self.muda_gear(&mut g, r) } else if x < 0.9 { if r.p(0.5) && !g.buffs.is_empty() { let i = r.n(g.buffs.len()); g.buffs.remove(i); } else if !self.buffs.is_empty() { self.poe_buff(&mut g, r.n(self.buffs.len())) } }
                    else { self.muda_attr(&mut g, r) }
                } else if x < 0.42 { let k = [3, 6, 10, 15][r.n(4)]; self.devolve(&mut g, false, k, r); self.enche(&mut g, false, r) }
                else if x < 0.50 { self.devolve(&mut g, true, 4, r); self.enche(&mut g, true, r) }
                else if x < 0.67 { self.poe_sup(&mut g, r.n(self.sups.len()), r) }
                else if x < 0.88 { self.muda_gear(&mut g, r) }
                else if x < 0.96 {
                    if r.p(0.4) && !g.buffs.is_empty() { let i = r.n(g.buffs.len()); if !self.trava_buff.contains(&g.buffs[i]) { g.buffs.remove(i); } }
                    if r.p(0.8) { self.poe_buff(&mut g, r.n(self.buffs.len())) }
                } else { self.muda_attr(&mut g, r) }
            }
            if !r.p(0.35) { return g }
        }
    }
    fn muda_attr(&self, g: &mut Genoma, r: &mut Rng) {
        let l: Vec<u32> = g.tree.iter().chain(&g.asc).copied().filter(|n| self.tipo.get(n) == Some(&'a') || self.opcoes.contains_key(n)).collect();
        if l.is_empty() { return }
        let n = l[r.n(l.len())];
        let v = match self.opcoes.get(&n) { Some(o) if self.tipo.get(&n) != Some(&'a') => o[r.n(o.len())].clone(), _ => ["Str", "Dex", "Int"][r.n(3)].into() };
        g.escolha.insert(n, v);
    }
    pub fn cruza(&self, a: &Genoma, b: &Genoma, r: &mut Rng) -> Genoma {
        let mut g = a.clone();
        for asc in [false, true] {
            if asc && r.p(0.5) { if r.p(0.4) { g.asc = b.asc.clone(); } continue }
            let (x, y) = if asc { (&a.asc, &b.asc) } else { (&a.tree, &b.tree) };
            let mut l: Vec<u32> = y.iter().copied().filter(|n| !x.contains(n) && matches!(self.tipo.get(n), Some('n' | 'k'))).collect();
            for _ in 0..1 + r.n(if asc { 1 } else { 5 }) { if l.is_empty() { break } let n = l.swap_remove(r.n(l.len())); let antes = g.clone(); if !self.poe_no(&mut g, n, r) || !self.travado(&g) { g = antes } }
            self.enche(&mut g, asc, r);
        }
        for (k, v) in &b.escolha { g.escolha.entry(*k).or_insert(v.clone()); }
        for i in 0..g.gear.len() { if r.p(0.5) { g.gear[i] = b.gear[i] } }
        for &s in &b.sup { if r.p(0.4) { self.poe_sup(&mut g, s, r) } }
        for &s in &b.buffs { if r.p(0.4) { self.poe_buff(&mut g, s) } }
        g
    }
    pub fn acaso(&self, r: &mut Rng) -> Genoma {
        let mut g = self.vazio();
        self.enche(&mut g, false, r);
        self.enche(&mut g, true, r);
        for _ in 0..12 { if g.sup.len() < 5 { self.poe_sup(&mut g, r.n(self.sups.len()), r) } }
        for _ in 0..2 { self.poe_buff(&mut g, r.n(self.buffs.len())) }
        for _ in 0..60 { self.muda_gear(&mut g, r) }
        g
    }
    pub fn resumo(&self, g: &Genoma) -> Value {
        let no = |n: &u32| self.data.passives.get(n).map(|p| p.name.clone()).unwrap_or_default();
        let f = |s: &BTreeSet<u32>, k: char| s.iter().filter(|n| self.tipo.get(n) == Some(&k)).map(no).collect::<Vec<_>>();
        json!({"supports": g.sup.iter().map(|&s| &self.sups[s].nome).collect::<Vec<_>>(), "buffs": g.buffs.iter().map(|&s| self.buffs[s].gems.iter().map(|x| x.name.clone()).collect::<Vec<_>>().join(" + ")).collect::<Vec<_>>(),
            "ascendencia": g.asc.iter().map(|n| match (g.escolha.get(n), self.opcoes.contains_key(n)) { (Some(e), true) => format!("{} [{e}]", no(n)), _ => no(n) }).collect::<Vec<_>>(),
            "notaveis": f(&g.tree, 'n'), "keystones": f(&g.tree, 'k'), "pontos": g.tree.len() - 1, "pontos_asc": g.asc.len() - 1,
            "gear": g.gear.iter().enumerate().map(|(i, p)| { let t = self.texto(i, p); format!("{}: {}", self.slots[i].slot, t.lines().skip(2).filter(|l| !l.starts_with("Item Level") && !l.starts_with("Quality") && !l.starts_with("Implicits")).collect::<Vec<_>>().join(" | ")) }).collect::<Vec<_>>()})
    }
}
