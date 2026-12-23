//! Leitura do texto de um item: o que o jogo copia com Ctrl+C e o que o PoB exporta (dentro de `<Item>`).
//! Porta a parte de `ItemClass:ParseRaw` (PoB `Classes/Item.lua`, licença MIT) que decide base, raridade, qualidade,
//! sockets, runas e quais linhas são mods. Não porta: cópia avançada (`{ Prefix Modifier ... }`), variantes por
//! versão ou grupo e a inferência de runas a partir das linhas.
//! Desde a parte Itens 4: faixas `(a-b)` com `{range:}` (`itemLib.applyRange`, em `range.rs`), catalisadores
//! (`getCatalystScalar`), `{corruptedRange:}`, as linhas "increased ... modifier magnitudes" e
//! `ItemClass:NormaliseQuality`.
use crate::range::{apply_range, has_range, is_zero_value_line};
use crate::text::{normalise, strip_braces, strip_suffix_flags};
use calc_core::{GameData, ItemBase};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum LineKind {
    Enchant,
    Rune,
    Implicit,
    Explicit,
}

/// Uma linha de mod do item, já sem as marcas (`{rune}`, ` (implicit)`).
#[derive(Clone, Debug)]
pub struct ModLine {
    pub text: String,
    pub kind: LineKind,
    /// Bônus de vínculo de runa (`Bonded: ...`): só vale com `CanUseBonded` (ou, nos Idols, com o Idol que os
    /// libera). As linhas `Bonded:` do texto não são lidas: saem dos dados da runa, como no PoB.
    pub bonded: bool,
    /// Tipo do augment que deu a linha (`Rune`, `SoulCore`, `Idol`...), quando ela veio dos dados das runas.
    pub augment: Option<String>,
    /// Linha `Bonded` do próprio Idol que libera as dos outros (o PoB não a ativa por esse caminho).
    pub from_unlock: bool,
    /// A linha como está no item, antes de `applyRange` (`modLine.line` do PoB): com a faixa `(a-b)`.
    pub raw: String,
    /// `{range:x}` da linha (`modLine.range`); sem a marca o PoB usa `main.defaultItemAffixQuality` (0,5).
    pub range: Option<f64>,
    /// `{corruptedRange:x}`: multiplicador da corrupção (`baseValueScalar` de `applyRange`).
    pub corrupted_range: Option<f64>,
    /// `{tags:a,b}` (`modLine.modTags`): o que catalisadores e "modifier magnitudes" olham.
    pub tags: Vec<String>,
    /// Marcas `{prefix}`, `{suffix}`, `{desecrated}`, `{unscalable}` (e o sufixo " - Unscalable Value").
    pub prefix: bool,
    pub suffix: bool,
    pub desecrated: bool,
    pub unscalable: bool,
    /// `modLine.valueScalar`: catalisador e, depois, as magnitudes do item.
    pub value_scalar: f64,
    /// Linha "increased ... modifier magnitudes" cujo efeito já foi aplicado às outras linhas do item: não é
    /// modificador do ator nem precisa de aviso.
    pub handled: bool,
}

impl ModLine {
    pub fn new(text: &str, kind: LineKind) -> ModLine {
        ModLine {
            text: text.to_string(),
            kind,
            bonded: false,
            augment: None,
            from_unlock: false,
            raw: text.to_string(),
            range: None,
            corrupted_range: None,
            tags: Vec::new(),
            prefix: false,
            suffix: false,
            desecrated: false,
            unscalable: false,
            value_scalar: 1.0,
            handled: false,
        }
    }
}

/// `main.defaultItemAffixQuality` do PoB (Modules/Main.lua): o ponto da faixa de uma linha sem `{range:}`.
pub const DEFAULT_AFFIX_RANGE: f64 = 0.5;
/// `main.defaultItemQuality` do PoB (Modules/Main.lua): a qualidade que `NormaliseQuality` dá a um item colado.
pub const DEFAULT_ITEM_QUALITY: f64 = 20.0;

