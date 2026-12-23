//! Carrega `gamedata/1.0` de verdade e confere contagens e registros conhecidos de skills.json, items.json e
//! minions.json. Os valores esperados foram lidos à mão nos `.lua` do PoB 0.27.0 (arquivo citado em cada um);
//! se um patch os mudar, o teste aponta e o valor novo é conferido no `.lua`, não copiado do JSON.
use calc_core::{GameData, SkillTexts};
use std::path::{Path, PathBuf};
use std::time::Instant;

fn dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../gamedata/1.0")
}

fn load() -> GameData {
    let start = Instant::now();
    let data = GameData::load(&dir()).expect("gamedata/1.0 carrega");
    println!("GameData::load: {:?}", start.elapsed());
    data
}

/// As contagens têm de bater com as que o exportador gravou (e ele as confere contra o texto dos `.lua`).
fn count(counts: &serde_json::Value, key: &str) -> usize {
    counts[key].as_u64().unwrap_or_else(|| panic!("counts.{key} ausente")) as usize
}

#[test]
fn counts_match_the_export() {
    let data = load();
    let s = &data.skills;
    assert_eq!(s.skills.len(), count(&s.counts, "skills"));
    assert_eq!(s.gems.len(), count(&s.counts, "gems"));
    assert_eq!(s.skills.values().filter(|k| k.support).count(), count(&s.counts, "supports"));
    assert!(s.skills.len() > 1500 && s.gems.len() > 1000, "skills {} gems {}", s.skills.len(), s.gems.len());
    assert!(s.source["pob_version"].is_string());

    let i = &data.items;
    assert_eq!(i.bases.len(), count(&i.counts, "bases"));
    assert_eq!(i.mods.len(), count(&i.counts, "mods"));
    assert_eq!(i.runes.len(), count(&i.counts, "runes"));
    assert!(i.bases.len() > 1500 && i.mods.len() > 5000 && i.runes.len() > 200);
    assert!(i.source["pob_version"].is_string());

    let m = &data.minions;
    assert_eq!(m.minions.len(), count(&m.counts, "minions"));
    assert!(m.minions.len() > 500);
    assert!(m.source["pob_version"].is_string());

    // Toda gem aponta para um efeito que existe, menos as que o próprio arquivo declara em `missing`.
    let missing: Vec<&str> =
        s.missing["gem_granted_effects"].as_array().unwrap().iter().map(|v| v.as_str().unwrap()).collect();
    for gem in s.gems.values() {
        let id = gem.granted_effect_id.as_str();
        assert!(s.skills.contains_key(id) || missing.contains(&id), "gem {} -> {id}", gem.id);
    }
    // Todo minion citado por uma skill existe.
    for skill in s.skills.values() {
        for minion in skill.minion_list.iter().flatten() {
            assert!(m.minions.contains_key(minion), "{} -> minion {minion}", skill.id);
        }
    }
    // Cada linha de nível tem no máximo um valor por stat.
    for skill in s.skills.values() {
        for set in &skill.stat_sets {
            for level in &set.levels {
                assert!(level.values.len() <= set.stats.len(), "{} {}", skill.id, set.label);
            }
        }
    }
}

