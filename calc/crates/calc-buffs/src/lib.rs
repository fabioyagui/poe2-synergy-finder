//! Parte Buffs: as outras skills da build. Monta todas as skills ativas (grupos e skills concedidas por item ou nó),
//! aplica buffs e auras ao jogador e aos minions, debuffs, curses e marks ao inimigo, e calcula a reserva de
//! Spirit, Life e Mana.
//!
//! Portado do Path of Building do PoE 2 0.27.0 (Path of Building Community, licença MIT):
//! - `Modules/CalcPerform.lua`, `calcs.perform`: "Calculate number of active heralds and auras affecting self",
//!   "Combine buffs/debuffs" (tipos Buff, Aura, Debuff, AuraDebuff, Curse), `mergeBuff`, "Set curse limit",
//!   `determineCursePriority` e "Apply buff/debuff modifiers";
//! - `Modules/CalcDefence.lua`, `calcs.doActorLifeManaSpiritReservation` (a soma por skill; o total por reserva é
//!   escrito pela parte Defesas, módulo `spirit-reservation`);
//! - `Modules/CalcActiveSkill.lua` e `Modules/CalcSetup.lua`: ver `globals.rs` e `skills.rs`;
//! - `Classes/ModStore.lua`, `ScaleAddMod`; `Modules/Data.lua`, `data.highPrecisionMods` e `data.cursePriority`.
//!
//! Contrato (CONTRATO.md, "Formatos", seção Buffs):
//! - skill concedida = modificador `Base` `ExtraSkill:<nome ou id>` no ator, valor = nível, fonte = quem concede;
//! - reserva = modificadores `Base` no jogador `Reserved:<Life|Mana|Spirit><Base|Percent>` (fonte `Skill:<id>`) e
//!   a flag `ReservationModelled`; a parte Defesas soma e escreve `*Reserved`, `*Unreserved` e os percentuais.
mod after;
mod combat;
mod effects;
mod globals;
mod reserve;
mod skills;

pub use globals::{buff_list, buff_list_shared, Buff, BuffMod};
pub use skills::{active_skills, Built, EXTRA_SKILL};

use calc_core::{stat, ActorId, Env, Mod, ModDb, ModKind, Module, StatId, Target};
use calc_offence::db::{cfg_num, round_dec, Cfg, Ctx};
use globals::same_params;
use calc_core::fast::FastSet as HashSet;

pub fn modules() -> Vec<Box<dyn Module>> {
    vec![Box::new(Buffs), Box::new(after::AfterSkill)]
}

/// `data.highPrecisionMods` (PoB `Modules/Data.lua`): casas decimais que a escala de um buff preserva.
const HIGH_PRECISION: &[(&str, ModKind, i32)] = &[
    ("CritChance", ModKind::Base, 2),
    ("SelfCritChance", ModKind::Base, 2),
    ("LifeRegenPercent", ModKind::Base, 2),
    ("ManaRegenPercent", ModKind::Base, 2),
    ("EnergyShieldRegenPercent", ModKind::Base, 2),
    ("WardRegenPercent", ModKind::Base, 2),
    ("LifeRegen", ModKind::Base, 1),
    ("ManaRegen", ModKind::Base, 1),
    ("EnergyShieldRegen", ModKind::Base, 1),
    ("WardRegen", ModKind::Base, 1),
    ("RageRegen", ModKind::Base, 1),
    ("LifeDegenPercent", ModKind::Base, 2),
    ("ManaDegenPercent", ModKind::Base, 2),
    ("EnergyShieldDegenPercent", ModKind::Base, 2),
    ("LifeDegen", ModKind::Base, 1),
    ("ManaDegen", ModKind::Base, 1),
    ("EnergyShieldDegen", ModKind::Base, 1),
    ("DamageLifeLeech", ModKind::Base, 2),
    ("PhysicalDamageLifeLeech", ModKind::Base, 2),
    ("ElementalDamageLifeLeech", ModKind::Base, 2),
    ("FireDamageLifeLeech", ModKind::Base, 2),
    ("ColdDamageLifeLeech", ModKind::Base, 2),
    ("LightningDamageLifeLeech", ModKind::Base, 2),
    ("ChaosDamageLifeLeech", ModKind::Base, 2),
    ("DamageManaLeech", ModKind::Base, 2),
    ("PhysicalDamageManaLeech", ModKind::Base, 2),
    ("ElementalDamageManaLeech", ModKind::Base, 2),
    ("FireDamageManaLeech", ModKind::Base, 2),
    ("ColdDamageManaLeech", ModKind::Base, 2),
    ("LightningDamageManaLeech", ModKind::Base, 2),
    ("ChaosDamageManaLeech", ModKind::Base, 2),
    ("DamageEnergyShieldLeech", ModKind::Base, 2),
    ("PhysicalDamageEnergyShieldLeech", ModKind::Base, 2),
    ("ElementalDamageEnergyShieldLeech", ModKind::Base, 2),
    ("FireDamageEnergyShieldLeech", ModKind::Base, 2),
    ("ColdDamageEnergyShieldLeech", ModKind::Base, 2),
    ("LightningDamageEnergyShieldLeech", ModKind::Base, 2),
    ("ChaosDamageEnergyShieldLeech", ModKind::Base, 2),
    ("SupportManaMultiplier", ModKind::More, 4),
    ("ReservationMultiplier", ModKind::More, 4),
];

