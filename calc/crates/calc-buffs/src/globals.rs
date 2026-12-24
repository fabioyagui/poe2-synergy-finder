//! Os modificadores de efeito global de uma skill (`GlobalEffect`: buff, aura, debuff, curse) viram a `buffList`.
//! Porta `mergeStatSet`/`calcs.mergeSkillInstanceMods` (só a parte global, que a parte Ataque deixa de fora) e o
//! trecho "Separate global effect modifiers" de `calcs.buildActiveSkillModList` (PoB `Modules/CalcActiveSkill.lua`).
//! Path of Building Community, MIT.
use calc_core::fast::{FastHasher, FastMap};
use calc_core::{GameData, Mod, ModKind, PobMod, Skill, SkillStatMap, StatSet};
use calc_offence::{convert, instance_stats, ActiveSkill, Converted};
use serde_json::Value;
use std::cell::RefCell;
use std::hash::Hasher;
use std::rc::Rc;
use std::sync::{Arc, Weak};

/// Um modificador de buff, ainda sem a escala do efeito.
#[derive(Clone, Debug)]
pub struct BuffMod {
    pub m: Mod,
    /// Tag `unscalable`: o efeito do buff não muda o valor.
    pub unscalable: bool,
    /// Tag `Multiplier` com `limitVar`: o teto é o valor de `Multiplier:<limitVar>` na hora de aplicar.
    pub limit_var: Option<String>,
}

/// Um efeito de `activeSkill.buffList`.
#[derive(Clone, Debug)]
pub struct Buff {
    /// `effectType`: Buff, Aura, Debuff, AuraDebuff, Curse, Guard, Warcry, Link...
    pub kind: String,
    pub name: String,
    /// `effectCond`: condição do jogador para o efeito existir.
    pub cond: Option<String>,
    pub enemy_cond: Option<String>,
    /// O efeito vem da própria skill ativa (e não de um support): usa a lista e o `cfg` da skill.
    pub active_skill_buff: bool,
    pub remnant: bool,
    pub allow_totem_buff: bool,
    pub mods: Vec<BuffMod>,
}

fn is_global(tag: &Value) -> bool {
    tag.get("type").and_then(|v| v.as_str()) == Some("GlobalEffect")
}

fn lookup<'a>(data: &'a GameData, skill: &'a Skill, set: &'a StatSet, stat: &str) -> Option<&'a SkillStatMap> {
    set.stat_map.get(stat).or_else(|| skill.stat_map.get(stat)).or_else(|| data.skillstatmap.stats.get(stat))
}

fn extra_num(map: &SkillStatMap, key: &str) -> Option<f64> {
    map.extra.get(key).and_then(|v| v.as_f64().or_else(|| v.as_bool().map(|b| if b { 1.0 } else { 0.0 })))
}

struct Raw<'a> {
    m: &'a PobMod,
    value: Option<f64>,
    source: String,
    from_active: bool,
    stat: String,
}

/// Mods globais de um statSet. `only_new`: o statSet não é o escolhido, e os stats já lidos no escolhido não se
/// repetem (`selectedGlobalStats` do PoB).
#[allow(clippy::too_many_arguments)]
fn collect<'a>(
    data: &'a GameData,
    skill: &'a Skill,
    set: &'a StatSet,
    level: u32,
    quality: u32,
    actor_level: f64,
    from_active: bool,
    selected: &mut Vec<String>,
    only_new: bool,
    out: &mut Vec<Raw<'a>>,
) {
    let source = format!("Skill:{}", skill.id);
    for (stat, value) in instance_stats(data, skill, set, level, quality, actor_level) {
        let Some(map) = lookup(data, skill, set, stat) else { continue };
        if only_new && selected.iter().any(|s| s == stat) {
            continue;
        }
        let mod_value = extra_num(map, "value")
            .unwrap_or(value * map.mult.unwrap_or(1.0) / map.div.unwrap_or(1.0) + extra_num(map, "base").unwrap_or(0.0));
        for m in map.mods.iter().filter(|m| m.tags.iter().any(is_global)) {
            if !only_new && from_active && !selected.iter().any(|s| s == stat) {
                selected.push(stat.to_string());
            }
            out.push(Raw { m, value: Some(mod_value), source: source.clone(), from_active, stat: stat.to_string() });
        }
    }
    for m in set.base_mods.iter().filter(|m| m.tags.iter().any(is_global)) {
        out.push(Raw { m, value: None, source: source.clone(), from_active, stat: String::new() });
    }
}

/// `buff_list` e o que ela não traduziu.
pub type BuffList = (Vec<Buff>, Vec<(String, String)>);

/// Uma lista guardada, com tudo o que `buff_list` lê: ids, níveis e qualidades da skill e dos supports, a parte, o
/// nível do ator e a distância. (O resto sai dos dados do jogo.)
struct Cached {
    id: String,
    part: u32,
    level: u32,
    quality: u32,
    actor_level: u64,
    dist: u64,
    supports: Vec<(String, u32, u32)>,
    list: Rc<BuffList>,
}

