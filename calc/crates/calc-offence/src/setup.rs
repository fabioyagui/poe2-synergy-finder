//! O que o jogador e o inimigo têm de ataque antes de árvore e itens, e o módulo que calcula a skill principal.
//! Porta o trecho de ataque de `calcs.initEnv` (PoB `Modules/CalcSetup.lua`: accuracy por nível, bônus de crítico),
//! a accuracy por Dexterity de `Modules/CalcPerform.lua` e os valores que o PoB põe na config pelo tipo de inimigo
//! (`Modules/ConfigOptions.lua`, opção `enemyIsBoss` e as de resistência, armadura e evasão do inimigo).
use crate::db::{cfg_num, cfg_str, misc, round};
use crate::calc_skill;
use calc_core::{stat, ActorId, ActorKind, Cond, Env, Mod, ModKind, Module, StatId};

/// Tipo de inimigo da config (`enemyIsBoss`). O padrão do PoB é "Pinnacle".
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Boss {
    None,
    Boss,
    Pinnacle,
    Uber,
}

pub fn boss(env: &Env) -> Boss {
    match cfg_str(env, "enemyIsBoss") {
        Some("None") => Boss::None,
        Some("Boss") => Boss::Boss,
        Some("Uber") => Boss::Uber,
        _ => Boss::Pinnacle,
    }
}

/// `env.enemyLevel` do PoB: a mesma regra da parte Defesas (`calc-defence`, `inherent::enemy_level`): a config,
/// senão o nível do personagem para None/Boss e 82 para Pinnacle/Uber, até `MaxEnemyLevel`.
pub fn enemy_level(env: &Env) -> u32 {
    // Regra única no núcleo (`Env::enemy_level`), para Defesa e Ataque não divergirem.
    env.enemy_level()
}

fn base(stat: calc_core::StatId, value: f64, source: &str) -> Mod {
    Mod::new(stat, ModKind::Base, value, source)
}

/// Modificadores inerentes de ataque do jogador e as defesas do inimigo da config.
pub struct Inherent;