/// `data.cursePriority` (PoB `Modules/Data.lua`).
const CURSE_PRIORITY: &[(&str, f64)] = &[
    ("Temporal Chains", 1.0),
    ("Enfeeble", 2.0),
    ("Vulnerability", 3.0),
    ("Elemental Weakness", 4.0),
    ("Flammability", 5.0),
    ("Frostbite", 6.0),
    ("Conductivity", 7.0),
    ("Despair", 8.0),
    ("Punishment", 9.0),
    ("Warlord's Mark", 10.0),
    ("Assassin's Mark", 11.0),
    ("Sniper's Mark", 12.0),
    ("Poacher's Mark", 13.0),
    ("Weapon 1", 1000.0),
    ("Amulet", 2000.0),
    ("Helmet", 3000.0),
    ("Weapon 2", 4000.0),
    ("Body Armour", 5000.0),
    ("Gloves", 6000.0),
    ("Boots", 7000.0),
    ("Ring 1", 8000.0),
    ("Ring 2", 9000.0),
    ("Ring 3", 10000.0),
];
const SOCKET_PRIORITY_BASE: f64 = 100.0;
const CURSE_FROM_EQUIPMENT: f64 = 11000.0;
const CURSE_FROM_AURA: f64 = 20000.0;

fn priority_of(key: &str) -> f64 {
    CURSE_PRIORITY.iter().find(|(k, _)| *k == key).map_or(0.0, |(_, v)| *v)
}

/// Um modificador de buff já escalado, com o `limitVar` ainda por resolver.
#[derive(Clone)]
struct Scaled {
    m: Mod,
    limit_var: Option<String>,
}

/// `ModStore:ScaleAddMod`.
fn scale_mod(b: &BuffMod, scale: f64, nearest: bool) -> Scaled {
    let mut m = b.m.clone();
    if scale != 1.0 && !b.unscalable && m.kind != ModKind::Flag {
        let name = m.stat.text();
        let precision = HIGH_PRECISION
            .iter()
            .find(|(n, k, _)| *n == name && *k == m.kind)
            .map(|(_, _, p)| *p)
            .or(if m.value.floor() != m.value { Some(1) } else { None });
        m.value = match precision {
            Some(p) => {
                let power = 10f64.powi(p);
                (m.value * scale * power).floor() / power
            }
            None if nearest => {
                let v = m.value * scale;
                if v >= 0.0 {
                    (v + 0.5).floor()
                } else {
                    (v - 0.5).ceil()
                }
            }
            None => round_dec(m.value * scale, 2).trunc(),
        };
    }
    Scaled { m, limit_var: b.limit_var.clone() }
}

fn scale_all(mods: &[BuffMod], scale: f64, nearest: bool) -> Vec<Scaled> {
    mods.iter().map(|m| scale_mod(m, scale, nearest)).collect()
}

/// `mergeBuff`: junta uma instância do efeito, ficando com o maior valor de cada modificador.
fn merge_buff(src: Vec<Scaled>, dest: &mut Vec<(String, Vec<Scaled>)>, key: &str) {
    let index = match dest.iter().position(|(k, _)| k == key) {
        Some(i) => i,
        None => {
            dest.push((key.to_string(), Vec::new()));
            dest.len() - 1
        }
    };
    let list = &mut dest[index].1;
    for s in src {
        match list.iter_mut().find(|d| same_params(&d.m, &s.m) && d.limit_var == s.limit_var) {
            Some(d) => {
                if s.m.kind != ModKind::Flag && s.m.value > d.m.value {
                    *d = s;
                }
            }
            None => list.push(s),
        }
    }
}

struct Curse {
    name: String,
    priority: f64,
    is_mark: bool,
    ignore_limit: bool,
    mods: Vec<Scaled>,
}

