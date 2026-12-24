//! Tipos de `skills.json`, `items.json` e `minions.json` (parte Dados; formato em CONTRATO.md, "Formatos").
//! Os arquivos saem de `tools/export_skills.py`, `export_items.py` e `export_minions.py`, que executam os
//! `Data/*.lua` do PoB. Aqui não há número digitado: o que o arquivo não traz fica `None` ou vazio.
//! Campo que o exportador não conhece pelo nome chega em `extra`.
use crate::fast::{index_by, FastMap as HashMap, KeyIndex, Lazy};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

type Extra = BTreeMap<String, Value>;

/// Modificador como o PoB o escreve nos dados (`mod(...)`, `flag(...)`, `skill(...)`), ainda não compilado.
/// `name`/`kind` são os do PoB (`"Damage"`, `"INC"`). `value` ausente = o valor vem do stat do jogo.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct PobMod {
    pub name: String,
    /// `BASE`, `INC`, `MORE`, `FLAG`, `LIST`, `OVERRIDE`, `MAX`...
    pub kind: String,
    /// Número, booleano ou tabela (mods `LIST`; `{"mod": PobMod}` quando embrulha outro mod).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value: Option<Value>,
    /// Nomes de `ModFlag` (Data/Global.lua).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub flags: Vec<String>,
    /// Nomes de `KeywordFlag`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub keyword_flags: Vec<String>,
    /// Tags do PoB como vieram (`{"type": "Condition", "var": "..."}`).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tags: Vec<Value>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: Extra,
}

// --- skills.json ----------------------------------------------------------------------------------------------

/// Stat do jogo com valor fixo (`constantStats`, `qualityStats`).
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct SkillStat {
    pub id: String,
    #[serde(default)]
    pub value: f64,
    /// Terceiro elemento do registro no PoB (só em `qualityStats`); o PoB não o usa.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub extra: Vec<Value>,
}

/// Linha de `levels` da skill (GrantedEffectsPerLevel).
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct SkillLevel {
    pub level: u32,
    #[serde(default)]
    pub level_requirement: u32,
    /// Recurso -> custo (`Mana`, `Life`, `ManaPerMinute`...), como em Data/Costs.lua.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub cost: BTreeMap<String, f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub crit_chance: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_multiplier: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub attack_speed_multiplier: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub attack_time: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub additional_attack_time: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cooldown: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stored_uses: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mana_multiplier: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reservation_multiplier: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spirit_reservation_flat: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub damage_effectiveness: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pvp_damage_multiplier: Option<f64>,
}

/// Linha de `levels` de um statSet: valores dos `stats`, na mesma ordem.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct StatSetLevel {
    pub level: u32,
    /// `values[i]` é o valor de `stats[i]`. Stat sem coluna (lista mais curta) vale 1 no PoB (stat de flag).
    #[serde(default)]
    pub values: Vec<f64>,
    /// `interpolation[i]`: 1 = valor direto; 2 = interpolação linear por nível; 3 = valor × efetividade
    /// (Modules/CalcTools.lua, `buildSkillInstanceStats`). Vazio = tudo direto.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub interpolation: Vec<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub actor_level: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_multiplier: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub crit_chance: Option<f64>,
}

/// Entrada de `statMap`: os mods que um stat do jogo vira **nesta skill** (vale antes do statmap geral).
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct SkillStatMap {
    #[serde(default)]
    pub mods: Vec<PobMod>,
    /// Valor do mod = valor do stat ÷ div (ex.: por minuto -> por segundo).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub div: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mult: Option<f64>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: Extra,
}

