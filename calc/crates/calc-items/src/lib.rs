//! Itens equipados: o texto do item (como o jogo copia com Ctrl+C ou como o PoB exporta) vira dados de arma e de
//! armadura e modificadores no ator, com os números do Path of Building do PoE 2.
//!
//! Porta de `Classes/Item.lua` (`ParseRaw`, `BuildModList`, `BuildModListForSlotNum`), do trecho de itens de
//! `Modules/CalcSetup.lua` e de `doActorAttribsConditions` de `Modules/CalcPerform.lua` (PoB, licença MIT).
//! Dono: parte Itens. Interface e nomes fixos em calc/CONTRATO.md, seção "Itens".
mod build;
mod cache;
mod granted;
mod parse;
mod radius;
mod range;
mod requirements;
mod text;

pub use build::{item_stats, socket_info, translate, ArmourData, CharmData, FlaskData, ItemModifier, ItemStats, WeaponData, DAMAGE_TYPES};
pub use granted::{allocated_node, granted_passives};
pub use parse::{parse_item, LineKind, ModLine, ParsedItem, Reported, DEFAULT_AFFIX_RANGE, DEFAULT_ITEM_QUALITY};
pub use range::{apply_range, has_range, is_zero_value_line, lua_number};
pub use text::{antonym, exact_key, template_of};

use calc_core::{stat, ActorId, ActorKind, Env, Item, Mod, ModKind, Module, StatId};
use std::collections::HashMap;
use std::ops::Deref;
use std::rc::Rc;

/// Slots que o motor veste. A ordem é a do PoB (`orderedSlots`), só para mensagens estáveis.
const SLOTS: [&str; 11] = ["Weapon 1", "Weapon 2", "Helmet", "Body Armour", "Gloves", "Boots", "Amulet", "Ring 1", "Ring 2", "Ring 3", "Belt"];

struct Worn {
    slot: String,
    item: ItemRef,
    stats: Rc<ItemStats>,
}

/// Um item lido sem erro, partilhado com o cache (`cache.rs`).
struct ItemRef(Rc<Result<ParsedItem, String>>);

impl Deref for ItemRef {
    type Target = ParsedItem;
    fn deref(&self) -> &ParsedItem {
        match &*self.0 {
            Ok(item) => item,
            Err(why) => unreachable!("item com erro vestido: {why}"),
        }
    }
}

fn slot_number(slot: &str) -> Option<u32> {
    slot.chars().find(|c| c.is_ascii_digit()).and_then(|c| c.to_digit(10))
}

fn config_on(env: &Env, key: &str) -> bool {
    env.build.config.get(key).and_then(|v| v.as_bool()).unwrap_or(false)
}

/// Conjunto de armas em uso: o PoB calcula um por vez (`env.weaponSet`, do `weaponSet` do ItemSet no XML). No motor
/// é a config `useSecondWeaponSet`; só o jogador tem segundo conjunto.
fn weapon_set(env: &Env, actor: ActorId) -> u32 {
    if env.actor(actor).kind == ActorKind::Player && config_on(env, "useSecondWeaponSet") { 2 } else { 1 }
}

/// Frasco ou charm ligado: config `activeFlask<N>` / `activeCharm<N>` (no PoB é a caixa do slot, `active` no XML).
fn slot_active(env: &Env, slot: &str) -> bool {
    config_on(env, &format!("active{}", slot.replace(' ', "")))
}

/// "Allocates <nó>" que já entrou na conta: `granted_passives` pôs o nó na árvore desta build (ou ela já o tinha).
fn granted_here(env: &Env, line: &str) -> bool {
    granted::allocated_node(&env.data, line).is_some_and(|id| env.build.passives.contains(&id))
}

fn add_output(env: &mut Env, actor: ActorId, name: &str, value: f64) {
    let id = StatId::of(name);
    let now = env.get(actor, id).unwrap_or(0.0);
    env.set(actor, id, now + value);
}

