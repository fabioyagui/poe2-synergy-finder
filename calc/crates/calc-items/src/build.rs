//! Do item lido aos números: mods locais aplicados na base (dano, crit e velocidade da arma; armour, evasion,
//! energy shield, ward e bloqueio da peça) e os mods que sobram para o ator.
//! Porta `ItemClass:BuildModList`, `calcLocal` e `ItemClass:BuildModListForSlotNum` do PoB (`Classes/Item.lua`,
//! licença MIT). Os valores "(augmented)" do texto não são usados: tudo é recalculado da base.
use crate::parse::{LineKind, ModLine, ParsedItem};
use crate::text::{exact_key, template_of};
use calc_core::{Cond, GameData, ItemMapEntry, ModKind, Per, Scale, StatId, Target};

/// Um modificador do item antes de ir para o ator (o `mod` do PoB com o que `calcLocal` precisa saber).
#[derive(Clone, Debug, PartialEq)]
pub struct ItemModifier {
    pub stat: StatId,
    pub kind: ModKind,
    pub value: f64,
    pub when: Vec<Cond>,
    pub per: Option<Per>,
    pub target: Target,
    pub notags: bool,
    pub local: bool,
    pub slot_num: Option<u32>,
    /// `PercentStat` / `limitTotal` do PoB (`Mod::scale`).
    pub scale: Option<Scale>,
}

/// Ordem do PoB (`dmgTypeList`).
pub const DAMAGE_TYPES: [&str; 5] = ["Physical", "Lightning", "Cold", "Fire", "Chaos"];

/// `weaponData` do PoB para um slot.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct WeaponData {
    /// Tipo do PoB: "One Hand Mace", "Bow", "Staff"...
    pub item_type: String,
    /// (min, max) por tipo de dano, na ordem de `DAMAGE_TYPES`; `None` quando min ou max não é > 0.
    pub damage: [Option<(f64, f64)>; 5],
    pub crit_chance: f64,
    pub attack_rate: f64,
    pub range: f64,
    pub reload_time: Option<f64>,
}

/// `armourData` do PoB.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct ArmourData {
    pub armour: f64,
    pub evasion: f64,
    pub energy_shield: f64,
    pub ward: f64,
    pub block_chance: Option<f64>,
    pub movement_penalty: Option<f64>,
}

/// O que o motor usa do `flaskData` do PoB.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct FlaskData {
    /// `lifeTotal` (só frasco de vida).
    pub life_total: Option<f64>,
    pub charges_max: f64,
    /// `effectInc`: efeito aumentado local.
    pub effect_inc: f64,
    // Acréscimo da parte Defesas (2026-12-24): o resto do `flaskData`, para a recuperação do frasco.
    /// `lifeBase` / `manaBase`: recuperação da base com qualidade e "amount recovered" local.
    pub life_base: Option<f64>,
    pub mana_base: Option<f64>,
    /// `instantPerc`: % da recuperação aplicada na hora.
    pub instant_perc: f64,
    /// `duration`, em segundos, com os mods locais (1 casa).
    pub duration: Option<f64>,
    /// `lifeAdditional`: "Recover an additional N% ... over 10 seconds".
    pub life_additional: f64,
    pub life_effect_not_removed: bool,
    pub mana_effect_not_removed: bool,
    /// `chargesUsed` (inteiro), `gainBase` (cargas por segundo), `gainInc` (%), `gainMod` (multiplicador).
    pub charges_used: f64,
    pub gain_base: f64,
    pub gain_inc: f64,
    pub gain_mod: f64,
}

/// O que o motor usa do `charmData` do PoB.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct CharmData {
    pub effect_inc: f64,
}

#[derive(Clone, Debug, Default)]
pub struct ItemStats {
    pub weapon: Option<WeaponData>,
    pub armour: Option<ArmourData>,
    /// Spirit da base com os mods locais (`item.spiritValue`).
    pub spirit: Option<f64>,
    /// Atributos exigidos, na ordem Str, Dex, Int (`requirements.strMod/dexMod/intMod` de `BuildModList`).
    pub requirements: [f64; 3],
    /// Nível exigido (`requirements.level`); `None` em unique, que o PoB tira do banco de uniques dele.
    pub level_requirement: Option<f64>,
    /// `item.charmLimit` (cintos): slots de charm da base mais os mods locais.
    pub charm_limit: Option<f64>,
    pub flask: Option<FlaskData>,
    pub charm: Option<CharmData>,
    /// Mods do efeito da base de um charm (`buffModList`): só valem com o charm ativo.
    pub buff_mods: Vec<ItemModifier>,
    /// Mods que sobram depois dos locais: vão para o ator.
    pub mods: Vec<ItemModifier>,
    /// Linhas sem tradução ou que o motor não aplica, com o motivo quando há.
    pub unmodelled: Vec<String>,
}

/// `round(val)` e `round(val, dec)` do PoB (`Modules/Common.lua`).
fn round(v: f64) -> f64 {
    (v + 0.5).floor()
}

fn round2(v: f64) -> f64 {
    (v * 100.0 + 0.5).floor() / 100.0
}