/// Um conjunto de stats da skill (parte da skill: o hit, a explosão, a versão infundida...).
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct StatSet {
    #[serde(default)]
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_effectiveness: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub incremental_effectiveness: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub damage_incremental_effectiveness: Option<f64>,
    /// Escopo dos textos em `skill_texts.json`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stat_description_scope: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub info_message: Option<String>,
    /// `attack`, `spell`, `area`, `projectile`, `minion`... Mapa porque existe `hit: false`.
    #[serde(default)]
    pub base_flags: BTreeMap<String, bool>,
    #[serde(default)]
    pub constant_stats: Vec<SkillStat>,
    /// Stat ids do jogo com valor por nível (`levels[].values`, mesma ordem).
    #[serde(default)]
    pub stats: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub not_minion_stat: Vec<String>,
    #[serde(default)]
    pub levels: Vec<StatSetLevel>,
    #[serde(default, skip_serializing_if = "HashMap::is_empty")]
    pub stat_map: HashMap<String, SkillStatMap>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub base_mods: Vec<PobMod>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: Extra,
}

impl StatSet {
    /// Linha do nível da gem (base 1). Como no PoB, sem a linha vale a primeira.
    pub fn level(&self, level: u32) -> Option<&StatSetLevel> {
        level_row(&self.levels, level, |l| l.level).or_else(|| self.levels.first())
    }

    /// Valor cru de um stat por nível, sem interpolar; `None` se o stat não é deste conjunto.
    /// Stat sem coluna vale 1, como no PoB. Stats constantes ficam em `constant_stats`.
    pub fn level_stat(&self, level: u32, stat: &str) -> Option<f64> {
        let index = self.stats.iter().position(|s| s == stat)?;
        Some(self.level(level).and_then(|l| l.values.get(index)).copied().unwrap_or(1.0))
    }

    pub fn constant_stat(&self, stat: &str) -> Option<f64> {
        self.constant_stats.iter().find(|s| s.id == stat).map(|s| s.value)
    }
}

/// Skill ativa ou support (`grantedEffect` do PoB), pela chave de `Data/Skills/*.lua`.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Skill {
    pub id: String,
    /// Arquivo do PoB de onde veio.
    #[serde(default)]
    pub file: String,
    #[serde(default)]
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_type_name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// 1 = Str, 2 = Dex, 3 = Int, 4 = sem cor.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<u32>,
    #[serde(default)]
    pub support: bool,
    #[serde(default)]
    pub hidden: bool,
    #[serde(default)]
    pub from_tree: bool,
    #[serde(default)]
    pub from_item: bool,
    #[serde(default)]
    pub legacy: bool,
    #[serde(default)]
    pub is_lineage: bool,
    #[serde(default)]
    pub is_trigger: bool,
    #[serde(default)]
    pub cannot_be_supported: bool,
    #[serde(default)]
    pub ignore_minion_types: bool,
    #[serde(default)]
    pub grants_thorns_damage: bool,
    #[serde(default)]
    pub minion_has_item_set: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cast_time: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub skill_totem_id: Option<u32>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub gem_family: Vec<String>,
    /// Nomes de `SkillType` (Data/Global.lua).
    #[serde(default)]
    pub skill_types: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub weapon_types: Vec<String>,
    /// Support: tipos exigidos, em notação pós-fixa (`["Persistent", "Buff", "AND"]`), como no PoB.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub require_skill_types: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub exclude_skill_types: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub add_skill_types: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub add_flags: Vec<String>,
    /// Ids de `minions.json`. `Some(vec![])` = a skill invoca um minion escolhido fora dos dados (espectro, fera).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub minion_list: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub minion_skill_types: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub minion_uses: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub quality_stats: Vec<SkillStat>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub alt_quality_stats: Vec<SkillStat>,
    #[serde(default)]
    pub levels: Vec<SkillLevel>,
    #[serde(default)]
    pub stat_sets: Vec<StatSet>,
    /// Hoje o PoB só tem `statMap`/`baseMods` nos statSets; se aparecerem na skill, chegam aqui.
    #[serde(default, skip_serializing_if = "HashMap::is_empty")]
    pub stat_map: HashMap<String, SkillStatMap>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub base_mods: Vec<PobMod>,
    /// Funções Lua que a skill tem no PoB e que não viram dado (`preDamageFunc`...): lógica a portar à mão.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub has_custom_logic: Vec<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: Extra,
}

impl Skill {
    /// Linha do nível da gem (base 1). `None` se a skill não tem esse nível.
    pub fn level(&self, level: u32) -> Option<&SkillLevel> {
        level_row(&self.levels, level, |l| l.level)
    }

