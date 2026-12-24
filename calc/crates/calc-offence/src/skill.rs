//! Monta a skill ativa de um ator a partir de um grupo de gems: efeito, nível, qualidade, statSet, supports aceitos,
//! tipos, flags e a lista de modificadores da skill. Porta `calcs.createActiveSkill`, `calcs.buildActiveSkillModList`
//! e `calcs.mergeSkillInstanceMods` (PoB `Modules/CalcActiveSkill.lua`) e `calcLib.buildSkillInstanceStats`,
//! `calcLib.canGrantedEffectSupportActiveSkill` e `calcLib.doesTypeExpressionMatch` (PoB `Modules/CalcTools.lua`).
//! Path of Building Community, licença MIT.
use crate::convert::{convert, Converted};
use calc_core::fast::Shared;
use crate::db::{cfg_num, round};
use calc_core::{
    gem_actives, resolve_part,
    stat,
    ActorId, ActorKind, Env, GameData, Mod, ModDb, ModKind, PobMod, Skill, SkillGroup, SkillStatMap, StatId, StatSet,
};
use std::cell::RefCell;
use calc_core::fast::FastSet as HashSet;
use std::collections::HashMap;
use std::sync::{Arc, Weak};

/// Ordem dos tipos de dano no PoB (`dmgTypeList`): é a ordem dos vetores `[f64; 5]` desta crate.
pub const DMG: [&str; 5] = ["Physical", "Lightning", "Cold", "Fire", "Chaos"];

/// Arma de uma mão do ator, como o `weaponData` do PoB. `kind` é o tipo do PoB (`"One Hand Mace"`, `"Bow"`;
/// `"None"` = desarmado).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct WeaponData {
    pub kind: String,
    pub min: [f64; 5],
    pub max: [f64; 5],
    /// Chance de crítico em %.
    pub crit_chance: f64,
    /// Ataques por segundo.
    pub attack_rate: f64,
    pub range: f64,
    /// Tempo de recarga em segundos (só besta; 0 nas outras).
    pub reload_time: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct SupportRef {
    pub id: String,
    pub name: String,
    pub level: u32,
    pub quality: u32,
}

/// A skill montada: tudo o que `calc_skill` precisa, sem depender de quem é o ator dono do grupo de gems.
#[derive(Clone, Debug, Default)]
pub struct ActiveSkill {
    /// Id do efeito no PoB (`"SparkPlayer"`).
    pub id: String,
    pub name: String,
    pub level: u32,
    pub quality: u32,
    /// StatSet escolhido (base 1).
    pub part: u32,
    /// `skillTypes` do PoB, já com os que os supports acrescentam.
    pub types: Shared<HashSet<String>>,
    /// `skillFlags` do PoB (`attack`, `spell`, `hit`, `melee`, `projectile`, `area`, `weapon1Attack`...).
    pub flags: Shared<HashSet<String>>,
    /// `skillCfg.flags`: as `ModFlag` do cálculo sem escolher a mão.
    pub cfg_flags: Shared<HashSet<String>>,
    /// `weapon1Cfg.flags` e `weapon2Cfg.flags`; `None` = a skill não ataca com essa mão.
    pub weapon1_flags: Option<Shared<HashSet<String>>>,
    pub weapon2_flags: Option<Shared<HashSet<String>>>,
    /// `skillCfg.keywordFlags`.
    pub keywords: Shared<HashSet<String>>,
    /// `skillModList` do PoB sem o `parent` (o banco do ator entra na consulta).
    pub mods: ModDb,
    /// `skillData` numérico (`FireMin`, `duration`...), pela chave do PoB.
    pub data: calc_core::fast::FastMap<StatId, f64>,
    pub cast_time: Option<f64>,
    /// `grantedEffectLevel` (linha do nível da skill com a do statSet por cima).
    pub crit_chance: Option<f64>,
    pub base_multiplier: Option<f64>,
    pub attack_speed_multiplier: Option<f64>,
    pub attack_time: Option<f64>,
    pub additional_attack_time: Option<f64>,
    pub cooldown: Option<f64>,
    pub stored_uses: Option<f64>,
    /// Custo por recurso já dividido pelo divisor de `Data/Costs.lua`.
    pub cost: Vec<(String, f64)>,
    pub supports: Vec<SupportRef>,
    /// Supports do grupo que não servem para a skill (tipo incompatível).
    pub rejected: Vec<String>,
    /// Arma de cada mão do ator. Quem monta um ator com arma própria (companion) pode trocar antes de `calc_skill`.
    pub weapon1: Option<WeaponData>,
    pub weapon2: Option<WeaponData>,
    /// A skill não pode ser usada (arma incompatível, sem gem ativa...): `calc_skill` não escreve número nenhum.
    pub disabled: Option<String>,
    /// Funções Lua da skill no PoB que não viraram dado (`preDamageFunc`...).
    pub custom_logic: Vec<String>,
    /// `activeSkill.triggeredBy`: id do support de gatilho (`isTrigger`) que apoia a skill.
    pub triggered_by: Option<String>,
    /// `activeSkill.fakeHitAilment`: o único ailment que um hit simulado (`fakeHit`) aplica.
    pub fake_hit_ailment: Option<String>,
    /// `output.GemLevel` do PoB (CalcPerform.lua, "calculate Gem Level of MainSkill"): nível da gem + nível dado por
    /// supports + nível dado por itens. Só `build_main_skill` preenche.
    pub gem_level: Option<f64>,
    /// Tiro de besta (`CrossbowSkill` fora de granada e munição): o mínimo de virotes (`calcCrossbowAmmoStats`).
    pub min_bolts: Option<f64>,
    /// Vida de base do totem no nível e no tipo dele (`monsterAllyLifeTable` x `totemLifeMult`, arredondada para baixo).
    pub totem_base_life: Option<f64>,
    /// O que a montagem leu e não soube traduzir: (fonte, o quê). `calc_skill` devolve junto.
    pub unmodelled: Vec<(String, String)>,
}

impl ActiveSkill {
    pub fn has_flag(&self, f: &str) -> bool {
        self.flags.contains(f)
    }

    pub fn has_type(&self, t: &str) -> bool {
        self.types.contains(t)
    }

    pub fn data(&self, key: StatId) -> Option<f64> {
        self.data.get(&key).copied()
    }
}

/// `calcLib.doesTypeExpressionMatch`: expressão pós-fixa de tipos com `AND`, `OR`, `NOT`.
pub fn type_expression_matches(expr: &[String], types: &HashSet<String>) -> bool {
    let mut stack: Vec<bool> = Vec::with_capacity(expr.len());
    for t in expr {
        match t.as_str() {
            "OR" => {
                let other = stack.pop().unwrap_or(false);
                if let Some(top) = stack.last_mut() {
                    *top = *top || other;
                }
            }
            "AND" => {
                let other = stack.pop().unwrap_or(false);
                if let Some(top) = stack.last_mut() {
                    *top = *top && other;
                }
            }
            "NOT" => {
                if let Some(top) = stack.last_mut() {
                    *top = !*top;
                }
            }
            name => stack.push(types.contains(name)),
        }
    }
    stack.iter().any(|&b| b)
}

