//! Companion com equipamento e skills próprios: o Summon Squire do Knight. O PoB 0.27.0 não o calcula; as regras
//! vêm dos stats da skill `SquireCompanionPlayer` e dos textos do escopo `squire_companion` (calc/docs/squire.md
//! cita a origem de cada uma). O que os dados não trazem (atributos, vida, armadura e evasão de base do monstro)
//! é parâmetro da config, nunca número inventado:
//!
//! | config | o que é | sem ela |
//! |---|---|---|
//! | `squireBaseStr`, `squireBaseDex`, `squireBaseInt` | atributos de base do Squire | contam 0 e o aviso fica em `unmodelled` |
//! | `squireBaseLife` | vida de base | `Life` não é escrita |
//! | `squireBaseMana` | mana de base | `Mana` não é escrita |
//! | `squireBaseArmour`, `squireBaseEvasion` | defesas de base | `Armour`, `Evasion`, `EnergyShield` não são escritos |
//! | `squireSkillsUsedRecently` | skills diferentes usadas nos últimos 8 s | 1 se há skill encaixada (a que está sendo usada) |
//! | `squireSupportGemsGiveAttributes` | supports também contam em "+25 por gem encaixada" | contam (padrão desde 2026-12-24: fecha com o painel medido; `false` desliga) |
use crate::summon::{gem_skill, init_mods, skill_stats};
use crate::{hooks, BASE_UNKNOWN, LIFE_UNKNOWN, MANA_UNKNOWN, SUMMON_TYPE};
use calc_core::{Actor, ActorId, ActorKind, Companion, Cond, Env, GameData, Item, Mod, ModKind, Per, Skill, SkillGroup, StatId, StatLine, Target};
use std::sync::Arc;

/// O stat que marca a skill como "companion com equipamento" (texto: "Squire is one level lower than you").
const LEVEL_STAT: &str = "mercenary_companion_level_equals_player_level_minus_1";
pub(crate) const PREFIX: &str = "Squire: ";
pub(crate) const SKILL: &str = "SquireCompanionPlayer";
/// Stats da skill que `equipped_companion` já aplica (ou que são só a permissão de usar slam e warcry, aplicada pela
/// regra de skills). A passagem da parte Ataque pela mesma skill os anota de novo, sem saber disso.
pub(crate) const HANDLED: [&str; 13] = [
    LEVEL_STAT,
    "active_skill_minion_damage_taken_+%_final",
    "additional_all_attributes",
    "allow_minion_to_slam_as_a_player",
    "allow_minion_to_warcry_as_a_player",
    "combined_life_+%_instead_applies_%_to_monster_difficulty_tankiness_+%",
    "display_statset_hide_usage_stats",
    "does_not_use_item_granted_skills_except_block_parry",
    "dynamic_minion_skills_used_in_8_seconds_damage_+%_final",
    "mercenary_companion_attributes_per_socketed_gem_of_attribute",
    "mercenary_companion_equipment_and_skill_restriction",
    "minion_elemental_resistance_30%",
    "skill_desired_amount_override",
];

pub(crate) fn is_squire(env: &Env, actor: ActorId) -> bool {
    env.get(actor, StatId::of("SquireDifferentSkills")).is_some()
}
/// Maior nível que a própria gem alcança (20, ou 21 corrompida). Acima disso o nível escrito já traz os bônus.
const MAX_OWN_LEVEL: u32 = 21;

fn cfg_num(env: &Env, key: &str) -> Option<f64> {
    let v = env.build.config.get(key)?;
    v.as_f64().or_else(|| v.as_str().and_then(|s| s.trim().parse().ok()))
}

