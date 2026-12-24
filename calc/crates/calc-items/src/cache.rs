//! Itens já lidos. Ler o texto de um item e montar os números dele num slot só depende dos dados do jogo, do texto,
//! do slot, da mão, do nível do ator e de duas opções: tudo isso está na chave, então a resposta guardada é a mesma
//! de uma leitura nova. Por thread (sem lock); esvazia ao passar do teto. `CALC_NO_ITEM_CACHE=1` desliga.
use crate::build::{item_stats, ItemStats};
use crate::parse::{parse_item, ParsedItem, DEFAULT_ITEM_QUALITY};
use calc_core::fast::FastMap;
use calc_core::GameData;
use std::cell::RefCell;
use std::rc::Rc;
use std::sync::{Arc, Weak};

/// Textos guardados por thread; cabem os uniques de uma varredura inteira mais o gear da build.
const MAX_ITEMS: usize = 768;
/// Montagens por texto (slot, mão, nível, Bonded). Numa busca o nível é um só; acima disso recomeça.
const MAX_STATS: usize = 6;

#[derive(PartialEq, Clone)]
struct StatsKey {
    slot: String,
    slot_num: Option<u32>,
    can_use_bonded: bool,
    level: u32,
}

struct Entry {
    item: Rc<Result<ParsedItem, String>>,
    stats: Vec<(StatsKey, Rc<ItemStats>)>,
}

#[derive(Default)]
struct Cache {
    data: Weak<GameData>,
    /// Texto -> [colado (`normalise_quality`), salvo].
    items: FastMap<String, [Option<Entry>; 2]>,
}

thread_local! {
    static CACHE: RefCell<Cache> = RefCell::default();
}

fn on() -> bool {
    static ON: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *ON.get_or_init(|| std::env::var("CALC_NO_ITEM_CACHE").map_or(true, |v| v.is_empty() || v == "0"))
}

fn read(data: &GameData, text: &str, normalise: bool) -> Result<ParsedItem, String> {
    let mut item = parse_item(data, text)?;
    if normalise {
        item.normalise_quality(DEFAULT_ITEM_QUALITY);
    }
    Ok(item)
}

/// `parse_item`, mais `normalise_quality` quando `normalise`.
pub fn parsed(data: &Arc<GameData>, text: &str, normalise: bool) -> Rc<Result<ParsedItem, String>> {
    if !on() {
        return Rc::new(read(data, text, normalise));
    }
    CACHE.with(|cache| {
        let mut cache = cache.borrow_mut();
        // O `Weak` guardado impede que o endereço seja reusado: ponteiro igual = mesmos dados.
        if !std::ptr::eq(cache.data.as_ptr(), Arc::as_ptr(data)) {
            *cache = Cache { data: Arc::downgrade(data), items: FastMap::default() };
        }
        let which = usize::from(!normalise);
        if let Some(entry) = cache.items.get(text).and_then(|e| e[which].as_ref()) {
            return entry.item.clone();
        }
        let item = Rc::new(read(data, text, normalise));
        if cache.items.len() >= MAX_ITEMS && !cache.items.contains_key(text) {
            cache.items.clear();
        }
        cache.items.entry(text.to_string()).or_default()[which] = Some(Entry { item: item.clone(), stats: Vec::new() });
        item
    })
}

/// `item_stats` do item que `parsed` devolveu para o mesmo texto e a mesma opção.
#[allow(clippy::too_many_arguments)]
pub fn stats(data: &Arc<GameData>, text: &str, normalise: bool, item: &ParsedItem, slot: &str, slot_num: Option<u32>, can_use_bonded: bool, level: u32) -> Rc<ItemStats> {
    let make = || Rc::new(item_stats(data, item, slot, slot_num, can_use_bonded, level));
    if !on() {
        return make();
    }
    CACHE.with(|cache| {
        let mut cache = cache.borrow_mut();
        let Some(entry) = cache.items.get_mut(text).and_then(|e| e[usize::from(!normalise)].as_mut()) else { return make() };
        let same = |k: &StatsKey| k.slot == slot && k.slot_num == slot_num && k.can_use_bonded == can_use_bonded && k.level == level;
        if let Some((_, s)) = entry.stats.iter().find(|(k, _)| same(k)) {
            return s.clone();
        }
        let s = make();
        if entry.stats.len() >= MAX_STATS {
            entry.stats.clear();
        }
        entry.stats.push((StatsKey { slot: slot.to_string(), slot_num, can_use_bonded, level }, s.clone()));
        s
    })
}