/// Data/Skills/act_int.lua, `skills["FallingThunderPlayer"]`.
#[test]
fn attack_skill_at_level_10() {
    let data = load();
    let skill = data.skill("FallingThunderPlayer").expect("Falling Thunder");
    assert_eq!(skill.name, "Falling Thunder");
    assert_eq!(skill.file, "Data/Skills/act_int.lua");
    assert!(!skill.support);
    assert!(skill.has_type("Attack") && skill.has_type("Slam") && skill.has_type("Lightning"));
    assert_eq!(skill.weapon_types, vec!["Staff"]);
    assert_eq!(skill.cast_time, Some(1.0));
    assert_eq!(skill.quality_stats[0].id, "lightning_strike_damage_+%_final_per_power_charge");
    assert_eq!(skill.quality_stats[0].value, 1.5);

    let level = skill.level(10).expect("nível 10");
    assert_eq!(level.level_requirement, 36);
    assert_eq!(level.base_multiplier, Some(2.68));
    assert_eq!(level.attack_speed_multiplier, Some(-40.0));
    assert_eq!(level.cost["Mana"], 32.0);
    assert_eq!(skill.levels.len(), 40);
    assert!(skill.level(41).is_none());

    let melee = &skill.stat_sets[0];
    assert_eq!(melee.label, "Melee");
    assert_eq!(melee.base_effectiveness, Some(0.62000000476837));
    assert_eq!(melee.incremental_effectiveness, Some(0.054999999701977));
    assert_eq!(melee.stat_description_scope.as_deref(), Some("falling_thunder"));
    assert_eq!(melee.base_flags.get("attack"), Some(&true));
    assert_eq!(melee.base_flags.get("melee"), Some(&true));
    assert!(melee.level(10).is_some());

    let gems = data.skills.gems_named("Falling Thunder");
    assert!(gems.iter().any(|g| g.granted_effect_id == "FallingThunderPlayer"));
    // Data/Misc.lua gameConstants.
    assert_eq!(data.game_constant("SkillDamageBaseEffectiveness"), Some(3.885209));
}

/// Data/Skills/sup_*.lua: um support traz as regras de compatibilidade.
#[test]
fn support_has_compatibility_rules() {
    let data = load();
    // Data/Skills/other.lua, `skills["SquireCompanionSupport"]`.
    let support = data.skill("SquireCompanionSupport").unwrap();
    assert!(support.support && support.hidden && support.from_tree && support.ignore_minion_types);
    assert_eq!(support.require_skill_types, vec!["Melee", "Warcry", "Mark"]);
    assert_eq!(support.exclude_skill_types, vec!["InbuiltTrigger", "SummonsTotem"]);
    assert_eq!(support.stat_sets[0].stats, vec!["disable_all_skill_indicators", "skill_unusable", "used_by_squire"]);
    // statMap de skill: stat do jogo -> mods, só dados.
    let with_map = data.skills.skills.values().filter(|s| s.stat_sets.iter().any(|t| !t.stat_map.is_empty())).count();
    assert!(with_map > 100, "skills com statMap: {with_map}");
    let custom = data.skills.skills.values().filter(|s| !s.has_custom_logic.is_empty()).count();
    assert_eq!(custom, count(&data.skills.counts, "with_custom_logic"));
}

