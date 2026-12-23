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
    assert_eq!(get("StrFromSocketedGems"), 100.0);
    assert_eq!(get("StrFromItems"), 231.0);
    assert_eq!(get("DexFromItems"), 14.0);
    assert_eq!(get("IntFromItems"), 14.0);
    // Irongrasp sozinho: +100 (linha do unique) + 24 (runa).
    assert_eq!(base_sum(&env, "Str", "Item:Body Armour"), 124.0);
    // Str = gem 144 + gems 100 + itens 231 + Str do dono (Sturdy Ally) + base desconhecida (0). Aqui só rodam os
    // módulos de minion: o Str do dono não foi calculado e a parcela dele é 0.
    assert_eq!(get("Str"), 475.0 + env.get(id, StatId::of("StrFromOwner")).unwrap_or(0.0));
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