fn instantiate(entries: &[ItemMapEntry], args: &[f64]) -> Option<Vec<ItemModifier>> {
    let mut out = Vec::with_capacity(entries.len());
    for e in entries {
        let value = match e.arg {
            Some(i) => e.mult * args.get(i)?,
            None => e.mult,
        };
        let mut per = e.per.clone();
        if let Some(p) = per.as_mut() {
            if let Some(i) = e.div_arg {
                p.div = *args.get(i)?;
            }
            if let Some(i) = e.limit_arg {
                p.limit = Some(*args.get(i)?);
            }
        }
        let mut scale = e.scale.clone();
        if let Some(sc) = scale.as_mut() {
            if let (Some(i), Some(p)) = (e.percent_arg, sc.percent_of.as_mut()) {
                p.percent = *args.get(i)?;
            }
            if let Some(i) = e.limit_total_arg {
                sc.limit_total = Some(*args.get(i)?);
            }
        }
        out.push(ItemModifier { stat: e.stat, kind: e.kind, value, when: e.when.clone(), per, target: e.target, notags: e.notags, local: e.local, slot_num: e.slot_num, scale });
    }
    Some(out)
}

/// Linha de mod -> modificadores, pelo `itemmap.json`: a linha exata primeiro, depois o molde. `None` = sem tradução.
pub fn translate(data: &GameData, line: &str) -> Option<Vec<ItemModifier>> {
    if let Some(entries) = data.itemmap.lines.get(&exact_key(line)) {
        return instantiate(entries, &[]);
    }
    let (key, args) = template_of(line);
    instantiate(data.itemmap.templates.get(&key)?, &args)
}

fn mod_flags(m: &ItemModifier) -> Vec<&str> {
    m.when.iter().filter_map(|c| if let Cond::ModFlag(f) = c { Some(f.as_str()) } else { None }).collect()
}

struct Locals {
    mods: Vec<ItemModifier>,
}

impl Locals {
    fn take(&mut self, name: &str, kind: ModKind, flags: &[&str]) -> Vec<f64> {
        let stat = StatId::of(name);
        let mut values = Vec::new();
        self.mods.retain(|m| {
            let hit = m.local && m.target == Target::Own && m.stat == stat && m.kind == kind && {
                let f = mod_flags(m);
                f.len() == flags.len() && flags.iter().all(|x| f.contains(x))
            };
            if hit {
                values.push(m.value);
            }
            !hit
        });
        values
    }

    /// `calcLocal(modList, name, "BASE"|"INC", flags)`: soma e tira da lista.
    fn sum(&mut self, name: &str, kind: ModKind, flags: &[&str]) -> f64 {
        self.take(name, kind, flags).iter().sum()
    }

    fn base(&mut self, name: &str) -> f64 {
        self.sum(name, ModKind::Base, &[])
    }

    fn inc(&mut self, name: &str) -> f64 {
        self.sum(name, ModKind::Inc, &[])
    }

    fn flag(&mut self, name: &str) -> bool {
        !self.take(name, ModKind::Flag, &[]).is_empty()
    }
}

/// Tipos de encaixe de runa da base (`ItemClass:GetSocketedAugmentTypes`): (geral, específico).
fn augment_types(item: &ParsedItem) -> (Option<&'static str>, String) {
    let base = &item.base;
    let sub = base.sub_type.as_deref().unwrap_or("").to_lowercase();
    let kind = base.item_type.to_lowercase();
    let tag = |t: &str| base.tags.iter().any(|x| x == t);
    let broad = if base.weapon.is_some() {
        Some("weapon")
    } else if base.armour.is_some() {
        Some("armour")
    } else if tag("wand") || tag("staff") || tag("sceptre") {
        Some("caster")
    } else {
        None
    };
    let specific = if sub == "warstaff" {
        "quarterstaff".to_string()
    } else if kind == "shield" {
        match sub.as_str() {
            "armour" => "tower shield".to_string(),
            "evasion" => "buckler".to_string(),
            "armour/evasion" => "targe".to_string(),
            "armour/energy shield" => "crest shield".to_string(),
            _ => kind,
        }
    } else {
        kind
    };
    (broad, specific)
}

/// `getRuneLineParts` de `ParseRaw`: números (`%d%.?%d*`) trocados por `#` e os valores; linha sem número vale 1.
fn rune_parts(line: &str) -> (String, Vec<f64>) {
    let b = line.as_bytes();
    let mut out = String::with_capacity(line.len());
    let mut values = Vec::new();
    let mut i = 0;
    while i < b.len() {
        if b[i].is_ascii_digit() {
            let start = i;
            i += 1;
            if i < b.len() && b[i] == b'.' {
                i += 1;
            }
            while i < b.len() && b[i].is_ascii_digit() {
                i += 1;
            }
            values.push(line[start..i].trim_end_matches('.').parse::<f64>().unwrap_or(0.0));
            if line[start..i].ends_with('.') {
                out.push_str("#.");
            } else {
                out.push('#');
            }
        } else {
            let ch = line[i..].chars().next().unwrap();
            out.push(ch);
            i += ch.len_utf8();
        }
    }
    (out, values)
}

fn fill(stripped: &str, values: &[f64]) -> String {
    let mut out = String::with_capacity(stripped.len() + 8);
    let mut next = values.iter();
    for ch in stripped.chars() {
        match (ch, ch == '#') {
            (_, true) => match next.next() {
                Some(v) if v.fract() == 0.0 => out.push_str(&format!("{}", *v as i64)),
                Some(v) => out.push_str(&format!("{v}")),
                None => out.push('#'),
            },
            _ => out.push(ch),
        }
    }
    out
}