/// Veste o ator: modificadores dos itens (fonte `Item:<slot>`), dados de arma em `Weapon1:*`/`Weapon2:*`, defesas
/// da peça em `Armour`/`Evasion`/`EnergyShield`/`Ward`, condições (`UsingShield`, `DualWielding`...) e contadores
/// (`Multiplier:UniqueItem`...). O que não tem tradução vai para `env.unmodelled` com o slot e o texto.
pub fn apply_items(env: &mut Env, actor: ActorId, items: &[Item]) {
    let data = env.data.clone();
    let level = env.actor(actor).level;
    let can_use_bonded = env.flag(actor, stat!("CanUseBonded"));
    let is_player = env.actor(actor).kind == ActorKind::Player;
    let set = weapon_set(env, actor);
    if is_player {
        // modDB:NewMod("Condition:WeaponSet" .. env.weaponSet, "FLAG", true, "Weapon Set") (CalcSetup.lua)
        env.actor_mut(actor).conditions.insert(StatId::fmt(format_args!("WeaponSet{set}")));
    }
    let third_ring = env.flag(actor, stat!("AdditionalRingSlot"));
    let ignore_jewel_limits = config_on(env, "ignoreJewelLimits");
    let mut jewel_limits: HashMap<String, f64> = HashMap::new();
    let mut worn: Vec<Worn> = Vec::new();
    let mut jewels: Vec<Worn> = Vec::new();
    let mut flasks: Vec<Worn> = Vec::new();
    let mut charms: Vec<Worn> = Vec::new();
    for entry in items {
        let source = format!("Item:{}", entry.slot);
        // Conjuntos de armas: só o conjunto em uso é vestido, e no slot sem o sufixo (`baseWeaponSlotName`).
        let mut slot = entry.slot.clone();
        if let Some(plain) = entry.slot.strip_suffix(" Swap") {
            if set != 2 {
                continue;
            }
            slot = plain.to_string();
        } else if entry.slot.ends_with(" Set 3") {
            env.note_unmodelled(&source, "terceiro conjunto de armas não é vestido");
            continue;
        } else if set == 2 && (slot == "Weapon 1" || slot == "Weapon 2") {
            continue;
        }
        let jewel_node = slot.strip_prefix("Jewel ").and_then(|n| n.parse::<u32>().ok());
        let is_flask = slot.strip_prefix("Flask ").is_some_and(|n| n.parse::<u32>().is_ok());
        let is_charm = slot.strip_prefix("Charm ").is_some_and(|n| n.parse::<u32>().is_ok());
        if !SLOTS.contains(&slot.as_str()) && jewel_node.is_none() && !is_flask && !is_charm {
            env.note_unmodelled(&source, "slot que o motor não veste");
            continue;
        }
        if slot == "Ring 3" && !third_ring {
            continue; // o PoB ignora o item sem `AdditionalRingSlot`
        }
        if let Some(node) = jewel_node {
            // Socket de joia da árvore: só vale com o nó alocado (CalcSetup.lua, `env.allocNodes[slot.nodeId]`).
            if !is_player || !env.build.passives.contains(&node) {
                continue;
            }
        }
        if worn.iter().chain(&jewels).chain(&flasks).chain(&charms).any(|w| w.slot == slot) {
            env.note_unmodelled(&source, "dois itens no mesmo slot: vale o primeiro");
            continue;
        }
        if entry.text.trim().is_empty() {
            env.note_unmodelled(&source, "item sem texto");
            continue;
        }
        // Item posto na build (colado): o PoB chama `NormaliseQuality` além do `ParseRaw`. Só o jogador: o PoB
        // não veste outros atores, e o equipamento do Squire é o do jogo (vale a qualidade do texto).
        let pasted = !entry.saved && is_player;
        let read = cache::parsed(&data, &entry.text, pasted);
        if let Err(why) = &*read {
            env.note_unmodelled(&source, why);
            continue;
        }
        let item = ItemRef(read);
        let base = &item.base;
        // `IsItemValidForSlot`: joia só em socket de joia, frasco em slot de frasco, charm em slot de charm.
        let fits = match base.item_type.as_str() {
            "Jewel" => jewel_node.is_some(),
            "Flask" => is_flask,
            "Charm" => is_charm,
            _ => jewel_node.is_none() && !is_flask && !is_charm,
        };
        if !fits {
            env.note_unmodelled(&source, &format!("{} não serve neste slot: ignorado", base.item_type));
            continue;
        }
        if jewel_node.is_some() {
            if let (Some(limit), false) = (item.limit, ignore_jewel_limits) {
                let key = if base.sub_type.as_deref() == Some("Timeless") { "Historic".to_string() } else { item.name.clone() };
                let count = jewel_limits.entry(key).or_insert(0.0);
                if *count >= limit {
                    continue; // acima de `Limited to`: o PoB desliga a joia
                }
                *count += 1.0;
            }
        }
        let per_hand = base.weapon.is_some() || matches!(base.item_type.as_str(), "Wand" | "Sceptre" | "Staff" | "Ring");
        let slot_num = if per_hand { slot_number(&slot) } else { None };
        let stats = cache::stats(&data, &entry.text, pasted, &item, &slot, slot_num, can_use_bonded, level);
        if !item.tied_bases.is_empty() {
            env.note_unmodelled(&source, &format!("bases com o mesmo nome ({}): usada {}", item.base.name, item.base.id));
        }
        let w = Worn { slot, item, stats };
        if jewel_node.is_some() {
            jewels.push(w);
        } else if is_flask {
            flasks.push(w);
        } else if is_charm {
            charms.push(w);
        } else {
            worn.push(w);
        }
    }

    let no_spirit = env.flag(actor, stat!("CannotGainSpiritFromEquipment"));
    // Mystic Attunement: ler o bônus da árvore antes de vestir os itens, para
    // que a ordem dos slots não altere a escala. Cada linha arredonda sozinha.
    let jewellery = ["Amulet", "Ring 1", "Ring 2", "Ring 3"].map(|slot| {
        let stat = StatId::fmt(format_args!("EffectOfBonusesFrom{slot}"));
        (slot, (1.0 + env.sum(actor, stat, ModKind::Inc) / 100.0) * env.more(actor, stat))
    });
    let mut keystones: Vec<u32> = if is_player { env.build.passives.iter().copied().collect() } else { Vec::new() };
    for w in &worn {
        let source = format!("Item:{}", w.slot);
        for line in &w.stats.unmodelled {
            if granted_here(env, line) {
                continue;
            }
            // Linha que é só o nome de um keystone: o item o concede, uma vez só (CalcPerform.lua, `mergeKeystones`).
            let keystone = data.nodes_named("keystone", line.trim()).into_iter().next();
            let Some(node) = keystone.filter(|_| is_player) else {
                env.note_unmodelled(&source, line);
                continue;
            };
            if keystones.contains(&node.id) {
                continue;
            }
            keystones.push(node.id);
            for stat in &node.stats {
                match data.compile(stat, &source) {
                    Some(mods) => mods.into_iter().for_each(|m| env.add_mod(actor, m)),
                    None => env.note_unmodelled(&source, &format!("{}: {}", node.name, stat.text)),
                }
            }
        }
        let scale = jewellery.iter().find(|(slot, _)| *slot == w.slot).map_or(1.0, |&(_, factor)| factor);
        for m in &w.stats.mods {
            let mut modifier = Mod { stat: m.stat, kind: m.kind, value: m.value, when: m.when.clone(), per: m.per.clone(), source: source.clone(), target: m.target, scale: m.scale.clone() };
            if scale != 1.0 && matches!(m.kind, ModKind::Base | ModKind::Inc | ModKind::More) {
                calc_core::scale_mod(&mut modifier, scale);
            }
            env.add_mod(actor, modifier);
        }
        let base = |name: &str, value: f64| Mod::new(StatId::of(name), ModKind::Base, value, &source);
        if let Some(weapon) = &w.stats.weapon {
            if w.slot == "Weapon 1" || w.slot == "Weapon 2" {
                let n = if w.slot == "Weapon 1" { 1 } else { 2 };
                for (t, kind) in DAMAGE_TYPES.iter().enumerate() {
                    if let Some((min, max)) = weapon.damage[t] {
                        env.add_mod(actor, base(&format!("Weapon{n}:{kind}Min"), min));
                        env.add_mod(actor, base(&format!("Weapon{n}:{kind}Max"), max));
                    }
                }
                env.add_mod(actor, base(&format!("Weapon{n}:CritChance"), weapon.crit_chance));
                env.add_mod(actor, base(&format!("Weapon{n}:AttackRate"), weapon.attack_rate));
                env.add_mod(actor, base(&format!("Weapon{n}:Range"), weapon.range));
                if let Some(reload) = weapon.reload_time {
                    env.add_mod(actor, base(&format!("Weapon{n}:ReloadTime"), reload));
                }
            }
        }
        if let Some(armour) = &w.stats.armour {
            // O PoB não põe a defesa da peça no banco: guarda em `item.armourData` e a parte Defesas a lê por slot
            // (`GetArmourDataValue` em calcs.defence, com os modificadores `SlotName` daquele slot). Aqui ela chega
            // como `Base` em `Gear:<slot>:<Armour|Evasion|EnergyShield|Ward>`, que só `primary-defences` lê.
            for (name, value) in [("Armour", armour.armour), ("Evasion", armour.evasion), ("EnergyShield", armour.energy_shield), ("Ward", armour.ward)] {
                if value > 0.0 {
                    env.add_mod(actor, base(&format!("Gear:{}:{name}", w.slot), value));
                }
            }
            if let (Some(block), true) = (armour.block_chance, w.slot == "Weapon 2") {
                env.add_mod(actor, base("ShieldBlockChance", block));
            }
        }
        if let (Some(spirit), false) = (w.stats.spirit, no_spirit) {
            env.add_mod(actor, base("Spirit", spirit));
        }
        if let Some(limit) = w.stats.charm_limit {
            env.add_mod(actor, base("CharmLimit", limit));
        }
        requirements::note_item(env, actor, &w.slot, &w.item, &w.stats, &data);
        // Contadores e condições por item (CalcSetup.lua, "Update item counts").
        let key = match w.item.rarity.as_str() {
            "UNIQUE" | "RELIC" => "UniqueItem",
            "RARE" => "RareItem",
            "MAGIC" => "MagicItem",
            _ => "NormalItem",
        };
        add_output(env, actor, &format!("Multiplier:{key}"), 1.0);
        env.actor_mut(actor).conditions.insert(StatId::fmt(format_args!("{key}In{}", w.slot)));
        add_output(env, actor, if w.item.corrupted { "Multiplier:CorruptedItem" } else { "Multiplier:NonCorruptedItem" }, 1.0);
        // Acréscimo da parte Minions 2. CalcSetup.lua, "Rune / Soul Core / Idol Sockets": cada augment encaixado conta
        // em `IdolsInEquipment` ou `NonIdolAugmentsInEquipment` pelo tipo dele nos dados das runas. Só as runas
        // nomeadas no item (`Rune:` do PoB); as descobertas pelas linhas `(rune)` do texto do jogo não são contadas.
        for name in w.item.runes.iter().take(w.item.socket_count).filter(|n| n.as_str() != "None") {
            if let Some(kind) = data.items.runes.get(name.as_str()).and_then(|r| r.slots.values().next()).map(|s| s.kind.as_str()) {
                add_output(env, actor, if kind == "Idol" { "Multiplier:IdolsInEquipment" } else { "Multiplier:NonIdolAugmentsInEquipment" }, 1.0);
            }
        }
        // item.type:gsub(" ", ""):gsub(".+Handed", "").."Item"
        let mut kind = w.item.base.item_type.replace(' ', "");
        if let Some(at) = kind.rfind("Handed") {
            kind = kind[at + 6..].to_string();
        }
        add_output(env, actor, &format!("Multiplier:{kind}Item"), 1.0);
        if w.item.base.quality.is_some() {
            add_output(env, actor, &format!("Multiplier:QualityOn{}", w.slot), w.item.quality);
        }
    }

    apply_jewels(env, actor, &jewels);
    apply_flasks(env, actor, &flasks);
    apply_charms(env, actor, &charms);

    // doActorAttribsConditions (CalcPerform.lua).
    let item_in = |slot: &str| worn.iter().find(|w| w.slot == slot);
    let weapon_type = |slot: &str| item_in(slot).and_then(|w| w.stats.weapon.as_ref()).map(|w| w.item_type.clone());
    let off_hand = item_in("Weapon 2");
    // weaponData1 sem arma (ou com wand, cetro ou cajado, que não têm dano de arma) é o desarmado: tipo "None".
    if is_player {
        // CalcSetup.lua, `calcs.initEnv`: `Multiplier:AllocatedConnectedNotable` = notáveis alocados com
        // `applyToArmour` ("+200 to Armour for each Connected Notable Passive Skill Allocated").
        let n = env
            .build
            .passives
            .iter()
            .filter(|id| data.itemmap.apply_to_armour.contains(id) && data.passives.get(id).is_some_and(|p| p.kind == "notable"))
            .count();
        if n > 0 {
            env.set(actor, StatId::of("Multiplier:AllocatedConnectedNotable"), n as f64);
        }
    }
    let type1 = weapon_type("Weapon 1").unwrap_or_else(|| "None".to_string());
    let type2 = weapon_type("Weapon 2");
    let mut conditions: Vec<String> = Vec::new();
    match off_hand.map(|w| w.item.base.item_type.as_str()) {
        Some("Shield") => conditions.push("UsingShield".into()),
        Some("Focus") => conditions.push("UsingFocus".into()),
        None => conditions.push("OffHandIsEmpty".into()),
        _ => {}
    }
    if type1 == "None" && is_player {
        // env.player.weaponData1 = copyTable(env.data.unarmedWeaponData[env.classId]) (CalcSetup.lua)
        let class_id = data.class(&env.build.class).map(|c| c.id.to_string());
        match class_id.and_then(|id| data.itemmap.unarmed.get(&id).cloned()) {
            Some(u) => {
                for (name, value) in [("PhysicalMin", u.physical_min), ("PhysicalMax", u.physical_max), ("CritChance", u.crit_chance), ("AttackRate", u.attack_rate)] {
                    env.add_mod(actor, Mod::new(StatId::fmt(format_args!("Weapon1:{name}")), ModKind::Base, value, "Unarmed"));
                }
                conditions.push("Weapon1Type:None".into());
            }
            None => env.note_unmodelled("Item", "classe sem dados de desarmado em itemmap.json"),
        }
    }
    let info = |t: &str| data.itemmap.weapon_types.get(t).cloned();
    let mut using = |t: &str, conditions: &mut Vec<String>| {
        if let Some(i) = info(t) {
            conditions.push(format!("Using{}", i.flag));
            if i.melee {
                conditions.push("UsingMeleeWeapon".into());
            }
            conditions.push(if i.one_hand { "UsingOneHandedWeapon" } else { "UsingTwoHandedWeapon" }.into());
        } else {
            env.note_unmodelled("Item", &format!("tipo de arma fora de weapon_types: {t}"));
        }
    };
    if type1 == "None" {
        conditions.push("Unarmed".into());
        if off_hand.is_none() && item_in("Gloves").is_none() {
            conditions.push("Unencumbered".into());
        }
    } else {
        using(&type1, &mut conditions);
        conditions.push("UsingMartialWeapon".into());
        conditions.push(format!("Weapon1Type:{type1}"));
    }
    for slot in ["Helmet", "Body Armour", "Gloves", "Boots"] {
        if item_in(slot).is_some() {
            conditions.push(format!("Using{slot}"));
        }
    }
    if let Some(type2) = &type2 {
        using(type2, &mut conditions);
        conditions.push(format!("Weapon2Type:{type2}"));
        conditions.push("DualWielding".into());
        if type1 == "Claw" && type2 == "Claw" {
            conditions.push("DualWieldingClaws".into());
        }
        if type1 == "Dagger" && type2 == "Dagger" {
            conditions.push("DualWieldingDaggers".into());
        }
        if let (Some(i1), Some(i2)) = (info(&type1), info(type2)) {
            let label1 = i1.label.clone().unwrap_or_else(|| type1.clone());
            let label2 = i2.label.clone().unwrap_or_else(|| type2.clone());
            if label1 != label2 && i1.one_hand && i2.one_hand {
                conditions.push("WieldingDifferentWeaponTypes".into());
            }
        }
    }
    let set = &mut env.actor_mut(actor).conditions;
    for c in conditions {
        set.insert(StatId::of(&c));
    }

    // Efeitos que o PoB aplica refazendo os mods do item com escala (ScaleAddMod): ainda não portados.
    for (stat_name, kind) in [("EffectOfBonusesFromQuiver", "Quiver"), ("EffectOfBonusesFromWand", "Wand"), ("EffectOfBonusesFromFocus", "Focus")] {
        let id = StatId::of(stat_name);
        if worn.iter().any(|w| w.item.base.item_type == kind) && (env.sum(actor, id, ModKind::Inc) != 0.0 || env.more(actor, id) != 1.0) {
            env.note_unmodelled("Item", &format!("{stat_name}: efeito aumentado dos bônus do item não é aplicado"));
        }
    }
}