impl Module for Inherent {
    fn name(&self) -> &'static str {
        "offence-inherent"
    }
    fn writes(&self) -> &'static [&'static str] {
        &[]
    }
    fn setup(&self, env: &mut Env) {
        let player = env.player;
        let level = env.actor(player).level as f64;
        let per_level = env.data.constant("accuracy_rating_per_level").unwrap_or(6.0);
        let crit_bonus = env.data.constant("base_critical_hit_damage_bonus").unwrap_or(100.0);
        // CalcSetup.lua: Accuracy por nível com base -6 (o nível 1 não dá nada), bônus de crítico e teto de crítico.
        env.add_mod(player, base(stat!("Accuracy"), per_level * level - per_level, "Base"));
        env.add_mod(player, base(stat!("CritMultiplier"), crit_bonus, "Base"));
        env.add_mod(player, base(stat!("CritChanceCap"), 100.0, "Base"));
        // CalcSetup.lua (calcs.initModDB): Shock e Chill de base quando o inimigo está Shocked / Chilled; quem resolve
        // o efeito é `exposure::ailments`.
        let shock = env.data.game_constant("BaseShockMagnitude").unwrap_or(20.0);
        env.add_mod(player, base(stat!("ShockStacksMax"), 1.0, "Base"));
        env.add_mod(player, base(stat!("ChillStacksMax"), 1.0, "Base"));
        for (name, value, cond) in [("ShockBase", shock, "Shocked"), ("ChillBase", 30.0, "Chilled")] {
            let mut m = base(StatId::of(name), value, "Base");
            m.when.push(Cond::EnemyFlag(StatId::of(cond)));
            env.add_mod(player, m);
        }

        // CalcSetup.lua (initEnv): acúmulo de Heavy Stun do dano físico e do golpe melee, Cold não acumula Heavy
        // Stun, Bleed em dobro contra inimigo em movimento.
        for (stat, key, flag) in [
            (stat!("PhysicalHeavyStunBuildup"), "physical_hit_damage_stun_multiplier_+%_final_from_ot", None),
            (stat!("EnemyHeavyStunBuildup"), "melee_hit_damage_stun_multiplier_+%_final_from_ot", Some("Melee")),
        ] {
            match env.data.constant(key) {
                Some(v) => {
                    let mut m = Mod::new(stat, ModKind::More, v, "Base");
                    m.when.extend(flag.map(|f| Cond::ModFlag(f.to_string())));
                    env.add_mod(player, m);
                }
                None => env.note_unmodelled("Base", &format!("{key}: constante fora dos dados")),
            }
        }
        // CalcSetup.lua, calcs.initModDB: Rage máxima de base.
        env.add_mod(player, base(stat!("MaximumRage"), misc(env, "BaseMaximumRage", 30.0), "Base"));
        // CalcSetup.lua, calcs.initModDB: raio de presença.
        if let Some(v) = env.data.constant("base_presence_radius") {
            env.add_mod(player, base(stat!("PresenceRadius"), v, "Base"));
        }
        // CalcSetup.lua, calcs.initModDB: tempos de base de warcry, totem e ballista.
        env.add_mod(player, base(stat!("WarcryCastTime"), 0.8, "Base"));
        env.add_mod(player, base(stat!("TotemPlacementTime"), 0.6, "Base"));
        env.add_mod(player, base(stat!("BallistaPlacementTime"), 0.35, "Base"));
        // CalcSetup.lua, calcs.initModDB: `modDB:NewMod("Multiplier:DemonFlameMaximum", "BASE", 10, "Base")`.
        env.add_mod(player, base(stat!("Multiplier:DemonFlameMaximum"), 10.0, "Base"));
        let mut dazed = Mod::new(stat!("HeavyStunBuildup"), ModKind::More, 50.0, "Base");
        dazed.when.push(Cond::Flag(stat!("Dazed")));
        env.add_mod(player, dazed);
        env.add_mod(player, Mod::new(stat!("ColdCannotHeavyStun"), ModKind::Flag, 1.0, "Base"));
        let mut moving = Mod::new(stat!("AilmentMagnitude"), ModKind::More, 100.0, "Base");
        moving.when = vec![
            Cond::Keyword("Bleed".to_string()),
            Cond::Any(vec![Cond::EnemyFlag(stat!("Moving")), Cond::EnemyFlag(stat!("BleedAggravated"))]),
            Cond::Not(Box::new(Cond::Flag(stat!("NoExtraBleedDamageToMovingEnemy")))),
        ];
        env.add_mod(player, moving);

        // Opções da aba Configuration (ConfigOptions.lua), das que nenhum trecho do motor lê à mão.
        crate::config::apply(env);
        // ConfigOptions.lua, `multiplierArmourBreak`: com um valor de quebra digitado a armadura não está toda quebrada.
        if cfg_num(env, "multiplierArmourBreak").is_some_and(|v| v >= 1.0) {
            let enemy = env.enemy;
            let conditions = &mut env.actor_mut(enemy).conditions;
            conditions.remove(&stat!("ArmourFullyBroken"));
            conditions.remove(&stat!("ArmourBrokenBelowZeroMax"));
        }

        // Inimigo: o que a config dá, senão o que o PoB sugere pelo tipo de inimigo.
        let enemy = env.enemy;
        let kind = boss(env);
        // ConfigOptions.lua, `enemyIsBoss`: raridade (Culling Strike) e limiar de poise do chefe.
        if kind != Boss::None {
            let conditions = &mut env.actor_mut(enemy).conditions;
            conditions.insert(stat!("Unique"));
            conditions.insert(stat!("RareOrUnique"));
            if kind != Boss::Boss {
                conditions.insert(stat!("PinnacleBoss"));
            }
            for v in [500.0, if kind == Boss::Boss { 213.0 } else { 838.0 }] {
                env.add_mod(enemy, Mod::new(stat!("PoiseThreshold"), ModKind::More, v, "Config"));
            }
            // "MonsterUnique14" e vizinhos: metade do efeito de Exposure e de Slow (a parte da curse está em `calc-buffs`).
            for halved in [stat!("ExposureEffectOnSelf"), stat!("SlowEffectOnSelf")] {
                env.add_mod(enemy, Mod::new(halved, ModKind::More, -50.0, "Unique"));
            }
        } else if env.build.config.get("conditionEnemyRareOrUnique").and_then(|v| v.as_bool()) == Some(true) {
            env.actor_mut(enemy).conditions.insert(stat!("RareOrUnique"));
        }
        let lvl = enemy_level(env);
        let (ele, chaos) = match kind {
            Boss::None => (0.0, 0.0),
            Boss::Boss => (30.0, 0.0),
            Boss::Pinnacle | Boss::Uber => (50.0, 0.0),
        };
        for (key, stat, default) in [
            ("enemyFireResist", stat!("FireResist"), ele),
            ("enemyColdResist", stat!("ColdResist"), ele),
            ("enemyLightningResist", stat!("LightningResist"), ele),
            ("enemyChaosResist", stat!("ChaosResist"), chaos),
        ] {
            let v = cfg_num(env, key).unwrap_or(default);
            if v != 0.0 {
                env.add_mod(enemy, base(stat, v, "EnemyConfig"));
            }
        }
        let mean = |env: &Env, key: &str| env.data.skillstatmap.boss_stats.get(key).copied();
        let (armour_mult, evasion_mult) = match kind {
            Boss::None | Boss::Boss => (Some(100.0), Some(100.0)),
            Boss::Pinnacle => (mean(env, "PinnacleArmourMean"), mean(env, "PinnacleEvasionMean")),
            Boss::Uber => (mean(env, "UberArmourMean"), mean(env, "UberEvasionMean")),
        };
        for (key, table, stat, mult) in [
            ("enemyArmour", "armour", stat!("Armour"), armour_mult),
            ("enemyEvasion", "evasion", stat!("Evasion"), evasion_mult),
        ] {
            let v = match (cfg_num(env, key), env.data.monster.at_level(table, lvl), mult) {
                (Some(v), _, _) => Some(v),
                (None, Some(t), Some(m)) => Some(if m == 100.0 { t } else { round(t * m / 100.0) }),
                _ => None,
            };
            match v {
                Some(v) => env.add_mod(enemy, base(stat, v, "Config")),
                None => env.note_unmodelled("Config", &format!("{key}: sem valor na config e sem a tabela do PoB nos dados")),
            }
        }
        if let Some(v) = cfg_num(env, "enemyPhysicalReduction") {
            env.add_mod(enemy, base(stat!("PhysicalDamageReduction"), v, "EnemyConfig"));
        }
        if let Some(v) = cfg_num(env, "enemyBlockChance") {
            env.add_mod(enemy, base(stat!("BlockChance"), v, "Config"));
        }
        if kind == Boss::Uber {
            env.add_mod(enemy, Mod::new(stat!("DamageTaken"), ModKind::More, -70.0, "Config"));
        }
    }
    fn run(&self, env: &mut Env, actor: ActorId) {
        if actor == env.player {
            crate::exposure::presence(env, actor);
        }
    }
}

