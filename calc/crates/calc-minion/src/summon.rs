//! Cria os atores de minion no `setup`: o minion da skill selecionada do jogador e os companions com equipamento.
//!
//! Porta, do PoB 0.27.0 (MIT):
//! - `Modules/CalcActiveSkill.lua`, `calcs.buildActiveSkillModList`, trecho "Create minion": tipo, nível
//!   (`data.minionLevelTable[nível da gem]`, preso a 1..100) e tabela de vida de aliado;
//! - `Modules/CalcPerform.lua`, `initMinionModDB`: Life, Armour, Evasion, resistências, `modList` do monstro,
//!   atributos emprestados pelo dono, inerentes de Heavy Stun (`monsterConstants`), `hiddenDamageFixup` de espectro
//!   e de fera; e `addMinionModifiers`: os `MinionModifier` do dono, da skill que invoca e dos supports dela;
//! - `Modules/CalcActiveSkill.lua`, `calcs.createActiveSkill` + `calcLib.canGrantedEffectSupportActiveSkill`
//!   (Modules/CalcTools.lua): os supports da skill que invoca valem pelos tipos dela somados aos `minionSkillTypes`;
//! - `Modules/Build.lua`: `spectreList` e `beastList` (a biblioteca da build) são a lista de escolha das skills
//!   "Spectre: {0}" e "Companion: {0}"; a gem guarda a escolha em `skillMinion`;
//! - `Modules/CalcSetup.lua`, `calcs.initModDB`: tetos de resistência e de bloqueio que todo ator tem.
use crate::{convert, hooks, squire, SUMMON_TYPE};
use calc_core::{Actor, ActorId, ActorKind, Build, Cond, Env, GameData, GemData, Mod, ModKind, Module, PobMod, Skill, StatId, StatLine, Target};
use calc_core::fast::FastSet as HashSet;
use std::sync::Arc;

pub struct Summon;

impl Module for Summon {
    fn name(&self) -> &'static str {
        "minion-summon"
    }
    fn writes(&self) -> &'static [&'static str] {
        &[]
    }
    fn applies_to(&self, _kind: ActorKind) -> bool {
        false
    }
    fn setup(&self, env: &mut Env) {
        main_skill_minion(env);
        squire::setup(env);
    }
    fn run(&self, _env: &mut Env, _actor: ActorId) {}
}

/// Gem pelo nome do jogo e o efeito que ela concede. Com mais de uma gem do mesmo nome vale a primeira que tem
/// o efeito nos dados.
pub fn gem_skill<'a>(data: &'a calc_core::GameData, name: &str) -> Option<(&'a GemData, &'a Skill)> {
    data.skills.gems_named(name).into_iter().find_map(|g| data.skill(&g.granted_effect_id).map(|s| (g, s)))
}

fn base(stat: &str, value: f64) -> Mod {
    Mod::new(StatId::of(stat), ModKind::Base, value, "Base")
}