/// Data/Skills/other.lua, `skills["SquireCompanionPlayer"]`, e
/// Data/StatDescriptions/Specific_Skill_Stat_Descriptions/squire_companion.lua.
#[test]
fn summon_squire_is_complete() {
    let data = load();
    let squire = data.skill("SquireCompanionPlayer").expect("Summon Squire");
    assert_eq!(squire.name, "Summon Squire");
    assert!(squire.from_tree);
    for t in ["Companion", "Minion", "CreatesMinion", "CreatesCompanion", "HasReservation", "Persistent", "Meta"] {
        assert!(squire.has_type(t), "falta o tipo {t}");
    }
    // O PoB não tem registro de monstro para o Squire.
    assert!(squire.minion_list.is_none());
    assert_eq!(squire.quality_stats[0].id, "additional_all_attributes");
    assert_eq!(squire.level(10).unwrap().level_requirement, 36);

    let set = &squire.stat_sets[0];
    assert_eq!(set.label, "Summon Squire");
    assert_eq!(set.base_flags.get("minion"), Some(&true));
    assert_eq!(set.constant_stat("skill_desired_amount_override"), Some(1.0));
    assert_eq!(set.constant_stat("mercenary_companion_attributes_per_socketed_gem_of_attribute"), Some(25.0));
    assert_eq!(set.constant_stat("dynamic_minion_skills_used_in_8_seconds_damage_+%_final"), Some(20.0));
    assert_eq!(set.constant_stat("active_skill_minion_damage_taken_+%_final"), Some(-80.0));
    assert_eq!(
        set.constant_stat("combined_life_+%_instead_applies_%_to_monster_difficulty_tankiness_+%"),
        Some(100.0)
    );
    assert_eq!(set.stats.len(), 10);
    // additional_all_attributes: 6 por nível de gem (nível 10 = 60); os outros stats não têm coluna (valem 1).
    assert_eq!(set.level_stat(10, "additional_all_attributes"), Some(60.0));
    assert_eq!(set.level_stat(10, "minion_elemental_resistance_30%"), Some(1.0));
    assert_eq!(set.level_stat(10, "stat_que_nao_existe"), None);
    assert_eq!(set.level(10).unwrap().actor_level, Some(36.299999237061));

    let gem = &data.skills.gems_named("Summon Squire")[0];
    assert_eq!(gem.granted_effect_id, "SquireCompanionPlayer");
    assert_eq!(gem.additional_granted_effect_ids, vec!["SquireCompanionSupport"]);
    for id in ["CommandSquireLeapSlamPlayer", "CommandSquireShieldWallPlayer", "CommandSquireWarcryPlayer"] {
        assert!(data.skill(id).is_some(), "falta {id}");
    }

    let texts = SkillTexts::load(&dir()).expect("skill_texts.json");
    assert_eq!(set.stat_description_scope.as_deref(), Some("squire_companion"));
    let text = texts.find("squire_companion", "mercenary_companion_equipment_and_skill_restriction").unwrap();
    assert!(text.variants[0].text.starts_with("Can only use Non-Talisman Melee Martial Weapons"));
    let taken = texts.find("squire_companion", "active_skill_minion_damage_taken_+%_final").unwrap();
    assert_eq!(taken.variants.len(), 2);
    assert_eq!(taken.variants[1].text, "Squire takes {0}% less Damage");
    // Stat que só o escopo pai conhece é achado pela cadeia `parent`.
    assert_eq!(texts.scopes["squire_companion"].parent.as_deref(), Some("skill_stat_descriptions"));
}

/// Data/Bases/sword.lua, `FourOneHandSword2` (Broadsword), e Data/ModItem.lua, `Strength1`.
#[test]
fn weapon_base_and_item_mod() {
    let data = load();
    let base = data.item_base("Metadata/Items/Weapons/OneHandWeapons/OneHandSwords/FourOneHandSword2").unwrap();
    assert_eq!(base.name, "Broadsword");
    assert_eq!(base.item_type, "One Hand Sword");
    assert_eq!(base.file, "Data/Bases/sword.lua");
    assert_eq!(base.socket_limit, Some(3));
    assert_eq!(base.implicit, vec!["Grants Skill: Parry"]);
    assert!(base.tags.iter().any(|t| t == "sword"));
    let weapon = base.weapon.as_ref().unwrap();
    assert_eq!((weapon.physical_min, weapon.physical_max), (Some(9.0), Some(12.0)));
    assert_eq!(weapon.crit_chance_base, Some(5.0));
    assert_eq!(weapon.attack_rate_base, Some(1.5));
    assert_eq!(weapon.range, Some(13.0));
    assert_eq!(weapon.fire_min, None);
    assert_eq!((base.req.level, base.req.strength, base.req.dexterity, base.req.intelligence),
        (Some(5.0), Some(8.0), Some(9.0), None));
    assert!(base.armour.is_none());
    assert!(data.items.bases_named("Broadsword").iter().any(|b| b.id == base.id));

    let armoured = data.items.bases.values().filter(|b| b.armour.is_some()).count();
    let weapons = data.items.bases.values().filter(|b| b.weapon.is_some()).count();
    assert!(armoured > 1000 && weapons > 400, "armaduras {armoured}, armas {weapons}");

    let strength = data.items.item_mod("Item", "Strength1").unwrap();
    assert_eq!(strength.kind.as_deref(), Some("Suffix"));
    assert_eq!(strength.affix, "of the Brute");
    assert_eq!(strength.group, "Strength");
    assert_eq!(strength.level, 1);
    assert_eq!(strength.lines, vec!["+(5-8) to Strength"]);
    assert_eq!(strength.weights.first(), Some(&("ring".to_string(), 1.0)));
    assert_eq!(strength.weights.last(), Some(&("default".to_string(), 0.0)));
    assert_eq!(strength.mod_tags, vec!["attribute"]);

    // Data/ModRunes.lua, `Adept Rune`.
    let rune = &data.items.runes["Adept Rune"].slots["armour"];
    assert_eq!(rune.kind, "Rune");
    assert_eq!(rune.level_req, 15);
    assert_eq!(rune.lines, vec!["+9 to Dexterity"]);
    assert_eq!(rune.bonded.as_ref().unwrap().lines, vec!["+20 to maximum Life", "+20 to maximum Mana"]);
}