/// `requireSkillTypes` do PoB: expressão pós-fixa com `AND`/`OR`/`NOT`; o que sobrar na pilha vale por "qualquer um"
/// (`Modules/CalcTools.lua`, `calcLib.doesTypeExpressionMatch`).
fn types_match(expr: &[String], skill: &Skill) -> bool {
    let mut stack: Vec<bool> = Vec::new();
    for token in expr {
        match token.as_str() {
            "AND" | "OR" => {
                let (b, a) = (stack.pop().unwrap_or(false), stack.pop().unwrap_or(false));
                stack.push(if token == "AND" { a && b } else { a || b });
            }
            "NOT" => {
                let a = stack.pop().unwrap_or(false);
                stack.push(!a);
            }
            name => stack.push(skill.has_type(name)),
        }
    }
    stack.iter().any(|&b| b)
}

/// O número escrito no fim do id de um stat sem valor ("minion_elemental_resistance_30%" -> 30).
fn number_in_id(id: &str) -> Option<f64> {
    let digits: String = id.trim_end_matches('%').chars().rev().take_while(|c| c.is_ascii_digit()).collect();
    digits.chars().rev().collect::<String>().parse().ok()
}

pub fn setup(env: &mut Env) {
    let data = Arc::clone(&env.data);
    let build = Arc::clone(&env.build);
    for (index, companion) in build.companions.iter().enumerate() {
        let Some((gem, skill)) = gem_skill(&data, &companion.skill) else {
            env.note_unmodelled("Companion", &format!("{}: gem fora de skills.json", companion.skill));
            continue;
        };
        if !skill.stat_sets.iter().any(|s| s.stats.iter().any(|id| id == LEVEL_STAT)) {
            env.note_unmodelled("Companion", &format!("{}: não é um companion com equipamento ({LEVEL_STAT} ausente)", companion.skill));
            continue;
        }
        // "SquireCompanionSupport": as regras de quais skills ele usa.
        let rules = gem.additional_granted_effect_ids.iter().find_map(|id| data.skill(id));
        // "+N to Level of all Minion Skills" do equipamento do dono, como nos outros minions. Medido no painel de
        // 2026-12-24: com o cetro (+4) o Squire tem 208 de Dex e Int; sem ele, 184 = 4 níveis x 6.
        let mut companion = companion.clone();
        let (level, quality) = calc_offence::gem_property_bonus(env, env.player, skill, &gem.name);
        if companion.level <= MAX_OWN_LEVEL {
            companion.level = (companion.level as f64 + level).max(1.0) as u32;
            companion.quality = (companion.quality as f64 + quality).max(0.0) as u32;
        } else {
            env.note_unmodelled(
                &format!("{PREFIX}Skill:{}", skill.id),
                &format!("gem no nível {}: lido como total, já com os bônus do equipamento; ponha o nível da própria gem para o bônus seguir a troca de armas", companion.level),
            );
        }
        equipped_companion(env, &data, index, &companion, skill, rules);
    }
}