/// O que todo ator tem (`calcs.initModDB`), só a parte que os módulos de defesa leem.
pub fn init_mods(env: &Env) -> Vec<Mod> {
    let max_res = env.data.constant("base_maximum_all_resistances_%");
    let block_max = env.data.constant("object_inherent_base_maximum_block_%_from_ot");
    let mut mods = Vec::new();
    for elem in ["Fire", "Cold", "Lightning", "Chaos"] {
        if let Some(v) = max_res {
            mods.push(base(&format!("{elem}ResistMax"), v));
        }
    }
    if let Some(v) = block_max {
        mods.push(base("BaseBlockChanceMax", v));
        mods.push(base("BaseSpellBlockChanceMax", v));
    }
    // `calcs.initModDB`: teto de resistência de totem, fixo em 75 no PoB.
    for elem in ["Fire", "Cold", "Lightning", "Chaos"] {
        mods.push(base(&format!("Totem{elem}ResistMax"), 75.0));
    }
    let mut maimed = Mod::new(StatId::of("Evasion"), ModKind::Inc, -15.0, "Base");
    maimed.when = vec![calc_core::Cond::Flag(StatId::of("Maimed"))];
    mods.push(maimed);
    // Um minion não reserva nada com skills (`doActorLifeManaSpiritReservation` roda nele só com "ExtraLifeReserved"):
    // a marca diz ao módulo de reserva da parte Defesas que a soma por skill já está feita (zero), e ele escreve
    // `LifeUnreserved`/`ManaUnreserved`, de que o EHP precisa.
    mods.push(Mod::new(StatId::of("ReservationModelled"), ModKind::Flag, 1.0, "Base"));
    // Tempo de base de um warcry: `calcs.initModDB` (Modules/CalcSetup.lua) vale para todo ator. Sem ele o warcry de um
    // minion (Shattering Roar do Skeletal Brute, Infernal Cry do Squire) saía com tempo 0.
    mods.push(base("WarcryCastTime", 0.8));
    // Teto de crítico: `calcs.initModDB` (Modules/CalcSetup.lua) vale para todo ator.
    mods.push(Mod::new(StatId::of("CritChanceCap"), ModKind::Base, 100.0, "Base"));
    // Bônus inerentes dos atributos (2 de Life por Str, 2 de Mana por Int): o PoB os dá a todo ator, minion
    // incluído (`doActorAttribsConditions`, "Add attribute bonuses"). Um minion comum tem 0 de atributo, então só
    // aparecem quando o dono empresta atributos (Sturdy Ally) ou no Squire.
    // As travas do mesmo trecho do PoB: `NoAttributeBonuses`, `NoStrengthAttributeBonuses`/`NoStrBonusToLife`
    // (Iron Will e Iron Grip, que o Squire veste no Irongrasp) e `NoIntelligenceAttributeBonuses`/`NoIntBonusToMana`.
    for m in env.data.character.mods.iter() {
        let mut m = m.clone();
        let locks: &[&str] = match (m.stat.name().as_str(), m.per.as_ref().map(|p| p.stat.name())) {
            ("Life", Some(per)) if per == "Str" => &["NoAttributeBonuses", "NoStrengthAttributeBonuses", "NoStrBonusToLife"],
            ("Mana", Some(per)) if per == "Int" => &["NoAttributeBonuses", "NoIntelligenceAttributeBonuses", "NoIntBonusToMana"],
            _ => &[],
        };
        for lock in locks {
            m.when.push(calc_core::Cond::Not(Box::new(calc_core::Cond::Flag(StatId::of(lock)))));
        }
        mods.push(m);
    }
    mods
}

/// Stats da skill que invoca, no nível e na qualidade da gem: (stat id, valor). Constantes, stats por nível do
/// conjunto de stats e stats de qualidade (`math.modf(valor × qualidade)`, `Modules/CalcTools.lua`,
/// `buildSkillInstanceStats`). Stat por nível com interpolação diferente de 1 fica de fora e é avisado.
pub fn skill_stats(env: &mut Env, skill: &Skill, part: usize, level: u32, quality: u32, source: &str) -> Vec<(String, f64)> {
    let mut out: Vec<(String, f64)> = Vec::new();
    let add = |out: &mut Vec<(String, f64)>, id: &str, v: f64| match out.iter_mut().find(|(k, _)| k == id) {
        Some(found) => found.1 += v,
        None => out.push((id.to_string(), v)),
    };
    if let Some(set) = skill.stat_sets.get(part).or_else(|| skill.stat_sets.first()) {
        for c in &set.constant_stats {
            add(&mut out, &c.id, c.value);
        }
        let row = set.level(level);
        for (i, id) in set.stats.iter().enumerate() {
            let interpolation = row.and_then(|r| r.interpolation.get(i)).copied().unwrap_or(1);
            if interpolation != 1 {
                env.note_unmodelled(source, &format!("{id}: valor por nível com interpolação {interpolation}"));
                continue;
            }
            add(&mut out, id, row.and_then(|r| r.values.get(i)).copied().unwrap_or(1.0));
        }
    }
    if quality > 0 {
        for q in &skill.quality_stats {
            add(&mut out, &q.id, (q.value * quality as f64).trunc());
        }
    }
    out
}

/// Stat de skill que fala de minion e que ninguém traduziu: aparece em `unmodelled`. Os de exibição não contam.
fn worth_noting(id: &str) -> bool {
    let about = id.contains("minion") || id.contains("companion") || id.contains("squire");
    about && !id.starts_with("display_") && id != "is_resummoning_minion"
}