    pub fn has_type(&self, skill_type: &str) -> bool {
        self.skill_types.iter().any(|t| t == skill_type)
    }
}

/// Quase sempre os níveis são 1..n em ordem; algumas skills só têm um nível solto (ex.: só o 20).
fn level_row<T>(rows: &[T], level: u32, of: impl Fn(&T) -> u32) -> Option<&T> {
    match rows.get(level.wrapping_sub(1) as usize) {
        Some(row) if of(row) == level => Some(row),
        _ => rows.iter().find(|r| of(r) == level),
    }
}

/// Gem (`Data/Gems.lua`): liga o nome que o jogador vê ao(s) efeito(s) em `skills`.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct GemData {
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_type_name: Option<String>,
    #[serde(default)]
    pub game_id: String,
    #[serde(default)]
    pub variant_id: String,
    #[serde(default)]
    pub granted_effect_id: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub additional_granted_effect_ids: Vec<String>,
    /// `additionalStatSet1..n` do PoB: ids de statSets extras da gem (não são chaves de `skills`).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub additional_stat_sets: Vec<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub gem_type: String,
    #[serde(default)]
    pub tag_string: String,
    #[serde(default)]
    pub req_str: f64,
    #[serde(default)]
    pub req_dex: f64,
    #[serde(default)]
    pub req_int: f64,
    #[serde(default)]
    pub tier: f64,
    #[serde(default)]
    pub natural_max_level: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gem_family: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weapon_requirements: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub granted_effect_display_order: Vec<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub secondary_effect_name: Option<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: Extra,
}

impl GemData {
    /// `gemData.grantedEffectList` do PoB (`Modules/Data.lua`, `setupGem`): o efeito principal e os adicionais, na
    /// ordem de `grantedEffectDisplayOrder` (numa gem de besta ou de trap o tiro vem antes da munição ou do arremesso).
    /// É a ordem em que as skills da gem entram na lista do grupo, e a que `mainActiveSkill` conta.
    pub fn granted_effects(&self) -> Vec<&str> {
        let list: Vec<&str> = std::iter::once(self.granted_effect_id.as_str()).chain(self.additional_granted_effect_ids.iter().map(String::as_str)).collect();
        let mut used = vec![false; list.len()];
        let mut out = Vec::with_capacity(list.len());
        for (i, order) in self.granted_effect_display_order.iter().enumerate() {
            let index = *order as usize;
            let pick = if index < list.len() && !used[index] { index } else { i };
            if let Some(id) = list.get(pick) {
                out.push(*id);
                used[pick] = true;
            }
        }
        out.extend(list.iter().zip(&used).filter(|(_, u)| !**u).map(|(id, _)| *id));
        out
    }
}

/// As skills ativas da gem `name` (a de efeito principal `effect_id`) na ordem do PoB (`GemData::granted_effects`):
/// Siege Ballista = a colocação e a Artillery; Explosive Shot = o tiro e a munição; Fire Trap = a trap e o arremesso.
/// Um nome que é o id de um efeito vale só por ele. Efeito sem statSet não entra na lista de skills do PoB.
pub fn gem_actives<'a>(data: &'a crate::GameData, name: &str, effect_id: &str) -> Vec<&'a Skill> {
    let gem = data.skills.gems_named(name).into_iter().find(|g| g.granted_effect_id == effect_id);
    let list: Vec<&Skill> = gem.map_or(Vec::new(), |g| data.effects_of(g));
    if list.is_empty() {
        data.skill(effect_id).into_iter().collect()
    } else {
        list
    }
}

/// A skill e o statSet (base 0) de uma `parte` da gem: as partes numeram os statSets de cada skill ativa dela, na
/// ordem de `gem_actives`. O terceiro valor é quantas partes vêm antes da skill. Parte além da última: a última da
/// primeira skill.
pub fn resolve_part<'a>(actives: &[&'a Skill], part: u32) -> Option<(&'a Skill, usize, usize)> {
    let index = part.max(1) as usize - 1;
    let mut before = 0;
    for s in actives {
        let sets = s.stat_sets.len().max(1);
        if index < before + sets {
            return Some((s, index - before, before));
        }
        before += sets;
    }
    actives.first().map(|s| (*s, s.stat_sets.len().saturating_sub(1), 0))
}