fn add_sets(a: &[f64], b: &[f64]) -> Vec<f64> {
    (0..a.len().max(b.len())).map(|i| a.get(i).copied().unwrap_or(0.0) + b.get(i).copied().unwrap_or(0.0)).collect()
}

/// Menor combinação de runas cujos valores somam o da linha (`findRuneCombination` de `ParseRaw`).
fn rune_combination(group: &[(String, Vec<f64>)], target: &[f64], max_runes: usize) -> Option<Vec<usize>> {
    fn equal(a: &[f64], b: &[f64]) -> bool {
        (0..a.len().max(b.len())).all(|i| (a.get(i).copied().unwrap_or(0.0) - b.get(i).copied().unwrap_or(0.0)).abs() <= 1e-9)
    }
    fn exceeds(a: &[f64], b: &[f64]) -> bool {
        (0..a.len().max(b.len())).any(|i| a.get(i).copied().unwrap_or(0.0) > b.get(i).copied().unwrap_or(0.0) + 1e-9)
    }
    struct Search<'a> {
        group: &'a [(String, Vec<f64>)],
        target: &'a [f64],
        max_runes: usize,
        counts: Vec<usize>,
        best: Option<(usize, Vec<usize>)>,
    }
    impl Search<'_> {
        fn go(&mut self, start: usize, count: usize, sum: &[f64]) {
            if equal(sum, self.target) {
                if self.best.as_ref().map_or(true, |(n, _)| count < *n) {
                    self.best = Some((count, self.counts.clone()));
                }
                return;
            }
            if count >= self.max_runes || self.best.as_ref().is_some_and(|(n, _)| count >= *n) {
                return;
            }
            for index in start..self.group.len() {
                let next = add_sets(sum, &self.group[index].1);
                if !exceeds(&next, self.target) {
                    self.counts[index] += 1;
                    self.go(index, count + 1, &next);
                    self.counts[index] -= 1;
                }
            }
        }
    }
    let mut search = Search { group, target, max_runes, counts: vec![0; group.len()], best: None };
    search.go(0, 0, &[]);
    search.best.map(|(_, counts)| counts)
}

/// Texto do jogo (sem `Rune:`): descobre as runas pelas linhas `(rune)`, como o `ParseRaw` do PoB em modo GAME.
/// Os nomes saem em ordem de primeira aparição; o efeito aumentado de runas encaixadas não entra na conta.
fn infer_runes(data: &GameData, item: &ParsedItem, broad: Option<&str>, specific: &str) -> Vec<String> {
    use std::collections::BTreeMap;
    // linha sem números -> [(runa, valores)]; a mesma runa com a linha em dois encaixes soma.
    let mut grouped: BTreeMap<String, Vec<(String, Vec<f64>)>> = BTreeMap::new();
    let mut names: Vec<&String> = data.items.runes.keys().collect();
    names.sort();
    for name in names {
        for (slot_type, slot) in &data.items.runes[name].slots {
            if Some(slot_type.as_str()) != broad && slot_type != specific {
                continue;
            }
            for line in &slot.lines {
                let (stripped, values) = rune_parts(line);
                let values = if values.is_empty() { vec![1.0] } else { values };
                let group = grouped.entry(stripped).or_default();
                match group.iter_mut().find(|(n, _)| n == name) {
                    Some(existing) => existing.1 = add_sets(&existing.1, &values),
                    None => group.push((name.clone(), values)),
                }
            }
        }
    }
    for group in grouped.values_mut() {
        // maiores primeiro (`compareRuneValueSets`)
        group.sort_by(|a, b| {
            for i in 0..a.1.len().max(b.1.len()) {
                let (x, y) = (a.1.get(i).copied().unwrap_or(0.0), b.1.get(i).copied().unwrap_or(0.0));
                if x != y {
                    return y.partial_cmp(&x).unwrap_or(std::cmp::Ordering::Equal);
                }
            }
            std::cmp::Ordering::Equal
        });
    }
    let mut remaining = item.socket_count;
    let mut inferred: Vec<(String, usize)> = Vec::new();
    let mut runes: Vec<String> = Vec::new();
    for line in item.lines.iter().filter(|m| m.kind == LineKind::Rune) {
        let (stripped, target) = rune_parts(&line.text);
        let target = if target.is_empty() { vec![1.0] } else { target };
        let Some(group) = grouped.get(&stripped) else { continue };
        let Some(result) = rune_combination(group, &target, item.socket_count) else { continue };
        let have = |name: &str, inferred: &[(String, usize)]| inferred.iter().find(|(n, _)| n == name).map_or(0, |(_, c)| *c);
        let added: usize = group.iter().zip(&result).map(|((name, _), count)| count.saturating_sub(have(name, &inferred))).sum();
        if added > remaining {
            continue;
        }
        remaining -= added;
        for ((name, _), count) in group.iter().zip(&result) {
            let had = have(name, &inferred);
            for _ in had..*count {
                runes.push(name.clone());
            }
            if *count > had {
                match inferred.iter_mut().find(|(n, _)| n == name) {
                    Some(entry) => entry.1 = *count,
                    None => inferred.push((name.clone(), *count)),
                }
            }
        }
    }
    runes
}