/// Um support aceito pela skill que invoca, no nível e na qualidade já somados.
pub struct SupportOf<'a> {
    pub skill: &'a Skill,
    pub gem: String,
    pub level: u32,
    pub quality: u32,
}

/// A skill do jogador que invoca o minion calculado, como o PoB a monta (`createActiveSkill`).
pub struct Summoner<'a> {
    pub skill: &'a Skill,
    /// Grupo (base 1) em `Build::skills`.
    pub group: u32,
    pub gem: String,
    pub level: u32,
    pub quality: u32,
    pub supports: Vec<SupportOf<'a>>,
    /// Tipos da skill somados aos `minionSkillTypes` dela: é com eles que os supports são aceitos.
    pub types: HashSet<String>,
    /// Lista de escolha do minion e se o dano vem da tabela de monstro (espectro e fera).
    pub list: Vec<String>,
    pub monster_damage: bool,
    /// O minion escolhido (`skillMinion` da gem, ou o primeiro da lista).
    pub kind: Option<String>,
    /// Qual skill do minion é a medida (`skillMinionSkill`, base 1).
    pub minion_skill: u32,
    /// Quantas vezes a gem está ativa (`count`).
    pub count: u32,
}

/// Efeito de uma gem do grupo: pelo id do efeito ou pelo nome da gem.
fn effect<'a>(data: &'a GameData, name: &str) -> Option<&'a Skill> {
    data.skill(name).or_else(|| gem_skill(data, name).map(|(_, s)| s))
}

/// `SupportedGemProperty` de um stat de support (Data/SkillStatMap.lua): (chave, serve nesta gem?).
/// A tag `GemTag` é conferida nas tags da gem que invoca (`ModStore:EvalMod`, "GemTag").
fn supported_property(m: &PobMod, gem: Option<&GemData>) -> Option<&'static str> {
    if m.name != "SupportedGemProperty" {
        return None;
    }
    let key = match m.value.as_ref().and_then(|v| v.get("key")).and_then(|k| k.as_str()) {
        Some("level") => "level",
        Some("quality") => "quality",
        _ => return None,
    };
    let has = |t: &str| gem.is_some_and(|g| g.tags.iter().any(|x| x.eq_ignore_ascii_case(t)));
    for tag in &m.tags {
        if tag.get("type").and_then(|t| t.as_str()) != Some("GemTag") {
            return None;
        }
        let mut ok = match tag.get("gemTagList").and_then(|l| l.as_array()) {
            Some(list) => list.iter().filter_map(|t| t.as_str()).any(has),
            None => tag.get("gemTag").and_then(|t| t.as_str()).is_some_and(has),
        };
        if tag.get("neg").and_then(|n| n.as_bool()).unwrap_or(false) {
            ok = !ok;
        }
        if !ok {
            return None;
        }
    }
    Some(key)
}

/// `addBestSupport` (Modules/CalcSetup.lua): dos supports do grupo, o mesmo efeito repetido fica só com o de maior
/// nível (depois, maior qualidade), e dois supports da mesma `gemFamily` (ex.: Fire Mastery e Minion Mastery, família
/// "Mastery") ficam só com o que vem depois na lista. Vale para todo support do grupo, antes de conferir se ele serve
/// na skill. O ramo `plusVersionOf` do PoB não tem dado em 1.0 (nenhum efeito o declara).
fn best_supports<'a, 'g>(gems: impl Iterator<Item = (&'a Skill, &'g calc_core::Gem)>) -> Vec<(&'a Skill, &'g calc_core::Gem)> {
    let mut applied: Vec<(&Skill, &calc_core::Gem)> = Vec::new();
    for (s, g) in gems {
        let mut add = true;
        for slot in applied.iter_mut() {
            let (other, other_gem) = *slot;
            if s.id == other.id {
                add = false;
                if g.level > other_gem.level || (g.level == other_gem.level && g.quality > other_gem.quality) {
                    *slot = (s, g);
                }
                break;
            } else if s.gem_family.iter().any(|f| other.gem_family.contains(f)) {
                add = false;
                *slot = (s, g);
            }
        }
        if add {
            applied.push((s, g));
        }
    }
    applied
}