/// `catalystList` e `catalystDescriptorList` de `Classes/Item.lua`, na ordem do PoB, com as tags de `catalystTags`.
const CATALYSTS: [(&str, &str, &[&str]); 13] = [
    ("Flesh", "Life", &["life"]),
    ("Neural", "Mana", &["mana"]),
    ("Carapace", "Defence", &["defences", "armour", "evasion", "energy_shield"]),
    ("Uul-Netol's", "Physical", &["physical"]),
    ("Xoph's", "Fire", &["fire"]),
    ("Tul's", "Cold", &["cold"]),
    ("Esh's", "Lightning", &["lightning"]),
    ("Chayula's", "Chaos", &["chaos"]),
    ("Reaver", "Attack", &["attack"]),
    ("Sibilant", "Caster", &["caster"]),
    ("Skittering", "Speed", &["speed"]),
    ("Adaptive", "Attribute", &["attribute"]),
    ("Necrotic", "Minion", &["minion"]),
];

/// Uma linha "N% increased ... modifier magnitudes" do item (`self.modMagnitudeMods` de `ParseRaw`).
#[derive(Clone, Debug)]
struct Magnitude {
    tags: Vec<String>,
    any_tags: Vec<String>,
    quality: f64,
    multiplier: Option<f64>,
    /// "implicit", "explicit" ou "enchant"; `None` = as três listas.
    mod_type: Option<String>,
}

/// Os três padrões de `modMagnitudePattern` (`ParseRaw`), sobre a linha em minúsculas:
/// `(%d+)%% (increased|reduced) ?([%a%s]*) modifier magnitudes`, `(%d+)%% (...) effect of (prefix|suffix)es` e
/// `([%a%s]*) modifier magnitudes are doubled`. Devolve (quantidade, palavra, tags) do primeiro que casa.
fn magnitude_match(lower: &str) -> Option<(f64, &'static str, String, Option<f64>)> {
    let b = lower.as_bytes();
    // Os dois primeiros começam em "<dígitos>% <increased|reduced>".
    let heads = |tail: &dyn Fn(&str) -> Option<String>| -> Option<(f64, &'static str, String)> {
        for (i, _) in lower.match_indices('%') {
            let mut d = i;
            while d > 0 && b[d - 1].is_ascii_digit() {
                d -= 1;
            }
            if d == i {
                continue;
            }
            for word in ["increased", "reduced"] {
                if let Some(rest) = lower[i + 1..].strip_prefix(' ').and_then(|r| r.strip_prefix(word)) {
                    if let Some(tags) = tail(rest) {
                        // `(%d+)` é guloso a partir do primeiro ponto em que o padrão casa: todos os dígitos.
                        return Some((lower[d..i].parse().ok()?, word, tags));
                    }
                }
            }
        }
        None
    };
    // ` ?([%a%s]*) modifier magnitudes`
    let first = heads(&|rest: &str| {
        let end = rest.find(|c: char| !(c.is_ascii_alphabetic() || c.is_ascii_whitespace())).unwrap_or(rest.len());
        let run = &rest[..end];
        // O trecho de letras e espaços tem de conter " modifier magnitudes"; a captura é gulosa (a última ocorrência).
        let at = run.rfind(" modifier magnitudes")?;
        let captured = &run[..at];
        Some(captured.strip_prefix(' ').unwrap_or(captured).to_string())
    });
    if let Some((amount, word, tags)) = first {
        return Some((amount, word, tags, None));
    }
    let second = heads(&|rest: &str| {
        let rest = rest.strip_prefix(" effect of ")?;
        ["prefix", "suffix"].iter().find(|w| rest.strip_prefix(**w).is_some_and(|r| r.starts_with("es"))).map(|w| w.to_string())
    });
    if let Some((amount, word, tags)) = second {
        return Some((amount, word, tags, None));
    }
    let at = lower.find(" modifier magnitudes are doubled")?;
    let start = lower[..at].rfind(|c: char| !(c.is_ascii_alphabetic() || c.is_ascii_whitespace())).map_or(0, |i| i + 1);
    Some((100.0, "increased", lower[start..at].to_string(), Some(2.0)))
}