/// A skill principal do jogador: `build.skills[build.main.group]`, statSet `build.main.part`.
pub struct MainSkill;

impl Module for MainSkill {
    fn name(&self) -> &'static str {
        "offence-main-skill"
    }
    fn reads(&self) -> &'static [&'static str] {
        // `MovementSpeedMod` (acréscimo da parte Defesas, 2026-12-24): `MovementSpeedWhileUsingSkill` lê a saída do módulo
        // `movement`, que no PoB (`calcs.defence`) já rodou; declarado para a ordem não depender do acaso.
        &["Str", "Dex", "Int", "Life", "Mana", "MovementSpeedMod"]
    }
    fn writes(&self) -> &'static [&'static str] {
        // `MainSkillState` (acréscimo da parte Defesas, 2026-12-24): marca de ordem, sem valor. `primary-defences` e
        // `recovery` a leem para rodar depois da config tardia, de Rage e das cargas finais deste módulo.
        &["TotalDPS", "AverageDamage", "AverageHit", "Speed", "CritChance", "CritMultiplier", "HitChance", "ManaCost", "MainSkillState"]
    }
    fn applies_to(&self, kind: ActorKind) -> bool {
        kind == ActorKind::Player
    }
    fn setup(&self, env: &mut Env) {
        // Tipos, flags e palavras-chave da skill principal ficam no ambiente para quem consulta fora desta parte.
        let build = env.build.clone();
        if let Some(group) = main_group(&build) {
            let skill = crate::skill::build_main_skill(env, env.player, group, build.main.part.max(1));
            if !skill.id.is_empty() {
                env.skill_types = (*skill.types).clone();
            }
        }
    }
    fn run(&self, env: &mut Env, actor: ActorId) {
        let build = env.build.clone();
        // Opções da config que dependem de Life ou de outra condição (segunda passada). Antes da saída sem skill
        // principal (Defesa 2, 2026-12-23): `inDemonForm`/`demonFormStacks` valem para a defesa (LifeDegen) mesmo
        // sem skill selecionada.
        crate::config::apply_late(env);
        // `Condition:Burning` com a condição Ignited (PoB `CalcSetup.lua`, `calcs.initModDB`: mod base de todo ator).
        for who in [env.player, env.enemy] {
            if env.actor(who).conditions.contains(&StatId::of("Ignited")) {
                env.actor_mut(who).conditions.insert(StatId::of("Burning"));
            }
        }
        // Rage (CalcPerform.lua, doActorMisc): depois da config, antes de montar a skill.
        crate::rage::apply(env, actor);
        crate::exposure::debuffs(env, actor);
        let group = match main_group(&build) {
            Some(g) => g,
            None => {
                if crate::exposure::waits_for_armour(env) {
                    return;
                }
                // Sem skill do jogador (só um companion): o Shock e o Chill da config valem mesmo assim.
                crate::exposure::ailments(env, actor, &crate::skill::ActiveSkill::default());
                return;
            }
        };
        // CalcPerform.lua: accuracy por Dexterity (depois dos atributos, por isso aqui e não no setup).
        // "Add attribute bonuses": `NoAttributeBonuses`, `NoDexterityAttributeBonuses` e `NoDexBonusToAccuracy` tiram
        // o bônus; `DexAccBonusOverride` troca o valor por ponto (acréscimo da parte Ataque 4, 2026-12-24).
        let no_dex_accuracy = [stat!("NoAttributeBonuses"), stat!("NoDexterityAttributeBonuses"), stat!("NoDexBonusToAccuracy")]
            .iter()
            .any(|f| env.flag(actor, *f));
        if let (Some(dex), false) = (env.get(actor, stat!("Dex")), no_dex_accuracy) {
            let over = env.actor(actor).mods.override_value(stat!("DexAccBonusOverride"), &env.query(actor));
            let per_dex = over.unwrap_or_else(|| misc(env, "AccuracyPerDexBase", 6.0));
            // `inherentAttributeMultiplier` (Enhanced Effectiveness do Gemling); acréscimo da parte Núcleo, 2026-12-23.
            let doubled = if env.flag(actor, stat!("DoubledInherentAttributeBonuses")) { 2.0 } else { 1.0 };
            env.add_mod(actor, base(stat!("Accuracy"), dex * per_dex * doubled, "Dexterity"));
        }
        // Ordem dos módulos: `primary-defences` escreve `<Defesa>OnWeapon 2` depois deste módulo, mas as skills de
        // escudo leem esse valor (`PerStat`: dano por 15 de armour do escudo). No PoB `calcs.defence` roda antes de
        // `calcs.offence`. O valor de uma peça que não é o corpo é a base da peça (`Gear:<slot>:<Defesa>`), a mesma
        // conta de `calc-defence/src/primary.rs::gear_totals`; aqui só é adiantado quando ainda não foi escrito.
        for name in ["Armour", "Evasion", "EnergyShield"] {
            let out = StatId::fmt(format_args!("{name}OnWeapon 2"));
            if env.get(actor, out).is_none() {
                let v = env.sum(actor, StatId::fmt(format_args!("Gear:Weapon 2:{name}")), ModKind::Base);
                if v > 0.0 {
                    env.set(actor, out, v);
                }
            }
        }
        let mut skill = crate::skill::build_main_skill(env, actor, group, build.main.part.max(1));
        // CalcPerform.lua, "calculate Gem Level of MainSkill".
        if let Some(level) = skill.gem_level {
            env.set(actor, stat!("GemLevel"), level);
        }
        if crate::exposure::waits_for_armour(env) {
            // Exposure pela Armour do jogador: `offence-trigger` termina daqui depois das defesas. As cargas ficam
            // prontas antes, porque as defesas as leem.
            crate::charges::apply_charges(env, actor, Some(&skill));
            return;
        }
        // Exposure do inimigo (CalcPerform.lua, antes de calcs.offence).
        crate::exposure::apply(env, actor, &skill);
        // Shock e Chill do inimigo (CalcPerform.lua, "apply the strongest non-damaging ailments").
        crate::exposure::ailments(env, actor, &skill);
        // Gancho da parte Gatilhos (calcs.triggers): taxa de uso de uma skill disparada por meta gem de Energy.
        let trigger = crate::trigger::resolve(env, actor, &mut skill, false);
        // doActorCharges: a conta final das cargas, com o `skillCfg` da skill principal.
        crate::charges::apply_charges(env, actor, Some(&skill));
        if trigger.deferred {
            // Energy que vem da defesa do jogador: o módulo `offence-trigger` calcula a skill depois da defesa.
            return;
        }
        let mut out = calc_skill(env, actor, &skill);
        trigger.finish(&mut out);
        out.apply(env, actor);
    }
}

fn main_group(build: &calc_core::Build) -> Option<&calc_core::SkillGroup> {
    let index = build.main.group.max(1) as usize - 1;
    build.skills.get(index)
}