/// Enduring Legacy (The Fallen Formation), que o PoB 0.27.0 não calcula: "Applies the Auras of socketed Banner Skills
/// around you, affecting you and nearby allies constantly without placing the Banners". O banner apoiado por ela dá a
/// aura sem `BannerPlanted`, com o efeito de `enduring_legacy_aura_effect_+%_final` no nível dela. Devolve o
/// multiplicador, ou `None` para banner fora dela. Quem lê "placed banner" (Valour) continua dependendo da config.
fn enduring_legacy(env: &Env, skill: &calc_offence::ActiveSkill) -> Option<f64> {
    let support = skill.supports.iter().find(|s| s.id == "SupportEnduringLegacyReservationPlayer")?;
    let set = env.data.skill(&support.id)?.stat_sets.first()?;
    let column = set.stats.iter().position(|s| s == ENDURING_LEGACY_EFFECT)?;
    Some(1.0 + set.level(support.level)?.values.get(column)? / 100.0)
}
/// Holyflame Link: os números do nível final da gem viram modificadores do jogador, que `calc-minion` aplica ao alvo
/// (a Life ainda não existe aqui). Só com `linkedToMinion` (a mesma opção do PoB para as outras links); sem ela, um aviso.
fn flame_link(env: &Env, skill: &calc_offence::ActiveSkill, out: &mut Plan) -> bool {
    let Some(set) = env.data.skill(&skill.id).and_then(|s| s.stat_sets.first()) else { return false };
    let value = |id: &str| {
        let at = set.stats.iter().position(|s| s == id)?;
        set.level(skill.level)?.values.get(at).copied()
    };
    let Some((min, max)) = value(LINK_STATS[0]).zip(value(LINK_STATS[1])) else { return false };
    if !cfg_on(env, "linkedToMinion") {
        return false;
    }
    let percent = set.constant_stats.iter().find(|c| c.id == LINK_STATS[2]).map_or(0.0, |c| c.value);
    for (name, v) in [("LinkFireMin", min), ("LinkFireMax", max), ("LinkFireLifePercent", percent)] {
        out.player_mods.push(Mod::new(StatId::of(name), ModKind::Base, v, &format!("Skill:{}", skill.id)));
    }
    true
}
/// Opção de ligar da Config.
fn cfg_on(env: &Env, key: &str) -> bool {
    env.build.config.get(key).is_some_and(|v| v.as_bool() == Some(true) || v.as_f64().is_some_and(|n| n != 0.0))
}
const LINK_MAX: &str = "flame_link_maximum_fire_attack_damage";
const LINK_OFF: &str = "Holyflame Link desligada na Config (linkedToMinion): o Fire Damage que ela dá ao minion não entra";
const WARCRY_INTIMIDATE: &str = "warcry_intimidate_for_ms";
const INTIMIDATE_OFF: &str =
    "Intimidate do Warcry desligado na Config (conditionEnemyIntimidated): os 10% increased Damage taken do inimigo não entram";
const LINK_STATS: [&str; 3] =
    ["flame_link_minimum_fire_attack_damage", LINK_MAX, "flame_link_added_fire_attack_damage_from_life_%"];

const ENDURING_LEGACY_EFFECT: &str = "enduring_legacy_aura_effect_+%_final";

/// O que o `setup` decide com o ambiente só para leitura, e depois grava.
#[derive(Default)]
struct Plan {
    buffs: Vec<(String, Vec<Scaled>)>,
    not_buff: HashSet<String>,
    minion_buffs: Vec<(String, Vec<Scaled>)>,
    debuffs: Vec<(String, Vec<Scaled>)>,
    curses: Vec<Curse>,
    player_conditions: Vec<String>,
    enemy_conditions: Vec<String>,
    heralds: Vec<String>,
    auras: Vec<String>,
    reserved: Vec<Mod>,
    unmodelled: Vec<(String, String)>,
    /// Parte Buffs 2: modificadores que os warcries põem direto no jogador (`Num<Warcry>Empowers`,
    /// `Multiplier:EmpoweringWarcryCount`, `InfernalExtraFireDamage`).
    player_mods: Vec<Mod>,
    /// A build tem um warcry que `calcs.offence` procura pelo nome (`after::EXERTING_NAMES`).
    exerting_warcry: bool,
}

fn data_flag(skill: &calc_offence::ActiveSkill, key: &str) -> bool {
    skill.data(StatId::of(key)).is_some_and(|v| v != 0.0)
}

/// Acréscimo da parte Minions 2: (inc, more) de `stats` no minion, lidos dos modificadores `target: minion` do dono
/// e avaliados na consulta dada (o `skillCfg` da aura, ou nenhuma skill). O minion ainda não foi montado quando os
/// buffs são planejados; condições que só o minion liga (`SummonSkillType:<tipo>`) não valem aqui.
fn minion_effect_on_self(env: &Env, actor: ActorId, q: &calc_core::Query, stats: &[StatId]) -> (f64, f64) {
    let (mut inc, mut more) = (0.0, 1.0);
    for m in env.actor(actor).mods.for_target(Target::Minion).filter(|m| stats.contains(&m.stat)) {
        let mut own = m.clone();
        own.target = Target::Own;
        match (own.kind, q.value(&own)) {
            (ModKind::Inc, Some(v)) => inc += v,
            (ModKind::More, Some(v)) => more *= 1.0 + v / 100.0,
            _ => {}
        }
    }
    (inc, more)
}