fn magnitude_of(lower: &str) -> Option<Magnitude> {
    let (amount, word, tag_text, multiplier) = magnitude_match(lower)?;
    let quality = if word == "increased" { amount } else { -amount };
    if tag_text == "explicit physical and chaos damage" {
        return Some(Magnitude { tags: vec!["damage".into()], any_tags: vec!["physical".into(), "chaos".into()], quality, multiplier: None, mod_type: Some("explicit".into()) });
    }
    let mut tags = Vec::new();
    let mut mod_type = None;
    for word in tag_text.split_whitespace() {
        // modMagnitudeTagMap
        let word = match word {
            "defence" => "defences",
            "enchantment" => "enchant",
            w => w,
        };
        if matches!(word, "implicit" | "explicit" | "enchant") {
            mod_type = Some(word.to_string());
        } else {
            tags.push(word.to_string());
        }
    }
    Some(Magnitude { tags, any_tags: Vec::new(), quality, multiplier, mod_type })
}

/// O que o texto do item mostra das propriedades (com "(augmented)"): serve de conferência, nunca de fonte.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Reported {
    pub physical: Option<(f64, f64)>,
    pub crit_chance: Option<f64>,
    pub attack_rate: Option<f64>,
    pub armour: Option<f64>,
    pub evasion: Option<f64>,
    pub energy_shield: Option<f64>,
    pub ward: Option<f64>,
    pub block_chance: Option<f64>,
    pub level: Option<f64>,
    pub str_req: Option<f64>,
    pub dex_req: Option<f64>,
    pub int_req: Option<f64>,
}

#[derive(Clone, Debug)]
pub struct ParsedItem {
    /// `NORMAL`, `MAGIC`, `RARE`, `UNIQUE` (ou `RELIC`).
    pub rarity: String,
    pub name: String,
    pub base: ItemBase,
    /// Bases com o mesmo nome que empataram na escolha (a primeira é `base`); vazio quando não há dúvida.
    pub tied_bases: Vec<ItemBase>,
    pub quality: f64,
    /// O texto traz a linha `Quality:` (`self.quality` não nulo depois de ler as linhas).
    pub quality_in_text: bool,
    /// O texto traz `Unique ID:` (item importado do jogo): `NormaliseQuality` não mexe nele.
    pub unique_id: bool,
    pub mirrored: bool,
    pub corrupted: bool,
    pub item_level: Option<f64>,
    pub socket_count: usize,
    /// Nomes de `Rune:` (formato do PoB). Vazio no texto do jogo, que só traz as linhas `(rune)`.
    pub runes: Vec<String>,
    pub lines: Vec<ModLine>,
    pub reported: Reported,
    /// `Limited to: N` (joias): no máximo N com este nome nos sockets (`item.limit` do PoB).
    pub limit: Option<f64>,
    /// `Radius: ...` (joias de raio): o motor não calcula o efeito nos nós do raio.
    pub radius: Option<String>,
    /// Nível exigido escrito no texto (`Requires Level`, `LevelReq:`), como o PoB importa.
    pub imported_level: Option<f64>,
    /// O que foi lido e deixado de lado (linha com faixa, variante por versão...), para `Env::unmodelled`.
    pub skipped: Vec<String>,
}

/// Nomes de propriedade de `parseItemSpec` que não são mod (a cadeia de `elseif specName ==` de `ParseRaw`).
const SPECS: &[&str] = &[
    "Unique ID", "Base Type Id", "Item Level", "Requires Class", "Charm Slots", "Spirit", "Quality", "Sockets", "Rune",
    "Radius", "Limited to", "Variant", "Selected Variant", "Version", "Selected Version", "Base Variant",
    "Selected Base Variant", "Selected Variant Group", "Talisman Tier", "Armour", "Evasion Rating", "Evasion",
    "Energy Shield", "Ward", "Runic Ward", "Level", "Requires Level", "LevelReq", "Has Alt Variant",
    "Has Alt Variant Two", "Has Alt Variant Three", "Has Alt Variant Four", "Has Alt Variant Five",
    "Selected Alt Variant", "Selected Alt Variant Two", "Selected Alt Variant Three", "Selected Alt Variant Four",
    "Selected Alt Variant Five", "Allow Duplicate Variants", "Has Variants", "Selected Variants", "League", "Crafted",
    "Implicit", "Prefix", "Suffix", "Implicits", "Unreleased", "Upgrade", "Source", "Cluster Jewel Skill",
    "Cluster Jewel Node Count", "Catalyst", "CatalystQuality", "Note", "Critical Hit Range", "Attacks per Second",
    "Weapon Range", "Critical Hit Chance", "Physical Damage", "Elemental Damage", "Chaos Damage", "Fire Damage",
    "Cold Damage", "Lightning Damage", "Reload Time", "Chance to Block", "Block chance", "Requires", "Item Class",
    "Rarity", "Stack Size",
];