#[derive(Default)]
struct BuffCache {
    data: Weak<GameData>,
    lists: FastMap<u64, Vec<Cached>>,
    count: usize,
}

/// Teto de listas guardadas por thread; ao passar, a tabela é esvaziada.
const BUFF_CACHE_MAX: usize = 1024;

thread_local! {
    static BUFF_CACHE: RefCell<BuffCache> = RefCell::default();
}

/// `buff_list`, reaproveitando a lista de uma skill montada do mesmo jeito. `CALC_NO_SKILL_CACHE=1` desliga.
pub fn buff_list_shared(data: &Arc<GameData>, skill: &ActiveSkill, actor_level: f64, dist: f64) -> Rc<BuffList> {
    let make = || {
        let mut notes = Vec::new();
        let list = buff_list(data, skill, actor_level, dist, &mut notes);
        Rc::new((list, notes))
    };
    if !calc_offence::skill_cache_on() {
        return make();
    }
    let mut h = FastHasher::default();
    h.write(skill.id.as_bytes());
    for v in [skill.part, skill.level, skill.quality] {
        h.write_u32(v);
    }
    for s in &skill.supports {
        h.write(s.id.as_bytes());
        h.write_u32(s.level);
        h.write_u32(s.quality);
    }
    let key = h.finish();
    BUFF_CACHE.with(|cache| {
        let mut cache = cache.borrow_mut();
        if !std::ptr::eq(cache.data.as_ptr(), Arc::as_ptr(data)) {
            *cache = BuffCache { data: Arc::downgrade(data), ..Default::default() };
        }
        let same = |c: &Cached| {
            c.id == skill.id
                && (c.part, c.level, c.quality) == (skill.part, skill.level, skill.quality)
                && (c.actor_level, c.dist) == (actor_level.to_bits(), dist.to_bits())
                && c.supports.len() == skill.supports.len()
                && c.supports.iter().zip(&skill.supports).all(|(a, b)| a.0 == b.id && a.1 == b.level && a.2 == b.quality)
        };
        if let Some(c) = cache.lists.get(&key).and_then(|l| l.iter().find(|c| same(c))) {
            return c.list.clone();
        }
        let list = make();
        if cache.count >= BUFF_CACHE_MAX {
            cache.lists.clear();
            cache.count = 0;
        }
        cache.count += 1;
        cache.lists.entry(key).or_default().push(Cached {
            id: skill.id.clone(),
            part: skill.part,
            level: skill.level,
            quality: skill.quality,
            actor_level: actor_level.to_bits(),
            dist: dist.to_bits(),
            supports: skill.supports.iter().map(|s| (s.id.clone(), s.level, s.quality)).collect(),
            list: list.clone(),
        });
        list
    })
}