/// Os encaixes do item para quem edita: tipos aceitos (geral, específico; as chaves de `runes[..].slots`) e as runas
/// que estão nele, pelos nomes de `Rune:` ou descobertas pelas linhas `(rune)`. `None` ou falta = encaixe vazio.
pub fn socket_info(data: &GameData, item: &ParsedItem) -> (Vec<String>, Vec<String>) {
    let (broad, specific) = augment_types(item);
    let runes = if item.runes.is_empty() { infer_runes(data, item, broad, &specific) } else { item.runes.clone() };
    (broad.map(str::to_string).into_iter().chain([specific]).collect(), runes)
}

/// As linhas de mod do item que valem. As de runa saem dos dados das runas (`ItemClass:UpdateRunes`): pelos nomes
/// de `Rune:` (formato do PoB) ou pelas runas descobertas nas linhas `(rune)` (texto do jogo). Sem nenhuma runa
/// reconhecida valem as linhas `(rune)` do texto. As `Bonded` vêm marcadas; quem chama decide se valem.
fn active_lines(data: &GameData, item: &ParsedItem, notes: &mut Vec<String>) -> Vec<ModLine> {
    let base = &item.base;
    let tag = |t: &str| base.tags.iter().any(|x| x == t);
    let socketable = base.weapon.is_some() || base.armour.is_some() || tag("wand") || tag("staff") || tag("sceptre") || item.socket_count > 0;
    if !socketable {
        return item.lines.clone();
    }
    let (broad, specific) = augment_types(item);
    let mut runes = item.runes.clone();
    let rebuild = if runes.is_empty() {
        runes = infer_runes(data, item, broad, &specific);
        !runes.is_empty()
    } else {
        let unknown: Vec<&str> = runes.iter().filter(|r| r.as_str() != "None" && !data.items.runes.contains_key(r.as_str())).map(|s| s.as_str()).collect();
        if !unknown.is_empty() {
            notes.push(format!("runa fora dos dados ({}): valem as linhas (rune) do texto, sem as Bonded", unknown.join(", ")));
        }
        unknown.is_empty()
    };
    if !rebuild {
        return item.lines.clone();
    }
    if item.lines.iter().any(|m| translate(data, &m.text).is_some_and(|mods| mods.iter().any(|x| x.stat == StatId::of("SocketedSoulCoreType") || x.stat == StatId::of("SocketedAugmentTypeOverride")))) {
        notes.push("item que muda o tipo de encaixe das runas/soul cores: as linhas de runa usam o tipo da base".to_string());
    }
    // UpdateRunes: linhas com a mesma ordem de stat (e mesmo tipo, Bonded ou não) somam os números.
    struct Built {
        key: String,
        order: f64,
        stripped: String,
        values: Vec<f64>,
        line: ModLine,
    }
    let mut built: Vec<Built> = Vec::new();
    for name in runes.iter().take(item.socket_count) {
        let Some(rune) = data.items.runes.get(name.as_str()) else { continue };
        let mut slots = Vec::new();
        if let Some(s) = broad.and_then(|b| rune.slots.get(b)) {
            slots.push(s);
        }
        if let Some(s) = rune.slots.get(&specific) {
            if broad != Some(specific.as_str()) {
                slots.push(s);
            }
        }
        for slot in slots {
            let mut unlocks = false;
            let add = |text: &str, order: Option<f64>, bonded: bool, from_unlock: bool, built: &mut Vec<Built>| {
                let order = order.unwrap_or(0.0);
                let key = format!("{}:{}{}{order}", slot.kind, if bonded { "Bonded:" } else { "" }, if from_unlock { "IdolUnlockSource:" } else { "" });
                let (stripped, values) = rune_parts(text);
                if let Some(existing) = built.iter_mut().find(|b| b.key == key) {
                    existing.values = existing.values.iter().enumerate().map(|(i, v)| v + values.get(i).copied().unwrap_or(0.0)).collect();
                    existing.line.text = fill(&existing.stripped, &existing.values);
                } else {
                    let line = ModLine { bonded, augment: Some(slot.kind.clone()), from_unlock, ..ModLine::new(text, LineKind::Rune) };
                    let at = built.iter().position(|b| b.order > order).unwrap_or(built.len());
                    built.insert(at, Built { key, order, stripped, values, line });
                }
            };
            for (i, text) in slot.lines.iter().enumerate() {
                add(text, slot.stat_order.get(i).copied(), false, false, &mut built);
                if translate(data, text).is_some_and(|mods| mods.iter().any(|m| m.stat == StatId::of("SocketedIdolsUseBondedModifiers"))) {
                    unlocks = true;
                }
            }
            if let Some(bonded) = &slot.bonded {
                for (i, text) in bonded.lines.iter().enumerate() {
                    add(text, bonded.stat_order.get(i).copied(), true, unlocks, &mut built);
                }
            }
        }
    }
    let mut lines: Vec<ModLine> = built.into_iter().map(|b| b.line).collect();
    lines.extend(item.lines.iter().filter(|m| m.kind != LineKind::Rune).cloned());
    lines
}