/// `parseItemSpec`: `^([%a %(%)]+:?): (.+)$`, ou `^(Requires %a+) (.+)$`.
fn spec_of(line: &str) -> Option<(&str, &str)> {
    let run = line.find(|c: char| !(c.is_ascii_alphabetic() || c == ' ' || c == '(' || c == ')')).unwrap_or(line.len());
    if run > 0 {
        let rest = &line[run..];
        if let Some(value) = rest.strip_prefix(": ") {
            if !value.is_empty() {
                return Some((&line[..run], value));
            }
        }
    }
    if let Some(rest) = line.strip_prefix("Requires ") {
        let word = rest.find(|c: char| !c.is_ascii_alphabetic()).unwrap_or(rest.len());
        if word > 0 && rest[word..].starts_with(' ') && rest.len() > word + 1 {
            return Some((&line[..9 + word], &rest[word + 1..]));
        }
    }
    None
}

/// `specToNumber`: `^([%+%-]?[%d%.]+)`.
fn number(s: &str) -> Option<f64> {
    let b = s.as_bytes();
    let mut i = 0;
    if i < b.len() && (b[i] == b'+' || b[i] == b'-') {
        i += 1;
    }
    let start = i;
    while i < b.len() && (b[i].is_ascii_digit() || b[i] == b'.') {
        i += 1;
    }
    if i == start {
        return None;
    }
    s[..i].parse::<f64>().ok()
}

fn id_list(spec: &str) -> Vec<u32> {
    spec.split(|c: char| !c.is_ascii_digit()).filter_map(|s| s.parse().ok()).collect()
}

fn implicit_keys(base: &ItemBase) -> Vec<String> {
    base.implicit.iter().flat_map(|l| l.split('\n')).map(|l| normalise(&strip_braces(l).0)).collect()
}

/// Bases com este nome (ou com o nome de antes da 1.0), em ordem de id.
fn bases_named<'a>(data: &'a GameData, name: &str) -> Vec<&'a ItemBase> {
    let found = data.items.bases_named(name);
    if !found.is_empty() {
        return found;
    }
    match data.items.renamed_bases.get(name) {
        Some(new) => data.items.bases_named(new),
        None => Vec::new(),
    }
}

/// Nome de base mais longo contido no nome do item (itens mágicos: "Sturdy Leather Vest of the Fox").
fn base_inside<'a>(data: &'a GameData, name: &str) -> Option<&'a str> {
    let mut best: Option<&str> = None;
    for candidate in data.items.bases.values().map(|b| b.name.as_str()).chain(data.items.renamed_bases.keys().map(|k| k.as_str())) {
        if !candidate.is_empty() && name.contains(candidate) && best.map_or(true, |b| candidate.len() > b.len() || (candidate.len() == b.len() && candidate < b)) {
            best = Some(candidate);
        }
    }
    best
}