/// A skill principal do jogador, se ela invoca minions. Não muda o ambiente.
pub fn summoner<'a>(env: &Env, data: &'a GameData, build: &Build) -> Option<Summoner<'a>> {
    let index = build.main.group.max(1);
    let group = build.skills.get(index as usize - 1).filter(|g| g.enabled)?;
    let gem = group.gems.first().filter(|g| g.enabled)?;
    let (gem_data, skill) = gem_skill(data, &gem.name).map(|(g, s)| (Some(g), s)).or_else(|| data.skill(&gem.name).map(|s| (None, s)))?;
    let own = skill.minion_list.as_ref()?;
    let (list, monster_damage) = if skill.name.starts_with("Spectre") {
        (build.spectres.clone(), true)
    } else if skill.name.starts_with("Companion") {
        (build.beasts.clone(), true)
    } else {
        (own.clone(), false)
    };

    // Supports: `createActiveSkill`, com os tipos do minion valendo (`canGrantedEffectSupportActiveSkill`).
    let mut skill_types: HashSet<String> = skill.skill_types.iter().cloned().collect();
    let minion_types: HashSet<String> = skill.minion_skill_types.iter().cloned().collect();
    let candidates: Vec<(&Skill, &calc_core::Gem)> = if skill.cannot_be_supported {
        Vec::new()
    } else {
        best_supports(group.gems.iter().skip(1).filter(|g| g.enabled).filter_map(|g| effect(data, &g.name).filter(|s| s.support).map(|s| (s, g))))
    };
    let can = |s: &Skill, types: &HashSet<String>| {
        if s.ignore_minion_types {
            calc_offence::can_support(s, types)
        } else {
            let all: HashSet<String> = types.union(&minion_types).cloned().collect();
            // A exclusão olha só os tipos da skill que invoca; a exigência aceita também os do minion.
            (s.exclude_skill_types.is_empty() || !calc_offence::type_expression_matches(&s.exclude_skill_types, types))
                && (s.require_skill_types.is_empty() || calc_offence::type_expression_matches(&s.require_skill_types, &all))
        }
    };
    let mut accepted = vec![false; candidates.len()];
    loop {
        let mut changed = false;
        for (i, (s, _)) in candidates.iter().enumerate() {
            if !accepted[i] && can(s, &skill_types) {
                accepted[i] = true;
                changed = true;
                skill_types.extend(s.add_skill_types.iter().cloned());
            }
        }
        if !changed {
            break;
        }
    }
    let mut supports = Vec::new();
    let (mut level, mut quality) = calc_offence::gem_property_bonus(env, env.player, skill, &gem.name);
    for (i, (s, g)) in candidates.iter().enumerate() {
        if !accepted[i] || !can(s, &skill_types) {
            continue;
        }
        let (lb, qb) = calc_offence::gem_property_bonus(env, env.player, s, &g.name);
        let s_level = (g.level as f64 + lb).max(1.0) as u32;
        let s_quality = (g.quality as f64 + qb).max(0.0) as u32;
        // "+N to Level of Supported Minion Skills" e afins (`getSourceGemPropertyInfo`).
        for set in &s.stat_sets {
            for (id, value) in calc_offence::instance_stats(data, s, set, s_level, s_quality, env.actor(env.player).level as f64) {
                let Some(map) = set.stat_map.get(id).or_else(|| s.stat_map.get(id)).or_else(|| data.skillstatmap.stats.get(id)) else { continue };
                for m in &map.mods {
                    match supported_property(m, gem_data) {
                        Some("level") => level += value,
                        Some("quality") => quality += value,
                        _ => {}
                    }
                }
            }
        }
        supports.push(SupportOf { skill: s, gem: g.name.clone(), level: s_level, quality: s_quality });
    }
    let choice = build.minion_choice(index, 1);
    let kind = choice.and_then(|c| c.minion.as_ref()).filter(|m| list.contains(m)).or_else(|| list.first()).cloned();
    let types = skill_types.union(&minion_types).cloned().collect();
    Some(Summoner {
        skill,
        group: index,
        gem: gem.name.clone(),
        level: (gem.level as f64 + level).max(0.0) as u32,
        quality: (gem.quality as f64 + quality).max(0.0) as u32,
        supports,
        types,
        list,
        monster_damage,
        kind,
        minion_skill: choice.and_then(|c| c.skill).unwrap_or(1).max(1),
        count: choice.and_then(|c| c.count).unwrap_or(1).max(1),
    })
}