/// Tipo de custo (`Data/Costs.lua`): liga o recurso de `SkillLevel::cost` ao stat do jogo.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct CostType {
    pub resource: String,
    #[serde(default)]
    pub stat: String,
    #[serde(default)]
    pub divisor: f64,
    #[serde(default)]
    pub resource_string: String,
}

/// `skills.json`.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct SkillsData {
    /// De onde cada parte veio (arquivo e versão do PoB).
    #[serde(default)]
    pub source: BTreeMap<String, Value>,
    #[serde(default)]
    pub counts: Value,
    /// Referências que não fecham dentro dos dados do PoB.
    #[serde(default)]
    pub missing: Value,
    /// Nome de `SkillType` -> número do jogo (ActiveSkillType.dat).
    #[serde(default)]
    pub skill_type_ids: HashMap<String, u32>,
    #[serde(default)]
    pub costs: Vec<CostType>,
    /// `data.gameConstants` do PoB (GameConstants.dat), ex.: `SkillDamageBaseEffectiveness`.
    #[serde(default)]
    pub game_constants: HashMap<String, f64>,
    #[serde(default)]
    pub skills: HashMap<String, Skill>,
    #[serde(default)]
    pub gems: HashMap<String, GemData>,
    /// Índices de `gems` (nome, efeito concedido, nome em minúsculas), montados no primeiro uso.
    #[serde(skip)]
    pub index: Lazy<GemIndex>,
}

/// Índices das gems: listas de chaves de `SkillsData::gems` em ordem de id.
#[derive(Debug)]
pub struct GemIndex {
    by_name: KeyIndex,
    by_effect: KeyIndex,
    by_granted_name: KeyIndex,
}

impl SkillsData {
    pub fn get(&self, id: &str) -> Option<&Skill> {
        self.skills.get(id)
    }

    /// Gems com esse nome, em ordem de id (o mesmo nome pode ter mais de uma gem, ex.: versão de item).
    pub fn gems_named(&self, name: &str) -> Vec<&GemData> {
        self.pick(self.index().by_name.get(name))
    }

    /// Gems cujo efeito principal é `effect`, em ordem de id.
    pub fn gems_of_effect(&self, effect: &str) -> Vec<&GemData> {
        self.pick(self.index().by_effect.get(effect))
    }

    /// Gems pelo nome da skill que concedem, em minúsculas (`gemIdLookup` do ModParser: skill de item usa o nome da
    /// base), em ordem de id. Só as que têm o efeito nos dados.
    pub fn gems_granting(&self, lower_name: &str) -> Vec<&GemData> {
        self.pick(self.index().by_granted_name.get(lower_name))
    }

    fn pick(&self, keys: Option<&Vec<String>>) -> Vec<&GemData> {
        keys.map_or(Vec::new(), |k| k.iter().filter_map(|k| self.gems.get(k)).collect())
    }

    fn index(&self) -> &GemIndex {
        self.index.get(|| GemIndex {
            by_name: index_by(self.gems.iter(), |g| &g.id, |g| Some(g.name.clone())),
            by_effect: index_by(self.gems.iter(), |g| &g.id, |g| Some(g.granted_effect_id.clone())),
            by_granted_name: index_by(self.gems.iter(), |g| &g.id, |g| {
                let s = self.skills.get(&g.granted_effect_id)?;
                Some(if s.from_item { s.base_type_name.as_deref().unwrap_or(&g.name) } else { &g.name }.to_lowercase())
            }),
        })
    }
}

// --- items.json -----------------------------------------------------------------------------------------------

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct ItemReq {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub level: Option<f64>,
    #[serde(default, rename = "str", skip_serializing_if = "Option::is_none")]
    pub strength: Option<f64>,
    #[serde(default, rename = "dex", skip_serializing_if = "Option::is_none")]
    pub dexterity: Option<f64>,
    #[serde(default, rename = "int", skip_serializing_if = "Option::is_none")]
    pub intelligence: Option<f64>,
}