fn equipped_companion(env: &mut Env, data: &GameData, index: usize, companion: &Companion, skill: &Skill, rules: Option<&Skill>) {
    let source = format!("Skill:{}", skill.id);
    let noted = format!("{PREFIX}{source}");
    let name = skill.name.strip_prefix("Summon ").unwrap_or(&skill.name);
    let level = env.actor(env.player).level.saturating_sub(1).max(1);
    let mut actor = Actor::new(ActorKind::Minion, name, level);
    actor.parent = Some(env.player);
    actor.output.insert(StatId::of("Level"), level as f64);
    for t in &skill.skill_types {
        actor.conditions.insert(StatId::fmt(format_args!("{SUMMON_TYPE}{t}")));
    }
    actor.mods.extend(init_mods(env));
    // O que vale para todo minion do jogador (`player_minion_intrinsic_stats` de minions.json): acerta sempre
    // (`global_always_hit`) e o bônus de crítico de base, somado ao de monstro (`monster_constants`), como em
    // `initMinionModDB`. Vale para o Squire se ele for um monstro-minion como os outros: hipótese (docs/squire.md).
    actor.mods.add(Mod::new(StatId::of("CannotBeEvaded"), ModKind::Flag, 1.0, "Minion Attacks always hit"));
    let consts = &data.minions.constants;
    let crit = |table: &str| consts.get(table).and_then(|t| t.get("base_critical_hit_damage_bonus")).copied();
    if let (Some(a), Some(b)) = (crit("monster_constants"), crit("player_minion_intrinsic_stats")) {
        actor.mods.add(Mod::new(StatId::of("CritMultiplier"), ModKind::Base, a + b, "Base"));
    }
    let attrs = ["Str", "Dex", "Int"];

    // Base do monstro: não está nos dados do PoB nem do RePoE. Parâmetro da config ou nada.
    for attr in attrs {
        match cfg_num(env, &format!("squireBase{attr}")) {
            Some(v) => actor.mods.add(Mod::new(StatId::of(attr), ModKind::Base, v, "Squire base (config)")),
            None => env.note_unmodelled(
                &noted,
                &format!("{attr} de base do Squire desconhecido [pendente de teste no jogo]: contado 0; config squireBase{attr}"),
            ),
        }
    }
    for (key, stat, unknown) in [("squireBaseLife", "Life", LIFE_UNKNOWN), ("squireBaseMana", "Mana", MANA_UNKNOWN)] {
        match cfg_num(env, key) {
            Some(v) => actor.mods.add(Mod::new(StatId::of(stat), ModKind::Base, v, "Squire base (config)")),
            None => {
                actor.conditions.insert(StatId::of(unknown));
                env.note_unmodelled(&noted, &format!("{stat} de base do Squire desconhecida [pendente de teste no jogo]: {stat} não é escrita; config {key}"));
            }
        }
    }
    match (cfg_num(env, "squireBaseArmour"), cfg_num(env, "squireBaseEvasion")) {
        (Some(armour), Some(evasion)) => {
            actor.mods.add(Mod::new(StatId::of("Armour"), ModKind::Base, armour, "Squire base (config)"));
            actor.mods.add(Mod::new(StatId::of("Evasion"), ModKind::Base, evasion, "Squire base (config)"));
        }
        _ => {
            actor.conditions.insert(StatId::of(BASE_UNKNOWN));
            env.note_unmodelled(
                &noted,
                "Armour e Evasion de base do Squire desconhecidas [pendente de teste no jogo]: Armour, Evasion e Energy Shield não são escritos; config squireBaseArmour e squireBaseEvasion",
            );
        }
    }

    // Skills encaixadas: só as que a regra deixa usar.
    let mut usable: Vec<&SkillGroup> = Vec::new();
    for group in companion.skills.iter().filter(|g| g.enabled) {
        let Some(active) = group.gems.first().filter(|g| g.enabled) else { continue };
        let Some((_, s)) = gem_skill(data, &active.name) else {
            env.note_unmodelled(&format!("{PREFIX}Skill:{}", active.name), "gem fora de skills.json");
            continue;
        };
        let allowed = rules.map_or(true, |r| {
            types_match(&r.require_skill_types, s) && !r.exclude_skill_types.iter().any(|t| s.has_type(t))
        });
        if allowed {
            usable.push(group);
        } else {
            env.note_unmodelled(&format!("{PREFIX}Skill:{}", active.name), "o Squire não usa esta skill (só Melee, Warcry e Mark; sem totem nem gatilho embutido)");
        }
    }
    if rules.is_none() {
        env.note_unmodelled(&noted, "regra de skills do Squire (SquireCompanionSupport) fora dos dados: todas as skills aceitas");
    }

    // Stats da skill, no nível e na qualidade da gem que o invoca.
    let mut from_level = 0.0;
    let mut from_gems = [0.0f64; 3];
    for (id, value) in skill_stats(env, skill, 0, companion.level, companion.quality, &noted) {
        match id.as_str() {
            // "Squire has {0} to all Attributes" (por nível da gem; +1 por 1% de qualidade).
            "additional_all_attributes" => {
                from_level = value;
                for attr in attrs {
                    actor.mods.add(Mod::new(StatId::of(attr), ModKind::Base, value, &source));
                }
            }
            // "+25 to each Attribute per Socketed Gem which requires that Attribute, doubled for Single-Attribute Gems".
            "mercenary_companion_attributes_per_socketed_gem_of_attribute" => {
                // Padrão: supports contam. O texto diz "per Socketed Gem", sem separar skill de support, e é a leitura
                // que fecha com o painel do autor (2026-12-23: Dex 208 e Int 208 = 144 da gem + 14 do elmo + 50 de um
                // support de um atributo só). A outra leitura que dá os mesmos números (supports não contam e o Squire
                // tem 50 de base em cada atributo) não foi separada por teste: `squireSupportGemsGiveAttributes: false`
                // + `squireBase*` a reproduzem (docs/squire.md, "Medições do autor no jogo").
                let supports = env.build.config.get("squireSupportGemsGiveAttributes").and_then(|v| v.as_bool()).unwrap_or(true);
                for group in companion.skills.iter().filter(|g| g.enabled) {
                    let take = if supports { group.gems.len() } else { 1 };
                    for g in group.gems.iter().take(take).filter(|g| g.enabled) {
                        let Some(gem) = data.skills.gems_named(&g.name).into_iter().next() else { continue };
                        let req = [gem.req_str, gem.req_dex, gem.req_int];
                        let needed = req.iter().filter(|&&r| r > 0.0).count();
                        let bonus = if needed == 1 { value * 2.0 } else { value };
                        for (i, attr) in attrs.iter().enumerate() {
                            if req[i] > 0.0 {
                                from_gems[i] += bonus;
                                actor.mods.add(Mod::new(StatId::of(attr), ModKind::Base, bonus, &format!("{source}:{}", g.name)));
                            }
                        }
                    }
                }
                if companion.skills.iter().any(|g| g.gems.len() > 1) {
                    let what = if supports {
                        "atributos por gem encaixada: supports contados (fecha com o painel medido em 2026-12-23; a leitura \"base de 50 por atributo, supports não contam\" dá o mesmo número e segue aberta [pendente de teste no jogo]); config squireSupportGemsGiveAttributes: false desliga"
                    } else {
                        "atributos por gem encaixada: supports não contados (config squireSupportGemsGiveAttributes: false) [pendente de teste no jogo]"
                    };
                    env.note_unmodelled(&noted, what);
                }
            }
            // "Squire deals {0}% more Damage for each different Skill they have used in the past 8 seconds".
            "dynamic_minion_skills_used_in_8_seconds_damage_+%_final" => {
                let mut m = Mod::new(StatId::of("Damage"), ModKind::More, value, &source);
                m.per = Some(Per { stat: StatId::of("Multiplier:SquireSkillsUsedRecently"), div: 1.0, limit: None });
                actor.mods.add(m);
                // Conta as skills diferentes que o Squire realmente tem e pode usar (a mesma gem em dois grupos é
                // uma só). Padrão: todas em rotação nos 8 s (hipótese); a config diz quantas, de 0 até esse teto.
                let mut names: Vec<&str> = usable.iter().filter_map(|g| g.gems.first()).map(|g| g.name.as_str()).collect();
                names.sort_unstable();
                names.dedup();
                let most = names.len() as f64;
                actor.output.insert(StatId::of("SquireDifferentSkills"), most);
                let used = cfg_num(env, "squireSkillsUsedRecently").unwrap_or(most).clamp(0.0, most);
                actor.output.insert(StatId::of("Multiplier:SquireSkillsUsedRecently"), used);
            }
            // "Squire takes {0}% less Damage".
            "active_skill_minion_damage_taken_+%_final" => actor.mods.add(Mod::new(StatId::of("DamageTaken"), ModKind::More, value, &source)),
            // "Increases and Reductions to Squire's maximum Life instead apply to Toughness (at {0}% of their value)".
            "combined_life_+%_instead_applies_%_to_monster_difficulty_tankiness_+%" => {
                actor.mods.add(Mod::new(StatId::of("LifeIncAppliesToToughness"), ModKind::Base, value, &source))
            }
            // "Squire has +30% to all Elemental Resistances": o número está no nome do stat e no texto.
            id if id.starts_with("minion_elemental_resistance_") && id.ends_with('%') => match number_in_id(id) {
                Some(v) => actor.mods.add(Mod::new(StatId::of("ElementalResist"), ModKind::Base, v, &source)),
                None => env.note_unmodelled(&noted, id),
            },
            // Regras aplicadas acima (nível, skills permitidas) ou em `hooks::apply_items` (skills de equipamento).
            LEVEL_STAT | "mercenary_companion_equipment_and_skill_restriction" | "does_not_use_item_granted_skills_except_block_parry"
            | "skill_desired_amount_override" | "is_resummoning_minion" => {}
            id if id.starts_with("display_") => {}
            id => {
                let line = StatLine { id: id.to_string(), value, text: String::new() };
                match data.compile(&line, &source) {
                    Some(mods) => {
                        for mut m in mods.into_iter().filter(|m| m.target == Target::Minion) {
                            m.target = Target::Own;
                            actor.mods.add(m);
                        }
                    }
                    None => env.note_unmodelled(&noted, id),
                }
            }
        }
    }
    actor.output.insert(StatId::of("AttributesFromGemLevel"), from_level);
    for (i, attr) in attrs.iter().enumerate() {
        actor.output.insert(StatId::fmt(format_args!("{attr}FromSocketedGems")), from_gems[i]);
    }

    let id = env.add_actor(actor);
    hooks::apply_items(env, id, &by_game_text(&companion.items), PREFIX);
    // A linha da Crown of Eyes é aplicada em `before_skills`: sai da lista do que ficou sem modelo.
    env.unmodelled.retain(|u| !(u.source.starts_with(PREFIX) && u.what.to_lowercase().contains(SPELL_TO_ATTACK)));
    // "Grants Skill" do equipamento: o Squire não usa (regra da skill, avisada por item logo abaixo).
    let granted: Vec<StatId> = env.actor(id).mods.stats().filter(|s| s.text().starts_with("ExtraSkill:")).collect();
    for s in granted {
        env.actor(id).mods.mark_read(s);
    }
    // Parcela dos itens em cada atributo, para conferir a conta à mão.
    for attr in attrs {
        let from_items: f64 = env.actor(id).mods.list(StatId::of(attr)).iter()
            .filter(|m| m.kind == ModKind::Base && m.source.starts_with("Item:"))
            .map(|m| m.value)
            .sum();
        env.set(id, StatId::fmt(format_args!("{attr}FromItems")), from_items);
    }
    for item in &companion.items {
        if item.text.lines().any(|l| l.trim().starts_with("Grants Skill:")) {
            env.note_unmodelled(&format!("{PREFIX}Item:{}", item.slot), "skill dada pelo item: o Squire não usa skills de equipamento (regra da skill)");
        }
    }
    let groups: Vec<usize> = usable.iter().filter_map(|u| companion.skills.iter().position(|g| std::ptr::eq(g, *u))).collect();
    hooks::companion_skills(env, id, index, &groups);
}

