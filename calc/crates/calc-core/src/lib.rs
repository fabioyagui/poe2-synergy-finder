//! Contrato do motor: tipos que todas as partes compartilham. Mudar aqui exige combinar (CONTRATO.md).
mod build;
mod data;
mod env;
pub mod fast;
mod itemmap;
mod modifier;
mod module;
mod pobdata;
pub mod readlog;
mod setup;
mod stat;

pub use build::{Build, Companion, FullDpsGroup, Gem, Item, MainSkill, MinionChoice, SkillGroup};
pub use data::{
    CharacterData, ClassData, GameData, MonsterData, PassiveNode, SkillStatMapData, StatLine, StatMapEntry,
};
pub use env::{Actor, ActorId, ActorKind, Env, Unmodelled};
pub use itemmap::{ItemMap, ItemMapEntry, JewelRadius, JewelRadiusData, UnarmedWeapon, WeaponTypeInfo};
pub use modifier::{Cond, Mod, ModDb, ModKind, Per, PercentOf, Query, Scale, Target};
pub use pobdata::{
    gem_actives, resolve_part,
    ArmourBase, CharmBase, CostType, FlaskBase, GemData, ItemBase, ItemMod, ItemReq, ItemsData, Minion, MinionsData, PobMod,
    Rune, RuneBonded, RuneSlot, Skill, SkillLevel, SkillStat, SkillStatMap, SkillTexts, SkillsData, StatSet,
    StatSetLevel, StatText, StatTextScope, StatTextVariant, WeaponBase,
};
pub use module::{Module, Pipeline};
pub use setup::{build_env, scale_mod, small_passive_effect, tree_node_mods, NodeJewelEffect, NodeMods};
pub use stat::StatId;

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fast::FastSet as HashSet;

    fn q<'a>(c: &'a crate::fast::FastSet<StatId>, t: &'a HashSet<String>, o: &'a crate::fast::FastMap<StatId, f64>) -> Query<'a> {
        // Sem cálculo de skill em curso e sem inimigo: conjuntos vazios que vivem o programa todo.
        static NAMES: std::sync::OnceLock<HashSet<String>> = std::sync::OnceLock::new();
        static IDS: std::sync::OnceLock<crate::fast::FastSet<StatId>> = std::sync::OnceLock::new();
        let names = NAMES.get_or_init(HashSet::default);
        Query { conditions: c, skill_types: t, output: o, flags: names, keywords: names, enemy_conditions: IDS.get_or_init(HashSet::default) }
    }

    #[test]
    fn flags_keywords_any_and_enemy_conditions() {
        let dmg = StatId::of("Damage");
        let shocked = StatId::of("Shocked");
        let mut db = ModDb::default();
        let mut attack = Mod::new(dmg, ModKind::Inc, 10.0, "a");
        attack.when = vec![Cond::ModFlag("Attack".into()), Cond::ModFlag("Melee".into())];
        let mut element = Mod::new(dmg, ModKind::Inc, 20.0, "b");
        element.when = vec![Cond::Any(vec![Cond::Keyword("Fire".into()), Cond::Keyword("Cold".into())])];
        let mut enemy = Mod::new(dmg, ModKind::Inc, 40.0, "c");
        enemy.when = vec![Cond::EnemyFlag(shocked)];
        db.extend([attack, element, enemy]);
        let (c, t, o): (crate::fast::FastSet<StatId>, HashSet<String>, crate::fast::FastMap<StatId, f64>) = Default::default();
        // Fora do cálculo de uma skill nenhum modificador com flag vale (PoB sem cfg).
        assert_eq!(db.sum(dmg, ModKind::Inc, &q(&c, &t, &o)), 0.0);
        let flags: HashSet<String> = ["Attack", "Melee", "Hit"].iter().map(|s| s.to_string()).collect();
        let keywords: HashSet<String> = ["Cold".to_string()].into_iter().collect();
        let enemy_conditions: crate::fast::FastSet<StatId> = [shocked].into_iter().collect();
        let full = Query { conditions: &c, skill_types: &t, output: &o, flags: &flags, keywords: &keywords, enemy_conditions: &enemy_conditions };
        assert_eq!(db.sum(dmg, ModKind::Inc, &full), 70.0);
        let only_attack: HashSet<String> = ["Attack".to_string()].into_iter().collect();
        let part = Query { conditions: &c, skill_types: &t, output: &o, flags: &only_attack, keywords: &keywords, enemy_conditions: &c };
        assert_eq!(db.sum(dmg, ModKind::Inc, &part), 20.0);
    }

    #[test]
    fn targeted_mods_stay_out_of_the_owner() {
        let life = StatId::of("Life");
        let mut db = ModDb::default();
        let mut minion = Mod::new(life, ModKind::Inc, 30.0, "Tree:1");
        minion.target = Target::Minion;
        db.extend([Mod::new(life, ModKind::Base, 100.0, "Base"), minion]);
        let (c, t, o) = Default::default();
        assert_eq!(db.total(life, &q(&c, &t, &o)), 100.0);
        let given: Vec<&Mod> = db.for_target(Target::Minion).collect();
        assert_eq!((given.len(), given[0].value), (1, 30.0));
        assert_eq!(db.for_target(Target::Enemy).count(), 0);
        let json = r#"{"stat":"Life","kind":"inc","value":5,"target":"minion","when":[{"any":[{"flag":"A"},{"not":{"enemy_flag":"B"}}]},{"mod_flag":"Attack"},{"keyword":"Fire"}]}"#;
        let m: Mod = serde_json::from_str(json).unwrap();
        assert_eq!(m.target, Target::Minion);
        assert_eq!(m.when.len(), 3);
        assert_eq!(serde_json::from_str::<Mod>(r#"{"stat":"Life","kind":"inc"}"#).unwrap().target, Target::Own);
    }

    fn tree_data() -> std::sync::Arc<GameData> {
        let character = r#"{"constants":{"base_life":10,"life_per_level":1,"base_mana":10,"mana_per_level":1},
            "classes":[{"name":"Monk","id":10,"base_str":7,"base_dex":11,"base_int":11,"ascendancies":["Invoker"]}]}"#;
        let passives = r#"[
            {"id":1,"name":"Life","stats":[{"id":"maximum_life_+%","value":8,"text":"8% increased maximum Life"}]},
            {"id":2,"name":"Attribute","kind":"attribute","stats":[],
             "options":{"Str":[{"id":"base_strength","value":5}],"Int":[{"id":"base_intelligence","value":5}]}},
            {"id":3,"name":"Texto","stats":[{"id":"","value":1,"text":"  +12 to  Strength "},{"id":"","value":1,"text":"Does something odd"}]},
            {"id":4,"name":"Troca","stats":[{"id":"base_strength","value":1}],"options":{"Monk":[{"id":"base_strength","value":20}]}},
            {"id":5,"name":"Minions","stats":[{"id":"minion_maximum_life_+%","value":10}]}]"#;
        let statmap = r#"{"maximum_life_+%":[{"stat":"Life","kind":"inc","origem":"stat_id"}],
            "base_strength":[{"stat":"Str","kind":"base"}],"base_intelligence":[{"stat":"Int","kind":"base"}],
            "texto:+12 to strength":[{"stat":"Str","kind":"base","mult":12,"origem":"texto"}],
            "minion_maximum_life_+%":[{"stat":"Life","kind":"inc","target":"minion"}]}"#;
        let parts = [("character.json", character), ("passives.json", passives), ("statmap.json", statmap)];
        std::sync::Arc::new(GameData::from_json_parts("teste", &parts).unwrap())
    }

    #[test]
    fn tree_nodes_compile_by_stat_id_text_and_options() {
        let data = tree_data();
        let mut build = Build { class: "Monk".into(), level: 1, passives: vec![1, 2, 3, 4, 5], ..Default::default() };
        let env = build_env(data.clone(), build.clone()).unwrap();
        let (str_, int, life) = (StatId::of("Str"), StatId::of("Int"), StatId::of("Life"));
        // 7 da classe + 12 pelo texto + 20 da opção do Monk; o nó de atributo sem escolha não dá nada.
        assert_eq!(env.total(env.player, str_), 39.0);
        assert_eq!(env.total(env.player, int), 11.0);
        // O "increased Life" dos minions fica guardado e não entra na Life do jogador.
        assert_eq!(env.sum(env.player, life, ModKind::Inc), 8.0);
        assert_eq!(env.actor(env.player).mods.for_target(Target::Minion).count(), 1);
        let what: Vec<&str> = env.unmodelled.iter().map(|u| u.what.as_str()).collect();
        assert_eq!(what, vec!["+5 to any Attribute sem escolha em attribute_choices", "Does something odd"]);

        build.attribute_choices.insert(2, "Int".into());
        build.class = "Monk".into();
        let env = build_env(data, build).unwrap();
        assert_eq!(env.total(env.player, int), 16.0);
        assert_eq!(env.unmodelled.len(), 1);
    }

    #[test]
    fn total_is_base_times_inc_times_more() {
        let life = StatId::of("Life");
        let mut db = ModDb::default();
        db.extend([
            Mod::new(life, ModKind::Base, 100.0, "a"),
            Mod::new(life, ModKind::Inc, 20.0, "b"),
            Mod::new(life, ModKind::Inc, 30.0, "c"),
            Mod::new(life, ModKind::More, 10.0, "d"),
            Mod::new(life, ModKind::More, -50.0, "e"),
        ]);
        let (c, t, o) = Default::default();
        assert!((db.total(life, &q(&c, &t, &o)) - 100.0 * 1.5 * 1.1 * 0.5).abs() < 1e-9);
    }

    #[test]
    fn per_and_conditions() {
        let (life, strength, shocked) = (StatId::of("Life"), StatId::of("Str"), StatId::of("Shocked"));
        let mut db = ModDb::default();
        let mut per = Mod::new(life, ModKind::Base, 2.0, "Strength");
        per.per = Some(Per { stat: strength, div: 1.0, limit: None });
        let mut cond = Mod::new(life, ModKind::Base, 1000.0, "x");
        cond.when = vec![Cond::Flag(shocked)];
        db.extend([per, cond]);
        let (mut c, t, mut o): (crate::fast::FastSet<StatId>, HashSet<String>, crate::fast::FastMap<StatId, f64>) = Default::default();
        o.insert(strength, 15.0);
        assert_eq!(db.total(life, &q(&c, &t, &o)), 30.0);
        c.insert(shocked);
        assert_eq!(db.total(life, &q(&c, &t, &o)), 1030.0);
    }

    #[test]
    fn percent_stat_limit_total_and_stat_at_most() {
        let (stun, es, hits) = (StatId::of("StunThreshold"), StatId::of("EnergyShield"), StatId::of("Multiplier:Hits"));
        let mut db = ModDb::default();
        // "Add 12% of maximum Energy Shield to your Stun Threshold": ceil(1 × 333 × 12%) = 40.
        let mut pct = Mod::new(stun, ModKind::Base, 1.0, "a");
        pct.scale = Some(Scale { percent_of: Some(PercentOf { stats: vec![es], percent: 12.0, floor: false, limit: None }), limit_total: None });
        // 3 por contador, teto do total em 10 (limitTotal): 4 contadores dariam 12.
        let mut capped = Mod::new(stun, ModKind::Inc, 3.0, "b");
        capped.per = Some(Per { stat: hits, div: 1.0, limit: None });
        capped.scale = Some(Scale { percent_of: None, limit_total: Some(10.0) });
        // Só vale com no máximo 2 no contador (`upper`).
        let mut upper = Mod::new(stun, ModKind::Base, 1000.0, "c");
        upper.when = vec![Cond::StatAtMost { stat: hits, value: 2.0 }];
        db.extend([pct, capped, upper]);
        let (c, t, mut o): (crate::fast::FastSet<StatId>, HashSet<String>, crate::fast::FastMap<StatId, f64>) = Default::default();
        o.insert(es, 333.0);
        o.insert(hits, 4.0);
        assert_eq!(db.sum(stun, ModKind::Base, &q(&c, &t, &o)), 40.0);
        assert_eq!(db.sum(stun, ModKind::Inc, &q(&c, &t, &o)), 10.0);
        o.insert(hits, 2.0);
        assert_eq!(db.sum(stun, ModKind::Base, &q(&c, &t, &o)), 1040.0);
        assert_eq!(db.sum(stun, ModKind::Inc, &q(&c, &t, &o)), 6.0);
        let json = r#"{"stat":"StunThreshold","kind":"base","value":1,"scale":{"percent_of":{"stats":["EnergyShield"],"percent":12}}}"#;
        let m: Mod = serde_json::from_str(json).unwrap();
        assert_eq!(m.scale.unwrap().percent_of.unwrap().percent, 12.0);
    }

    #[test]
    fn read_log_marks_stats_deliveries_and_condition_flags() {
        let (life, mana, cond) = (StatId::of("Life"), StatId::of("Mana"), StatId::of("Condition:RegistroTeste"));
        let mut db = ModDb::default();
        let mut gated = Mod::new(life, ModKind::Base, 5.0, "Tree:1");
        gated.when = vec![Cond::Flag(StatId::of("RegistroTeste"))];
        let mut minion = Mod::new(mana, ModKind::Inc, 30.0, "Tree:2");
        minion.target = Target::Minion;
        db.extend([gated, Mod::new(mana, ModKind::Base, 1.0, "Tree:3"), Mod::new(cond, ModKind::Flag, 1.0, "Tree:4"), minion]);
        let (c, t, o) = Default::default();
        let unread = |db: &ModDb| { let mut v: Vec<StatId> = db.unread().map(|(s, _)| s).collect(); v.sort(); v };
        let mut all = vec![life, mana, cond];
        all.sort();
        assert_eq!(unread(&db), all);
        // `peek` e `stats` não contam como leitura; `sum` conta, e a flag `Condition:` é lida por quem testa a condição.
        let _ = (db.peek(life), db.stats().count());
        assert_eq!(unread(&db).len(), 3);
        assert_eq!(db.sum(life, ModKind::Base, &q(&c, &t, &o)), 5.0);
        assert_eq!(unread(&db), vec![mana]);
        // Com alvo: só conta depois de entregue; a leitura do stat pelo dono não basta.
        let _ = db.total(mana, &q(&c, &t, &o));
        assert!(unread(&db).is_empty());
        assert_eq!(db.undelivered(Target::Minion).count(), 1);
        let _ = db.for_target(Target::Minion).count();
        assert_eq!(db.undelivered(Target::Minion).count(), 0);
        // A cópia começa com as mesmas marcas.
        assert!(db.clone().was_read(life));
    }

    #[test]
    fn more_is_rounded_to_two_places_like_pob() {
        let dmg = StatId::of("Damage");
        let mut db = ModDb::default();
        db.extend([Mod::new(dmg, ModKind::More, 15.0, "a"), Mod::new(dmg, ModKind::More, 15.0, "b"), Mod::new(dmg, ModKind::More, 7.0, "c")]);
        let (c, t, o) = Default::default();
        // 1.15 × 1.15 × 1.07 = 1.415075 -> 1.42 (ModDB:MoreInternal: round(modResult, 2)).
        assert_eq!(db.more(dmg, &q(&c, &t, &o)), 1.42);
    }

    struct M(&'static str, &'static [&'static str], &'static [&'static str]);
    impl Module for M {
        fn name(&self) -> &'static str {
            self.0
        }
        fn reads(&self) -> &'static [&'static str] {
            self.1
        }
        fn writes(&self) -> &'static [&'static str] {
            self.2
        }
        fn run(&self, _: &mut Env, _: ActorId) {}
    }

    #[test]
    fn pipeline_orders_writers_first_and_reports_cycles() {
        let p = Pipeline::new(vec![Box::new(M("pools", &["Str"], &["Life"])), Box::new(M("attr", &[], &["Str"]))]);
        assert_eq!(p.unwrap().names(), vec!["attr", "pools"]);
        let c = Pipeline::new(vec![Box::new(M("a", &["B"], &["A"])), Box::new(M("b", &["A"], &["B"]))]);
        assert!(c.is_err());
    }
}