/// `MinionModifier` de um stat de skill ou de support que o `statmap` não traz: o mod de dentro, pelo conversor
/// da parte Ataque. `Err` = o que ficou de fora.
fn minion_modifier(m: &PobMod, value: f64, source: &str) -> Option<Result<Mod, String>> {
    if m.name != "MinionModifier" || m.kind != "LIST" {
        return None;
    }
    let inner: PobMod = match m.value.as_ref().and_then(|v| v.get("mod")).map(|v| serde_json::from_value(v.clone())) {
        Some(Ok(inner)) => inner,
        _ => return Some(Err("MinionModifier sem mod legível".to_string())),
    };
    if !m.tags.is_empty() {
        return Some(Err(format!("MinionModifier {} com condição em quem dá", inner.name)));
    }
    // `PerStat`/`Multiplier` com `actor = "parent"` ou `"player"`: conta no dono. O conversor não conhece `actor`; a
    // tag vai sem ele e o `per` ganha o prefixo `Owner:`, que `pools::Ready` preenche com a saída do dono.
    let mut inner = inner;
    let mut of_owner = false;
    for tag in &mut inner.tags {
        let kind = tag.get("type").and_then(|v| v.as_str()).unwrap_or("").to_string();
        let who = tag.get("actor").and_then(|v| v.as_str()).unwrap_or("").to_string();
        if (kind == "PerStat" || kind == "Multiplier") && (who == "parent" || who == "player") {
            if let Some(o) = tag.as_object_mut() {
                o.remove("actor");
                of_owner = true;
            }
        }
    }
    Some(match calc_offence::convert(&inner, Some(value), source, 20.0) {
        calc_offence::Converted::Mod(mut m) => {
            if let (true, Some(per)) = (of_owner, m.per.as_mut()) {
                per.stat = StatId::fmt(format_args!("Owner:{}", per.stat.name()));
            }
            Ok(m)
        }
        calc_offence::Converted::Data(key, _) => Err(format!("MinionModifier SkillData {}", key.name())),
        calc_offence::Converted::Global(name) => Err(format!("MinionModifier de efeito global {name}")),
        calc_offence::Converted::Skip(why) => Err(format!("MinionModifier: {why}")),
    })
}