pub fn parse_item(data: &GameData, raw: &str) -> Result<ParsedItem, String> {
    let lines: Vec<&str> = raw.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    let mut l = 0;
    if lines.get(l).is_some_and(|x| x.starts_with("Item Class:")) {
        l += 1;
    }
    let mut rarity = "UNIQUE".to_string();
    if let Some(r) = lines.get(l).and_then(|x| x.strip_prefix("Rarity: ")) {
        let word: String = r.chars().take_while(|c| c.is_ascii_alphabetic()).collect::<String>().to_uppercase();
        if matches!(word.as_str(), "NORMAL" | "MAGIC" | "RARE" | "UNIQUE" | "RELIC") {
            rarity = word;
        }
        l += 1;
    }
    if lines.get(l) == Some(&"--------") {
        l += 1;
    }
    let name = lines.get(l).ok_or("item sem nome")?.to_string();
    if rarity == "UNIQUE" && lines.iter().any(|x| x.contains("Foil Unique")) {
        rarity = "RELIC".to_string();
    }
    let unidentified = lines.iter().any(|x| *x == "Unidentified");
    let simple = rarity == "NORMAL" || rarity == "MAGIC" || unidentified;
    if !simple {
        l += 1;
    }

    // Seleção de variante (itens do banco do PoB): `Variant:` conta, `Selected Variant:` escolhe; o padrão é a última.
    let variant_count = lines.iter().filter(|x| x.starts_with("Variant: ")).count() as u32;
    let selected_variant = lines.iter().find_map(|x| x.strip_prefix("Selected Variant: ")).and_then(number).map(|v| v as u32);
    let variant = if variant_count > 0 { Some(selected_variant.unwrap_or(variant_count).min(variant_count)) } else { None };

    let mut item = ParsedItem {
        rarity,
        name: name.clone(),
        base: ItemBase::default(),
        tied_bases: Vec::new(),
        quality: 0.0,
        quality_in_text: false,
        unique_id: false,
        mirrored: false,
        corrupted: false,
        item_level: None,
        socket_count: 0,
        runes: Vec::new(),
        lines: Vec::new(),
        reported: Reported::default(),
        limit: None,
        radius: None,
        imported_level: None,
        skipped: Vec::new(),
    };
    let mut quality: Option<f64> = None;
    let mut candidates: Vec<&ItemBase> = Vec::new();
    let mut saved_base_id: Option<String> = None;
    let mut implicit_lines = 0usize;
    let mut counted = 0usize; // linhas de runa (com as Bonded puladas), enchant e implícitas já vistas
    let mut imported_level: Option<f64> = None;
    // Catalisador (`Catalyst:` + `CatalystQuality:`, ou "Quality (Fire Modifiers): +10%"): vale para as linhas
    // que vêm depois dele no texto, como no PoB (`getCatalystScalar` roda ao ler cada linha).
    let mut catalyst: Option<usize> = None;
    let mut catalyst_quality: Option<f64> = None;
    let mut advanced_copy = false;
    let mut crafted = false;
    let mut magnitudes: Vec<Magnitude> = Vec::new();
    let mut magnitude_lines: Vec<usize> = Vec::new();

    while l < lines.len() {
        let mut line = lines[l];
        l += 1;
        match line {
            "--------" | "Sanctified" | "Desecrated Prefix" | "Desecrated Suffix" | "Requirements:" | "Unidentified" => continue,
            "Mirrored" => {
                item.mirrored = true;
                continue;
            }
            "Corrupted" | "Twice Corrupted" => {
                item.corrupted = true;
                continue;
            }
            _ => {}
        }
        // Texto de lembrete entre parênteses: até a linha que fecha.
        if line.starts_with('(') && line[1..].starts_with(|c: char| c.is_ascii_alphabetic()) {
            while !line.ends_with(')') && l < lines.len() {
                line = lines[l];
                l += 1;
            }
            continue;
        }
        if line.starts_with("{ ") {
            item.skipped.push("cópia avançada do jogo (linhas `{ Prefix Modifier ... }`): as faixas não são lidas".to_string());
            continue;
        }
        if line.starts_with("Requires: Level ") || line.starts_with("Requires Level ") {
            let rest = line.trim_start_matches("Requires: Level ").trim_start_matches("Requires Level ");
            item.reported.level = number(rest);
            // "Level 50, 80 Str", "115 (unmet) Dex"
            for part in rest.split(',').skip(1) {
                let words: Vec<&str> = part.split_whitespace().collect();
                if let (Some(v), Some(attr)) = (words.first().and_then(|w| number(w)), words.last()) {
                    match attr.to_lowercase().as_str() {
                        "str" => item.reported.str_req = Some(v),
                        "dex" => item.reported.dex_req = Some(v),
                        "int" => item.reported.int_req = Some(v),
                        _ => {}
                    }
                }
            }
            continue;
        }
        if let Some((spec, value)) = spec_of(line) {
            let known = SPECS.contains(&spec) || (spec.starts_with("Quality (") && spec.ends_with("Modifiers)"));
            if spec.starts_with("Quality (") && spec.ends_with(" Modifiers)") {
                // ParseCatalystQuality: "Quality (Fire Modifiers): +10% (augmented)"
                let digits: String = value.chars().skip_while(|c| !c.is_ascii_digit()).take_while(|c| c.is_ascii_digit()).collect();
                if value.contains('%') {
                    catalyst_quality = digits.parse().ok();
                }
                let descriptor = &spec["Quality (".len()..spec.len() - " Modifiers)".len()];
                if let Some(i) = CATALYSTS.iter().position(|c| c.1 == descriptor) {
                    catalyst = Some(i);
                }
            }
            match spec {
                "Unique ID" => item.unique_id = true,
                "Crafted" => crafted = true,
                "Catalyst" => {
                    if let Some(i) = CATALYSTS.iter().position(|c| c.0 == value) {
                        catalyst = Some(i);
                    }
                }
                "CatalystQuality" => catalyst_quality = number(value),
                "Base Type Id" => {
                    if !value.contains('=') {
                        saved_base_id.get_or_insert(value.to_string());
                    }
                }
                "Item Level" => item.item_level = number(value),
                "Quality" => quality = number(value),
                "Sockets" => item.socket_count = value.chars().filter(|c| *c == 'S').count(),
                "Rune" => item.runes.push(value.to_string()),
                "Limited to" => item.limit = number(value),
                "Radius" => item.radius = Some(value.to_string()),
                "Implicits" => implicit_lines = number(value).unwrap_or(0.0) as usize,
                "Level" | "LevelReq" => imported_level = number(value),
                "Armour" => item.reported.armour = number(value),
                "Evasion Rating" | "Evasion" => item.reported.evasion = number(value),
                "Energy Shield" => item.reported.energy_shield = number(value),
                "Ward" | "Runic Ward" => item.reported.ward = number(value),
                "Chance to Block" | "Block chance" => item.reported.block_chance = number(value),
                "Attacks per Second" => item.reported.attack_rate = number(value),
                "Critical Hit Chance" => item.reported.crit_chance = number(value),
                "Physical Damage" => {
                    let head: &str = value.split_whitespace().next().unwrap_or("");
                    if let Some((a, b)) = head.split_once('-') {
                        if let (Ok(a), Ok(b)) = (a.parse(), b.parse()) {
                            item.reported.physical = Some((a, b));
                        }
                    }
                }
                _ => {}
            }
            if known {
                continue;
            }
        }

        // Daqui em diante a linha é a da base ou um mod.
        let (text, tags) = strip_braces(line);
        let (text, suffixes) = strip_suffix_flags(&text);
        let text = text.trim().to_string();
        let has = |k: &str| tags.iter().any(|(t, _)| t == k) || suffixes.iter().any(|s| s == k);
        let tag_number = |k: &str| tags.iter().rev().find(|(t, _)| t == k).and_then(|(_, v)| v.trim().parse::<f64>().ok());
        if tags.iter().any(|(t, _)| t == "range") {
            advanced_copy = true; // `self.advancedCopy = true` ao ler `{range:}`
        }
        let variant_list = tags.iter().find(|(k, _)| k == "variant").map(|(_, v)| id_list(v));
        let in_variant = match (&variant_list, variant) {
            (Some(list), Some(v)) => list.contains(&v),
            _ => true,
        };
        if item.base.id.is_empty() {
            let base_name = if simple {
                let plain = name.strip_prefix("Superior ").unwrap_or(&name);
                if !bases_named(data, plain).is_empty() { Some(plain.to_string()) } else { base_inside(data, plain).map(str::to_string) }
            } else {
                None
            };
            let mut base_name = base_name.unwrap_or_else(|| text.strip_prefix("Superior ").unwrap_or(&text).to_string());
            if bases_named(data, &base_name).is_empty() {
                if let Some(open) = base_name.rfind(" (") {
                    if base_name.ends_with(')') {
                        base_name.truncate(open);
                    }
                }
            }
            let found = bases_named(data, &base_name);
            if !found.is_empty() {
                if in_variant {
                    item.base = found[0].clone();
                    candidates = found;
                }
                continue;
            }
        }
        if text.is_empty() {
            continue;
        }
        if tags.iter().any(|(k, _)| k == "version" || k == "group" || k == "base") {
            item.skipped.push(format!("linha com variante por versão, grupo ou base: {text}"));
            continue;
        }
        if has("disabled") || !in_variant {
            continue;
        }
        let rune = has("rune");
        let enchant = rune || has("enchant");
        if rune && text.starts_with("Bonded:") {
            // "Bonded is display text, not modifier syntax; known rune lines are rebuilt below" (ParseRaw).
            counted += 1;
            continue;
        }
        let kind = if rune {
            LineKind::Rune
        } else if enchant {
            LineKind::Enchant
        } else if has("implicit") || counted < implicit_lines {
            LineKind::Implicit
        } else {
            LineKind::Explicit
        };
        if kind != LineKind::Explicit {
            counted += 1;
        }
        let mut line = ModLine::new(&text, kind);
        line.range = tag_number("range");
        line.corrupted_range = tag_number("corruptedRange");
        line.tags = tags.iter().filter(|(k, _)| k == "tags").flat_map(|(_, v)| v.split(|c: char| !(c.is_ascii_alphabetic() || c == '_'))).filter(|t| !t.is_empty()).map(str::to_string).collect();
        line.prefix = has("prefix");
        line.suffix = has("suffix");
        line.desecrated = has("desecrated");
        line.unscalable = has("unscalable");
        for tail in [" - Unscalable Value", " — Unscalable Value"] {
            if let Some(head) = line.raw.strip_suffix(tail) {
                line.raw = head.to_string();
                line.unscalable = true;
            }
        }
        // getCatalystScalar
        if !line.unscalable && !line.tags.is_empty() {
            if let Some(c) = catalyst {
                let hit = CATALYSTS[c].2.iter().any(|t| line.tags.iter().any(|x| x == t) || (*t == "prefix" && line.prefix) || (*t == "suffix" && line.suffix));
                if hit {
                    line.value_scalar = (100.0 + catalyst_quality.unwrap_or(20.0)) / 100.0;
                }
            }
        }
        // O que o ModParser vê em `ParseRaw`: a linha no topo da faixa.
        let top = apply_range(&data.itemmap, &line.raw, 1.0, line.value_scalar, line.corrupted_range);
        if let Some(found) = magnitude_of(&top.to_lowercase()).and_then(|_| {
            magnitude_of(&apply_range(&data.itemmap, &line.raw, line.range.unwrap_or(DEFAULT_AFFIX_RANGE), line.value_scalar, line.corrupted_range).to_lowercase())
        }) {
            magnitudes.push(found);
            magnitude_lines.push(item.lines.len());
        }
        line.text = top;
        item.lines.push(line);
    }

    // "apply mod magnitude boost to matching mods" (fim de `ParseRaw`): só em item com `{range:}` ou `Crafted: true`.
    let mut rescaled = vec![false; item.lines.len()];
    // `self.crafted` só fica em item mágico ou raro (fim de `ParseRaw`).
    let crafted = crafted && matches!(item.rarity.as_str(), "MAGIC" | "RARE");
    if (advanced_copy || crafted) && !magnitudes.is_empty() {
        for i in &magnitude_lines {
            item.lines[*i].handled = true;
        }
        for magnitude in &magnitudes {
            for (i, line) in item.lines.iter_mut().enumerate() {
                let listed = match (magnitude.mod_type.as_deref(), line.kind) {
                    (_, LineKind::Rune) => false,
                    (None, _) => true,
                    (Some("implicit"), LineKind::Implicit) | (Some("explicit"), LineKind::Explicit) | (Some("enchant"), LineKind::Enchant) => true,
                    _ => false,
                };
                if !listed || line.unscalable {
                    continue;
                }
                let has_tag = |t: &str| line.tags.iter().any(|x| x == t) || (t == "desecrated" && line.desecrated) || (t == "prefix" && line.prefix) || (t == "suffix" && line.suffix);
                let mut hit = magnitude.tags.iter().all(|t| has_tag(t));
                if !magnitude.any_tags.is_empty() && !magnitude.any_tags.iter().any(|t| has_tag(t)) {
                    hit = false;
                }
                let grants_skill = line.raw.to_lowercase().starts_with("grants skill:");
                if hit && !grants_skill {
                    match magnitude.multiplier {
                        Some(m) => line.value_scalar *= m,
                        None => line.value_scalar += magnitude.quality / 100.0,
                    }
                }
                if line.value_scalar != 1.0 {
                    // `itemLib.applyRange(mod.line, mod.range or 1, mod.valueScalar, 1)`: sem o multiplicador da corrupção.
                    line.text = apply_range(&data.itemmap, &line.raw, line.range.unwrap_or(DEFAULT_AFFIX_RANGE), line.value_scalar, Some(1.0));
                    rescaled[i] = true;
                }
            }
        }
    }
    // `getRangedModList` (`BuildModList`): linha com faixa vale no ponto `range`; valor zero não dá modificador.
    let mut keep = vec![true; item.lines.len()];
    for (i, line) in item.lines.iter_mut().enumerate() {
        if has_range(&line.raw) {
            let ranged = apply_range(&data.itemmap, &line.raw.replace('\n', " "), line.range.unwrap_or(DEFAULT_AFFIX_RANGE), line.value_scalar, line.corrupted_range);
            if is_zero_value_line(&ranged) {
                keep[i] = false;
            }
            line.text = ranged;
        }
    }
    let _ = rescaled;
    let mut keep = keep.into_iter();
    item.lines.retain(|_| keep.next().unwrap_or(true));

    if item.base.id.is_empty() {
        return Err(format!("base de item desconhecida: {name}"));
    }
    if let Some(q) = quality {
        item.quality = q;
        item.quality_in_text = true;
    }
    item.imported_level = item.reported.level.or(imported_level);
    // Bases com o mesmo nome: `ResolveBaseCandidate` (id salvo; senão pontos por implícitos, nível e atributos).
    if candidates.len() > 1 {
        if let Some(found) = saved_base_id.as_ref().and_then(|id| candidates.iter().find(|b| &b.id == id)) {
            item.base = (*found).clone();
        } else {
            let keys: Vec<String> = item.lines.iter().filter(|m| m.kind == LineKind::Implicit).map(|m| normalise(&m.text)).collect();
            let level = item.reported.level.or(imported_level);
            let mut best: Vec<&ItemBase> = Vec::new();
            let mut best_score = i64::MIN;
            for base in &candidates {
                let mut score = 0i64;
                for key in implicit_keys(base) {
                    score += if keys.contains(&key) { 1 } else { -1 };
                }
                if let Some(level) = level {
                    let base_level = base.req.level.unwrap_or(1.0);
                    if base_level == level {
                        score += 1;
                    } else if base_level > level {
                        score -= 1;
                    }
                }
                for (reported, of_base) in [(item.reported.str_req, base.req.strength), (item.reported.dex_req, base.req.dexterity), (item.reported.int_req, base.req.intelligence)] {
                    if let Some(v) = reported {
                        score += if v == of_base.unwrap_or(0.0) { 1 } else { -1 };
                    }
                }
                if score > best_score {
                    best = vec![base];
                    best_score = score;
                } else if score == best_score {
                    best.push(base);
                }
            }
            item.base = best[0].clone();
            if best.len() > 1 {
                item.tied_bases = best.into_iter().cloned().collect();
            }
        }
    }
    Ok(item)
}

impl ParsedItem {
    /// `ItemClass:NormaliseQuality` (`Classes/Item.lua`), a chamada a mais que o PoB faz ao **colar** um item (e a
    /// ponte do Finder em `add_item_text`): qualidade abaixo da qualidade da base sobe para `default`
    /// (`main.defaultItemQuality`), salvo em item com `Unique ID:`, corrompido, espelhado ou charm. Abrir uma build
    /// salva não passa por aqui: vale a qualidade do texto (0 sem a linha `Quality:`).
    pub fn normalise_quality(&mut self, default: f64) {
        let Some(base_quality) = self.base.quality else { return };
        if !self.unique_id && !self.corrupted && !self.mirrored && self.base.item_type != "Charm" && self.quality < base_quality {
            self.quality = default;
        }
    }
}