/// `{Hand}`, `{SlotName}` e `{OtherSlotNum}` nas tags do mod ("Attacks with this Weapon ..."), como
/// `BuildModListForSlotNum` troca: sem número de slot a mão é a secundária, igual ao PoB.
fn resolve_placeholders(m: &mut ItemModifier, slot: &str, slot_num: Option<u32>) {
    let swap = |text: &str| -> String {
        text.replace("{SlotName}", slot)
            .replace("{Hand}", if slot_num == Some(1) { "MainHand" } else { "OffHand" })
            .replace("{OtherSlotNum}", if slot_num == Some(1) { "2" } else { "1" })
    };
    fn walk(c: &mut Cond, swap: &dyn Fn(&str) -> String) {
        match c {
            Cond::Flag(id) | Cond::EnemyFlag(id) => {
                let name = id.text();
                if name.contains('{') {
                    *id = StatId::of(&swap(name));
                }
            }
            Cond::Not(inner) => walk(inner, swap),
            Cond::Any(list) => list.iter_mut().for_each(|c| walk(c, swap)),
            _ => {}
        }
    }
    for c in m.when.iter_mut() {
        walk(c, &swap);
    }
    if let Some(per) = m.per.as_mut() {
        let name = per.stat.text();
        if name.contains('{') {
            per.stat = StatId::of(&swap(name));
        }
    }
}

