//! Os pontos únicos de ligação com as partes Itens e Ataque (interfaces em CONTRATO.md, seções "Itens" e "Ataque").
//!
//! - Itens: `calc_items::apply_items(env, actor, &items)` veste o ator: modificadores com fonte `Item:<slot>`, dados
//!   de arma em `Weapon1:*`/`Weapon2:*`, condições (`DualWielding`...).
//! - Ataque: `calc_offence::build_active_skill` + `calc_offence::calc_skill`. Aqui não há cálculo de dano: este
//!   arquivo só monta o que a skill precisa (a arma do monstro, a skill do monstro ou o grupo de gems do companion)
//!   e grava o resultado no ator. O `setup` marca no ator o que calcular; o módulo `minion-offence` calcula no `run`,
//!   depois dos atributos e dos mods do dono.
use crate::pools::READY;
use calc_core::{stat, ActorId, ActorKind, Cond, Env, Gem, Item, Mod, ModDb, ModKind, Module, SkillGroup, StatId};
use calc_offence::{build_active_skill, build_active_skill_for, calc_skill, WeaponData};

/// Condição no ator: o tipo do monstro (`minions.json`) de um minion comum.
pub const MINION_TYPE: &str = "MinionType:";
/// Saída no ator: índice em `build.companions` (+1) de um companion com equipamento.
pub const COMPANION: &str = "CompanionIndex";
/// Saída no ator: `CompanionSkillGroup<n>` = índice (+1) do grupo de gems da n-ésima skill que o companion pode usar.
pub const COMPANION_GROUP: &str = "CompanionSkillGroup";
/// Saída no ator: quantas skills o companion pode usar.
pub const COMPANION_COUNT: &str = "CompanionSkillCount";

/// Veste um ator. `prefix` entra na origem de tudo o que ficar sem modelo ("Squire: Item:Helmet").
pub fn apply_items(env: &mut Env, actor: ActorId, items: &[Item], prefix: &str) {
    let before = env.unmodelled.len();
    calc_items::apply_items(env, actor, items);
    for u in &mut env.unmodelled[before..] {
        u.source = format!("{prefix}{}", u.source);
    }
}

/// Marca o minion comum para o cálculo da skill dele (a primeira de `Minion::skill_list`).
pub fn minion_skills(env: &mut Env, actor: ActorId, kind: &str) {
    env.actor_mut(actor).conditions.insert(StatId::fmt(format_args!("{MINION_TYPE}{kind}")));
}

/// Marca o companion com equipamento: qual entrada de `build.companions` e quais grupos ele pode usar (índices).
/// Todos são calculados (`Skill<n>:*`); os campos do ator são os do primeiro.
pub fn companion_skills(env: &mut Env, actor: ActorId, companion: usize, groups: &[usize]) {
    env.set(actor, StatId::of(COMPANION), companion as f64 + 1.0);
    env.set(actor, StatId::of(COMPANION_COUNT), groups.len() as f64);
    for (n, g) in groups.iter().enumerate() {
        env.set(actor, StatId::fmt(format_args!("{COMPANION_GROUP}{}", n + 1)), *g as f64 + 1.0);
    }
}

/// Dano do minion pela API da parte Ataque.
pub struct MinionOffence;

impl Module for MinionOffence {
    fn name(&self) -> &'static str {
        "minion-offence"
    }
    fn reads(&self) -> &'static [&'static str] {
        &[READY, "Str", "Dex", "Int", "Life", "Mana", "MovementSpeedMod"]
    }
    fn writes(&self) -> &'static [&'static str] {
        &["TotalDPS", "AverageDamage", "AverageHit", "Speed", "CritChance", "HitChance"]
    }
    fn applies_to(&self, kind: ActorKind) -> bool {
        kind == ActorKind::Minion
    }
    fn run(&self, env: &mut Env, actor: ActorId) {
        let enemy_as_is = enemy_seen_from_owner(env);
        flame_link(env, actor);
        if let Some(index) = env.get(actor, StatId::of(COMPANION)) {
            companion(env, actor, index as usize - 1);
        } else {
            let kind = env.actor(actor).conditions.iter().map(|c| c.text()).find_map(|n| n.strip_prefix(MINION_TYPE).map(str::to_string));
            if let Some(kind) = kind {
                common(env, actor, &kind);
            }
        }
        if let Some(mut mods) = enemy_as_is {
            // Volta o banco do inimigo e passa para ele as marcas de leitura feitas no cálculo do minion.
            let enemy = env.actor_mut(env.enemy);
            std::mem::swap(&mut enemy.mods, &mut mods);
            for stat in mods.stats().filter(|&s| mods.was_read(s)) {
                enemy.mods.mark_read(stat);
            }
        }
    }
}

