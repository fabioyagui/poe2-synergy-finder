//! Ida e volta: importar um XML do PoB, exportar, importar de novo; a `Build` tem de ser a mesma.
use calc_core::GameData;
use calc_import::{export_build, import_code, import_xml};
use std::path::{Path, PathBuf};

fn data() -> GameData {
    GameData::load(Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/../../gamedata/1.0"))).unwrap()
}

fn real_builds() -> Vec<PathBuf> {
    let dir = Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/../../oracle/builds"));
    let mut files: Vec<PathBuf> = std::fs::read_dir(dir.join("reais"))
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| p.extension().is_some_and(|e| e == "xml"))
        .collect();
    files.push(dir.join("squire.xml"));
    files.sort();
    files
}

fn json(build: &calc_core::Build) -> serde_json::Value {
    serde_json::to_value(build).unwrap()
}

/// Como a página faz: importa e resolve os nomes de gem com os dados, exporta, importa e resolve de novo.
#[test]
fn round_trip_of_every_real_build() {
    let data = data();
    let files = real_builds();
    assert!(files.len() >= 30, "esperava as builds reais em oracle/builds/reais");
    for file in files {
        let name = file.file_name().unwrap().to_string_lossy().to_string();
        let xml = std::fs::read_to_string(&file).unwrap();
        let mut first = import_xml(&xml).unwrap();
        first.resolve_gems(&data);
        let out = export_build(&first.build, &data).unwrap_or_else(|e| panic!("{name}: {e}"));
        let mut again = import_xml(&out.xml).unwrap_or_else(|e| panic!("{name}: o XML exportado não importa: {e}"));
        again.resolve_gems(&data);
        assert_eq!(json(&first.build), json(&again.build), "{name}: a build mudou na ida e volta (XML)");
        // O código de importação leva ao mesmo XML.
        let mut coded = import_code(&out.code).unwrap_or_else(|e| panic!("{name}: o código exportado não importa: {e}"));
        coded.resolve_gems(&data);
        assert_eq!(json(&first.build), json(&coded.build), "{name}: a build mudou na ida e volta (código)");
        // Exportar de novo dá o mesmo arquivo: nada depende da ordem de um mapa.
        assert_eq!(out.xml, export_build(&again.build, &data).unwrap().xml, "{name}: a exportação não é estável");
        // A build real não tem nada que o PoB não represente.
        assert!(out.warnings.is_empty(), "{name}: avisos inesperados: {:?}", out.warnings);
    }
}

/// O que o PoB não representa sai nos avisos, e a parte medida e os frascos ligados voltam.
#[test]
fn warnings_and_details() {
    let data = data();
    let build: calc_core::Build = serde_json::from_str(
        r#"{"class":"Warrior","ascendancy":"Titan","level":40,"passives":[],
            "skills":[{"gems":[{"name":"Earthquake","level":10,"quality":5},{"name":"Gema Que Nao Existe"}]}],
            "main":{"group":1,"part":2},
            "items":[{"slot":"Flask 1","text":"Rarity: NORMAL\nLesser Life Flask\n"},{"slot":"Weapon 1","text":"Rarity: RARE\nDoom <Bane> & Co\nMorning Star\n+21 to Strength\n"}],
            "companions":[{"skill":"Summon Squire"}],
            "mods":[{"stat":"Life","kind":"inc","value":20,"source":"Custom"}],
            "attribute_choices":{"10":"Str","11":"Damage"},
            "config":{"activeFlask1":true,"enemyLevel":60,"multiplierX":1.5,"enemyIsBoss":"None","customMods":"+50 to maximum Life\n10% increased Armour","lista":[1]}}"#,
    )
    .unwrap();
    let out = export_build(&build, &data).unwrap();
    for needle in ["companions", "build.mods", "Gema Que Nao Existe", "11: Damage", "lista"] {
        assert!(out.warnings.iter().any(|w| w.contains(needle)), "falta o aviso sobre {needle}: {:?}", out.warnings);
    }
    assert!(out.xml.contains("gemId=\"Metadata/Items/Gem"), "a gem conhecida leva o gemId");
    assert!(out.xml.contains("<StatSetIndex grantedEffect=\"EarthquakePlayer\" index=\"2\"/>"));
    assert!(out.xml.contains("active=\"true\""));
    let back = import_xml(&out.xml).unwrap().build;
    assert_eq!(back.class, "Warrior");
    assert_eq!(back.ascendancy.as_deref(), Some("Titan"));
    assert_eq!(back.main.part, 2);
    assert_eq!(back.skills[0].gems[0].quality, 5);
    assert_eq!(back.config["activeFlask1"], true);
    assert_eq!(back.config["enemyLevel"], 60);
    assert_eq!(back.config["multiplierX"], 1.5);
    assert_eq!(back.config["customMods"], "+50 to maximum Life\n10% increased Armour");
    assert_eq!(back.items.iter().find(|i| i.slot == "Weapon 1").unwrap().text, "Rarity: RARE\nDoom <Bane> & Co\nMorning Star\n+21 to Strength");
    assert_eq!(back.attribute_choices.get(&10).map(String::as_str), None, "nó não alocado não leva escolha");
    assert!(export_build(&calc_core::Build { class: "Bardo".into(), level: 1, ..Default::default() }, &data).is_err());
}