/// Monta os números do item num slot (`slot`: "Weapon 1", "Helmet"...). `slot_num`: 1 ou 2 para arma (e wand, cetro, cajado) e 1 a 3 para anel;
/// `None` para as outras peças, como o PoB chama `BuildModListForSlotNum`. `level` é o nível do ator (defesa por nível).
pub fn item_stats(data: &GameData, item: &ParsedItem, slot: &str, slot_num: Option<u32>, can_use_bonded: bool, level: u32) -> ItemStats {
    let mut out = ItemStats::default();
    let base = &item.base;
    let lines = active_lines(data, item, &mut out.unmodelled);
    out.unmodelled.extend(item.skipped.iter().cloned());

    // BuildModList: cada linha que o PoB lê inteira entra na lista; linha que não fecha tenta fechar com a seguinte.
    // As Bonded ficam à parte e só entram se valerem (`GetActiveModListForSlotNum`).
    let mut has_rune_mods = false;
    let mut all: Vec<ItemModifier> = Vec::new();
    let mut bonded: Vec<(&ModLine, Option<Vec<ItemModifier>>)> = Vec::new();
    let plain: Vec<&ModLine> = lines.iter().filter(|m| !m.bonded).collect();
    for line in lines.iter().filter(|m| m.bonded) {
        bonded.push((line, translate(data, &line.text)));
    }
    let mut i = 0;
    while i < plain.len() {
        let line = plain[i];
        let mut found = translate(data, &line.text);
        let mut used = 1;
        if found.is_none() && i + 1 < plain.len() {
            if let Some(mods) = translate(data, &format!("{} {}", line.text, plain[i + 1].text)) {
                found = Some(mods);
                used = 2;
            }
        }
        match found {
            Some(mods) => {
                has_rune_mods |= line.kind == LineKind::Rune;
                all.extend(mods);
            }
            // Acréscimo da parte Buffs: "Grants Skill: [Level N] X" vira o ponto único de skills concedidas
            // (CONTRATO.md, seção Buffs): `Base` em `ExtraSkill:<nome>`, valor = nível; a parte Buffs monta a skill.
            None => match granted_skill(&line.text) {
                Some(m) => all.push(m),
                None if line.handled => {}
                None => out.unmodelled.push(line.text.clone()),
            },
        }
        i += used;
    }
    let idols_use_bonded = all.iter().any(|m| m.stat == StatId::of("SocketedIdolsUseBondedModifiers"));
    for (line, mods) in bonded {
        let active = can_use_bonded || (idols_use_bonded && line.augment.as_deref() == Some("Idol") && !line.from_unlock);
        if !active {
            continue;
        }
        match mods {
            Some(mods) => all.extend(mods),
            None => out.unmodelled.push(format!("Bonded: {}", line.text)),
        }
    }

    let mut local = Locals { mods: all };
    let _ = local.flag("SocketedIdolsUseBondedModifiers");
    let effects = local.inc("SocketedSoulCoreEffect") + local.inc("SocketedRuneEffect") + local.inc("SocketedAugmentItemEffect");
    if effects != 0.0 && has_rune_mods {
        out.unmodelled.push(format!("{effects}% de efeito de runas/soul cores encaixados: o aumento das linhas de runa não é aplicado"));
    }
    // Requisitos de atributo (fim de `BuildModList`): base, mods locais "+# to ... Requirement" e
    // "increased Attribute Requirements"; itens sem requisito e os que convertem requisitos.
    let req_base = [
        base.req.strength.unwrap_or(0.0),
        base.req.dexterity.unwrap_or(0.0),
        if matches!(item.name.as_str(), "Tabula Rasa" | "Skin of the Loyal" | "Skin of the Lords" | "The Apostate") { 0.0 } else { base.req.intelligence.unwrap_or(0.0) },
    ];
    if local.flag("NoAttributeRequirements") {
        for name in ["StrRequirement", "DexRequirement", "IntRequirement"] {
            let _ = (local.base(name), local.inc(name));
        }
    } else if local.flag("AttributeRequirementsConverted") {
        let conv = [
            local.base("AttributeRequirementsConvertedToStrength") / 100.0,
            local.base("AttributeRequirementsConvertedToDexterity") / 100.0,
            local.base("AttributeRequirementsConvertedToIntelligence") / 100.0,
        ];
        // Ordem do PoB: Int, Dex, Str (cada `calcLocal` tira o mod da lista; a ordem não muda o resultado).
        for i in [2usize, 1, 0] {
            let name = ["StrRequirement", "DexRequirement", "IntRequirement"][i];
            let (a, b) = ((i + 1) % 3, (i + 2) % 3);
            let value = conv[i] * (req_base[a] + req_base[b]) + (req_base[i] + local.base(name)) - req_base[i] * (conv[a] + conv[b]);
            out.requirements[i] = (value * (1.0 + local.inc(name) / 100.0)).floor();
        }
    } else {
        for (i, name) in ["StrRequirement", "DexRequirement", "IntRequirement"].iter().enumerate() {
            out.requirements[i] = ((req_base[i] + local.base(name)) * (1.0 + local.inc(name) / 100.0)).floor();
        }
    }
    // Nível exigido (`ParseRaw`): o do texto só vale em item sem encaixes; nunca abaixo da base nem das runas.
    if item.rarity != "UNIQUE" && item.rarity != "RELIC" {
        let rune_level = item.runes.iter().filter_map(|r| data.items.runes.get(r.as_str())).flat_map(|r| r.slots.values()).map(|s| s.level_req as f64).fold(0.0, f64::max);
        let natural = match item.imported_level {
            Some(level) if item.socket_count == 0 => level,
            _ => base.req.level.unwrap_or(0.0),
        };
        out.level_requirement = Some(natural.max(rune_level));
    }
    let _ = local.base("SocketCount");
    let _ = local.inc("SocketedJewelEffect");

    // BuildModListForSlotNum
    local.mods.retain(|m| m.slot_num.is_none() || m.slot_num == slot_num);
    for m in local.mods.iter_mut() {
        resolve_placeholders(m, slot, slot_num);
    }
    if let Some(limit) = base.charm_limit {
        // `self.charmLimit = self.base.charmLimit + calcLocal(modList, "CharmLimit", "BASE", 0)`
        out.charm_limit = Some(limit as f64 + local.base("CharmLimit"));
    }
    let _ = local.base("Quality");
    let quality = item.quality;
    if let Some(base_spirit) = base.spirit {
        if !local.flag("NoSpirit") {
            let spirit = base_spirit + local.base("Spirit");
            out.spirit = Some(round(spirit * (1.0 + local.inc("Spirit") / 100.0)));
        }
    }
    if let Some(weapon) = &base.weapon {
        let hand = if slot_num == Some(2) { "OffHandAttack" } else { "MainHandAttack" };
        let mut w = WeaponData { item_type: base.item_type.clone(), ..Default::default() };
        let speed_inc = local.sum("Speed", ModKind::Inc, &["Attack"])
            + (quality / 8.0 * local.inc("AlternateQualityLocalAttackSpeedPer8Quality")).floor();
        w.attack_rate = round2(weapon.attack_rate_base.unwrap_or(0.0) * (1.0 + speed_inc / 100.0));
        let range_bonus = local.base("WeaponRange") + 10.0 * local.base("WeaponRangeMetre")
            + (quality / 10.0 * local.base("AlternateQualityLocalWeaponRangePer10Quality")).floor();
        w.range = weapon.range.unwrap_or(0.0) + range_bonus;
        if let Some(reload) = weapon.reload_time_base {
            let reload_inc = local.sum("ReloadSpeed", ModKind::Inc, &["Attack"]) + speed_inc;
            w.reload_time = Some(round2(reload / (1.0 + reload_inc / 100.0)));
        }
        let elemental_inc = local.inc("LocalElementalDamage");
        let bases = [
            (weapon.physical_min, weapon.physical_max),
            (weapon.lightning_min, weapon.lightning_max),
            (weapon.cold_min, weapon.cold_max),
            (weapon.fire_min, weapon.fire_max),
            (weapon.chaos_min, weapon.chaos_max),
        ];
        for (t, kind) in DAMAGE_TYPES.iter().enumerate() {
            let mut min = bases[t].0.unwrap_or(0.0) + local.base(&format!("{kind}Min"));
            let mut max = bases[t].1.unwrap_or(0.0) + local.base(&format!("{kind}Max"));
            if *kind == "Physical" {
                let phys_inc = local.inc("PhysicalDamage");
                let scalar = if local.base("AlternateQualityWeapon") > 0.0 { 0.0 } else { quality };
                min = round(min * (1.0 + phys_inc / 100.0) * (1.0 + scalar / 100.0));
                max = round(max * (1.0 + phys_inc / 100.0) * (1.0 + scalar / 100.0));
            } else if *kind != "Chaos" {
                let inc = local.inc(&format!("Local{kind}Damage")) + elemental_inc;
                min = round(min * (1.0 + inc / 100.0));
                max = round(max * (1.0 + inc / 100.0));
            }
            if min > 0.0 && max > 0.0 {
                w.damage[t] = Some((min, max));
            }
        }
        let crit_inc = local.inc("CritChance") + (quality / 4.0 * local.inc("AlternateQualityLocalCritChancePer4Quality")).floor();
        w.crit_chance = round2((weapon.crit_chance_base.unwrap_or(0.0) + local.base("CritChance")) * (1.0 + crit_inc / 100.0));
        // Accuracy, bônus de crit, vida/mana por hit e leech da arma valem só nos ataques com esta mão.
        let hand_cond = Cond::Flag(StatId::of(hand));
        let attack_only = |m: &ItemModifier| -> bool {
            // keywordFlags == 0 ou == KeywordFlag.Attack, sem tag
            m.notags && m.when.iter().all(|c| matches!(c, Cond::ModFlag(_)) || *c == Cond::Keyword("Attack".to_string()))
        };
        for m in local.mods.iter_mut() {
            let name = m.stat.text();
            let flags: Vec<String> = mod_flags(m).iter().map(|s| s.to_string()).collect();
            let no_flags = flags.is_empty();
            let attack_flag = flags.len() == 1 && flags[0] == "Attack";
            let not_spell = !(flags.len() == 1 && flags[0] == "Spell");
            let localised = (name == "Accuracy" && no_flags)
                || (name == "CritMultiplier" && no_flags)
                || (name == "ImpaleChance" && not_spell)
                || ((name == "LifeOnHit" || name == "ManaOnHit") && attack_flag)
                || ((name == "PhysicalDamageLifeLeech" || name == "PhysicalDamageManaLeech") && attack_flag);
            if localised && attack_only(m) {
                m.when.push(hand_cond.clone());
                m.notags = false;
            } else if (name == "PoisonChance" || name == "BleedChance") && not_spell {
                // `not mod[1]`, ou só a condição CriticalStrike
                let others: Vec<&Cond> = m.when.iter().filter(|c| !matches!(c, Cond::ModFlag(_) | Cond::Keyword(_) | Cond::Any(_))).collect();
                let only_crit = others.len() == 1 && *others[0] == Cond::Flag(StatId::of("CriticalStrike")) && m.per.is_none();
                if m.notags || only_crit {
                    m.when.push(hand_cond.clone());
                    m.notags = false;
                }
            }
        }
        out.weapon = Some(w);
    } else if let Some(armour) = &base.armour {
        let armour_base = local.base("Armour") + armour.armour.unwrap_or(0.0);
        let armour_evasion_base = local.base("ArmourAndEvasion");
        let evasion_base = local.base("Evasion") + armour.evasion.unwrap_or(0.0);
        let evasion_es_base = local.base("EvasionAndEnergyShield");
        let es_base = local.base("EnergyShield") + armour.energy_shield.unwrap_or(0.0);
        let armour_es_base = local.base("ArmourAndEnergyShield");
        let ward_base = local.base("Ward") + armour.ward.unwrap_or(0.0);
        let evasion_per_level = local.base("EvasionPerLevel");
        let es_per_level = local.base("EnergyShieldPerLevel");
        let ward_per_level = local.base("WardPerLevel");
        let armour_inc = local.inc("Armour");
        let armour_evasion_inc = local.inc("ArmourAndEvasion");
        let evasion_inc = local.inc("Evasion");
        let evasion_es_inc = local.inc("EvasionAndEnergyShield");
        let es_inc = local.inc("EnergyShield");
        let ward_inc = local.inc("Ward");
        let armour_es_inc = local.inc("ArmourAndEnergyShield");
        let defences_inc = local.inc("Defences");
        let scalar = if local.base("AlternateQualityArmour") > 0.0 { 0.0 } else { quality };
        let q = 1.0 + scalar / 100.0;
        // GetArmourDataValue: com "por nível", a parte por nível entra arredondada para baixo antes da escala.
        let value = |flat: f64, scale: f64, per_level: f64| -> f64 {
            if per_level == 0.0 { round(flat * scale) } else { round((flat + (per_level * level as f64).floor()) * scale) }
        };
        let mut a = ArmourData {
            armour: round((armour_base + armour_evasion_base + armour_es_base) * (1.0 + (armour_inc + armour_evasion_inc + armour_es_inc + defences_inc) / 100.0) * q),
            evasion: value(evasion_base + armour_evasion_base + evasion_es_base, (1.0 + (evasion_inc + armour_evasion_inc + evasion_es_inc + defences_inc) / 100.0) * q, evasion_per_level),
            energy_shield: value(es_base + evasion_es_base + armour_es_base, (1.0 + (es_inc + armour_es_inc + evasion_es_inc + defences_inc) / 100.0) * q, es_per_level),
            ward: value(ward_base, (1.0 + (ward_inc + defences_inc) / 100.0) * q, ward_per_level),
            block_chance: None,
            movement_penalty: armour.movement_penalty,
        };
        if let Some(block) = armour.block_chance {
            a.block_chance = Some(((block + local.base("BlockChance")) * (1.0 + local.inc("BlockChance") / 100.0)).floor());
        }
        if matches!(item.name.as_str(), "Tabula Rasa" | "Skin of the Loyal" | "Skin of the Lords" | "The Apostate" | "Geofri's Sanctuary") {
            a.energy_shield = 0.0; // exceções escritas em BuildModList
        }
        if let Some(penalty) = armour.movement_penalty {
            // modList:NewMod("MovementSpeed", "BASE", -penalty, ..., { Condition IgnoreMovementPenalties, neg })
            local.mods.push(ItemModifier {
                stat: StatId::of("MovementSpeed"), kind: ModKind::Base, value: -penalty,
                when: vec![Cond::Not(Box::new(Cond::Flag(StatId::of("IgnoreMovementPenalties"))))],
                per: None, target: Target::Own, notags: false, local: false, slot_num: None, scale: None,
            });
        }
        out.armour = Some(a);
    }
    else if let Some(flask) = &base.flask {
        // `flaskData` de `BuildModListForSlotNum`. A recuperação por uso, a duração e as cargas são lidas pela parte
        // Defesas (`calc-defence/src/flasks.rs`) dos modificadores `FlaskData:<slot>:*` (acréscimo de 2026-12-24).
        let duration_inc = local.inc("Duration");
        let duration_more: f64 = local.take("Duration", ModKind::More, &[]).iter().map(|v| (100.0 + v) / 100.0).product();
        let instant = local.base("FlaskInstantRecovery");
        let recovery = 1.0 + local.inc("FlaskRecovery") / 100.0;
        let rate = 1.0 + local.inc("FlaskRecoveryRate") / 100.0;
        let mut f = FlaskData::default();
        f.instant_perc = instant;
        // round(duration * (1 + durationInc / 100) / rateMod * durationMore, 1)
        f.duration = flask.duration.map(|d| ((d * (1.0 + duration_inc / 100.0) / rate * duration_more) * 10.0 + 0.5).floor() / 10.0);
        // `calcLocal(baseList, "<Life|Mana>FlaskEffectNotRemoved", "FLAG", 0)`: a linha continua na lista do frasco.
        let keeps = |name: &str| {
            let id = StatId::of(name);
            local.mods.iter().any(|m| m.local && m.stat == id && m.kind == ModKind::Flag && m.when.is_empty())
        };
        f.life_effect_not_removed = keeps("LifeFlaskEffectNotRemoved");
        f.mana_effect_not_removed = keeps("ManaFlaskEffectNotRemoved");
        if let Some(life) = flask.life {
            let life_base = life * (1.0 + quality / 100.0) * recovery;
            f.life_base = Some(life_base);
            f.life_total = Some(life_base * instant / 100.0 + life_base * (1.0 - instant / 100.0));
            f.life_additional = local.base("FlaskAdditionalLifeRecovery");
        }
        if let Some(mana) = flask.mana {
            f.mana_base = Some(mana * (1.0 + quality / 100.0) * recovery);
        }
        f.charges_max = (flask.charges_max.unwrap_or(0.0) + local.base("FlaskCharges")) * (1.0 + local.inc("FlaskCharges") / 100.0);
        f.charges_used = (flask.charges_used.unwrap_or(0.0) * (1.0 + local.inc("FlaskChargesUsed") / 100.0)).floor();
        f.gain_base = local.base("FlaskChargesGenerated");
        f.gain_inc = local.inc("FlaskChargesGained");
        f.gain_mod = 1.0 + local.inc("FlaskChargeRecovery") / 100.0;
        f.effect_inc = local.inc("FlaskEffect") + local.inc("LocalEffect");
        out.flask = Some(f);
    } else if let Some(charm) = &base.charm {
        let _ = (local.inc("Duration"), local.sum("Duration", ModKind::More, &[]));
        let _ = (local.base("FlaskCharges"), local.inc("FlaskCharges"), local.inc("FlaskChargesUsed"), local.base("FlaskChargesGenerated"), local.inc("FlaskChargesGained"), local.inc("FlaskChargeRecovery"));
        out.charm = Some(CharmData { effect_inc: local.inc("CharmEffect") + local.inc("LocalEffect") });
        // `buffModLines`: as linhas `charm.buff` da base, lidas pelo ModParser; linha que ele não lê inteira fica de fora.
        for line in &charm.buff {
            match translate(data, line) {
                Some(mods) => out.buff_mods.extend(mods),
                None => out.unmodelled.push(format!("efeito do charm: {line}")),
            }
        }
    }
    out.mods = local.mods;
    out
}

/// Acréscimo da parte Buffs. `grantedExtraSkill` do PoB (`Modules/ModParser.lua`, "grants skill: level (%d+) (.+)" e
/// "grants skill: (%D+)"): a skill concedida pelo item, com o nível pedido (1 sem nível).
fn granted_skill(text: &str) -> Option<ItemModifier> {
    let rest = text.trim().strip_prefix("Grants Skill: ")?;
    let (level, name) = match rest.strip_prefix("Level ").and_then(|r| r.split_once(' ')) {
        Some((n, name)) => (n.parse::<f64>().ok()?, name),
        None if rest.chars().any(|c| c.is_ascii_digit()) => return None,
        None => (1.0, rest),
    };
    Some(ItemModifier {
        stat: StatId::fmt(format_args!("ExtraSkill:{}", name.trim())),
        kind: ModKind::Base,
        value: level,
        when: Vec::new(),
        per: None,
        target: Target::Own,
        notags: false,
        local: false,
        slot_num: None,
        scale: None,
    })
}