/// `ActorCondition` com `actor = "enemy"` num modificador do inimigo ("Enemies in your Presence have no Elemental
/// Resistances", The Coming Calamity). No PoB o inimigo do inimigo é sempre o jogador (CalcSetup.lua, `calcs.initEnv`:
/// `env.enemy.enemy = env.player`), também quando quem bate é o minion: vale a Presence do dono, não a do minion
/// (casos `57-minion-presenca`). `calc-offence` avalia `Cond::EnemyFlag` dos modificadores do inimigo com as condições
/// de quem bate; por isso, durante o cálculo do minion, eles entram já resolvidos pelas condições do jogador.
/// Devolve o banco original do inimigo, para repor depois; `None` quando não há nada a resolver.
fn enemy_seen_from_owner(env: &mut Env) -> Option<ModDb> {
    fn asks(c: &Cond) -> bool {
        match c {
            Cond::EnemyFlag(_) => true,
            Cond::Not(inner) => asks(inner),
            Cond::Any(list) => list.iter().any(asks),
            _ => false,
        }
    }
    /// Verdadeiro = `Not(Any([]))`, falso = `Any([])`.
    fn resolve(c: &mut Cond, on: &dyn Fn(StatId) -> bool) {
        match c {
            Cond::EnemyFlag(id) => {
                let never = Cond::Any(Vec::new());
                *c = if on(*id) { Cond::Not(Box::new(never)) } else { never };
            }
            Cond::Not(inner) => resolve(inner, on),
            Cond::Any(list) => list.iter_mut().for_each(|c| resolve(c, on)),
            _ => {}
        }
    }
    let original = &env.actor(env.enemy).mods;
    if !original.stats().any(|s| original.peek(s).iter().any(|m| m.when.iter().any(asks))) {
        return None;
    }
    let owner = env.query(env.player);
    let owner_mods = &env.actor(env.player).mods;
    let on = |id: StatId| owner.conditions.contains(&id) || owner_mods.condition_flag(id, &owner);
    let mut seen = ModDb::default();
    for stat in original.stats() {
        seen.extend(original.peek(stat).iter().cloned().map(|mut m| {
            m.when.iter_mut().for_each(|c| resolve(c, &on));
            m
        }));
    }
    Some(std::mem::replace(&mut env.actor_mut(env.enemy).mods, seen))
}

/// Holyflame Link (The Hallowed Monarch), que o PoB 0.27.0 não calcula: "Linked target gains X to Y Added Fire Damage
/// to Attacks" + `flame_link_added_fire_attack_damage_from_life_%` da Life de quem usa. Os três números vêm da parte
/// Buffs (nível da gem com os supports, `LinkFireMin/Max/LifePercent` no jogador) só com `linkedToMinion` na config.
/// O link é de um alvo: vale para o primeiro minion. Truncar os 2% da Life fecha com o painel (docs/squire.md).
fn flame_link(env: &mut Env, actor: ActorId) {
    if env.minions.first() != Some(&actor) {
        return;
    }
    let player = env.player;
    let sum = |env: &Env, s: &str| env.actor(player).mods.list(StatId::of(s)).iter().map(|m| m.value).sum::<f64>();
    let (min, max) = (sum(env, "LinkFireMin"), sum(env, "LinkFireMax"));
    if max <= 0.0 {
        return;
    }
    let life = (env.get(player, stat!("Life")).unwrap_or(0.0) * sum(env, "LinkFireLifePercent") / 100.0).floor();
    for (name, value) in [("FireMin", min + life), ("FireMax", max + life)] {
        let mut m = Mod::new(StatId::of(name), ModKind::Base, value, "Skill:HolyflameLinkPlayer");
        m.when = vec![Cond::Keyword("Attack".to_string())];
        env.add_mod(actor, m);
    }
}