/// `calcLib.canGrantedEffectSupportActiveSkill` (sem a parte de minions e de gatilhos).
pub fn can_support(support: &Skill, types: &HashSet<String>) -> bool {
    if !support.exclude_skill_types.is_empty() && type_expression_matches(&support.exclude_skill_types, types) {
        return false;
    }
    support.require_skill_types.is_empty() || type_expression_matches(&support.require_skill_types, types)
}

/// `calcLib.validateGemLevel`: o nível pedido, preso aos níveis que a skill tem.
fn valid_level(skill: &Skill, level: u32) -> u32 {
    if skill.level(level).is_some() {
        return level;
    }
    let clamped = level.max(1).min(skill.levels.len().max(1) as u32);
    if skill.level(clamped).is_some() {
        return clamped;
    }
    skill.levels.first().map_or(level, |l| l.level)
}

/// `calcLib.buildSkillInstanceStats`: stat do jogo -> valor, para um statSet no nível e qualidade da gem.
pub fn instance_stats<'a>(
    data: &GameData,
    skill: &'a Skill,
    set: &'a StatSet,
    level: u32,
    quality: u32,
    actor_level: f64,
) -> Vec<(&'a str, f64)> {
    let mut stats: Vec<(&str, f64)> = Vec::new();
    let mut add = |id: &'a str, v: f64| match stats.iter_mut().find(|(k, _)| *k == id) {
        Some(e) => e.1 += v,
        None => stats.push((id, v)),
    };
    if quality > 0 {
        for q in &skill.quality_stats {
            add(&q.id, (q.value * quality as f64).trunc());
        }
    }
    let row = set.level(level);
    let mut effectiveness: Option<f64> = None;
    for (index, stat) in set.stats.iter().enumerate() {
        let raw = row.and_then(|r| r.values.get(index)).copied().unwrap_or(1.0);
        let value = match row.and_then(|r| r.interpolation.get(index)).copied() {
            Some(3) => {
                let eff = *effectiveness.get_or_insert_with(|| {
                    let lvl = if set.levels.len() < 5 {
                        actor_level
                    } else {
                        row.and_then(|r| r.actor_level).unwrap_or(actor_level)
                    };
                    data.game_constant("SkillDamageBaseEffectiveness").unwrap_or(0.0)
                        * set.base_effectiveness.unwrap_or(1.0)
                        * (1.0 + set.incremental_effectiveness.unwrap_or(0.0) * (lvl - 1.0))
                        * (1.0 + set.damage_incremental_effectiveness.unwrap_or(0.0)).powf(lvl - 1.0)
                });
                round(eff * raw)
            }
            // Interpolação linear: no nível exigido da própria linha o PoB devolve o valor da linha.
            Some(2) => round(raw),
            _ => raw,
        };
        add(stat, value);
    }
    for c in &set.constant_stats {
        add(&c.id, c.value);
    }
    stats
}

fn stat_map<'a>(data: &'a GameData, skill: &'a Skill, set: &'a StatSet, stat: &str) -> Option<&'a SkillStatMap> {
    set.stat_map.get(stat).or_else(|| skill.stat_map.get(stat)).or_else(|| data.skillstatmap.stats.get(stat))
}

fn extra_num(map: &SkillStatMap, key: &str) -> Option<f64> {
    map.extra.get(key).and_then(|v| v.as_f64().or_else(|| v.as_bool().map(|b| if b { 1.0 } else { 0.0 })))
}

/// `mergeStatSet` + `baseMods`: os mods de um statSet entram em `out`.
#[allow(clippy::too_many_arguments)]
fn merge_stat_set(
    data: &GameData,
    skill: &Skill,
    set: &StatSet,
    level: u32,
    quality: u32,
    actor_level: f64,
    source: &str,
    out: &mut ActiveSkill,
    set_flags: bool,
    dist: f64,
) {
    for (stat, value) in instance_stats(data, skill, set, level, quality, actor_level) {
        let map = match stat_map(data, skill, set, stat) {
            Some(m) => m,
            // Radiance (1.0): conversão integral, local à skill. A flag de item
            // LightRadiusAppliesToAreaOfEffect do PoB tem outro valor (50%).
            None if set_flags && value != 0.0 && stat == "additive_modifiers_to_light_radius_also_apply_to_area_of_effect" => {
                out.flags.insert("lightRadiusAsArea".to_string());
                continue;
            }
            // Stat sem tradução e com valor 0 não faz nada: não é aviso.
            None if value == 0.0 => continue,
            None => {
                out.unmodelled.push((source.to_string(), stat.to_string()));
                continue;
            }
        };
        if set_flags && value != 0.0 {
            if let Some(f) = map.extra.get("skillFlag").and_then(|v| v.as_str()) {
                out.flags.insert(f.to_string());
            }
            if let Some(a) = map.extra.get("fakeHitAilment").and_then(|v| v.as_str()) {
                out.flags.insert("fakeHit".to_string());
                out.fake_hit_ailment = Some(a.to_string());
            }
        }
        let mod_value = extra_num(map, "value")
            .unwrap_or(value * map.mult.unwrap_or(1.0) / map.div.unwrap_or(1.0) + extra_num(map, "base").unwrap_or(0.0));
        for m in &map.mods {
            match convert(m, Some(mod_value), source, dist) {
                Converted::Mod(m) => out.mods.add(m),
                Converted::Data(key, v) => {
                    out.data.insert(key, v);
                }
                Converted::Global(name) => {
                    out.unmodelled.push((source.to_string(), format!("{stat}: efeito global {name} (buff/debuff)")))
                }
                Converted::Skip(why) => out.unmodelled.push((source.to_string(), format!("{stat}: {why}"))),
            }
        }
    }
    for m in &set.base_mods {
        match convert(m, None, source, dist) {
            Converted::Mod(m) => out.mods.add(m),
            Converted::Data(key, v) => {
                out.data.insert(key, v);
            }
            Converted::Global(name) => out.unmodelled.push((source.to_string(), format!("efeito global {name} (buff/debuff)"))),
            Converted::Skip(why) => out.unmodelled.push((source.to_string(), why)),
        }
    }
}

/// Os stats `Weapon<n>:<campo>` de uma mão, com o nome montado uma vez só.
struct WeaponStats {
    n: u32,
    ids: &'static [(String, StatId)],
}

impl WeaponStats {
    fn get(&self, name: &str) -> StatId {
        self.ids.iter().find(|(k, _)| k == name).map_or_else(|| StatId::fmt(format_args!("Weapon{}:{name}", self.n)), |(_, id)| *id)
    }
}

fn weapon_stats(n: u32) -> WeaponStats {
    static IDS: std::sync::OnceLock<[Vec<(String, StatId)>; 2]> = std::sync::OnceLock::new();
    let ids = IDS.get_or_init(|| {
        [1, 2].map(|n| {
            let names = DMG.iter().flat_map(|t| [format!("{t}Min"), format!("{t}Max")]);
            let all = ["CritChance", "AttackRate", "Range", "ReloadTime"].into_iter().map(String::from).chain(names);
            all.map(|k| { let id = StatId::fmt(format_args!("Weapon{n}:{k}")); (k, id) }).collect()
        })
    });
    WeaponStats { n, ids: if n == 1 || n == 2 { &ids[n as usize - 1] } else { &[] } }
}