/// A `buffList` da skill montada. O que não cabe no motor vai para `unmodelled` (fonte, o quê).
pub fn buff_list(data: &GameData, skill: &ActiveSkill, actor_level: f64, dist: f64, unmodelled: &mut Vec<(String, String)>) -> Vec<Buff> {
    let mut raws: Vec<Raw> = Vec::new();
    let Some(active) = data.skill(&skill.id) else { return Vec::new() };
    // Supports primeiro (a ordem em que o PoB junta a lista da skill), todos os statSets.
    for s in &skill.supports {
        let Some(effect) = data.skill(&s.id) else { continue };
        let mut none = Vec::new();
        for set in &effect.stat_sets {
            collect(data, effect, set, s.level, s.quality, actor_level, false, &mut none, false, &mut raws);
        }
    }
    let index = (skill.part.max(1) as usize - 1).min(active.stat_sets.len().saturating_sub(1));
    let mut selected = Vec::new();
    if let Some(set) = active.stat_sets.get(index) {
        collect(data, active, set, skill.level, skill.quality, actor_level, true, &mut selected, false, &mut raws);
    }
    for (i, set) in active.stat_sets.iter().enumerate() {
        if i != index {
            collect(data, active, set, skill.level, skill.quality, actor_level, true, &mut selected, true, &mut raws);
        }
    }

    let mut buffs: Vec<Buff> = Vec::new();
    for raw in raws {
        let tag = raw.m.tags.iter().find(|t| is_global(t)).cloned().unwrap_or(Value::Null);
        let text = |key: &str| tag.get(key).and_then(|v| v.as_str()).map(|s| s.to_string());
        let on = |key: &str| tag.get(key).and_then(|v| v.as_bool()).unwrap_or(false);
        let kind = text("effectType").unwrap_or_default();
        let name = text("effectName").unwrap_or_else(|| active.name.clone());
        let what = if raw.stat.is_empty() { raw.m.name.clone() } else { format!("{}: {}", raw.stat, raw.m.name) };
        for key in ["modCond", "effectStackVar", "effectStackLimit", "effectStackLimitVar", "applyNotPlayer", "applyMinions"] {
            if tag.get(key).is_some() {
                unmodelled.push((raw.source.clone(), format!("{kind} {name}: {what}: tag {key} do efeito global")));
            }
        }
        // O mod sem a tag do efeito, e sem o `limitVar` (resolvido ao aplicar o buff).
        let mut plain = raw.m.clone();
        plain.tags.retain(|t| !is_global(t));
        let mut limit_var = None;
        for t in plain.tags.iter_mut() {
            if t.get("type").and_then(|v| v.as_str()) == Some("Multiplier") {
                if let Some(v) = t.get("limitVar").and_then(|v| v.as_str()) {
                    limit_var = Some(v.to_string());
                    if let Some(obj) = t.as_object_mut() {
                        obj.remove("limitVar");
                    }
                }
            }
        }
        // Debuff no inimigo que depende de quem o põe (Subjugation: `BannerPlanted` e a Armour do jogador): a condição
        // vira a do efeito, e o "por Armour" lê a saída que `calc_offence::exposure` deixa no inimigo.
        let owner = if kind.ends_with("Debuff") { from_owner(&mut plain) } else { Owner::default() };
        let converted = match convert(&plain, raw.value, &raw.source, dist) {
            Converted::Mod(mut m) => {
                if let Some(limit) = owner.limit_total {
                    m.scale = Some(calc_core::Scale { percent_of: None, limit_total: Some(limit) });
                }
                m
            }
            Converted::Data(key, _) => {
                unmodelled.push((raw.source, format!("{kind} {name}: SkillData {} como efeito global", key.name())));
                continue;
            }
            Converted::Global(_) => continue,
            Converted::Skip(why) => {
                unmodelled.push((raw.source, format!("{kind} {name}: {why}")));
                continue;
            }
        };
        let buff = match buffs.iter_mut().find(|b| b.kind == kind && b.name == name) {
            Some(b) => b,
            None => {
                buffs.push(Buff {
                    kind: kind.clone(),
                    name: name.clone(),
                    cond: text("effectCond").or(owner.cond),
                    enemy_cond: text("effectEnemyCond"),
                    active_skill_buff: raw.from_active,
                    remnant: on("remnant"),
                    allow_totem_buff: on("allowTotemBuff"),
                    mods: Vec::new(),
                });
                buffs.last_mut().unwrap()
            }
        };
        let unscalable = on("unscalable");
        // Mesmo modificador duas vezes no mesmo efeito: BASE e INC somam.
        let same = buff.mods.iter_mut().find(|d| {
            same_params(&d.m, &converted) && d.limit_var == limit_var && matches!(d.m.kind, ModKind::Base | ModKind::Inc)
        });
        match same {
            Some(d) => d.m.value += converted.value,
            None => buff.mods.push(BuffMod { m: converted, unscalable, limit_var }),
        }
    }
    buffs
}

/// O que as tags `actor = "player"` de um debuff dizem.
#[derive(Default)]
struct Owner {
    cond: Option<String>,
    limit_total: Option<f64>,
}

/// Tira de `m` a `ActorCondition` do jogador (uma só) e troca o `PerStat` de Armour dele por
/// `calc_offence::OWNER_ARMOUR`. Qualquer outra forma fica como está, e `convert` a recusa com aviso.
fn from_owner(m: &mut PobMod) -> Owner {
    let mut owner = Owner::default();
    let text = |t: &Value, key: &str| t.get(key).and_then(|v| v.as_str()).map(str::to_string);
    let of_player = |t: &Value, ty: &str| text(t, "type").as_deref() == Some(ty) && text(t, "actor").as_deref() == Some("player");
    if let Some(i) = m.tags.iter().position(|t| of_player(t, "ActorCondition") && t.get("neg").is_none() && t.get("var").is_some()) {
        owner.cond = text(&m.tags[i], "var");
        m.tags.remove(i);
    }
    for t in m.tags.iter_mut().filter(|t| of_player(t, "PerStat") && text(t, "stat").as_deref() == Some("Armour")) {
        let Some(tag) = t.as_object_mut() else { continue };
        tag.remove("actor");
        tag.insert("stat".into(), calc_offence::OWNER_ARMOUR.into());
        if tag.remove("limitTotal").is_some() {
            owner.limit_total = tag.remove("limit").and_then(|v| v.as_f64());
        }
    }
    owner
}

/// `modLib.compareModParams`: mesmo nome, tipo, flags e tags.
pub fn same_params(a: &Mod, b: &Mod) -> bool {
    a.stat == b.stat && a.kind == b.kind && a.when == b.when && a.per == b.per && a.scale == b.scale && a.target == b.target
}