/// Prefixo dos campos por skill do minion: `Skill<n>:TotalDPS` (n = posição, base 1, na lista de skills dele).
pub fn skill_field(index: usize, field: &str) -> StatId {
    StatId::fmt(format_args!("Skill{}:{field}", index + 1))
}

/// Campos de `calc_skill` que são copiados para `Skill<n>:*` de cada skill do minion.
pub const PER_SKILL: [&str; 14] = [
    "TotalDPS", "AverageDamage", "AverageHit", "Speed", "CritChance", "CritMultiplier", "HitChance", "Cooldown", "BleedDPS", "IgniteDPS",
    "PoisonDPS", "TotalDot", "TotalDotDPS", "CombinedDPS",
];

/// `calc_skill` para um minion, com a regra de `skillData.showAverage` do PoB (Modules/CalcOffence.lua, `calcs.offence`):
///
/// - "if output.Cooldown and skillFlags.selfCast ... then skillData.showAverage = false": skill com recarga usada pelo
///   próprio ator deixa de ser "dano por uso", e `CombinedDPS` sai de `TotalDPS` + DoT. O PoB não distingue ataque de
///   spell nessa linha; `calc_skill` hoje só a aplica fora de ataque, então aqui o ataque com recarga é refeito sem a
///   marca (medido no PoB 0.27.0: `CompanionBearSlam`, `FlameSliceFireDjinn`).
/// - `per_second`: quem chama decide que a skill é medida por segundo mesmo com a marca do jogo
///   (`base_skill_show_average_damage_instead_of_dps`), como o PoB faz com as bestas ("Game data specifies ... where
///   that doesn't make sense for PoB"). Usado no Squire, que o PoB não calcula (docs/squire.md, 4.1).
fn calc_minion_skill(env: &Env, actor: ActorId, active: &mut calc_offence::ActiveSkill, per_second: bool) -> calc_offence::SkillOutput {
    // Recarga escrita como `baseMods = { skill("cooldown", N) }` no statSet (9 skills de espectro em
    // Data/Skills/spectre.lua): no PoB cai em `skillData.cooldown` como a do nível da gem. `build_active_skill` só lê a
    // do nível; a do statSet chega em `data` e é passada adiante aqui.
    if active.cooldown.is_none() {
        active.cooldown = active.data(stat!("cooldown")).filter(|c| *c > 0.0);
    }
    let show = stat!("showAverage");
    let marked = active.data(show).is_some_and(|v| v != 0.0);
    if marked && per_second {
        active.data.remove(&show);
        return calc_skill(env, actor, active);
    }
    let out = calc_skill(env, actor, active);
    if marked && active.has_flag("attack") && active.has_flag("selfCast") && out.get(stat!("Cooldown")).is_some() {
        active.data.remove(&show);
        return calc_skill(env, actor, active);
    }
    out
}