/// Joias em sockets alocados da árvore (CalcSetup.lua, "Merge mods for this item"): os mods entram com escala 1.
/// As joias de raio mexem nos nós alocados em volta (`radius.rs`). Fora: joias Timeless, nós que aumentam o efeito
/// da joia encaixada (`containJewelSocket`) e o efeito de joia corrompida (The Adorned).
fn apply_jewels(env: &mut Env, actor: ActorId, jewels: &[Worn]) {
    let data = env.data.clone();
    let plans: Vec<radius::RadiusPlan> = jewels.iter().map(|w| radius::plan(&data, &w.item)).collect();
    for (w, plan) in jewels.iter().zip(&plans) {
        let source = format!("Item:{}", w.slot);
        for line in &w.stats.unmodelled {
            let key = line.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase();
            if !plan.handled.contains(&key) && !granted_here(env, line) {
                env.note_unmodelled(&source, line);
            }
        }
        for note in &plan.notes {
            env.note_unmodelled(&source, note);
        }
        if w.item.base.sub_type.as_deref() == Some("Timeless") {
            env.note_unmodelled(&source, "joia Timeless: a troca dos nós no raio não é calculada");
        }
        if w.item.name.contains("The Adorned") {
            env.note_unmodelled(&source, "The Adorned: efeito aumentado das joias corrompidas não é aplicado");
        }
        for m in &w.stats.mods {
            env.add_mod(actor, Mod { stat: m.stat, kind: m.kind, value: m.value, when: m.when.clone(), per: m.per.clone(), source: source.clone(), target: m.target, scale: m.scale.clone() });
        }
    }
    let socketed: Vec<radius::Socketed> = jewels
        .iter()
        .zip(&plans)
        .filter_map(|(w, plan)| Some(radius::Socketed { socket: w.slot.strip_prefix("Jewel ")?.trim().parse().ok()?, item: &w.item, plan }))
        .collect();
    radius::apply(env, actor, &socketed);
}