fn main_skill_minion(env: &mut Env) {
    let data = Arc::clone(&env.data);
    let build = Arc::clone(&env.build);
    let Some(sm) = summoner(env, &data, &build) else { return };
    let skill = sm.skill;
    let source = format!("Skill:{}", skill.id);
    let Some(kind) = sm.kind.as_deref() else {
        let what = if sm.monster_damage {
            "a build não tem espectro nem fera na biblioteca (`spectres`/`beasts`): minion não calculado"
        } else {
            "a skill não tem lista de minions nos dados"
        };
        env.note_unmodelled(&source, what);
        return;
    };
    let Some(monster) = data.minion(kind) else {
        env.note_unmodelled(&source, &format!("minion {kind} fora de minions.json"));
        return;
    };
    let Some(table_level) = data.minions.at_level("minion_level", sm.level) else {
        env.note_unmodelled(&source, "minions.json sem a tabela minion_level");
        return;
    };
    let level = (table_level as u32).clamp(1, 100);
    let tables = ["monster_ally_life", "monster_armour", "monster_evasion"].map(|t| data.minions.at_level(t, level));
    let [Some(life), Some(armour), Some(evasion)] = tables else {
        env.note_unmodelled(&source, "minions.json sem as tabelas de vida, armadura ou evasão de monstro");
        return;
    };

    let mut actor = Actor::new(ActorKind::Minion, &monster.name, level);
    actor.parent = Some(env.player);
    actor.output.insert(StatId::of("Level"), level as f64);
    for t in &skill.skill_types {
        actor.conditions.insert(StatId::fmt(format_args!("{SUMMON_TYPE}{t}")));
    }
    let round = crate::pools::round;
    // `skillFlags.summonBeast` (baseFlags do statSet de "Companion: {0}"): resistências de companion.
    let beast = skill.stat_sets.first().is_some_and(|s| s.base_flags.get("summonBeast").copied().unwrap_or(false));
    let res = if beast {
        [monster.companion_fire_resist, monster.companion_cold_resist, monster.companion_lightning_resist, monster.companion_chaos_resist]
    } else {
        [monster.fire_resist, monster.cold_resist, monster.lightning_resist, monster.chaos_resist]
    };
    actor.mods.extend(init_mods(env));
    actor.mods.extend([
        base("Life", (life * monster.life).floor()),
        base("Armour", round(armour * monster.armour.unwrap_or(1.0))),
        base("Evasion", round(evasion * monster.evasion.unwrap_or(1.0))),
        base("FireResist", res[0]),
        base("ColdResist", res[1]),
        base("LightningResist", res[2]),
        base("ChaosResist", res[3]),
        base("ProjectileCount", 1.0),
        // "Minions no longer need Accuracy as of patch 0.3.0".
        Mod::new(StatId::of("CannotBeEvaded"), ModKind::Flag, 1.0, "Minion Attacks always hit"),
    ]);
    if let Some(es) = monster.energy_shield {
        actor.mods.add(base("LifeConvertToEnergyShield", es * 100.0));
    }
    let consts = &data.minions.constants;
    let monster_const = |key: &str| consts.get("monster_constants").and_then(|t| t.get(key)).copied();
    let crit = |table: &str| consts.get(table).and_then(|t| t.get("base_critical_hit_damage_bonus")).copied();
    if let (Some(a), Some(b)) = (crit("monster_constants"), crit("player_minion_intrinsic_stats")) {
        actor.mods.add(base("CritMultiplier", a + b));
    }
    // Inerentes de Heavy Stun de monstro (`initMinionModDB`): dano físico e hit corpo a corpo acumulam mais.
    if let Some(v) = monster_const("physical_hit_damage_stun_multiplier_+%_final_from_ot") {
        actor.mods.add(Mod::new(StatId::of("PhysicalHeavyStunBuildup"), ModKind::More, v, "Physical Damage"));
    }
    if let Some(v) = monster_const("melee_hit_damage_stun_multiplier_+%_final_from_ot") {
        let mut m = Mod::new(StatId::of("EnemyHeavyStunBuildup"), ModKind::More, v, "Melee Damage");
        m.when = vec![Cond::ModFlag("Melee".to_string())];
        actor.mods.add(m);
    }
    // Espectro e fera usam a tabela de dano de monstro; o PoB corrige a escala com um `more` escondido.
    if sm.monster_damage {
        // `hiddenDamageFixup` (CalcActiveSkill.lua, "Create minion"). O 1.25 do PoB (`data.misc.SpectreBeastDamageFixup`,
        // Modules/Data.lua: "25% more damage server side mod added in 0.3") é o stat constante
        // `active_skill_hidden_minion_damage_+%_final` = 25 das duas skills; o número é lido dele.
        let hidden = skill.stat_sets.iter().find_map(|s| s.constant_stat("active_skill_hidden_minion_damage_+%_final")).map(|v| 1.0 + v / 100.0);
        match (data.minions.at_level("monster_ally_damage", level), data.minions.at_level("monster_damage", level), hidden) {
            (Some(ally), Some(table), Some(fix)) if table != 0.0 => {
                let fixup = (ally / table * fix * 100.0 + 0.5).floor() / 100.0 - 1.0;
                actor.mods.add(Mod::new(StatId::of("Damage"), ModKind::More, fixup * 100.0, "Hidden Level Scaling"));
            }
            _ => env.note_unmodelled(&source, "hiddenDamageFixup: falta a tabela monster_damage ou o stat active_skill_hidden_minion_damage_+%_final"),
        }
    }
    for m in &monster.mod_list {
        match convert::pob_mod(m, &format!("Minion:{kind}")) {
            Ok(m) => actor.mods.add(m),
            Err(why) => env.note_unmodelled(&format!("Minion:{kind}"), &why),
        }
    }
    // Stats da skill que invoca e dos supports dela (`addMinionModifiers` sobre o `skillModList`): o que é para o
    // minion vai para ele; o limite dá a quantidade (somada ao que o dono tiver no mesmo limite quando o minion for
    // calculado: `pools::Ready`).
    let gem = build.skills.get(sm.group as usize - 1).and_then(|g| g.gems.first()).map_or("", |g| g.name.as_str());
    let part = calc_offence::resolve_part(&calc_offence::gem_actives(&data, gem, &skill.id), build.main.part)
        .filter(|(s, _, _)| s.id == skill.id)
        .map_or(0, |(_, set, _)| set);
    let limit = monster.limit.as_deref().map(StatId::of);
    let mut count = 0.0;
    let mut stats: Vec<(String, String, f64, Option<&calc_core::SkillStatMap>)> = Vec::new();
    for (id, value) in skill_stats(env, skill, part, sm.level, sm.quality, &source) {
        let map = skill.stat_sets.get(part).and_then(|s| s.stat_map.get(&id)).or_else(|| skill.stat_map.get(&id)).or_else(|| data.skillstatmap.stats.get(&id));
        stats.push((source.clone(), id, value, map));
    }
    let owner_level = env.actor(env.player).level as f64;
    for s in &sm.supports {
        let src = format!("Skill:{}", s.skill.id);
        for set in &s.skill.stat_sets {
            for (id, value) in calc_offence::instance_stats(&data, s.skill, set, s.level, s.quality, owner_level) {
                let map = set.stat_map.get(id).or_else(|| s.skill.stat_map.get(id)).or_else(|| data.skillstatmap.stats.get(id));
                stats.push((src.clone(), id.to_string(), value, map));
            }
        }
    }
    for (src, id, value, map) in stats {
        let from_support = src != source;
        let line = StatLine { id: id.clone(), value, text: String::new() };
        // Stat de skill só vale pelo `statmap` quando ele o traz como stat de skill (`statmap_minion.json`) ou é
        // de minion; o resto da skill que invoca é do jogador (custo, reserva, buffs).
        let compiled = data.compile(&line, &src).filter(|mods| mods.iter().any(|m| m.target == Target::Minion || Some(m.stat) == limit));
        match compiled {
            Some(mods) => {
                for mut m in mods {
                    if m.target == Target::Minion {
                        m.target = Target::Own;
                        actor.mods.add(m);
                    } else if !from_support && Some(m.stat) == limit && m.kind == ModKind::Base && m.when.is_empty() {
                        count += m.value;
                    }
                }
            }
            None => {
                let scaled = map.map(|m| value * m.mult.unwrap_or(1.0) / m.div.unwrap_or(1.0));
                let mut any = false;
                for m in map.iter().flat_map(|m| m.mods.iter()) {
                    match minion_modifier(m, scaled.unwrap_or(value), &src) {
                        Some(Ok(m)) => {
                            any = true;
                            actor.mods.add(m);
                        }
                        Some(Err(why)) => {
                            any = true;
                            env.note_unmodelled(&src, &format!("{id}: {why}"));
                        }
                        None => {}
                    }
                }
                if !any && map.is_none() && worth_noting(&id) {
                    env.note_unmodelled(&src, &id);
                }
            }
        }
    }
    actor.mods.add(Mod::new(StatId::of(crate::pools::LIMIT_FROM_SKILL), ModKind::Base, count, &source));
    if skill.has_type("MultipleReservation") {
        actor.mods.add(Mod::new(StatId::of(crate::pools::GEM_COUNT), ModKind::Base, sm.count as f64, &source));
    }
    if let Some(l) = &monster.limit {
        actor.mods.add(Mod::new(StatId::fmt(format_args!("{}{l}", crate::pools::LIMIT_STAT)), ModKind::Flag, 1.0, &source));
    }
    if env.flag(env.player, StatId::of("MinionAccuracyEqualsAccuracy")) {
        env.note_unmodelled(&source, "MinionAccuracyEqualsAccuracy: accuracy do minion igual à do dono");
    }
    let id = env.add_actor(actor);
    hooks::minion_skills(env, id, kind);
}