/// Minion comum. Porta de `Modules/CalcActiveSkill.lua` do PoB: a arma do monstro (`buildActiveSkillModList`,
/// "Create minion": `weaponData1`) e as skills dele (`calcs.createMinionSkills`: todas as de `skillList` que estão
/// nos dados, cada uma no maior nível que o nível do minion alcança, com os supports da skill que invoca; a medida
/// é a de índice `skillMinionSkill`). O PoB só calcula a medida; aqui todas saem em `Skill<n>:*`.
fn common(env: &mut Env, actor: ActorId, kind: &str) {
    let data = env.data.clone();
    let build = env.build.clone();
    let source = format!("Minion:{kind}");
    let Some(monster) = data.minion(kind) else { return };
    let Some(sm) = crate::summon::summoner(env, &data, &build) else { return };
    let level = env.actor(actor).level;
    let table_name = if sm.monster_damage { "monster_damage" } else { "monster_ally_damage" };
    let Some(table) = data.minions.at_level(table_name, level) else {
        env.note_unmodelled(&source, &format!("minions.json sem a tabela {table_name}: dano do minion não calculado"));
        return;
    };
    let mut skills: Vec<&calc_core::Skill> = monster.skill_list.iter().filter_map(|id| data.skill(id)).collect();
    if skills.is_empty() {
        // "Not ideal, but let's avoid horrible crashes if a spectre has no skills for some reason".
        skills.extend(data.skill("MeleeAtAnimationSpeed"));
    }
    if skills.is_empty() {
        env.note_unmodelled(&source, "nenhuma skill do minion está em skills.json: dano não calculado");
        return;
    }
    let mut damage = table.floor() * monster.damage;
    if !monster.base_damage_ignores_attack_speed {
        damage *= monster.attack_time;
    }
    let mut weapon = WeaponData {
        kind: monster.weapon_type1.clone().unwrap_or_else(|| "None".to_string()),
        crit_chance: monster.crit_chance,
        attack_rate: 1.0 / monster.attack_time,
        range: monster.attack_range,
        ..WeaponData::default()
    };
    weapon.min[0] = (damage * (1.0 - monster.damage_spread)).floor();
    weapon.max[0] = (damage * (1.0 + monster.damage_spread)).floor();
    // A arma do monstro entra pelo caminho da parte Itens (`WeaponN:*` + tipo), para a montagem da skill a ver.
    let named = weapon.kind != "None";
    if named {
        env.actor_mut(actor).conditions.insert(StatId::fmt(format_args!("Weapon1Type:{}", weapon.kind)));
        for (name, value) in [("PhysicalMin", weapon.min[0]), ("PhysicalMax", weapon.max[0]), ("CritChance", weapon.crit_chance), ("AttackRate", weapon.attack_rate), ("Range", weapon.range)] {
            env.add_mod(actor, Mod::new(StatId::fmt(format_args!("Weapon1:{name}")), ModKind::Base, value, &source));
        }
    }
    let chosen = (sm.minion_skill as usize).clamp(1, skills.len()) - 1;
    env.set(actor, StatId::of("SkillCount"), skills.len() as f64);
    env.set(actor, StatId::of("MainSkillIndex"), chosen as f64 + 1.0);
    // "Implemented in this manner as the stat exists on the minion not the skills" (buildActiveSkillModList). A tag
    // `SkillName` do mod tira as skills cujo nome contém "Spectre" ou "Companion" (`summonSkill = true, neg = true`).
    let summon_name = &sm.skill.name;
    let added_damage = monster.damage != 1.0 && !summon_name.contains("Spectre") && !summon_name.contains("Companion");
    // "Companions gain added Attack damage equal to N% of your main hand Weapon's damage" (CalcOffence.lua,
    // `calcs.offence`, "Tactician's Watch How I Do It"): N% do dano da arma da mão principal do dono, por tipo, como
    // dano adicionado dos ataques do minion. O PoB soma só o `Multiplier:MainHandDamageToAllies` da mesma fonte da
    // flag (a última, se houver mais de uma) e exige um item na mão do dono.
    let mut from_owner: Vec<(usize, f64, f64, String)> = Vec::new();
    if let Some(owner) = env.actor(actor).parent {
        let gain = StatId::of("GainMainHandDmgFromParent");
        let flag_source = env.actor(actor).mods.list(gain).iter().rev().find(|m| env.query(actor).value(m).is_some()).map(|m| m.source.clone());
        if let (Some(src), true) = (flag_source, env.flag(actor, gain)) {
            let pct: f64 = env.actor(owner).mods.list(StatId::of("Multiplier:MainHandDamageToAllies")).iter().filter(|m| m.source == src && m.kind == ModKind::Base).map(|m| m.value).sum();
            let armed = env.actor(owner).conditions.iter().any(|c| c.text().starts_with("Weapon1Type:") && c.text() != "Weapon1Type:None");
            if let (Some(w), true) = (calc_offence::weapon_of(env, owner, 1), armed) {
                for i in 0..5 {
                    if w.min[i] != 0.0 || w.max[i] != 0.0 {
                        // Tag `PercentStat` (`ModStore:EvalMod`): o valor sai arredondado para cima.
                        from_owner.push((i, (w.min[i] * pct / 100.0).ceil(), (w.max[i] * pct / 100.0).ceil(), src.clone()));
                    }
                }
            }
        }
    }
    let mut main = None;
    let mut built: Vec<calc_offence::ActiveSkill> = Vec::with_capacity(skills.len());
    for skill in skills.iter() {
        let mut skill_level = 1;
        if skill.levels.len() > 1 {
            for row in &skill.levels {
                if row.level_requirement > level {
                    break;
                }
                skill_level = row.level;
            }
        }
        // Grupo: a skill do monstro + os supports aceitos pela skill que invoca.
        let mut gems = vec![Gem { name: skill.id.clone(), level: skill_level, quality: 0, enabled: true }];
        gems.extend(sm.supports.iter().map(|s| Gem { name: s.skill.id.clone(), level: s.level, quality: s.quality, enabled: true }));
        let group = SkillGroup { gems, enabled: true, slot: None, source: None };
        let mut active = build_active_skill_for(env, actor, &group, 1, Some(&sm.types));
        if active.has_flag("attack") && active.weapon1_flags.is_none() {
            // "Minion skills seem to ignore weapon types": sem arma que sirva, valem as flags do tipo "None"
            // (`getWeaponFlags` + o desvio de `summonSkill` em `buildActiveSkillModList`).
            if let Some(info) = data.itemmap.weapon_types.get("None") {
                let mut flags = active.cfg_flags.clone();
                flags.insert(info.flag.clone());
                active.weapon1_flags = Some(flags.clone());
                active.cfg_flags = flags;
                active.flags.insert("weapon1Attack".to_string());
                if info.melee && active.has_flag("melee") {
                    active.flags.remove("projectile");
                }
                active.weapon1 = Some(weapon.clone());
                active.disabled = None;
            }
        }
        if added_damage {
            let mut m = Mod::new(stat!("AddedDamage"), ModKind::More, (monster.damage - 1.0) * 100.0, &format!("{} Damage Multiplier", monster.name));
            m.when = vec![Cond::ModFlag("Attack".to_string())];
            active.mods.add(m);
        }
        if active.has_type("Attack") {
            for (i, min, max, src) in &from_owner {
                active.mods.add(Mod::new(StatId::fmt(format_args!("{}Min", calc_offence::DMG[*i])), ModKind::Base, *min, src));
                active.mods.add(Mod::new(StatId::fmt(format_args!("{}Max", calc_offence::DMG[*i])), ModKind::Base, *max, src));
            }
        }
        if let Some(why) = &active.disabled {
            env.note_unmodelled(&source, &format!("skill {} do minion não calculada: {why}", skill.id));
        }
        built.push(active);
    }
    // `doActorAttribsConditions(env, env.minion)` (Modules/CalcPerform.lua, bloco `env.mode_combat`): as condições
    // "recently" que o PoB liga pela skill principal do ator valem também no minion, pela skill escolhida dele. É por
    // elas que "Minions deal 30% increased Damage if you've Hit Recently" vale no PoB quando a skill do minion bate (a
    // condição da linha é avaliada no minion). Entram aqui, antes do dano; os módulos que rodam antes (vida, defesas)
    // não as veem.
    if let Some(s) = built.get(chosen) {
        let flag = |f: &str| s.has_flag(f);
        let triggered = s.data(stat!("triggered")).is_some_and(|v| v != 0.0);
        let placed = flag("trap") || flag("mine") || flag("totem");
        let mut conditions: Vec<&str> = Vec::new();
        if !triggered && !placed {
            if flag("attack") {
                conditions.push("AttackedRecently");
            } else if flag("spell") {
                conditions.push("CastSpellRecently");
            }
            if s.has_type("Movement") {
                conditions.push("UsedMovementSkillRecently");
            }
            if s.has_type("Channel") {
                conditions.push("Channelling");
            }
        }
        if flag("hit") && !flag("fakeHit") && !placed {
            conditions.push("HitRecently");
            if flag("spell") {
                conditions.push("HitSpellRecently");
            }
        }
        for c in conditions {
            env.actor_mut(actor).conditions.insert(StatId::of(c));
        }
    }
    for (index, mut active) in built.into_iter().enumerate() {
        let out = calc_minion_skill(env, actor, &mut active, false);
        for field in PER_SKILL {
            if let Some(v) = out.get(StatId::of(field)) {
                env.set(actor, skill_field(index, field), v);
            }
        }
        if index == chosen {
            main = Some(out);
        } else {
            for (src, what) in &out.unmodelled {
                env.note_unmodelled(&format!("{source}: skill {}: {src}", index + 1), what);
            }
        }
    }
    // A medida por último: os campos dela são os do ator, como no PoB (`minion.mainSkill`).
    if let Some(out) = main {
        out.apply(env, actor);
    }
}

