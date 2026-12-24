//! Fully Broken Armour no minion. O PoB 0.27.0 soma o efeito duas vezes nele (o trecho roda em `doActorMisc` do jogador
//! e do minion, no mesmo inimigo), por isso o gabarito aqui é a regra: Armour 0 e 25% increased Physical Damage taken,
//! uma vez, sobre o mesmo minion contra um inimigo com Armour 0 (caso `alvo-armadura-zero-minion`, conferido no PoB).
use calc_core::{Build, GameData};
use std::path::Path;
use std::sync::Arc;

fn dps(data: &Arc<GameData>, config: serde_json::Value) -> f64 {
    let build: Build = serde_json::from_value(serde_json::json!({
        "class": "Witch", "level": 70, "skills": [{"gems": [{"name": "Skeletal Warrior", "level": 14}]}],
        "mods": [{"stat": "Spirit", "kind": "base", "value": 300, "source": "Custom"}], "config": config,
    }))
    .unwrap();
    let pipeline = calc_engine::pipeline().unwrap();
    let calc = calc_engine::calculate(data.clone(), build, &pipeline).unwrap();
    calc.minions()[0].2["TotalDPS"]
}

#[test]
fn broken_armour_counts_once_for_minions() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let data = Arc::new(GameData::load(&root.join("gamedata/1.0")).unwrap());
    for boss in ["None", "Boss", "Pinnacle"] {
        let bare = dps(&data, serde_json::json!({"enemyIsBoss": boss, "enemyArmour": 0}));
        let broken = dps(&data, serde_json::json!({"enemyIsBoss": boss, "conditionEnemyArmourBroken": true}));
        assert!(bare > 0.0);
        assert!((broken / bare - 1.25).abs() < 0.005, "{boss}: {broken} / {bare}");
        // Sundered Armour: mais 25%, somados ao da quebra; sozinha, sem a armadura quebrada, não faz nada.
        let sundered = dps(&data, serde_json::json!({"enemyIsBoss": boss, "conditionEnemyArmourBroken": true, "conditionEnemyArmourSundered": true}));
        assert!((sundered / bare - 1.5).abs() < 0.005, "{boss}: {sundered} / {bare}");
        let whole = dps(&data, serde_json::json!({"enemyIsBoss": boss}));
        let alone = dps(&data, serde_json::json!({"enemyIsBoss": boss, "conditionEnemyArmourSundered": true}));
        assert_eq!(whole, alone);
    }
}