/// Frascos (CalcSetup.lua e `mergeFlasks` de CalcPerform.lua). Equipado: contadores `Multiplier:LifeFlaskRecovery`
/// e `Multiplier:<Life|Mana><slot>MaxCharges`. Ligado (`activeFlask<N>`): condições `UsingFlask`,
/// `UsingLifeFlask`/`UsingManaFlask`, `Using<base>` e os mods do frasco. Fora: recuperação, guard e efeito aumentado.
fn apply_flasks(env: &mut Env, actor: ActorId, flasks: &[Worn]) {
    let no_effect = env.flag(actor, stat!("FlasksDoNotApplyToPlayer"));
    let effect_inc = env.sum(actor, stat!("FlaskEffect"), ModKind::Inc);
    let no_life = env.flag(actor, stat!("CannotRecoverLifeOutsideLeech"));
    let mut seen: Vec<String> = Vec::new();
    for w in flasks {
        let source = format!("Item:{}", w.slot);
        let Some(flask) = &w.stats.flask else { continue };
        let kind = w.item.base.sub_type.clone().unwrap_or_default();
        if let Some(total) = flask.life_total {
            let id = stat!("Multiplier:LifeFlaskRecovery");
            if total > env.get(actor, id).unwrap_or(0.0) {
                env.set(actor, id, total);
            }
        }
        env.set(actor, StatId::fmt(format_args!("Multiplier:{kind}{}MaxCharges", w.slot.replace(' ', ""))), flask.charges_max);
        // Acréscimo da parte Defesas (2026-12-24): o `flaskData` do PoB como `Base` em `FlaskData:<slot>:<campo>`,
        // lido por `calc-defence/src/flasks.rs` (recuperação por uso, duração, cargas, guard).
        {
            let flag = |on: bool| if on { Some(1.0) } else { None };
            let fields: [(&str, Option<f64>); 13] = [
                ("LifeBase", flask.life_base), ("ManaBase", flask.mana_base), ("InstantPerc", Some(flask.instant_perc)),
                ("Duration", flask.duration), ("LifeAdditional", Some(flask.life_additional)),
                ("LifeEffectNotRemoved", flag(flask.life_effect_not_removed)), ("ManaEffectNotRemoved", flag(flask.mana_effect_not_removed)),
                ("ChargesMax", Some(flask.charges_max)), ("ChargesUsed", Some(flask.charges_used)),
                ("GainBase", Some(flask.gain_base)), ("GainInc", Some(flask.gain_inc)), ("GainMod", Some(flask.gain_mod)),
                ("EffectInc", Some(flask.effect_inc)),
            ];
            for (name, value) in fields {
                if let Some(v) = value {
                    env.add_mod(actor, Mod::new(StatId::fmt(format_args!("FlaskData:{}:{name}", w.slot)), ModKind::Base, v, &source));
                }
            }
        }
        if !slot_active(env, &w.slot) {
            continue;
        }
        for line in &w.stats.unmodelled {
            env.note_unmodelled(&source, line);
        }
        if no_effect {
            continue;
        }
        let life = w.item.base.flask.as_ref().is_some_and(|f| f.life.is_some()) && !no_life;
        let mana = w.item.base.flask.as_ref().is_some_and(|f| f.mana.is_some());
        let set = &mut env.actor_mut(actor).conditions;
        set.insert(stat!("UsingFlask"));
        set.insert(StatId::fmt(format_args!("Using{}", w.item.base.name.split_whitespace().collect::<String>())));
        if life {
            set.insert(stat!("UsingLifeFlask"));
        }
        if mana {
            set.insert(stat!("UsingManaFlask"));
        }
        if w.stats.mods.is_empty() {
            continue;
        }
        let magic_utility = w.item.rarity == "MAGIC" && !(life || mana);
        let inc = effect_inc + flask.effect_inc + if magic_utility { env.sum(actor, stat!("MagicUtilityFlaskEffect"), ModKind::Inc) } else { 0.0 };
        if inc != 0.0 {
            env.note_unmodelled(&source, &format!("{inc}% de efeito de frasco: os mods do frasco não são aplicados (escala do PoB não portada)"));
            continue;
        }
        // mergeBuff: frascos iguais (mesmo unique, ou os mesmos mods) contam uma vez.
        let key = buff_key(w);
        if seen.contains(&key) {
            continue;
        }
        seen.push(key);
        for m in &w.stats.mods {
            env.add_mod(actor, Mod { stat: m.stat, kind: m.kind, value: m.value, when: m.when.clone(), per: m.per.clone(), source: source.clone(), target: m.target, scale: m.scale.clone() });
        }
    }
}