/// Linha de item, em minúsculas, que a parte Itens ainda não traduz (PoB `ModParser.lua`: `SpellDamageAppliesToAttacks`).
const SPELL_TO_ATTACK: &str = "increases and reductions to spell damage also apply to attacks";

/// "Iron Will" e "Iron Grip" pelo **texto do jogo**. PoB `Data/StatDescriptions/passive_skill_stat_descriptions.lua`:
/// `keystone_iron_will` = "Gain no inherent bonus from Strength / 1% increased Spell damage per 2 Strength" e
/// `keystone_iron_grip` = "Gain no inherent bonus from Strength / 1% increased Projectile Attack damage per 2 Strength".
/// O `ModParser.lua` do PoB 0.27.0 tem as duas trocadas ("iron grip" -> Spell, "iron will" -> Projectile Attack), e o
/// `itemmap.json` segue o PoB (é o gabarito do jogador). Para o Squire, que não tem gabarito no PoB, vale o texto do
/// jogo: a linha é trocada antes de ir para a parte Itens. Num item com as duas (Irongrasp) o resultado é o mesmo.
fn by_game_text(items: &[Item]) -> Vec<Item> {
    items
        .iter()
        .map(|item| {
            let mut item = item.clone();
            item.text = item
                .text
                .lines()
                .map(|l| match l.trim() {
                    "Iron Will" => l.replace("Iron Will", "Iron Grip"),
                    "Iron Grip" => l.replace("Iron Grip", "Iron Will"),
                    _ => l.to_string(),
                })
                .collect::<Vec<_>>()
                .join("\n");
            item
        })
        .collect()
}