fn plan(env: &Env, actor: ActorId, built: &[Built]) -> Plan {
    let mut p = Plan::default();
    let conds = env.actor(actor).conditions.clone();
    let empty: HashSet<String> = HashSet::default();
    let no_mods = ModDb::default();
    let nil = Cfg { conds: &conds, types: &empty, flags: &empty, keywords: &empty };
    let actor_ctx = Ctx::new(env, actor, &no_mods);
    let actor_level = env.actor(actor).level as f64;
    let dist = cfg_num(env, "enemyDistance").unwrap_or(20.0);
    let enemy = env.actor(env.enemy);
    let enemy_q = env.query(env.enemy);
    let hexproof = enemy.mods.flag(stat!("Hexproof"), &enemy_q);
    let self_auras_only = actor_ctx.flag(&nil, stat!("SelfAurasOnlyAffectYou"));
    let auras_not_allies = self_auras_only
        || actor_ctx.flag(&nil, stat!("SelfAurasCannotAffectAllies"))
        || actor_ctx.flag(&nil, stat!("SelfAuraSkillsCannotAffectAllies"));

    // `env.player.mainSkill.skillCfg`, que o trecho dos warcries usa em duas somas.
    let main_skill = built.iter().find(|b| b.main && !b.skill.id.is_empty()).map(|b| &b.skill);
    let main_cfg = main_skill.map(|s| Cfg { conds: &conds, types: &s.types, flags: &s.cfg_flags, keywords: &s.keywords });

    for b in built {
        let skill = &b.skill;
        if skill.id.is_empty() {
            continue;
        }
        let source = format!("Skill:{}", skill.id);
        if after::EXERTING_NAMES.contains(&skill.name.as_str()) {
            p.exerting_warcry = true;
        }
        // "Calculate number of active heralds and auras affecting self".
        if skill.has_type("Herald") {
            if !p.heralds.contains(&skill.name) {
                p.heralds.push(skill.name.clone());
            }
        } else if skill.has_type("Aura")
            && !skill.has_type("AuraAffectsEnemies")
            && !data_flag(skill, "auraCannotAffectSelf")
            && !p.auras.contains(&skill.name)
        {
            p.auras.push(skill.name.clone());
        }

        let disabled = skill.disabled.is_some();
        let ctx = Ctx::new(env, actor, if disabled { &no_mods } else { &skill.mods });
        let cfg = Cfg { conds: &conds, types: &skill.types, flags: &skill.cfg_flags, keywords: &skill.keywords };
        reserve::skill_reservation(env, &ctx, &cfg, b, &mut p.reserved, &mut p.unmodelled);
        if disabled {
            // `buildActiveSkillModList` sai antes de montar a lista de uma skill desabilitada: sem buffs.
            continue;
        }

        // CalcPerform.lua ("if env.mode_buffs and skillFlags.warcry then"): o Infernal Cry deixa no jogador quanto
        // do dano os ataques Empowered ganham como fogo; uma vez só (`InfernalActive`).
        if skill.has_flag("warcry") && skill.name == "Infernal Cry" && !p.player_mods.iter().any(|m| m.stat == stat!("InfernalExtraFireDamage")) {
            let gain = ctx.base(main_cfg.as_ref().unwrap_or(&nil), &[stat!("InfernalExtraFireDamageMultiplier")]);
            p.player_mods.push(Mod::new(stat!("InfernalExtraFireDamage"), ModKind::Base, gain, &source));
        }
        // Com o banner também plantado (config) a aura entra inteira: o efeito reduzido é o de quem não o planta.
        let linked = flame_link(env, skill, &mut p);
        let legacy = enduring_legacy(env, skill).filter(|_| !conds.contains(&stat!("BannerPlanted")));
        if !b.main {
            // O que a montagem da skill não traduziu (a da skill principal a parte Ataque já anota).
            for (what_source, what) in &skill.unmodelled {
                let note = (what_source.clone(), what.clone());
                // Os dois avisos da montagem que esta parte resolve: efeitos globais e nível dado por support.
                let switch = match what.as_str() {
                    LINK_MAX if !linked => Some(LINK_OFF),
                    WARCRY_INTIMIDATE => Some(INTIMIDATE_OFF),
                    _ => None,
                };
                // Efeito que o motor calcula, mas só com a opção da Config ligada: diz qual opção, em vez dos ids do jogo.
                if let Some(text) = switch.filter(|t| *t != INTIMIDATE_OFF || !cfg_on(env, "conditionEnemyIntimidated")) {
                    p.unmodelled.push((what_source.clone(), text.to_string()));
                }
                let handled = switch.is_some() || LINK_STATS.contains(&what.as_str()) || what.contains("efeito global") || (legacy.is_some() && what.as_str() == ENDURING_LEGACY_EFFECT) || what.contains("SupportedGemProperty");
                if !handled && !p.unmodelled.contains(&note) {
                    p.unmodelled.push(note);
                }
            }
        }
        let has_cond = |c: &str| conds.contains(&StatId::of(c)) || ctx.flag(&cfg, StatId::fmt(format_args!("Condition:{c}")));
        let shared = buff_list_shared(&env.data, skill, actor_level, dist);
        p.unmodelled.extend(shared.1.iter().cloned());
        for buff in &shared.0 {
            let key = buff.name.replace(' ', "");
            let constant = legacy.filter(|_| buff.cond.as_deref() == Some("BannerPlanted"));
            if constant.is_none() && buff.cond.as_deref().is_some_and(|c| !has_cond(c)) {
                continue;
            }
            if buff.enemy_cond.as_deref().is_some_and(|c| !enemy.conditions.contains(&StatId::of(c))) {
                continue;
            }
            match buff.kind.as_str() {
                "Buff" => {
                    if skill.has_flag("totem") && !(buff.allow_totem_buff || (buff.active_skill_buff && data_flag(skill, "allowTotemBuff"))) {
                        continue;
                    }
                    let (store, c) = if buff.active_skill_buff { (&ctx, &cfg) } else { (&actor_ctx, &nil) };
                    let apply_not_player = buff.active_skill_buff && data_flag(skill, "buffNotPlayer");
                    let remnants_allies = buff.remnant && ctx.flag(&cfg, stat!("RemnantsAffectAllies"));
                    let magnitude = store.modf(c, &[stat!("Magnitude")]);
                    if !apply_not_player && !remnants_allies {
                        p.player_conditions.push(format!("AffectedBy{key}"));
                        let inc = store.inc(c, &[stat!("BuffEffect"), stat!("BuffEffectOnSelf"), stat!("BuffEffectOnPlayer")])
                            + ctx.inc(c, &[StatId::fmt(format_args!("{key}Effect"))]);
                        let more = store.more(c, &[stat!("BuffEffect"), stat!("BuffEffectOnSelf")]) * magnitude;
                        merge_buff(scale_all(&buff.mods, (1.0 + inc / 100.0) * more, false), &mut p.buffs, &buff.name);
                        if data_flag(skill, "thisIsNotABuff") {
                            p.not_buff.insert(buff.name.clone());
                        }
                    }
                    let to_minions = (buff.active_skill_buff && (data_flag(skill, "buffMinions") || data_flag(skill, "buffAllies")))
                        || (buff.remnant && remnants_allies)
                        || ctx.flag(&nil, stat!("BuffAppliesToAllies"));
                    if to_minions {
                        // Acréscimo da parte Minions 2: `BuffEffectOnSelf` do minion (`env.minion.modDB`, sem cfg), lido
                        // dos modificadores para minions do dono (`minion_effect_on_self`).
                        let (m_inc, m_more) = minion_effect_on_self(env, actor, &actor_ctx.query(&nil), &[stat!("BuffEffectOnSelf")]);
                        let inc = store.inc(c, &[stat!("BuffEffect")]) + m_inc;
                        let more = store.more(c, &[stat!("BuffEffect")]) * magnitude * m_more;
                        merge_buff(scale_all(&buff.mods, (1.0 + inc / 100.0) * more, false), &mut p.minion_buffs, &buff.name);
                    }
                }
                "Aura" => {
                    let magnitude = ctx.modf(&cfg, &[stat!("Magnitude")]) * constant.unwrap_or(1.0);
                    if ctx.sum(&cfg, ModKind::Base, &[stat!("ExtraAuraEffect")]) != 0.0 {
                        p.unmodelled.push((source.clone(), format!("Aura {}: ExtraAuraEffect", buff.name)));
                    }
                    if !data_flag(skill, "auraCannotAffectSelf") {
                        let names = [
                            stat!("AuraEffect"),
                            stat!("BuffEffect"),
                            stat!("BuffEffectOnSelf"),
                            stat!("AuraEffectOnSelf"),
                            stat!("AuraBuffEffect"),
                            stat!("SkillAuraEffectOnSelf"),
                        ];
                        let mult = (1.0 + ctx.inc(&cfg, &names) / 100.0) * ctx.more(&cfg, &names) * magnitude;
                        p.player_conditions.push("AffectedByAura".to_string());
                        p.player_conditions.push(format!("AffectedBy{key}"));
                        merge_buff(scale_all(&buff.mods, mult, false), &mut p.buffs, &buff.name);
                    }
                    if !auras_not_allies {
                        let names = [stat!("AuraEffect"), stat!("BuffEffect")];
                        // Acréscimo da parte Minions 2: `env.minion.modDB:Sum("INC", skillCfg, "BuffEffectOnSelf",
                        // "AuraEffectOnSelf")` ("increased effect of Non-Curse Auras from your Skills on your Minions").
                        let (m_inc, m_more) = minion_effect_on_self(env, actor, &ctx.query(&cfg), &[stat!("BuffEffectOnSelf"), stat!("AuraEffectOnSelf")]);
                        let mult = (1.0 + (ctx.inc(&cfg, &names) + m_inc) / 100.0) * ctx.more(&cfg, &names) * m_more * magnitude;
                        merge_buff(scale_all(&buff.mods, mult, false), &mut p.minion_buffs, &buff.name);
                    }
                }
                "Debuff" | "AuraDebuff" => {
                    let stack_count = skill.data(stat!("stackCount")).unwrap_or(1.0);
                    if stack_count <= 0.0 {
                        continue;
                    }
                    p.enemy_conditions.push(format!("AffectedBy{key}"));
                    p.player_conditions.push(format!("AffectedBy{key}"));
                    let magnitude = ctx.modf(&cfg, &[stat!("Magnitude")]) * constant.unwrap_or(1.0);
                    let mult = if buff.kind == "AuraDebuff" {
                        if self_auras_only {
                            0.0
                        } else {
                            let names = [stat!("AuraEffect"), stat!("BuffEffect"), stat!("DebuffEffect")];
                            (1.0 + ctx.inc(&cfg, &names) / 100.0) * ctx.more(&cfg, &names) * magnitude
                        }
                    } else {
                        let specific = ctx.modf(&cfg, &[StatId::fmt(format_args!("{key}Magnitude"))]);
                        (1.0 + ctx.inc(&cfg, &[stat!("DebuffEffect")]) / 100.0)
                            * ctx.more(&cfg, &[stat!("DebuffEffect")])
                            * magnitude
                            * specific
                    };
                    let mut list = scale_all(&buff.mods, mult * stack_count, false);
                    if skill.data(stat!("stackCount")).is_some() {
                        let stack = Mod::new(StatId::fmt(format_args!("Multiplier:{}Stack", buff.name)), ModKind::Base, stack_count, &buff.name);
                        list.push(Scaled { m: stack, limit_var: None });
                    }
                    merge_buff(list, &mut p.debuffs, &buff.name);
                }
                "Curse" => {
                    let mark = skill.has_type("Mark");
                    if !(skill.has_type("Triggered") || skill.has_type("Aura")) {
                        p.player_conditions.push(format!("SelfCast{key}"));
                    }
                    let ignore_limit = data_flag(skill, "ignoreCurseLimit")
                        || ctx.flag(&cfg, stat!("CursesIgnoreCurseLimit"))
                        || ctx.flag(&nil, stat!("CursesIgnoreCurseLimit"));
                    let passes = !hexproof
                        || actor_ctx.flag(&nil, stat!("CursesIgnoreHexproof"))
                        || data_flag(skill, "ignoreCurseLimit")
                        || data_flag(skill, "ignoreHexproof");
                    if !(passes || mark) {
                        continue;
                    }
                    if ctx.flag(&cfg, stat!("SocketedCursesAdditionalLimit")) {
                        p.unmodelled.push((source.clone(), format!("Curse {}: SocketedCursesAdditionalLimit", buff.name)));
                    }
                    let mut inc = ctx.inc(&cfg, &[stat!("CurseEffect")]) + enemy.mods.sum(stat!("CurseEffectOnSelf"), ModKind::Inc, &enemy_q);
                    if skill.has_type("Aura") {
                        inc += ctx.inc(&cfg, &[stat!("AuraEffect")]);
                    }
                    let mut more = ctx.more(&cfg, &[stat!("CurseEffect")]) * ctx.modf(&cfg, &[stat!("Magnitude")]);
                    if !mark {
                        more *= round_dec(enemy.mods.more(stat!("CurseEffectOnSelf"), &enemy_q), 2);
                    }
                    let mult = if self_auras_only && skill.has_type("Aura") { 0.0 } else { (1.0 + inc / 100.0) * more };
                    // determineCursePriority.
                    let source_priority = if skill.has_type("Aura") {
                        CURSE_FROM_AURA
                    } else if !b.source.is_empty() {
                        CURSE_FROM_EQUIPMENT
                    } else {
                        0.0
                    };
                    let socket = if b.gem_name == buff.name { b.socket.min(8) } else { 1 };
                    let mut slot_priority = b.slot.as_deref().map_or(0.0, priority_of);
                    if !b.source.is_empty() && (slot_priority == priority_of("Ring 2") || slot_priority == priority_of("Ring 3")) {
                        slot_priority = priority_of("Ring 1");
                    }
                    p.curses.push(Curse {
                        name: buff.name.clone(),
                        priority: priority_of(&buff.name) + socket as f64 * SOCKET_PRIORITY_BASE + slot_priority + source_priority,
                        is_mark: mark,
                        ignore_limit: ignore_limit && !mark,
                        mods: scale_all(&buff.mods, mult, true),
                    });
                }
                "Warcry" => warcry(env, actor, &ctx, &actor_ctx, &nil, main_cfg.as_ref().unwrap_or(&nil), &buff, &source, &mut p),
                // `Guard` e `Link`: o PoB 0.27.0 tem os ramos em `calcs.perform`, mas nenhuma skill dos dados dele
                // declara um efeito global desses tipos; se um dia aparecer, o aviso abaixo diz.
                other => p.unmodelled.push((source.clone(), format!("efeito {other} ({}) não aplicado", buff.name))),
            }
        }
    }
    p
}