/// Arma do ator na mão `n` (1 ou 2), lida dos modificadores `WeaponN:*` e do tipo `WeaponNType:<tipo>` (condição do
/// ator, ou modificador `flag` com esse nome). Sem arma na mão 1, o jogador usa o `unarmedWeaponData` do PoB.
pub fn weapon_of(env: &Env, actor: ActorId, n: u32) -> Option<WeaponData> {
    let a = env.actor(actor);
    let q = env.query(actor);
    let hand = weapon_stats(n);
    let types = env.data.itemmap.weapon_type_stats.get(|| {
        let id = |n: u32, t: &str| StatId::fmt(format_args!("Weapon{n}Type:{t}"));
        env.data.itemmap.weapon_types.keys().filter(|t| t.as_str() != "None").map(|t| (t.clone(), [id(1, t), id(2, t)])).collect()
    });
    let kind = types.iter().find(|(t, ids)| {
        let id = if n == 1 || n == 2 { ids[n as usize - 1] } else { StatId::fmt(format_args!("Weapon{n}Type:{t}")) };
        a.conditions.contains(&id) || a.mods.flag(id, &q)
    });
    match kind {
        Some((kind, _)) => {
            let get = |name: &str| a.mods.sum(hand.get(name), ModKind::Base, &q);
            let mut w = WeaponData {
                kind: kind.clone(),
                crit_chance: get("CritChance"),
                attack_rate: get("AttackRate"),
                range: get("Range"),
                reload_time: get("ReloadTime"),
                ..WeaponData::default()
            };
            for (i, t) in DMG.iter().enumerate() {
                w.min[i] = get(&format!("{t}Min"));
                w.max[i] = get(&format!("{t}Max"));
            }
            Some(w)
        }
        None if n == 1 && a.kind == ActorKind::Player => {
            let class = env.data.class(&env.build.class)?;
            let u = env.data.itemmap.unarmed.get(&class.id.to_string())?;
            let mut w = WeaponData {
                kind: "None".to_string(),
                crit_chance: u.crit_chance,
                attack_rate: u.attack_rate,
                ..WeaponData::default()
            };
            w.min[0] = u.physical_min;
            w.max[0] = u.physical_max;
            Some(w)
        }
        None => None,
    }
}

/// `getWeaponFlags`: as `ModFlag` da arma, ou `None` quando ela não serve para a skill (`weaponTypes` da skill e de
/// cada support que restringe arma).
fn weapon_flags(data: &GameData, w: &WeaponData, required: &[&Vec<String>]) -> Option<Vec<String>> {
    let info = data.itemmap.weapon_types.get(&w.kind)?;
    if required.iter().any(|types| !types.iter().any(|t| *t == w.kind)) {
        return None;
    }
    let mut flags = vec![info.flag.clone()];
    if w.kind != "None" {
        flags.push("Weapon".to_string());
        flags.push(if info.one_hand { "Weapon1H" } else { "Weapon2H" }.to_string());
        flags.push(if info.melee { "WeaponMelee" } else { "WeaponRanged" }.to_string());
    }
    Some(flags)
}

fn weapon_is_melee(data: &GameData, w: &WeaponData) -> bool {
    data.itemmap.weapon_types.get(&w.kind).is_some_and(|i| i.melee)
}

/// Efeito ativo de uma gem pelo nome: a gem cujo efeito aceita a arma da mão principal, senão a primeira.
/// O nome também pode ser o id do efeito (`"SparkPlayer"`).
fn find_active<'a>(data: &'a GameData, name: &str, weapon1: Option<&WeaponData>) -> Option<&'a Skill> {
    if let Some(s) = data.skill(name) {
        return Some(s);
    }
    let effects: Vec<&Skill> = data.skills.gems_named(name).iter().filter_map(|g| data.skill(&g.granted_effect_id)).collect();
    effects
        .iter()
        .find(|s| weapon1.is_some_and(|w| s.weapon_types.iter().any(|t| *t == w.kind)))
        .or_else(|| effects.first())
        .copied()
}

/// Efeitos de support que a gem `name` (a de efeito principal `effect_id`) concede além do principal.
fn additional_supports<'a>(data: &'a GameData, name: &str, effect_id: &str) -> Vec<&'a Skill> {
    data.skills
        .gems_named(name)
        .into_iter()
        .filter(|g| g.granted_effect_id == effect_id)
        .flat_map(|g| g.additional_granted_effect_ids.iter())
        .filter_map(|id| data.skill(id))
        .filter(|s| s.support)
        .collect()
}

/// Bônus de nível e de qualidade que os modificadores `GemProperty:<key>:<palavras>[:<req>]` do ator dão a uma gem
/// (acréscimo da parte Itens 2; os mods saem de `itemmap.json`, linhas "+# to Level of all ... Skills").
/// Porta `applyGemMods` (Modules/CalcSetup.lua) e `calcLib.gemIsType` (Modules/CalcTools.lua) do PoB: todas as
/// palavras têm de servir na gem; `:reqStr|reqDex|reqInt` pede que a gem exija mais de 1 desse atributo.
/// Devolve (nível, qualidade) a somar. Fora: gems corrompidas (`corrupted`) e nomes de variante (`isGemIdSame`).
pub fn gem_property_bonus(env: &Env, actor: ActorId, skill: &Skill, gem_name: &str) -> (f64, f64) {
    gem_property_bonus_with(env, actor, &gem_property_stats(env, actor), skill, gem_name)
}

/// Os stats `GemProperty:...` que o ator tem, com o nome, na ordem do banco.
fn gem_property_stats(env: &Env, actor: ActorId) -> Vec<(StatId, &'static str)> {
    env.actor(actor).mods.stats().map(|s| (s, s.text())).filter(|(_, n)| n.starts_with("GemProperty:")).collect()
}

thread_local! {
    /// (dados de jogo, id do efeito -> nome da gem -> chave da gem em `skills.gems`): a gem de um efeito é procurada
    /// varrendo todas as gems, e a resposta só depende dos dados.
    static GEM_OF_SKILL: RefCell<(Weak<GameData>, HashMap<String, HashMap<String, Option<String>>>)> =
        RefCell::new((Weak::new(), HashMap::new()));
}

/// A gem de um efeito (`applyGemMods` lê as tags e os atributos dela): a de menor id que concede o efeito, senão a
/// primeira com o nome dado.
fn gem_of_skill<'a>(data: &'a Arc<GameData>, skill: &Skill, gem_name: &str) -> Option<&'a calc_core::GemData> {
    let key = GEM_OF_SKILL.with(|memo| {
        let mut memo = memo.borrow_mut();
        if !memo.0.upgrade().is_some_and(|d| Arc::ptr_eq(&d, data)) {
            *memo = (Arc::downgrade(data), HashMap::new());
        }
        if let Some(found) = memo.1.get(&skill.id).and_then(|by_name| by_name.get(gem_name)) {
            return found.clone();
        }
        let found = data
            .skills
            .gems
            .iter()
            .filter(|(_, g)| g.granted_effect_id == skill.id)
            .min_by(|a, b| a.1.id.cmp(&b.1.id))
            .or_else(|| data.skills.gems.iter().filter(|(_, g)| g.name == gem_name).min_by(|a, b| a.1.id.cmp(&b.1.id)))
            .map(|(k, _)| k.clone());
        memo.1.entry(skill.id.clone()).or_default().insert(gem_name.to_string(), found.clone());
        found
    });
    data.skills.gems.get(&key?)
}