/// Valor de um stat constante (ou de nível 1) num support do grupo.
fn support_stat(data: &GameData, group: &SkillGroup, id: &str) -> Option<f64> {
    group.gems.iter().skip(1).filter(|g| g.enabled).filter_map(|g| gem_skill(data, &g.name)).find_map(|(_, s)| {
        s.stat_sets.iter().find_map(|set| set.constant_stats.iter().find(|c| c.id == id).map(|c| c.value))
    })
}

pub(crate) const RAGE_PENALTY: &str = "support_rage_attack_damage_+%_final";

/// O maior corte de dano dos supports de Rage encaixados (0 = nenhum deles tira dano).
pub(crate) fn rage_penalty(env: &Env, companion: &Companion) -> Option<f64> {
    companion.skills.iter().filter(|g| g.enabled).filter_map(|g| support_stat(&env.data, g, RAGE_PENALTY)).reduce(|a, b| if b.abs() > a.abs() { b } else { a })
}

/// O que é do Squire e entra antes do dano. Chamado por `hooks::companion` com as skills já montadas.
///
/// 1. **Crown of Eyes** ("Increases and Reductions to Spell damage also apply to Attacks"). Porta de
///    `Modules/CalcOffence.lua` (`calcs.offence`, bloco `SpellDamageAppliesToAttacks`): cada `increased Damage` com a
///    flag Spell ganha uma cópia com a flag Attack no lugar, no valor × multiplicador ("at N% of their value").
/// 2. **Rage** (support "Rage": `gain_x_rage_on_melee_hit`). Modelo do PoB (`Modules/CalcPerform.lua`, `doActorMisc`):
///    1% more Attack Damage por Rage, teto `BaseMaximumRage` (30, `Data/Misc.lua`), e a condição `HaveMaximumRage`.
///    Quanta Rage o Squire mantém não está nos dados: config `squireRage`; sem ela conta 0 e avisa.
/// 3. **Infernal Cry** ("Empowered Attacks Gain {0}% of damage as extra Fire damage"). Modelo do PoB (`calcs.offence`,
///    "Uptime Scaled Infernal Cry"): `DamageGainAsFire` = ganho × uptime, em Melee. A parte Ataque ainda não calcula
///    warcries, então o uptime (parte dos golpes que sai fortalecida, 0 a 100) é a config `squireInfernalCryUptime`;
///    sem ela nada é aplicado e o aviso fica. O ganho lido da skill sai em `InfernalCryGainAsFire`.
pub(crate) fn before_skills(env: &mut Env, actor: ActorId, companion: &Companion, groups: &[&SkillGroup], actives: &mut [calc_offence::ActiveSkill]) {
    let data = Arc::clone(&env.data);
    let noted = "Skill:SquireCompanionPlayer".to_string();
    let damage = StatId::of("Damage");

    // 2. Rage.
    if groups.iter().any(|g| support_stat(&data, g, "gain_x_rage_on_melee_hit").is_some()) {
        let max = calc_offence::db::misc(env, "BaseMaximumRage", 30.0);
        env.set(actor, StatId::of("MaximumRage"), max);
        match cfg_num(env, "squireRage") {
            Some(v) => {
                let rage = v.clamp(0.0, max).floor();
                env.set(actor, StatId::of("Rage"), rage);
                let mut m = Mod::new(damage, ModKind::More, rage, "Rage");
                m.when = vec![Cond::ModFlag("Attack".to_string())];
                env.add_mod(actor, m);
                if rage >= max {
                    env.actor_mut(actor).conditions.insert(StatId::of("HaveMaximumRage"));
                }
            }
            None => env.note_unmodelled(&noted, "Rage do Squire (support Rage): quanta Rage ele mantém não está nos dados [pendente de teste no jogo]: contado 0; config squireRage (0 a 30)"),
        }
    }

    // 3. Infernal Cry.
    if let Some(cry) = actives.iter().find(|a| a.id == "InfernalCryPlayer" && a.disabled.is_none()) {
        let gain: f64 = cry.mods.list(StatId::of("InfernalExtraFireDamageMultiplier")).iter().filter(|m| m.kind == ModKind::Base).map(|m| m.value).sum();
        env.set(actor, StatId::of("InfernalCryGainAsFire"), gain);
        match cfg_num(env, "squireInfernalCryUptime") {
            Some(v) => {
                let uptime = v.clamp(0.0, 100.0);
                env.set(actor, StatId::of("InfernalCryUptimeRatio"), uptime);
                let mut m = Mod::new(StatId::of("DamageGainAsFire"), ModKind::Base, gain * uptime / 100.0, "Infernal Cry (uptime da config)");
                m.when = vec![Cond::ModFlag("Melee".to_string())];
                env.add_mod(actor, m);
            }
            None => env.note_unmodelled(&noted, "Infernal Cry do Squire: a parte Ataque ainda não calcula warcries; a parte dos golpes fortalecidos não está nos dados [pendente de teste no jogo]: nada aplicado; config squireInfernalCryUptime (0 a 100)"),
        }
    }

    // 1. Crown of Eyes.
    let multiplier = companion.items.iter().flat_map(|i| i.text.lines()).filter_map(|l| {
        let l = l.trim().to_lowercase();
        let at = l.find(SPELL_TO_ATTACK)?;
        let rest = l[at + SPELL_TO_ATTACK.len()..].trim();
        if rest.is_empty() {
            return Some(100.0);
        }
        // "... at N% of their value"; outra cauda (ex.: "while wielding a wand") não é aplicada.
        rest.strip_prefix("at ")?.strip_suffix("% of their value")?.trim().parse::<f64>().ok()
    }).fold(None, |best: Option<f64>, v| Some(best.map_or(v, |b| b.max(v))));
    if let Some(multiplier) = multiplier {
        let is_spell = |c: &Cond| matches!(c, Cond::ModFlag(f) if f == "Spell");
        let from_actor: Vec<Mod> = env.actor(actor).mods.list(damage).iter()
            .filter(|m| m.kind == ModKind::Inc && m.target == Target::Own && m.when.iter().any(is_spell))
            .cloned()
            .collect();
        let mut copied = 0.0;
        for active in actives.iter_mut().filter(|a| a.has_type("Attack")) {
            let own: Vec<Mod> = active.mods.list(damage).iter().filter(|m| m.kind == ModKind::Inc && m.when.iter().any(is_spell)).cloned().collect();
            for mut m in from_actor.iter().cloned().chain(own) {
                for c in m.when.iter_mut().filter(|c| is_spell(c)) {
                    *c = Cond::ModFlag("Attack".to_string());
                }
                m.value *= multiplier / 100.0;
                active.mods.add(m);
            }
            copied = from_actor.len() as f64;
        }
        env.set(actor, StatId::of("SpellDamageAppliesToAttacks"), multiplier);
        env.set(actor, StatId::of("SpellDamageModsCopiedToAttacks"), copied);
    }
}