/// Companion com equipamento (Squire): cada grupo de gems que ele pode usar, com as armas que ele veste. Os campos
/// do ator são os da primeira skill; todas saem em `Skill<n>:*`. Antes do cálculo, `squire::before_skills` aplica o
/// que é do Squire e as partes Itens e Ataque não fazem por ele (Crown of Eyes, Rage, Infernal Cry).
fn companion(env: &mut Env, actor: ActorId, index: usize) {
    let build = env.build.clone();
    let Some(comp) = build.companions.get(index) else { return };
    let count = env.get(actor, StatId::of(COMPANION_COUNT)).unwrap_or(0.0) as usize;
    let groups: Vec<&SkillGroup> = (1..=count)
        .filter_map(|n| env.get(actor, StatId::fmt(format_args!("{COMPANION_GROUP}{n}"))).and_then(|g| comp.skills.get(g as usize - 1)))
        .collect();
    if groups.is_empty() {
        return;
    }
    let before = env.unmodelled.len();
    let mut actives: Vec<calc_offence::ActiveSkill> = groups.iter().map(|g| build_active_skill(env, actor, g, 1)).collect();
    crate::squire::before_skills(env, actor, comp, &groups, &mut actives);
    env.set(actor, StatId::of("SkillCount"), actives.len() as f64);
    env.set(actor, StatId::of("MainSkillIndex"), 1.0);
    let mut main = None;
    for (n, active) in actives.iter_mut().enumerate() {
        if let Some(why) = &active.disabled {
            env.note_unmodelled(&format!("Skill:{}", active.name), &format!("skill não calculada: {why}"));
        }
        // O Squire usa a skill sem parar: o número dele é por segundo (docs/squire.md, 4.1).
        let out = calc_minion_skill(env, actor, active, true);
        for field in PER_SKILL {
            if let Some(v) = out.get(StatId::of(field)) {
                env.set(actor, skill_field(n, field), v);
            }
        }
        if n == 0 {
            main = Some(out);
        } else {
            for (src, what) in &out.unmodelled {
                env.note_unmodelled(&format!("skill {} ({}): {src}", n + 1, active.name), what);
            }
        }
    }
    if let Some(out) = main {
        out.apply(env, actor);
    }
    // O ganho de Rage do support é tratado em `squire::before_skills` (config `squireRage`).
    let mut at = 0;
    env.unmodelled.retain(|u| {
        at += 1;
        at <= before || !u.what.starts_with("gain_x_rage_on_melee_hit")
    });
    // "Supported Skills deal N% less Attack Damage" do Rage com N = 0 (Rage III): não muda nada.
    if crate::squire::rage_penalty(env, comp) == Some(0.0) {
        let mut at = 0;
        env.unmodelled.retain(|u| {
            at += 1;
            at <= before || u.what != crate::squire::RAGE_PENALTY
        });
    }
    let name = env.actor(actor).name.clone();
    for u in &mut env.unmodelled[before..] {
        u.source = format!("{name}: {}", u.source);
    }
}