/// Dados de arma da base. Dano que a base não tem fica `None`.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct WeaponBase {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub physical_min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub physical_max: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fire_min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fire_max: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cold_min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cold_max: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lightning_min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lightning_max: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub chaos_min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub chaos_max: Option<f64>,
    /// Em % (5 = 5%).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub crit_chance_base: Option<f64>,
    /// Ataques por segundo.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub attack_rate_base: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub range: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reload_time_base: Option<f64>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct ArmourBase {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub armour: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub evasion: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub energy_shield: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ward: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub block_chance: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub movement_penalty: Option<f64>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct FlaskBase {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub life: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mana: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub duration: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub charges_used: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub charges_max: Option<f64>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct CharmBase {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub duration: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub charges_used: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub charges_max: Option<f64>,
    /// Linhas de texto do efeito.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub buff: Vec<String>,
}

/// Base de item (`Data/Bases/*.lua`), pela chave do PoB (id de metadata do jogo).
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct ItemBase {
    pub id: String,
    #[serde(default)]
    pub file: String,
    #[serde(default)]
    pub name: String,
    /// `One Hand Sword`, `Body Armour`, `Ring`...
    #[serde(default, rename = "type")]
    pub item_type: String,
    /// `Armour/Evasion`, `Warstaff`, `Life`...
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sub_type: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quality: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub socket_limit: Option<u32>,
    #[serde(default)]
    pub hidden: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spirit: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub charm_limit: Option<u32>,
    #[serde(default)]
    pub granted_skills_have_no_reservation: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub variant_list: Vec<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    /// Linhas do implícito, texto do jogo com faixas (`+(16-24) to all Attributes`).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub implicit: Vec<String>,
    /// Tags de mod de cada linha do implícito.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub implicit_mod_types: Vec<Vec<String>>,
    #[serde(default)]
    pub req: ItemReq,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weapon: Option<WeaponBase>,
    /// `Some` vazio existe: base de armadura sem valores no PoB.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub armour: Option<ArmourBase>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub flask: Option<FlaskBase>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub charm: Option<CharmBase>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: Extra,
}

/// Mod de item (afixo, corrupção, mod de joia...). Chave em `ItemsData::mods`: `"<domain>:<id>"`.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct ItemMod {
    pub id: String,
    /// Tabela do PoB (`data.itemMods`): `Item`, `Jewel`, `Flask`, `Charm`, `Corruption`, `Exclusive`,
    /// `Desecrated`, `Bloodmarked`, `Prospero's Coin`.
    #[serde(default)]
    pub domain: String,
    /// `Prefix`, `Suffix`, `Corrupted`, `SpecialCorrupted`; `None` onde o PoB não diz (mods exclusivos).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
    #[serde(default)]
    pub affix: String,
    #[serde(default)]
    pub group: String,
    #[serde(default)]
    pub level: u32,
    /// Linhas de texto do jogo, com faixas (`+(5-8) to Strength`).
    #[serde(default)]
    pub lines: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub stat_order: Vec<f64>,
    /// `(tag da base, peso)`, na ordem do PoB: vale a primeira tag que a base tem.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub weights: Vec<(String, f64)>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub mod_tags: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tags: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub node_type: Option<u32>,
    #[serde(default)]
    pub unscalable: bool,
    /// Hash do stat no site de trade -> linhas.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub trade_hashes: BTreeMap<String, Vec<String>>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: Extra,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct RuneBonded {
    #[serde(default)]
    pub lines: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub stat_order: Vec<f64>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: Extra,
}