/// O ramo `buff.type == "Warcry"` de `calcs.perform`: quantos ataques o warcry deixa Empowered
/// (`Num<Warcry>Empowers`, `Multiplier:EmpoweringWarcryCount`) e o buff em quem o usa.
#[allow(clippy::too_many_arguments)]
fn warcry(env: &Env, actor: ActorId, ctx: &Ctx, actor_ctx: &Ctx, nil: &Cfg, main_cfg: &Cfg, buff: &Buff, source: &str, p: &mut Plan) {
    let power = effects::warcry_power(env, actor);
    let cap = ctx.base(nil, &[stat!("WarcryPowerCap")]);
    let per = ctx.base(nil, &[stat!("WarcryPowerPer")]);
    // `buff.name:gsub(" Cry", ""):gsub("'s", ""):gsub(" ", "")`.
    let name = buff.name.replace(" Cry", "").replace("'s", "").replace(' ', "");
    // Sem `WarcryPowerPer` (Ancestral Cry, Fortifying Cry) a divisão do PoB dá 0/0 e a comparação "> 0" falha:
    // nenhum ataque Empowered. Em f64 a conta é a mesma.
    let base = (power.min(cap) / per).floor() + ctx.base(main_cfg, &[StatId::fmt(format_args!("{name}EmpoweredAttacks"))]);
    if base > 0.0 {
        let total = (base + ctx.base(nil, &[stat!("ExtraEmpoweredAttacks")])) * ctx.more(nil, &[stat!("ExtraEmpoweredAttacks")]);
        if total.is_finite() {
            p.player_mods.push(Mod::new(StatId::fmt(format_args!("Num{name}Empowers")), ModKind::Base, total, source));
            if !p.player_mods.iter().any(|m| m.stat == stat!("Multiplier:EmpoweringWarcryCount") && m.source == buff.name) {
                p.player_mods.push(Mod::new(stat!("Multiplier:EmpoweringWarcryCount"), ModKind::Base, 1.0, &buff.name));
            }
        } else {
            p.unmodelled.push((source.to_string(), format!("Warcry {}: WarcryPowerPer zerado com Power (ataques Empowered sem valor)", buff.name)));
        }
    }
    if ctx.flag(nil, stat!("CannotShareWarcryBuffs")) || actor_ctx.flag(nil, stat!("CannotGainWarcryBuffs")) {
        return;
    }
    p.player_conditions.push(format!("AffectedBy{name}"));
    // O efeito do buff é escalado pelo uptime (duração / recarga) e pelo Power (`div` na tag do mod). Nos dados do
    // PoB 0.27.0 o único mod de efeito Warcry é a flag `UsesWarcryPower`, que não escala; um mod com valor não é
    // aplicado sem essa conta.
    let (flags, valued): (Vec<BuffMod>, Vec<BuffMod>) = buff.mods.iter().cloned().partition(|m| m.m.kind == ModKind::Flag);
    for m in &valued {
        p.unmodelled.push((source.to_string(), format!("Warcry {}: {} com valor (escala por uptime e Power) não aplicado", buff.name, m.m.stat.name())));
    }
    merge_buff(scale_all(&flags, 1.0, false), &mut p.buffs, &buff.name);
}

