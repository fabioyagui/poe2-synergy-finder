//! O Squire real do autor (oracle/cases/50-minion-squire-real.json): o que o ator tem de carregar depois do setup.
//! Os números vêm do texto do jogo (contas em calc/docs/squire.md), não do PoB, que não calcula o Squire.
use calc_core::{Build, Env, GameData, ModKind, StatId};
use std::path::Path;
use std::sync::Arc;

fn squire() -> Env {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let data = Arc::new(GameData::load(&root.join("gamedata/1.0")).unwrap());
    let text = std::fs::read_to_string(root.join("oracle/cases/50-minion-squire-real.json")).unwrap();
    let cases: serde_json::Value = serde_json::from_str(&text).unwrap();
    let build: Build = serde_json::from_value(cases[0]["build"].clone()).unwrap();
    let mut env = calc_core::build_env(data, build).unwrap();
    calc_core::Pipeline::new(calc_minion::modules()).unwrap().run(&mut env);
    env
}

fn base_sum(env: &Env, stat: &str, source: &str) -> f64 {
    let a = env.actor(env.minions[0]);
    a.mods.list(StatId::of(stat)).iter().filter(|m| m.kind == ModKind::Base && m.source.starts_with(source)).map(|m| m.value).sum()
}

#[test]
fn squire_attributes_by_origin() {
    let env = squire();
    let id = env.minions[0];
    assert_eq!(env.actor(id).name, "Squire");
    assert_eq!(env.actor(id).level, 91);
    let get = |name: &str| env.get(id, StatId::of(name)).unwrap();
    assert_eq!(get("AttributesFromGemLevel"), 144.0);
    // "+25 por atributo exigido, dobrado em gem de um atributo só", contando skills e supports (padrão desde 2026-12-24):
    // Str = Sunder 50 + Infernal Cry 50 + Rage III 50; Dex = Rapid Attacks II 50; Int = Feeding Frenzy II 50.
    assert_eq!(get("StrFromSocketedGems"), 150.0);
    assert_eq!(get("DexFromSocketedGems"), 50.0);
    assert_eq!(get("IntFromSocketedGems"), 50.0);
    // Painel do autor (2026-12-23): Dexterity 208 e Intelligence 208 = 144 (gem 24) + 14 (Crown of Eyes) + 50.
    assert_eq!(get("Dex"), 208.0);
    assert_eq!(get("Int"), 208.0);
    assert_eq!(get("StrFromItems"), 231.0);
    assert_eq!(get("DexFromItems"), 14.0);
    assert_eq!(get("IntFromItems"), 14.0);
    // Irongrasp sozinho: +100 (linha do unique) + 24 (runa).
    assert_eq!(base_sum(&env, "Str", "Item:Body Armour"), 124.0);
    // Str = gem 144 + gems 150 + itens 231 + Str do dono (Sturdy Ally) + base desconhecida (0). Aqui só rodam os
    // módulos de minion: o Str do dono não foi calculado e a parcela dele é 0.
    assert_eq!(get("Str"), 525.0 + env.get(id, StatId::of("StrFromOwner")).unwrap_or(0.0));
    assert_eq!(get("Toughness"), 104.0);
    assert!(env.get(id, StatId::of("Life")).is_none(), "sem base de monstro não há Life");
}

#[test]
fn squire_gear_interactions_reach_the_actor() {
    let env = squire();
    let a = env.actor(env.minions[0]);
    // "5 to 10 Added Attack Fire Damage per 25 Strength": uma linha por arma, lendo o Str do próprio Squire.
    for (stat, value) in [("FireMin", 5.0), ("FireMax", 10.0)] {
        let lines: Vec<_> = a.mods.list(StatId::of(stat)).iter().filter(|m| m.source.starts_with("Item:Weapon")).collect();
        assert_eq!(lines.len(), 2);
        for m in lines {
            let per = m.per.as_ref().unwrap();
            assert_eq!((m.value, per.stat, per.div), (value, StatId::of("Str"), 25.0));
        }
    }
    assert_eq!(base_sum(&env, "FireDamageConvertToCold", "Item:Gloves"), 100.0);
    assert!(a.conditions.contains(&StatId::of("DualWielding")));
    assert!(a.conditions.contains(&StatId::of("UsingMace")));
    // O que foi lido e não entra na conta tem "Squire:" na fonte.
    let noted = |what: &str| env.unmodelled.iter().any(|u| u.source.starts_with("Squire:") && u.what.contains(what));
    // A linha da Crown of Eyes agora é aplicada (`squire::before_skills`): não fica mais anotada, e o Iron Will
    // (1% increased Spell Damage per 2 Strength) ganha uma cópia para ataques.
    assert!(!noted("Increases and Reductions to Spell damage also apply to Attacks"));
    let id = env.minions[0];
    assert_eq!(env.get(id, StatId::of("SpellDamageAppliesToAttacks")), Some(100.0));
    assert_eq!(env.get(id, StatId::of("SpellDamageModsCopiedToAttacks")), Some(1.0));
    // Todas as skills que ele pode usar são calculadas; o ganho do Infernal Cry sai dos dados da gem.
    assert_eq!(env.get(id, StatId::of("SkillCount")), Some(2.0));
    assert_eq!(env.get(id, StatId::of("SquireDifferentSkills")), Some(2.0));
    assert_eq!(env.get(id, StatId::of("InfernalCryGainAsFire")), Some(58.0));
    assert!(env.get(id, StatId::of("Skill1:TotalDPS")).is_some_and(|v| v > 0.0));
    // Rage e Infernal Cry sem a config: nada aplicado, com aviso.
    assert!(noted("config squireRage"));
    assert!(noted("config squireInfernalCryUptime"));
    // "Grants Skill" virou modificador (parte Buffs); no Squire a regra da skill o recusa e fica anotado.
    assert!(noted("o Squire não usa skills de equipamento"));
    assert!(noted("pendente de teste no jogo"));
}