/// O que um augment (Rune, Soul Core, Idol...) dá num tipo de item.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct RuneSlot {
    #[serde(default)]
    pub lines: Vec<String>,
    /// `Rune`, `SoulCore`, `Idol`, `AbyssalEye`, `CongealedMist`.
    #[serde(default)]
    pub kind: String,
    #[serde(default)]
    pub level_req: u32,
    #[serde(default)]
    pub local_mod: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub stat_order: Vec<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit_id: Option<String>,
    #[serde(default)]
    pub is_socket_bound: bool,
    #[serde(default)]
    pub can_socket_in_chakra_slots: bool,
    #[serde(default)]
    pub can_socket_in_corrupted_sanctified: bool,
    #[serde(default)]
    pub can_socket_in_jewellery: bool,
    #[serde(default)]
    pub can_socket_in_unique_items: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bonded: Option<RuneBonded>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub trade_hashes: BTreeMap<String, Vec<String>>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: Extra,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Rune {
    pub name: String,
    /// Tipo de item do PoB em minúsculas (`weapon`, `armour`, `caster`, `helmet`, `one hand mace`...).
    #[serde(default)]
    pub slots: BTreeMap<String, RuneSlot>,
}

/// `items.json`.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct ItemsData {
    #[serde(default)]
    pub source: BTreeMap<String, Value>,
    #[serde(default)]
    pub counts: Value,
    /// Nome antigo (antes da 1.0) -> nome atual da base.
    #[serde(default)]
    pub renamed_bases: HashMap<String, String>,
    #[serde(default)]
    pub bases: HashMap<String, ItemBase>,
    #[serde(default)]
    pub mods: HashMap<String, ItemMod>,
    #[serde(default)]
    pub runes: HashMap<String, Rune>,
    /// Nome -> chaves de `bases`, montado no primeiro uso.
    #[serde(skip)]
    pub base_index: Lazy<KeyIndex>,
}

impl ItemsData {
    /// Bases com esse nome, em ordem de id (nomes se repetem entre bases diferentes).
    pub fn bases_named(&self, name: &str) -> Vec<&ItemBase> {
        let index = self.base_index.get(|| index_by(self.bases.iter(), |b| &b.id, |b| Some(b.name.clone())));
        index.get(name).map_or(Vec::new(), |k| k.iter().filter_map(|k| self.bases.get(k)).collect())
    }

    pub fn item_mod(&self, domain: &str, id: &str) -> Option<&ItemMod> {
        self.mods.get(&format!("{domain}:{id}"))
    }
}

// --- minions.json ---------------------------------------------------------------------------------------------

/// Monstro invocável (`Data/Minions.lua`, `Data/Spectres.lua`). Vida, dano, armadura, evasão e ES são
/// multiplicadores sobre as tabelas por nível, não valores finais.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Minion {
    pub id: String,
    #[serde(default)]
    pub file: String,
    /// Veio de Spectres.lua.
    #[serde(default)]
    pub spectre: bool,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub life: f64,
    #[serde(default)]
    pub damage: f64,
    #[serde(default)]
    pub damage_spread: f64,
    /// Segundos por ataque.
    #[serde(default)]
    pub attack_time: f64,
    #[serde(default)]
    pub attack_range: f64,
    #[serde(default)]
    pub accuracy: f64,
    #[serde(default)]
    pub crit_chance: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub armour: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub evasion: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub energy_shield: Option<f64>,
    #[serde(default)]
    pub fire_resist: f64,
    #[serde(default)]
    pub cold_resist: f64,
    #[serde(default)]
    pub lightning_resist: f64,
    #[serde(default)]
    pub chaos_resist: f64,
    #[serde(default)]
    pub companion_fire_resist: f64,
    #[serde(default)]
    pub companion_cold_resist: f64,
    #[serde(default)]
    pub companion_lightning_resist: f64,
    #[serde(default)]
    pub companion_chaos_resist: f64,
    #[serde(default)]
    pub base_damage_ignores_attack_speed: bool,
    #[serde(default)]
    pub base_movement_speed: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spectre_reservation: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub companion_reservation: Option<f64>,
    /// Nome do limite no PoB (`ActiveZombieLimit`...); espectros levam `ActiveSpectreLimit`, como em Data.lua.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub monster_category: Option<String>,
    #[serde(default)]
    pub monster_tags: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weapon_type1: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weapon_type2: Option<String>,
    /// Ids em `skills.json`; os que o PoB não tem estão em `MinionsData::missing`.
    #[serde(default)]
    pub skill_list: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub spawn_location: Vec<String>,
    #[serde(default)]
    pub mod_list: Vec<PobMod>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub extra_flags: Vec<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: Extra,
}