fn buff_key(w: &Worn) -> String {
    if w.item.rarity == "UNIQUE" || w.item.rarity == "RELIC" {
        return w.item.name.clone();
    }
    w.stats.mods.iter().map(|m| format!("{}|{:?}|{}|{:?}|{:?}&", m.stat.name(), m.kind, m.value, m.when, m.per)).collect()
}

/// Charms (`mergeCharms` de CalcPerform.lua). Só os ligados (`activeCharm<N>`) valem, em ordem de slot e até
/// `CharmLimit` (do cinto, no máximo 6): condições `UsingCharm` e `Using<base>`, o efeito da base e os mods do charm.
/// Charms iguais contam uma vez (`mergeBuff`). Fora: efeito aumentado de charm (a escala do PoB não foi portada).
fn apply_charms(env: &mut Env, actor: ActorId, charms: &[Worn]) {
    let mut active: Vec<&Worn> = charms.iter().filter(|w| slot_active(env, &w.slot)).collect();
    active.sort_by_key(|w| slot_number(&w.slot).unwrap_or(0));
    env.set(actor, stat!("Items:EquippedCharms"), charms.len() as f64);
    if active.is_empty() {
        return;
    }
    let limit_id = stat!("CharmLimit");
    let q = env.query(actor);
    let limit = env.actor(actor).mods.override_value(limit_id, &q).unwrap_or_else(|| env.sum(actor, limit_id, ModKind::Base)).min(6.0) + 0.0;
    let cannot_use = env.flag(actor, stat!("CannotUseCharms"));
    let effect_inc = env.sum(actor, stat!("CharmEffect"), ModKind::Inc);
    let magic_inc = env.sum(actor, stat!("MagicCharmEffect"), ModKind::Inc);
    let mut seen: Vec<String> = Vec::new();
    for (i, w) in active.iter().enumerate() {
        let source = format!("Item:{}", w.slot);
        if i as f64 >= limit {
            break; // sem slot de charm no cinto: os que sobram não valem
        }
        if cannot_use {
            continue;
        }
        for line in &w.stats.unmodelled {
            env.note_unmodelled(&source, line);
        }
        let set = &mut env.actor_mut(actor).conditions;
        set.insert(stat!("UsingCharm"));
        set.insert(StatId::fmt(format_args!("Using{}", w.item.base.name.split_whitespace().collect::<String>())));
        let inc = effect_inc + w.stats.charm.as_ref().map_or(0.0, |c| c.effect_inc) + if w.item.rarity == "MAGIC" { magic_inc } else { 0.0 };
        if inc != 0.0 {
            env.note_unmodelled(&source, &format!("{inc}% de efeito de charm: o efeito e os mods do charm não são aplicados (escala do PoB não portada)"));
            continue;
        }
        let mut lists: Vec<(String, &Vec<ItemModifier>)> = Vec::new();
        if !w.stats.buff_mods.is_empty() {
            lists.push((w.item.base.name.clone(), &w.stats.buff_mods));
        }
        if !w.stats.mods.is_empty() {
            lists.push((buff_key(w), &w.stats.mods));
        }
        for (key, mods) in lists {
            if seen.contains(&key) {
                continue;
            }
            seen.push(key);
            for m in mods {
                env.add_mod(actor, Mod { stat: m.stat, kind: m.kind, value: m.value, when: m.when.clone(), per: m.per.clone(), source: source.clone(), target: m.target, scale: m.scale.clone() });
            }
        }
    }
}

struct Items;

impl Module for Items {
    fn name(&self) -> &'static str {
        "items"
    }
    fn writes(&self) -> &'static [&'static str] {
        &[]
    }
    fn applies_to(&self, _: calc_core::ActorKind) -> bool {
        false
    }
    fn setup(&self, env: &mut Env) {
        // Sem item nenhum o PoB também liga `Unarmed`, `OffHandIsEmpty` e `Unencumbered` e usa o desarmado.
        let build = env.build.clone();
        apply_items(env, env.player, &build.items);
    }
    fn run(&self, _: &mut Env, _: ActorId) {}
}

/// Módulos desta parte: `items` (só `setup`: veste o jogador com `build.items`) e `item-requirements`
/// (`ReqStr`/`ReqDex`/`ReqInt`, `CharmLimit`).
pub fn modules() -> Vec<Box<dyn Module>> {
    vec![Box::new(Items), Box::new(requirements::Requirements)]
}
