//! Regras 1.0 de Radiant Grief e Candlemaker ausentes no PoB 0.27.
use calc_core::{Build, GameData};
use serde_json::json;
use std::collections::BTreeMap;
use std::path::Path;
use std::sync::{Arc, OnceLock};

const GRIEF: &str = "Increases and Reductions to Light Radius also apply to Ignite Magnitude";
const CANDLE: &str = "Flammability Magnitude is doubled";

fn measure(skill: &str, helm: &str, gloves: &str, jewellery: bool) -> BTreeMap<String, f64> {
    static DATA: OnceLock<Arc<GameData>> = OnceLock::new();
    let data = DATA.get_or_init(|| {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../gamedata/1.0");
        Arc::new(GameData::load(&root).unwrap())
    });
    let mut raw = json!({
        "class":"Huntress", "ascendancy":"Ritualist", "level":46,
        "items":[
            {"slot":"Helmet","text":format!("Rarity: UNIQUE\nRadiant Grief\nLace Hood\n30% increased Light Radius\n{helm}")},
            {"slot":"Gloves","text":format!("Rarity: UNIQUE\nCandlemaker\nSombre Gloves\n65% increased Energy Shield\n{gloves}")},
            {"slot":"Amulet","text":"Rarity: UNIQUE\nBeacon of Azis\nSolar Amulet\n30% increased Light Radius"},
            {"slot":"Ring 1","text":"Rarity: RARE\nTest Ring\nRuby Ring\n+28 to maximum Life"}
        ],
        "skills":[{"gems":[{"name":skill, "level":3}]}],
        "main":{"group":1,"part":1}
    });
    if skill == "Radiance" {
        raw["skills"][0]["gems"].as_array_mut().unwrap().extend([
            json!({"name":"Magnified Area I","level":1}),
            json!({"name":"Searing Flame II","level":1}),
        ]);
    }
    if jewellery {
        raw["passives"] = json!([42017,34785,3223,7068]);
    }
    let build: Build = serde_json::from_value(raw).unwrap();
    let result = calc_engine::calculate(data.clone(), build, &calc_engine::pipeline().unwrap()).unwrap();
    for line in &result.env.unmodelled {
        for key in [GRIEF, CANDLE, "LightRadiusAppliesToIgniteMagnitude", "DoubleFlammabilityMagnitude",
                    "additive_modifiers_to_light_radius_also_apply_to_area_of_effect"] {
            assert!(!line.what.contains(key), "{}", line.what);
        }
    }
    result.player()
}

fn near(actual: f64, expected: f64) {
    assert!((actual - expected).abs() < 1e-8, "{actual} != {expected}");
}

#[test]
fn radiance_ignites_without_a_hit_and_converts_light_before_more() {
    let base = measure("Radiance", "", "", false);
    let full = measure("Radiance", &GRIEF.replace("also apply", "also\napply"), CANDLE, false);
    near(full["AverageHit"], 0.0);
    near(full["IgniteChancePerHit"], 100.0);
    near(full["CombinedDPS"], full["IgniteDPS"]);
    assert!(base["IgniteDPS"] > 0.0);
    near(full["IgniteDPS"] / base["IgniteDPS"], 1.6);
    near(full["IgniteMagnitudeEffect"], base["IgniteMagnitudeEffect"] * 1.6);
    // Magnified Area I soma 35% increased antes da raiz quadrada do raio.
    near(full["AreaOfEffectMod"], 1.60 + 0.35);
    near(full["AreaOfEffectRadiusMetres"], 3.3);
    let reduced = measure("Radiance", &format!("{GRIEF}\n20% reduced Light Radius"), "", false);
    near(reduced["AreaOfEffectMod"], 1.40 + 0.35);
    near(reduced["IgniteDPS"] / base["IgniteDPS"], 1.4);
}

#[test]
fn flammability_doubles_chance_only_and_area_conversion_is_local() {
    let base = measure("Fireball", "", "", false);
    let double = measure("Fireball", "", CANDLE, false);
    let both = measure("Fireball", GRIEF, CANDLE, false);
    assert!(base["IgniteChancePerHit"] > 0.0 && base["IgniteChancePerHit"] < 50.0);
    for key in ["IgniteChanceOnHit", "IgniteChanceOnCrit", "IgniteChancePerHit"] {
        near(double[key], base[key] * 2.0);
        near(both[key], double[key]);
    }
    near(double["IgniteMagnitudeEffect"], base["IgniteMagnitudeEffect"]);
    near(both["IgniteMagnitudeEffect"], base["IgniteMagnitudeEffect"] * 1.6);
    near(both["AverageHit"], base["AverageHit"]);
    assert_eq!(both.get("AreaOfEffectMod"), base.get("AreaOfEffectMod"));
}

#[test]
fn mystic_attunement_scales_jewellery_once() {
    let base = measure("Radiance", GRIEF, "", false);
    let boosted = measure("Radiance", GRIEF, "", true);
    // O amuleto passa de 30 a 37 e o elmo permanece em 30.
    near(boosted["AreaOfEffectMod"], 2.02);
    near(boosted["IgniteMagnitudeEffect"] / base["IgniteMagnitudeEffect"], 1.67 / 1.60);
    near(boosted["Life"] - base["Life"], 7.0);
}