/// `minions.json`.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct MinionsData {
    #[serde(default)]
    pub source: BTreeMap<String, Value>,
    #[serde(default)]
    pub counts: Value,
    #[serde(default)]
    pub missing: Value,
    /// Tabelas por nível de `Data/Misc.lua` (índice 0 = nível 1): `monster_life`, `monster_ally_life`,
    /// `monster_damage`, `monster_ally_damage`, `monster_accuracy`, `monster_evasion`, `monster_armour`,
    /// `monster_ailment_threshold`, `monster_poise_threshold`, `monster_leech_resistance`; e `minion_level`
    /// (índice 0 = nível 1 da gem).
    #[serde(default)]
    pub tables: HashMap<String, Vec<f64>>,
    /// `monster_constants` e `player_minion_intrinsic_stats`: stat id do jogo -> valor.
    #[serde(default)]
    pub constants: HashMap<String, HashMap<String, f64>>,
    /// Multiplicadores por chave (`monster_variety_life_mult` por nome do monstro; `totem_life_mult` por id de
    /// totem; `map_level_*` por nível, chave em texto).
    #[serde(default)]
    pub by_key: HashMap<String, HashMap<String, f64>>,
    #[serde(default)]
    pub minions: HashMap<String, Minion>,
}

impl MinionsData {
    pub fn get(&self, id: &str) -> Option<&Minion> {
        self.minions.get(id)
    }

    /// Valor da tabela no nível (base 1), preso às pontas; `None` se a tabela não existe.
    pub fn at_level(&self, table: &str, level: u32) -> Option<f64> {
        let t = self.tables.get(table)?;
        t.get((level.max(1) as usize - 1).min(t.len().checked_sub(1)?)).copied()
    }
}

// --- skill_texts.json (não entra em GameData::load: só quem mostra texto precisa) ------------------------------

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct StatTextVariant {
    /// Um par `[mín, máx]` por stat; `"#"` = sem limite, `"!"` no primeiro = "diferente de".
    #[serde(default)]
    pub limit: Vec<Vec<Value>>,
    /// Texto do jogo com `{0}`, `{1}`... no lugar dos valores.
    #[serde(default)]
    pub text: String,
    /// Transformações do valor antes de mostrar (`{"k": "negate", "v": 1}`, `per_minute_to_per_second`...).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub handlers: Vec<Value>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: Extra,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct StatText {
    pub stats: Vec<String>,
    #[serde(default)]
    pub variants: Vec<StatTextVariant>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: Extra,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct StatTextScope {
    #[serde(default)]
    pub file: String,
    /// Escopo onde procurar o que este não tem.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent: Option<String>,
    #[serde(default)]
    pub entries: Vec<StatText>,
}

/// `skill_texts.json`: textos dos stats de skill (`Data/StatDescriptions` do PoB), por escopo.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct SkillTexts {
    #[serde(default)]
    pub source: BTreeMap<String, Value>,
    #[serde(default)]
    pub counts: Value,
    #[serde(default)]
    pub scopes: HashMap<String, StatTextScope>,
}

impl SkillTexts {
    /// Lê `skill_texts.json` da pasta de uma versão.
    pub fn load(dir: &std::path::Path) -> Result<SkillTexts, String> {
        let path = dir.join("skill_texts.json");
        let text = std::fs::read_to_string(&path).map_err(|e| format!("{}: {e}", path.display()))?;
        serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display()))
    }

    /// Texto de um stat num escopo, subindo pela cadeia `parent`.
    pub fn find(&self, scope: &str, stat: &str) -> Option<&StatText> {
        let mut name = Some(scope);
        let mut hops = 0;
        while let Some(n) = name {
            let s = self.scopes.get(n)?;
            if let Some(found) = s.entries.iter().find(|e| e.stats.iter().any(|x| x == stat)) {
                return Some(found);
            }
            name = s.parent.as_deref();
            hops += 1;
            if hops > 16 {
                return None;
            }
        }
        None
    }
}