/// Data/Minions.lua, `minions["RaisedZombie"]`, e as tabelas de Data/Misc.lua.
#[test]
fn minion_and_monster_tables() {
    let data = load();
    let zombie = data.minion("RaisedZombie").unwrap();
    assert_eq!(zombie.name, "Raised Zombie");
    assert!(!zombie.spectre);
    assert_eq!((zombie.life, zombie.damage, zombie.damage_spread), (0.7, 0.75, 0.3));
    assert_eq!((zombie.attack_time, zombie.attack_range, zombie.accuracy, zombie.crit_chance), (1.25, 9.0, 1.0, 5.0));
    assert_eq!(zombie.armour, None);
    assert_eq!(zombie.limit.as_deref(), Some("ActiveZombieLimit"));
    assert_eq!(zombie.weapon_type1.as_deref(), Some("One Hand Axe"));
    assert_eq!(zombie.skill_list, vec!["MinionMeleeStep"]);
    assert!(data.skill("MinionMeleeStep").is_some());
    assert!(zombie.base_damage_ignores_attack_speed);

    // Espectro com modList (mods do PoB como dados).
    assert!(data.minions.minions.values().any(|m| m.spectre && !m.mod_list.is_empty()));
    assert!(data.minions.minions.values().filter(|m| m.spectre).all(|m| m.limit.is_some()));

    let m = &data.minions;
    assert_eq!(m.at_level("monster_ally_life", 1), Some(51.0));
    assert_eq!(m.at_level("monster_ally_life", 100), Some(17980.0));
    assert_eq!(m.at_level("monster_life", 1), Some(15.0));
    assert_eq!(m.at_level("monster_evasion", 2), Some(30.0));
    assert_eq!(m.at_level("monster_accuracy", 1), Some(32.0));
    assert_eq!(m.at_level("monster_armour", 1), Some(3.0));
    assert_eq!(m.at_level("monster_ally_damage", 1), Some(3.1099998950958));
    assert_eq!(m.at_level("minion_level", 20), Some(40.0));
    assert_eq!(m.at_level("tabela_que_nao_existe", 1), None);
    assert_eq!(m.constants["player_minion_intrinsic_stats"]["base_critical_hit_damage_bonus"], 70.0);
    assert!(m.constants["monster_constants"].len() > 20);
    assert!(m.by_key["monster_variety_life_mult"].contains_key("Bog Hulk"));
}

/// Tempo de leitura de cada arquivo da parte Dados (mostrado com `--nocapture`). O limite é folgado: só
/// acusa uma regressão grande (formato que explode de tamanho, leitura quadrática).
#[test]
fn load_time_per_file() {
    use calc_core::{ItemsData, MinionsData, SkillsData};
    fn timed<T: serde::de::DeserializeOwned>(file: &str) -> T {
        let path = dir().join(file);
        let text = std::fs::read_to_string(&path).unwrap();
        let start = Instant::now();
        let value: T = serde_json::from_str(&text).unwrap();
        let took = start.elapsed();
        println!("{file}: {} bytes, {took:?}", text.len());
        assert!(took.as_secs_f64() < 5.0, "{file} levou {took:?}");
        value
    }
    let _: SkillsData = timed("skills.json");
    let _: ItemsData = timed("items.json");
    let _: MinionsData = timed("minions.json");
    let _: SkillTexts = timed("skill_texts.json");
}