#[test]
fn squire_life_follows_the_base_parameter() {
    // Com a base informada (aqui um número de teste, não do jogo), a conta de Life roda: o Irongrasp dá Iron Will e
    // Iron Grip, que no PoB tiram o bônus de Life do Strength, e os "increased maximum Life" viram Toughness.
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let data = Arc::new(GameData::load(&root.join("gamedata/1.0")).unwrap());
    let text = std::fs::read_to_string(root.join("oracle/cases/50-minion-squire-real.json")).unwrap();
    let cases: serde_json::Value = serde_json::from_str(&text).unwrap();
    let mut build: Build = serde_json::from_value(cases[0]["build"].clone()).unwrap();
    build.config.insert("squireBaseLife".into(), serde_json::json!(1000));
    let mut env = calc_core::build_env(data, build).unwrap();
    calc_core::Pipeline::new(calc_minion::modules()).unwrap().run(&mut env);
    assert_eq!(env.get(env.minions[0], StatId::of("Life")), Some(1000.0));
}

fn squire_with(config: &[(&str, serde_json::Value)]) -> Env {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let data = Arc::new(GameData::load(&root.join("gamedata/1.0")).unwrap());
    let text = std::fs::read_to_string(root.join("oracle/cases/50-minion-squire-real.json")).unwrap();
    let cases: serde_json::Value = serde_json::from_str(&text).unwrap();
    let mut build: Build = serde_json::from_value(cases[0]["build"].clone()).unwrap();
    for (k, v) in config {
        build.config.insert((*k).into(), v.clone());
    }
    let mut env = calc_core::build_env(data, build).unwrap();
    calc_core::Pipeline::new(calc_minion::modules()).unwrap().run(&mut env);
    env
}

#[test]
fn squire_supports_can_be_left_out_of_the_socketed_gem_attributes() {
    // A leitura alternativa do painel (supports não contam; 50 de base por atributo) continua reproduzível pela config.
    let env = squire_with(&[
        ("squireSupportGemsGiveAttributes", serde_json::json!(false)),
        ("squireBaseDex", serde_json::json!(50)),
        ("squireBaseInt", serde_json::json!(50)),
    ]);
    let id = env.minions[0];
    let get = |name: &str| env.get(id, StatId::of(name)).unwrap();
    assert_eq!(get("StrFromSocketedGems"), 100.0);
    assert_eq!(get("DexFromSocketedGems"), 0.0);
    assert_eq!(get("IntFromSocketedGems"), 0.0);
    assert_eq!(get("Dex"), 208.0);
    assert_eq!(get("Int"), 208.0);
}

#[test]
fn squire_combined_dps_is_per_second() {
    // A Sunder tem `base_skill_show_average_damage_instead_of_dps`; no Squire, que usa a skill sem parar, o motor mede
    // por segundo: CombinedDPS = (TotalDPS + TotalDotDPS) x cull x reserva, e não o dano de um uso (AverageDamage).
    let env = squire();
    let id = env.minions[0];
    let get = |name: &str| env.get(id, StatId::of(name)).unwrap();
    let expected = (get("TotalDPS") + get("TotalDotDPS")) * get("CullMultiplier") * get("ReservationDpsMultiplier");
    assert!(get("TotalDPS") > 0.0);
    assert!((get("CombinedDPS") - expected).abs() < 1e-6, "CombinedDPS {} x esperado {}", get("CombinedDPS"), expected);
    assert!((get("CombinedDPS") - get("AverageDamage")).abs() > 1.0, "CombinedDPS não pode ser o dano de um uso");
    assert!((get("Skill1:CombinedDPS") - get("CombinedDPS")).abs() < 1e-6);
    // O grupo (um Squire só) segue a mesma regra.
    assert!((get("PackCombinedDPS") - get("CombinedDPS")).abs() < 1e-6);
    // O Infernal Cry (skill 2) é um warcry: tem tempo de uso (0,8 s de base de todo ator) e não sai com tempo zero.
    assert!(get("Skill2:Speed").is_finite() && get("Skill2:Speed") > 0.0);
}