fn gem_property_bonus_with(env: &Env, actor: ActorId, props: &[(StatId, &'static str)], skill: &Skill, gem_name: &str) -> (f64, f64) {
    if props.is_empty() {
        return (0.0, 0.0);
    }
    let Some(gem) = gem_of_skill(&env.data, skill, gem_name) else { return (0.0, 0.0) };
    let tag = |t: &str| gem.tags.iter().any(|x| x == t);
    let name = gem.name.to_lowercase();
    let is_type = |word: &str| -> bool {
        match word {
            "all" => true,
            "corrupted" => false,
            "elemental" => tag("fire") || tag("cold") || tag("lightning"),
            "aoe" => tag("area"),
            "trap or mine" => tag("trap") || tag("mine"),
            "active skill" | "grants_active_skill" | "skill" => tag("grants_active_skill") && !tag("support"),
            "non-vaal" => !tag("vaal"),
            _ => word == name || word == name.trim_start_matches("vaal ") || tag(word),
        }
    };
    let (mut level, mut quality) = (0.0, 0.0);
    for (stat, full) in props {
        let stat = *stat;
        let Some(rest) = full.strip_prefix("GemProperty:") else { continue };
        let mut parts = rest.splitn(3, ':');
        let (Some(key), Some(words)) = (parts.next(), parts.next()) else { continue };
        if !words.split('+').all(|w| is_type(w)) {
            continue;
        }
        let meets = match parts.next() {
            None => true,
            Some("reqStr") => gem.req_str > 1.0,
            Some("reqDex") => gem.req_dex > 1.0,
            Some("reqInt") => gem.req_int > 1.0,
            Some(_) => false,
        };
        if !meets {
            continue;
        }
        let value = env.sum(actor, stat, ModKind::Base);
        match key {
            "level" => level += value,
            "quality" => quality += value,
            _ => {}
        }
    }
    (level, quality)
}

/// Monta a skill ativa de `group` para o ator. `part` = statSet (base 1). Não muda o ambiente: o que a montagem
/// não traduz fica em `ActiveSkill::unmodelled`, e `calc_skill` devolve junto com os números.
/// Grupo sem gem ativa conhecida volta com `disabled` preenchido.
pub fn build_active_skill(env: &Env, actor: ActorId, group: &SkillGroup, part: u32) -> ActiveSkill {
    build_active_skill_for(env, actor, group, part, None)
}

/// Acréscimo da parte Minions 2: a skill de um minion. `summon_types` = tipos da skill que invoca somados aos
/// `minionSkillTypes` dela. É com eles que o PoB decide quais supports valem para as skills do minion
/// (`calcLib.canGrantedEffectSupportActiveSkill`: `activeSkill.summonSkill.skillTypes`), e as `addFlags` do support
/// não entram (`createActiveSkill`: `addFlags and not summonSkill`). `None` = skill comum.
pub fn build_active_skill_for(env: &Env, actor: ActorId, group: &SkillGroup, part: u32, summon_types: Option<&HashSet<String>>) -> ActiveSkill {
    build_impl(env, actor, group, part, summon_types, false)
}

/// Acréscimo da parte Ataque 3: a skill principal do jogador, com o nível e a qualidade que os supports dão à gem
/// apoiada ("+1 to Level of Supported Fire Skills", "Supported Skills have +5% Quality"...), como o PoB faz em
/// `buildActiveSkillModList` ("Apply gem/quality modifiers from support gems", CalcActiveSkill.lua) para toda skill
/// ativa. `build_active_skill` não aplica: quem monta buffs e minions soma esse nível por conta própria e remonta.
pub fn build_main_skill(env: &Env, actor: ActorId, group: &SkillGroup, part: u32) -> ActiveSkill {
    build_impl(env, actor, group, part, None, true)
}

/// Uma linha `SupportedGemProperty` (Data/SkillStatMap.lua) de um support serve na gem apoiada? Devolve a chave
/// ("level" ou "quality"); `Err` com a tag que a montagem não sabe conferir. Tags: `GemTag` nas tags da gem
/// (`ModStore:EvalMod`) e `MultiplierThreshold` de `SupportCount` (supports não escondidos que apoiam a gem).
fn supported_gem_property(m: &PobMod, gem: Option<&calc_core::GemData>, support_count: f64) -> Result<Option<&'static str>, String> {
    if m.name != "SupportedGemProperty" || m.kind != "LIST" {
        return Ok(None);
    }
    let value = m.value.as_ref();
    if value.and_then(|v| v.get("keyword")).and_then(|k| k.as_str()) != Some("grants_active_skill") {
        return Ok(None);
    }
    let key = match value.and_then(|v| v.get("key")).and_then(|k| k.as_str()) {
        Some("level") => "level",
        Some("quality") => "quality",
        other => return Err(format!("SupportedGemProperty com chave {other:?}")),
    };
    let has = |t: &str| gem.is_some_and(|g| g.tags.iter().any(|x| x.eq_ignore_ascii_case(t)));
    for tag in &m.tags {
        let neg = tag.get("neg").and_then(|n| n.as_bool()).unwrap_or(false);
        let ok = match tag.get("type").and_then(|t| t.as_str()) {
            Some("GemTag") => {
                let found = match tag.get("gemTagList").and_then(|l| l.as_array()) {
                    Some(list) => list.iter().filter_map(|t| t.as_str()).any(has),
                    None => tag.get("gemTag").and_then(|t| t.as_str()).is_some_and(has),
                };
                found != neg
            }
            Some("MultiplierThreshold") if tag.get("var").and_then(|v| v.as_str()) == Some("SupportCount") => {
                let Some(threshold) = tag.get("threshold").and_then(|t| t.as_f64()) else {
                    return Err("SupportedGemProperty: MultiplierThreshold sem threshold fixo".to_string());
                };
                let flag = |k: &str| tag.get(k).and_then(|b| b.as_bool()).unwrap_or(false);
                if flag("equals") {
                    support_count == threshold
                } else if flag("upper") {
                    support_count <= threshold
                } else {
                    support_count >= threshold
                }
            }
            other => return Err(format!("SupportedGemProperty com tag {other:?}")),
        };
        if !ok {
            return Ok(None);
        }
    }
    Ok(Some(key))
}

/// Uma montagem guardada: os dados de jogo de onde saiu, os bônus de nível/qualidade de gem que ela pediu (na ordem)
/// com a resposta de cada um, e a skill pronta.
struct CachedSkill {
    data: Weak<GameData>,
    bonuses: Vec<(String, String, (f64, f64))>,
    skill: ActiveSkill,
}

thread_local! {
    static SKILL_CACHE: RefCell<HashMap<String, Vec<CachedSkill>>> = RefCell::new(HashMap::new());
}

/// Teto de chaves guardadas (uma busca em massa troca níveis e gems o tempo todo): ao passar, a tabela é esvaziada.
const SKILL_CACHE_MAX: usize = 512;

/// `CALC_NO_SKILL_CACHE=1` desliga a tabela de montagens (para medir e para conferir que o resultado é o mesmo).
pub fn skill_cache_on() -> bool {
    static ON: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *ON.get_or_init(|| std::env::var("CALC_NO_SKILL_CACHE").map_or(true, |v| v.is_empty() || v == "0"))
}

/// A arma na chave da montagem: o tipo e os bits de cada número.
fn weapon_key(key: &mut String, w: Option<&WeaponData>) {
    use std::fmt::Write;
    let Some(WeaponData { kind, min, max, crit_chance, attack_rate, range, reload_time }) = w else {
        key.push_str("-|");
        return;
    };
    let _ = write!(key, "{kind:?}");
    for v in min.iter().chain(max).chain([crit_chance, attack_rate, range, reload_time]) {
        if v.to_bits() == 0 {
            key.push(',');
        } else {
            let _ = write!(key, ",{:x}", v.to_bits());
        }
    }
    key.push('|');
}

/// Monta a skill, reaproveitando a montagem guardada quando tudo de que ela depende é igual.
///
/// A montagem só lê do ambiente: os dados de jogo, as duas armas (`weapon_of`), a condição `UsingShield`, o nível do
/// ator, a distância do inimigo da config e os bônus de nível/qualidade de gem (`GemProperty:` do banco de mods). Os
/// cinco primeiros entram na chave, junto com o grupo, a parte e os tipos de quem invoca. Os bônus são conferidos de
/// outro jeito, para as leituras do banco serem as mesmas de uma montagem nova: cada montagem guardada lembra os
/// bônus que pediu e o que recebeu; ela vale se, pedidos de novo na mesma ordem, todos voltam iguais.
fn build_impl(env: &Env, actor: ActorId, group: &SkillGroup, part: u32, summon_types: Option<&HashSet<String>>, main: bool) -> ActiveSkill {
    let weapon1 = weapon_of(env, actor, 1);
    let weapon2 = weapon_of(env, actor, 2);
    let props = gem_property_stats(env, actor);
    if !skill_cache_on() {
        let mut bonus = |skill: &Skill, gem: &str| gem_property_bonus_with(env, actor, &props, skill, gem);
        return build_uncached(env, actor, group, part, summon_types, main, weapon1, weapon2, &mut bonus);
    }
    use std::fmt::Write;
    let mut key = String::with_capacity(256);
    let a = env.actor(actor);
    let _ = write!(
        key,
        "{:p}|{}|{}|{}|{}|{:?}|{}|",
        Arc::as_ptr(&env.data),
        part,
        main,
        a.conditions.contains(&StatId::of("UsingShield")),
        a.level,
        cfg_num(env, "enemyDistance"),
        group.enabled
    );
    weapon_key(&mut key, weapon1.as_ref());
    weapon_key(&mut key, weapon2.as_ref());
    match summon_types {
        Some(types) => {
            let mut sorted: Vec<&String> = types.iter().collect();
            sorted.sort();
            let _ = write!(key, "{sorted:?}|");
        }
        None => key.push_str("-|"),
    }
    for gem in &group.gems {
        let _ = write!(key, "{:?},{},{},{};", gem.name, gem.level, gem.quality, gem.enabled);
    }
    let hit = SKILL_CACHE.with(|cache| {
        let cache = cache.borrow();
        let entries = cache.get(&key)?;
        entries
            .iter()
            .filter(|e| e.data.upgrade().is_some_and(|d| Arc::ptr_eq(&d, &env.data)))
            .find(|e| {
                e.bonuses.iter().all(|(skill_id, gem, expected)| {
                    env.data.skill(skill_id).is_some_and(|skill| gem_property_bonus_with(env, actor, &props, skill, gem) == *expected)
                })
            })
            .map(|e| e.skill.clone())
    });
    if let Some(skill) = hit {
        return skill;
    }
    let mut bonuses: Vec<(String, String, (f64, f64))> = Vec::new();
    let mut bonus = |skill: &Skill, gem: &str| {
        let value = gem_property_bonus_with(env, actor, &props, skill, gem);
        bonuses.push((skill.id.clone(), gem.to_string(), value));
        value
    };
    let skill = build_uncached(env, actor, group, part, summon_types, main, weapon1, weapon2, &mut bonus);
    SKILL_CACHE.with(|cache| {
        let mut cache = cache.borrow_mut();
        if cache.len() >= SKILL_CACHE_MAX {
            cache.clear();
        }
        let entries = cache.entry(key).or_default();
        entries.retain(|e| e.data.upgrade().is_some_and(|d| Arc::ptr_eq(&d, &env.data)));
        if entries.len() >= 8 {
            entries.clear();
        }
        entries.push(CachedSkill { data: Arc::downgrade(&env.data), bonuses, skill: skill.clone() });
    });
    skill
}

/// `addBestSupport` (CalcSetup.lua): do mesmo support fica a cópia de maior nível (depois, maior qualidade), e de
/// dois supports da mesma `gemFamily` fica o que vem depois no grupo. (`plusVersionOf` não existe nos dados 1.0.)
fn best_supports<'a>(supports: Vec<(&'a Skill, &'a calc_core::Gem)>) -> Vec<(&'a Skill, &'a calc_core::Gem)> {
    let mut applied: Vec<(&Skill, &calc_core::Gem)> = Vec::with_capacity(supports.len());
    for (s, g) in supports {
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

#[allow(clippy::too_many_arguments)]
fn build_uncached(
    env: &Env,
    actor: ActorId,
    group: &SkillGroup,
    part: u32,
    summon_types: Option<&HashSet<String>>,
    main: bool,
    weapon1: Option<WeaponData>,
    weapon2: Option<WeaponData>,
    bonus: &mut dyn FnMut(&Skill, &str) -> (f64, f64),
) -> ActiveSkill {
    let data: &GameData = &env.data;
    let mut out = ActiveSkill { part: part.max(1), ..ActiveSkill::default() };
    out.weapon1 = weapon1;
    out.weapon2 = weapon2;

    let mut active = None;
    let mut supports = Vec::new();
    if group.enabled {
        for gem in group.gems.iter().filter(|g| g.enabled) {
            let found = find_active(data, &gem.name, out.weapon1.as_ref());
            match found {
                None => out.unmodelled.push(("Skill".to_string(), format!("gem desconhecida: {}", gem.name))),
                Some(s) if s.support => supports.push((s, gem)),
                Some(s) if active.is_none() => active = Some((s, gem)),
                Some(_) => {}
            }
            // CalcSetup.lua: `gemData.additionalGrantedEffects` que são support entram na lista de supports do
            // grupo (ex.: Spell Totem traz SupportMetaTotemSpellTotemPlayer, que dá a flag `totem` à spell).
            if let Some(s) = found {
                for extra in additional_supports(data, &gem.name, &s.id) {
                    supports.push((extra, gem));
                }
            }
        }
    }
    let (skill, gem) = match active {
        Some(a) => a,
        None => {
            out.disabled = Some("grupo sem gem de skill ativa".to_string());
            return out;
        }
    };
    // As partes seguem as skills ativas da gem na ordem do PoB; a parte 1 é a `mainActiveSkill` 1.
    let actives = gem_actives(data, &gem.name, &skill.id);
    let (skill, set_index, offset) = resolve_part(&actives, out.part).unwrap_or((skill, 0, 0));
    let mut supports = best_supports(supports);
    out.id = skill.id.clone();
    out.name = skill.name.clone();
    // Acréscimo da parte Itens 2: "+N to Level of all ... Skills" (`applyGemMods` de CalcSetup.lua).
    let (level_bonus, quality_bonus) = bonus(skill, &gem.name);
    out.level = valid_level(skill, (gem.level as f64 + level_bonus).max(0.0) as u32);
    out.quality = (gem.quality as f64 + quality_bonus).max(0.0) as u32;
    out.custom_logic = skill.has_custom_logic.clone();
    let source = format!("Skill:{}", skill.id);
    out.part = (offset + set_index) as u32 + 1;
    let set = match skill.stat_sets.get(set_index) {
        Some(s) => s,
        None => {
            out.disabled = Some("skill sem statSet".to_string());
            return out;
        }
    };

    // createActiveSkill: tipos, flags do statSet e supports aceitos.
    out.types = skill.skill_types.iter().cloned().collect();
    out.flags = set.base_flags.iter().filter(|(_, &on)| on).map(|(k, _)| k.clone()).collect();
    if !set.base_flags.contains_key("hit")
        && ["Attack", "Damage", "Hit", "Projectile"].iter().any(|t| out.types.contains(*t))
    {
        out.flags.insert("hit".to_string());
    }
    // Burning ground and other ignite spells set fakeHit directly in their base flags (CalcActiveSkill.lua).
    if out.has_flag("fakeHit") {
        out.fake_hit_ailment = Some("Ignite".to_string());
    }
    if skill.cannot_be_supported {
        supports.clear();
    }
    let mut accepted = vec![false; supports.len()];
    loop {
        let mut changed = false;
        for (i, (s, _)) in supports.iter().enumerate() {
            if !accepted[i] && can_support(s, summon_types.unwrap_or(&out.types)) {
                accepted[i] = true;
                changed = true;
                out.types.extend(s.add_skill_types.iter().cloned());
            }
        }
        if !changed {
            break;
        }
    }
    let mut effects: Vec<(&Skill, u32, u32)> = Vec::new();
    // Gem de onde cada support aceito veio (na ordem de `effects`).
    let mut effect_gems: Vec<&str> = Vec::new();
    for (i, (s, g)) in supports.iter().enumerate() {
        if can_support(s, summon_types.unwrap_or(&out.types)) && accepted[i] {
            if summon_types.is_none() {
                out.flags.extend(s.add_flags.iter().cloned());
            }
            if s.is_trigger && out.triggered_by.is_none() {
                out.triggered_by = Some(s.id.clone());
            }
            let (level_bonus, quality_bonus) = bonus(s, &g.name);
            let level = valid_level(s, (g.level as f64 + level_bonus).max(0.0) as u32);
            let quality = (g.quality as f64 + quality_bonus).max(0.0) as u32;
            out.supports.push(SupportRef { id: s.id.clone(), name: s.name.clone(), level, quality });
            effects.push((s, level, quality));
            effect_gems.push(&g.name);
        } else {
            out.rejected.push(s.name.clone());
        }
    }

    // buildActiveSkillModList: armas.
    let is_attack = out.has_flag("attack");
    let mut required: Vec<&Vec<String>> = Vec::new();
    if !skill.weapon_types.is_empty() {
        required.push(&skill.weapon_types);
    }
    for (s, _, _) in &effects {
        if !s.weapon_types.is_empty() {
            required.push(&s.weapon_types);
        }
    }
    let mut w1_flags: Option<Vec<String>> = None;
    let mut w2_flags: Option<Vec<String>> = None;
    // CalcActiveSkill.lua: skill de escudo (`shieldAttack`) ataca só com a mão secundária, sem flags de arma; o dano
    // vem de `setOffHand*` da skill (CalcOffence.lua, passe "Off Hand"). Sem escudo a skill fica desligada.
    let shield_attack = out.has_flag("shieldAttack");
    if (shield_attack || out.has_type("RequiresShield")) && summon_types.is_none() && !env.actor(actor).conditions.contains(&StatId::of("UsingShield")) {
        out.disabled = Some("This skill requires a Shield".to_string());
    }
    if shield_attack {
        out.flags.insert("weapon2Attack".to_string());
        w2_flags = Some(Vec::new());
        out.weapon1 = None;
        out.weapon2 = Some(WeaponData { kind: "None".to_string(), ..WeaponData::default() });
    } else {
    match out.weapon1.as_ref().map(|w| (w, weapon_flags(data, w, &required))) {
        Some((w, Some(flags))) => {
            if is_attack {
                w1_flags = Some(flags);
                out.flags.insert("weapon1Attack".to_string());
                let melee = weapon_is_melee(data, w);
                if melee && out.has_flag("melee") {
                    out.flags.remove("projectile");
                } else if !melee && out.has_flag("projectile") {
                    out.flags.remove("melee");
                }
            }
        }
        Some((_, None)) => {
            out.disabled = Some("Main Hand weapon is not usable with this skill".to_string());
        }
        None => {
            if is_attack {
                out.disabled = Some("ator sem arma na mão principal".to_string());
            }
        }
    }
    if !out.has_type("MainHandOnly") && !out.has_flag("forceMainHand") {
        match out.weapon2.as_ref().map(|w| weapon_flags(data, w, &required)) {
            Some(Some(flags)) => {
                if is_attack {
                    w2_flags = Some(flags);
                    out.flags.insert("weapon2Attack".to_string());
                }
            }
            Some(None) => {
                out.disabled.get_or_insert_with(|| "Off Hand weapon is not usable with this skill".to_string());
            }
            None => {
                if out.has_type("DualWieldOnly") {
                    out.disabled.get_or_insert_with(|| "Off Hand weapon is not usable with this skill".to_string());
                }
            }
        }
    }
    if out.has_flag("weapon1Attack") && out.has_flag("weapon2Attack") {
        out.flags.insert("bothWeaponAttack".to_string());
    }
    }

    // Mods da skill ativa (o statSet escolhido) e dos supports (todos os statSets). Feito antes das flags de
    // ModFlag porque o statMap pode ligar `skillFlag`.
    let actor_level = env.actor(actor).level as f64;
    // CalcActiveSkill.lua: `effectiveRange = configInput.enemyDistance or configPlaceholder.enemyDistance` (20).
    let dist = cfg_num(env, "enemyDistance").unwrap_or(20.0);
    // "Apply gem/quality modifiers from support gems" (`getSourceGemPropertyInfo`): os `SupportedGemProperty` dos
    // supports aceitos somam ao nível e à qualidade da gem ativa, antes de os stats dela serem lidos.
    let mut support_handled = false;
    if main {
        let gem_data = gem_of_skill(&env.data, skill, &gem.name);
        let is_support_gem = gem_data.is_some_and(|g| g.tags.iter().any(|t| t == "support"));
        if gem_data.is_some() && !is_support_gem {
            support_handled = true;
            // `supportEffect.isSupporting[sourceGem]`: conta o support que apoia qualquer efeito ativo da mesma gem
            // (a munição e o tiro de uma skill de crossbow, a invocação e o comando de um minion).
            let mut property_effects: Vec<(&Skill, u32, u32)> = effects.clone();
            let others: Vec<&Skill> = gem_data
                .map(|g| g.additional_granted_effect_ids.iter().chain(std::iter::once(&g.granted_effect_id)))
                .into_iter()
                .flatten()
                .filter_map(|id| data.skill(id))
                .filter(|e| !e.support && e.id != skill.id)
                .collect();
            if !others.is_empty() && !skill.cannot_be_supported {
                for (s, g) in supports.iter().filter(|(s, _)| !effects.iter().any(|(e, _, _)| e.id == s.id)) {
                    let supports_other = others.iter().any(|e| {
                        if e.cannot_be_supported {
                            return false;
                        }
                        let mut types: HashSet<String> = e.skill_types.iter().cloned().collect();
                        loop {
                            let before = types.len();
                            for (x, _) in supports.iter() {
                                if can_support(x, &types) {
                                    types.extend(x.add_skill_types.iter().cloned());
                                }
                            }
                            if types.len() == before {
                                break;
                            }
                        }
                        can_support(s, &types)
                    });
                    if supports_other {
                        let (level_bonus, quality_bonus) = bonus(s, &g.name);
                        let level = valid_level(s, (g.level as f64 + level_bonus).max(0.0) as u32);
                        property_effects.push((s, level, (g.quality as f64 + quality_bonus).max(0.0) as u32));
                    }
                }
            }
            let support_count = property_effects.iter().filter(|(s, _, _)| !s.hidden).count() as f64;
            let (mut add_level, mut add_quality) = (0.0, 0.0);
            for (s, level, quality) in &property_effects {
                let src = format!("Skill:{}", s.id);
                for support_set in &s.stat_sets {
                    for (stat, value) in instance_stats(data, s, support_set, *level, *quality, actor_level) {
                        let Some(map) = stat_map(data, s, support_set, stat) else { continue };
                        let mod_value = extra_num(map, "value")
                            .unwrap_or(value * map.mult.unwrap_or(1.0) / map.div.unwrap_or(1.0) + extra_num(map, "base").unwrap_or(0.0));
                        for m in &map.mods {
                            match supported_gem_property(m, gem_data, support_count) {
                                Ok(Some("level")) => {
                                    add_level += mod_value;
                                    out.mods.add(Mod::new(StatId::of("GemSupportLevel"), ModKind::Base, mod_value, &src));
                                }
                                Ok(Some(_)) => {
                                    add_quality += mod_value;
                                    out.mods.add(Mod::new(StatId::of("GemSupportQuality"), ModKind::Base, mod_value, &src));
                                }
                                Ok(None) => {}
                                Err(why) => out.unmodelled.push((src.clone(), format!("{stat}: {why}"))),
                            }
                        }
                    }
                }
            }
            // output.GemLevel: nível da gem + supports + itens, sem prender aos níveis que a skill tem.
            out.gem_level = Some((gem.level as f64 + add_level + level_bonus).max(1.0));
            if add_level != 0.0 {
                out.level = valid_level(skill, (out.level as f64 + add_level).max(0.0) as u32);
            }
            if add_quality != 0.0 {
                out.quality = (out.quality as f64 + add_quality).max(0.0) as u32;
            }
        }
    }
    for ((s, level, quality), gem_name) in effects.iter().zip(&effect_gems) {
        let src = format!("Skill:{}", s.id);
        for support_set in &s.stat_sets {
            merge_stat_set(data, s, support_set, *level, *quality, actor_level, &src, &mut out, false, dist);
        }
        // CalcActiveSkill.lua, buildActiveSkillModList: o limite de totens vem do statSet 1 da gem do totem.
        if s.id == "SupportMetaTotemSpellTotemPlayer" {
            let totem = data.skills.gems_named(gem_name).into_iter().find(|g| g.additional_granted_effect_ids.iter().any(|id| *id == s.id));
            if let Some(effect) = totem.and_then(|g| data.skill(&g.granted_effect_id)) {
                if let Some(set1) = effect.stat_sets.first() {
                    let limit = instance_stats(data, effect, set1, *level, *quality, actor_level)
                        .into_iter()
                        .find(|(stat, _)| *stat == "base_number_of_totems_allowed")
                        .map(|(_, v)| v);
                    if let Some(v) = limit {
                        out.mods.add(Mod::new(StatId::of("ActiveTotemLimit"), ModKind::Base, v, &format!("Skill:{}", effect.id)));
                    }
                }
            }
        }
        if let Some(row) = s.level(*level) {
            if let Some(mult) = row.mana_multiplier {
                out.mods.add(Mod::new(StatId::of("SupportManaMultiplier"), ModKind::More, mult, &src));
            }
            if let Some(cd) = row.cooldown {
                out.mods.add(Mod::new(StatId::of("CooldownRecovery"), ModKind::Base, cd, &src));
            }
            if row.stored_uses.is_some() {
                out.stored_uses = row.stored_uses;
            }
        }
        if !s.hidden {
            out.mods.add(Mod::new(StatId::of("Multiplier:SupportCount"), ModKind::Base, 1.0, "Support Count"));
        }
        if !s.has_custom_logic.is_empty() {
            out.unmodelled.push((src, format!("lógica própria do support no PoB: {}", s.has_custom_logic.join(", "))));
        }
    }
    out.mods.add(Mod::new(StatId::of("GemLevel"), ModKind::Base, out.level as f64, "Max Level"));
    out.mods.add(Mod::new(StatId::of("GemQuality"), ModKind::Base, out.quality as f64, "Gem Quality"));
    merge_stat_set(data, skill, set, out.level, out.quality, actor_level, &source, &mut out, true, dist);
    // Radiance (1.0) incendeia como se causasse o dano indicado. O hit simulado
    // só fornece a base do Ignite, sem dano direto. É um efeito contínuo.
    if skill.id == "RadiancePlayer" {
        out.flags.insert("fakeHit".to_string());
        out.flags.insert("alwaysIgnites".to_string());
        out.fake_hit_ailment = Some("Ignite".to_string());
        out.data.remove(&stat!("showAverage"));
    }
    if support_handled {
        // As linhas `SupportedGemProperty` já foram aplicadas acima: saem dos avisos da montagem.
        out.unmodelled.retain(|(_, what)| !what.contains("SupportedGemProperty"));
        // `skillData.inheritsGemLevel`: a skill mostra só o nível da própria gem.
        if out.data(StatId::of("inheritsGemLevel")).is_some() {
            out.gem_level = Some((gem.level as f64).max(1.0));
        }
    }

    // grantedEffectLevel: a linha da skill com a do statSet por cima.
    let row = skill.level(out.level);
    let set_row = set.levels.iter().find(|l| l.level == out.level);
    out.cast_time = skill.cast_time;
    out.crit_chance = set_row.and_then(|r| r.crit_chance).or(row.and_then(|r| r.crit_chance));
    out.base_multiplier = set_row.and_then(|r| r.base_multiplier).or(row.and_then(|r| r.base_multiplier));
    if let Some(r) = row {
        out.attack_speed_multiplier = r.attack_speed_multiplier;
        out.attack_time = r.attack_time;
        out.additional_attack_time = r.additional_attack_time;
        out.cooldown = r.cooldown;
        if r.stored_uses.is_some() {
            out.stored_uses = r.stored_uses;
        }
        for (resource, value) in &r.cost {
            let divisor = data.skills.costs.iter().find(|c| &c.resource == resource).map_or(1.0, |c| c.divisor);
            out.cost.push((resource.clone(), value / if divisor != 0.0 { divisor } else { 1.0 }));
        }
    }

    // skillModFlags e skillKeywordFlags.
    let mut mod_flags: HashSet<String> = HashSet::default();
    let put = |set: &mut HashSet<String>, f: &str| {
        set.insert(f.to_string());
    };
    if out.has_flag("hit") {
        put(&mut mod_flags, "Hit");
    }
    if out.has_flag("attack") || out.has_flag("nonWeaponAttack") {
        put(&mut mod_flags, "Attack");
    } else if out.has_flag("thorns") {
        put(&mut mod_flags, "Thorns");
    } else {
        put(&mut mod_flags, "Cast");
        if out.has_flag("spell") {
            put(&mut mod_flags, "Spell");
        }
    }
    if out.has_flag("melee") {
        put(&mut mod_flags, "Melee");
    } else if out.has_flag("projectile") {
        put(&mut mod_flags, "Projectile");
        out.flags.insert("chaining".to_string());
    }
    if out.has_flag("area") {
        put(&mut mod_flags, "Area");
    }
    let mut keywords: HashSet<String> = HashSet::default();
    if out.has_flag("hit") {
        put(&mut keywords, "Hit");
    }
    for (ty, kw) in [
        ("Aura", "Aura"),
        ("AppliesCurse", "Curse"),
        ("Warcry", "Warcry"),
        ("Movement", "Movement"),
        ("Lightning", "Lightning"),
        ("Cold", "Cold"),
        ("Fire", "Fire"),
        ("Chaos", "Chaos"),
        ("Physical", "Physical"),
        ("ThrowsTrap", "Trap"),
        ("TriggeredByTrap", "Trap"),
        ("Attack", "Attack"),
    ] {
        if out.has_type(ty) {
            put(&mut keywords, kw);
        }
    }
    if w1_flags.as_ref().is_some_and(|f| f.iter().any(|x| x == "Bow")) {
        put(&mut keywords, "Bow");
    }
    if out.has_flag("brand") {
        put(&mut keywords, "Brand");
    }
    if out.has_flag("arrow") {
        put(&mut keywords, "Arrow");
    }
    if out.has_flag("totem") {
        put(&mut keywords, "Totem");
    } else if out.has_flag("trap") {
        put(&mut keywords, "Trap");
    } else if out.has_flag("mine") {
        put(&mut keywords, "Mine");
    } else if !out.has_type("Triggered") {
        out.flags.insert("selfCast".to_string());
    }
    if out.has_type("Spell") && !out.has_flag("cast") {
        put(&mut keywords, "Spell");
    }
    let with = |extra: &Option<Vec<String>>| -> Option<HashSet<String>> {
        extra.as_ref().map(|f| mod_flags.iter().cloned().chain(f.iter().cloned()).collect())
    };
    out.weapon1_flags = with(&w1_flags).map(Shared::from);
    out.weapon2_flags = with(&w2_flags).map(Shared::from);
    // skillCfg.flags = skillModFlags + flags da arma 1 (ou da 2 quando só ela ataca).
    out.cfg_flags = out.weapon1_flags.clone().or_else(|| out.weapon2_flags.clone()).unwrap_or(mod_flags.into());
    out.keywords = keywords.into();

    // calcCrossbowAmmoStats (CalcOffence.lua): o tiro herda da munição da mesma gem o custo, os virotes e a velocidade
    // de recarga; sem munição, vale pelo menos 1 virote.
    if summon_types.is_none() && out.has_type("CrossbowSkill") && !out.has_type("Grenade") && !out.has_type("CrossbowAmmoSkill") {
        let bolts = stat!("CrossbowBoltCount");
        let mut before = 0;
        let mut ammo_part = None;
        for s in &actives {
            if s.skill_types.iter().any(|t| t == "CrossbowAmmoSkill") {
                ammo_part = Some(before as u32 + 1);
                break;
            }
            before += s.stat_sets.len().max(1);
        }
        match ammo_part {
            Some(part) => {
                let ammo = build_uncached(env, actor, group, part, None, main, out.weapon1.clone(), out.weapon2.clone(), bonus);
                for m in [bolts, stat!("ReloadSpeed")].iter().flat_map(|s| ammo.mods.peek(*s)) {
                    out.mods.replace(Mod::new(m.stat, m.kind, m.value, &m.source));
                }
                out.cost = ammo.cost;
                out.min_bolts = Some(0.0);
            }
            None => {
                out.mods.replace(Mod::new(bolts, ModKind::Base, 1.0, &out.name));
                out.min_bolts = Some(1.0);
            }
        }
    }

    // CalcActiveSkill.lua, "Find totem base stats": nível e tipo do totem (a vida dele sai dos dois).
    if out.has_flag("totem") {
        let base_of = |effect: &Skill, name: &str| data.skills.gems_named(name).into_iter().find(|g| g.granted_effects().contains(&effect.id.as_str())).and_then(|g| data.skill(&g.granted_effect_id));
        let used_by_totem = |types: &[String]| types.iter().any(|t| t == "UsedByTotem");
        let (level, base) = if out.has_type("SummonsTotem") {
            (Some(out.level), Some(skill))
        } else if used_by_totem(&skill.skill_types) {
            (Some(out.level), base_of(skill, &gem.name))
        } else {
            match effects.iter().zip(&effect_gems).find(|((s, _, _), _)| used_by_totem(&s.add_skill_types)) {
                Some(((s, level, _), name)) => (Some(*level), base_of(s, name)),
                None => (None, None),
            }
        };
        let table = data.minions.tables.get("minion_level");
        let monster_level = level.and_then(|l| table?.get((l.max(1) - 1) as usize).copied()).unwrap_or(1.0);
        let id = skill.skill_totem_id.or(base.and_then(|b| b.skill_totem_id)).unwrap_or(match skill.color {
            Some(c) if c as u32 == 2 => 2,
            Some(c) if c as u32 == 3 => 3,
            _ => 1,
        });
        let life = data.minions.at_level("monster_ally_life", monster_level as u32);
        let mult = data.minions.by_key.get("totem_life_mult").and_then(|t| t.get(&id.to_string())).copied();
        out.totem_base_life = life.zip(mult).map(|(l, m)| (l * m).floor());
    }
    out
}