/// Resolve o `limitVar` (teto = `Multiplier:<var>` do próprio efeito mais o do ator) e devolve os modificadores.
fn finish(env: &Env, actor: ActorId, list: &[Scaled]) -> Vec<Mod> {
    list.iter()
        .map(|s| {
            let mut m = s.m.clone();
            if let (Some(var), Some(per)) = (&s.limit_var, m.per.as_mut()) {
                let id = StatId::fmt(format_args!("Multiplier:{var}"));
                let own: f64 = list.iter().filter(|o| o.m.stat == id && o.m.kind == ModKind::Base).map(|o| o.m.value).sum();
                per.limit = Some(own + env.sum(actor, id, ModKind::Base));
            }
            m
        })
        .collect()
}

/// `Multiplier:<var>` sem condição também vale como contador (o `per` do motor lê a saída do ator).
fn add_with_counters(env: &mut Env, actor: ActorId, mods: Vec<Mod>) {
    for m in mods {
        if m.kind == ModKind::Base && m.when.is_empty() && m.per.is_none() && m.target == Target::Own && m.stat.text().starts_with("Multiplier:") {
            let now = env.get(actor, m.stat).unwrap_or(0.0);
            env.set(actor, m.stat, now + m.value);
            let stat = m.stat;
            env.add_mod(actor, m);
            // Registro de leitura (parte Núcleo): o contador foi usado aqui, virou saída do ator.
            env.actor(actor).mods.mark_read(stat);
            continue;
        }
        env.add_mod(actor, m);
    }
}