fn build(gem: &str, part: u32) -> calc_core::Build {
    serde_json::from_value(serde_json::json!({"class": "Mercenary", "level": 60, "passives": [],
        "skills": [{"gems": [{"name": gem, "level": 10}]}], "main": {"group": 1, "part": part}}))
    .unwrap()
}

/// A parte de uma skill adicional da gem vira `mainActiveSkill` + `<StatSetIndex>` do efeito dela, e volta.
#[test]
fn part_of_an_additional_skill_round_trips() {
    let data = data();
    for (gem, part, active, set) in [
        ("Siege Ballista", 1, 1, None),
        ("Siege Ballista", 2, 2, None),
        ("Siege Ballista", 3, 2, Some("grantedEffect=\"SiegeBallistaProjectilePlayer\" index=\"2\"")),
        // O tiro vem antes da munição, e a trap antes do arremesso (`grantedEffectDisplayOrder`).
        ("Explosive Shot", 2, 1, Some("grantedEffect=\"ExplosiveShotPlayer\" index=\"2\"")),
        ("Explosive Shot", 3, 2, None),
        ("Fire Trap", 2, 2, None),
    ] {
        let xml = export_build(&build(gem, part), &data).unwrap().xml;
        assert!(xml.contains(&format!("mainActiveSkill=\"{active}\"")), "{gem} parte {part}");
        assert_eq!(xml.contains("<StatSetIndex"), set.is_some(), "{gem} parte {part}");
        assert!(set.is_none_or(|s| xml.contains(s)), "{gem} parte {part}");
        let mut back = import_xml(&xml).unwrap();
        back.resolve_gems(&data);
        assert_eq!(back.build.main.part, part, "{gem}");
        assert!(!back.warnings.iter().any(|w| w.contains("mainActiveSkill") || w.contains("StatSetIndex")), "{:?}", back.warnings);
    }
}

/// `mainActiveSkill` conta as skills de cada gem do grupo, não as gems, e fica preso ao tamanho da lista.
#[test]
fn main_active_skill_counts_the_skills_of_each_gem() {
    let data = data();
    let read = |active: u32| {
        let xml = format!(
            r#"<PathOfBuilding2><Build className="Mercenary" level="60" mainSocketGroup="1"/>
          <Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" mainActiveSkill="{active}">
            <Gem nameSpec="Siege Ballista" skillId="SiegeBallistaPlayer" level="10"/>
            <Gem nameSpec="Arc" skillId="ArcPlayer" level="8"/>
          </Skill></SkillSet></Skills></PathOfBuilding2>"#
        );
        let mut got = import_xml(&xml).unwrap();
        got.resolve_gems(&data);
        (got.build.skills[0].gems[0].name.clone(), got.build.main.part)
    };
    assert_eq!(read(1), ("Siege Ballista".to_string(), 1));
    assert_eq!(read(2), ("Siege Ballista".to_string(), 2));
    assert_eq!(read(3), ("Arc".to_string(), 1));
    assert_eq!(read(9), ("Arc".to_string(), 1));
}
