//! `apply_items` no ator: nomes combinados em CONTRATO.md, seção "Itens" (dados de arma em `WeaponN:*`, condições
//! do PoB, contadores). Os números da maça rara são os do `weaponData` do PoB em `fixtures.json` (`raro-maca-local`).
use calc_core::{build_env, Build, GameData, ModKind, StatId};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;

fn data() -> Arc<GameData> {
    Arc::new(GameData::load(&PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../gamedata/1.0")).expect("gamedata/1.0"))
}

fn fixture(name: &str) -> Value {
    let text = std::fs::read_to_string(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures.json")).unwrap();
    let all: Value = serde_json::from_str(&text).unwrap();
    all["items"].as_array().unwrap().iter().find(|f| f["name"] == name).unwrap_or_else(|| panic!("sem {name}")).clone()
}

// `saved`: os fixtures são o que o PoB monta ao abrir uma build salva (sem `NormaliseQuality`).
fn dressed(data: &Arc<GameData>, items: &[(&str, &str)]) -> calc_core::Env {
    let items: Vec<Value> = items.iter().map(|(slot, name)| json!({"slot": slot, "text": fixture(name)["text"], "saved": true})).collect();
    let build: Build = serde_json::from_value(json!({"class": "Warrior", "level": 70, "items": items})).unwrap();
    let mut env = build_env(data.clone(), build).unwrap();
    let list = env.build.items.clone();
    let player = env.player;
    calc_items::apply_items(&mut env, player, &list);
    env
}

fn base(env: &calc_core::Env, name: &str) -> f64 {
    env.sum(env.player, StatId::of(name), ModKind::Base)
}

fn has(env: &calc_core::Env, cond: &str) -> bool {
    env.actor(env.player).conditions.contains(&StatId::of(cond))
}

#[test]
fn weapon_and_shield() {
    let data = data();
    let env = dressed(&data, &[("Weapon 1", "raro-maca-local"), ("Weapon 2", "raro-escudo"), ("Helmet", "raro-elmo-arm-es")]);
    let w = &fixture("raro-maca-local")["weapon"];
    // ordem de fixtures: Physical, Lightning, Cold, Fire, Chaos
    assert_eq!(base(&env, "Weapon1:PhysicalMin"), w["damage"][0][0].as_f64().unwrap());
    assert_eq!(base(&env, "Weapon1:PhysicalMax"), w["damage"][0][1].as_f64().unwrap());
    assert_eq!(base(&env, "Weapon1:LightningMax"), w["damage"][1][1].as_f64().unwrap());
    assert_eq!(base(&env, "Weapon1:FireMin"), w["damage"][3][0].as_f64().unwrap());
    assert_eq!(base(&env, "Weapon1:ColdMin"), 0.0);
    assert_eq!(base(&env, "Weapon1:CritChance"), w["crit_chance"].as_f64().unwrap());
    assert_eq!(base(&env, "Weapon1:AttackRate"), w["attack_rate"].as_f64().unwrap());
    assert_eq!(base(&env, "Weapon1:Range"), w["range"].as_f64().unwrap());
    assert_eq!(base(&env, "Weapon2:PhysicalMin"), 0.0);
    let shield = &fixture("raro-escudo")["armour"];
    assert_eq!(base(&env, "ShieldBlockChance"), shield["block_chance"].as_f64().unwrap());
    for c in ["UsingMace", "UsingOneHandedWeapon", "UsingMeleeWeapon", "UsingMartialWeapon", "UsingShield", "UsingHelmet", "Weapon1Type:One Hand Mace", "RareItemInWeapon 1"] {
        assert!(has(&env, c), "falta a condição {c}");
    }
    for c in ["DualWielding", "Unarmed", "OffHandIsEmpty", "UsingGloves", "UsingTwoHandedWeapon"] {
        assert!(!has(&env, c), "condição a mais: {c}");
    }
    assert_eq!(env.get(env.player, StatId::of("Multiplier:RareItem")), Some(3.0));
    assert_eq!(env.get(env.player, StatId::of("Multiplier:NonCorruptedItem")), Some(3.0));
    assert_eq!(env.get(env.player, StatId::of("Multiplier:OneHandMaceItem")), Some(1.0));
    assert_eq!(env.get(env.player, StatId::of("Multiplier:QualityOnHelmet")), Some(20.0));
    // todo mod de item leva a fonte do slot
    assert!(env.actor(env.player).mods.list(StatId::of("Str")).iter().any(|m| m.source == "Item:Weapon 1"));
}

#[test]
fn dual_wield_bare_hands_and_two_hander() {
    let data = data();
    let env = dressed(&data, &[("Weapon 1", "squire-1-brutus-lead-sprinkler"), ("Weapon 2", "squire-2-brutus-lead-sprinkler")]);
    for c in ["DualWielding", "UsingMace", "UsingOneHandedWeapon", "Weapon2Type:One Hand Mace", "UniqueItemInWeapon 2"] {
        assert!(has(&env, c), "falta a condição {c}");
    }
    assert!(!has(&env, "WieldingDifferentWeaponTypes") && !has(&env, "UsingShield") && !has(&env, "OffHandIsEmpty"));
    let w2 = &fixture("squire-2-brutus-lead-sprinkler")["weapon"];
    assert_eq!(base(&env, "Weapon2:PhysicalMax"), w2["damage"][0][1].as_f64().unwrap());
    assert_eq!(base(&env, "Weapon2:AttackRate"), w2["attack_rate"].as_f64().unwrap());
    assert_eq!(env.get(env.player, StatId::of("Multiplier:UniqueItem")), Some(2.0));

    let env = dressed(&data, &[("Helmet", "branco-elmo-armadura")]);
    assert!(has(&env, "Unarmed") && has(&env, "Unencumbered") && has(&env, "OffHandIsEmpty"));
    // sem arma o jogador recebe os dados de desarmado da classe (unarmedWeaponData do PoB): 1.65 ataques por segundo
    assert_eq!(base(&env, "Weapon1:AttackRate"), 1.65);
    assert_eq!(base(&env, "Weapon1:PhysicalMin"), 2.0);
    assert!(has(&env, "Weapon1Type:None") && has(&env, "WeaponSet1"));

    // cetro não tem dados de arma: o PoB trata como desarmado; luvas tiram o Unencumbered
    let env = dressed(&data, &[("Weapon 1", "branco-cetro"), ("Gloves", "branco-luvas-arm-es")]);
    assert!(has(&env, "Unarmed") && !has(&env, "Unencumbered"));
    assert_eq!(base(&env, "Spirit"), fixture("branco-cetro")["spirit"].as_f64().unwrap());

    let env = dressed(&data, &[("Weapon 1", "branco-espada-2m")]);
    assert!(has(&env, "UsingSword") && has(&env, "UsingTwoHandedWeapon") && !has(&env, "UsingOneHandedWeapon"));
    let env = dressed(&data, &[("Weapon 1", "branco-besta")]);
    assert_eq!(base(&env, "Weapon1:ReloadTime"), fixture("branco-besta")["weapon"]["reload_time"].as_f64().unwrap());
    assert!(has(&env, "UsingCrossbow") && !has(&env, "UsingMeleeWeapon"));
}

#[test]
fn untranslated_lines_are_reported_with_the_slot() {
    let data = data();
    let env = dressed(&data, &[("Boots", "squire-6-trampletoe")]);
    assert!(env.unmodelled.iter().any(|u| u.source == "Item:Boots" && u.what.contains("Overkill")), "{:?}", env.unmodelled);
}