pub struct Buffs;

impl Module for Buffs {
    fn name(&self) -> &'static str {
        "buffs"
    }
    fn writes(&self) -> &'static [&'static str] {
        &["EnemyCurseLimit", "EnemyMarkLimit"]
    }
    fn setup(&self, env: &mut Env) {
        let player = env.player;
        let enemy = env.enemy;
        // CalcSetup.lua, `calcs.initEnv`: limites de curse e de mark de base.
        env.add_mod(player, Mod::new(stat!("EnemyCurseLimit"), ModKind::Base, 1.0, "Base"));
        env.add_mod(player, Mod::new(stat!("EnemyMarkLimit"), ModKind::Base, 1.0, "Base"));
        // ConfigOptions.lua: as duas opções de buff que esta parte lê (`bannerPlanted`, `windDancerStacks`).
        if env.build.config.get("bannerPlanted").and_then(|v| v.as_bool()).unwrap_or(false) {
            env.actor_mut(player).conditions.insert(stat!("BannerPlanted"));
        }
        if let Some(v) = cfg_num(env, "windDancerStacks") {
            env.set(player, stat!("Multiplier:WindDancerStacks"), v);
        }

        // ConfigOptions.lua, opção `enemyIsBoss` (Boss, Pinnacle e Uber; o padrão é Pinnacle): curses têm 50% less
        // efeito em inimigo único ("MonsterUnique13").
        if env.build.config.get("enemyIsBoss").and_then(|v| v.as_str()) != Some("None") {
            env.add_mod(enemy, Mod::new(stat!("CurseEffectOnSelf"), ModKind::More, -50.0, "Unique"));
            // A mesma opção (parte Buffs 2): `modList:NewMod("WarcryPower", "BASE", 20, "Boss")`.
            env.add_mod(player, Mod::new(stat!("WarcryPower"), ModKind::Base, 20.0, "Boss"));
        }

        let built = active_skills(env, player);
        // Condições da skill principal e das skills ativas ("recently", formas, companion): antes dos buffs, que
        // podem depender delas.
        combat::apply(env, player, &built);
        // CalcPerform.lua, `applyEnemyModifiers`: os `EnemyModifier` do jogador (no motor, `Target::Enemy`) entram
        // no banco do inimigo com a fonte de quem os deu. As condições do mod de dentro valem lá.
        let given: Vec<Mod> = env.actor(player).mods.for_target(Target::Enemy).cloned().collect();
        for mut m in given {
            m.target = Target::Own;
            env.add_mod(enemy, m);
        }
        // Parte Buffs 2: Valour do banner e Warcry Power, antes dos buffs que os leem.
        effects::before_buffs(env, player);
        let p = plan(env, player, &built);

        for (source, what) in &p.unmodelled {
            env.note_unmodelled(source, what);
        }
        for c in &p.player_conditions {
            env.actor_mut(player).conditions.insert(StatId::of(c));
        }
        for c in &p.enemy_conditions {
            env.actor_mut(enemy).conditions.insert(StatId::of(c));
        }
        if !p.heralds.is_empty() {
            env.set(player, stat!("Multiplier:Herald"), p.heralds.len() as f64);
            env.actor_mut(player).conditions.insert(stat!("AffectedByHerald"));
        }
        if !p.auras.is_empty() {
            env.set(player, stat!("Multiplier:AuraAffectingSelf"), p.auras.len() as f64);
        }

        // "Set curse limit" e os slots de curse e de mark.
        if env.flag(player, stat!("CurseLimitIsMaximumPowerCharges")) {
            env.note_unmodelled("Buffs", "CurseLimitIsMaximumPowerCharges: limite de curses pelo máximo de Power Charges");
        }
        let curse_limit = env.sum(player, stat!("EnemyCurseLimit"), ModKind::Base);
        let mark_limit = env.sum(player, stat!("EnemyMarkLimit"), ModKind::Base);
        env.set(player, stat!("EnemyCurseLimit"), curse_limit);
        env.set(player, stat!("EnemyMarkLimit"), mark_limit);
        let mut curse_slots: Vec<Option<&Curse>> = vec![None; curse_limit.max(0.0) as usize];
        let mut mark_slots: Vec<Option<&Curse>> = vec![None; mark_limit.max(0.0) as usize];
        for curse in p.curses.iter().filter(|c| !c.ignore_limit) {
            let slots = if curse.is_mark { &mut mark_slots } else { &mut curse_slots };
            let mut slot = None;
            for (i, current) in slots.iter().enumerate() {
                match current {
                    None => {
                        slot = Some(i);
                        break;
                    }
                    Some(c) if c.name == curse.name => {
                        slot = if c.priority < curse.priority { Some(i) } else { None };
                        break;
                    }
                    Some(c) => {
                        if c.priority < curse.priority {
                            slot = Some(i);
                        }
                    }
                }
            }
            if let Some(i) = slot {
                slots[i] = Some(curse);
            }
        }
        let mut active: Vec<&Curse> = curse_slots.into_iter().chain(mark_slots).flatten().collect();
        for curse in p.curses.iter().filter(|c| c.ignore_limit) {
            match active.iter_mut().find(|c| c.name == curse.name) {
                Some(c) => {
                    if c.priority < curse.priority {
                        *c = curse;
                    }
                }
                None => active.push(curse),
            }
        }

        // "Apply buff/debuff modifiers".
        let mut buffs_on_self = 0.0;
        for (name, list) in &p.buffs {
            let mods = finish(env, player, list);
            add_with_counters(env, player, mods);
            if !p.not_buff.contains(name) {
                buffs_on_self += 1.0;
            }
        }
        if buffs_on_self > 0.0 {
            env.set(player, stat!("Multiplier:BuffOnSelf"), buffs_on_self);
        }
        for (_, list) in &p.minion_buffs {
            // Fica no jogador com `target: minion`; o módulo `minion-ready` copia para cada minion.
            for mut m in finish(env, player, list) {
                m.target = Target::Minion;
                env.add_mod(player, m);
            }
        }
        for (_, list) in &p.debuffs {
            let mods = finish(env, enemy, list);
            add_with_counters(env, enemy, mods);
        }
        let curses_on_enemy = active.iter().filter(|c| !c.is_mark).count();
        env.set(player, stat!("Multiplier:CurseOnEnemy"), curses_on_enemy as f64);
        for curse in active {
            let cond = if curse.is_mark { stat!("Marked") } else { stat!("Cursed") };
            env.actor_mut(enemy).conditions.insert(cond);
            let mods = finish(env, enemy, &curse.mods);
            add_with_counters(env, enemy, mods);
        }

        // Parte Buffs 2: o que os warcries deixam no jogador; Blind e Arcane Surge, depois de todos os buffs.
        for m in p.player_mods {
            env.add_mod(player, m);
        }
        if p.exerting_warcry {
            env.add_mod(player, Mod::new(StatId::of(after::EXERTING_WARCRY), ModKind::Flag, 1.0, "Buffs"));
        }
        effects::after_buffs(env, player, enemy);

        // Reserva: a soma por skill fica em modificadores; a parte Defesas escreve os totais.
        env.add_mod(player, Mod::new(stat!("ReservationModelled"), ModKind::Flag, 1.0, "Buffs"));
        for m in p.reserved {
            env.add_mod(player, m);
        }
    }
    fn run(&self, _env: &mut Env, _actor: ActorId) {}
}
