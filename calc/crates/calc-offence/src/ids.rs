//! Ids de stat resolvidos uma vez (os nomes que dependem do tipo de dano são montados aqui, fora do caminho quente).
use crate::skill::DMG;
use calc_core::StatId;
use std::sync::OnceLock;

/// Nomes por tipo de dano, na ordem de `DMG`.
pub struct TypeIds {
    /// `<T>Min`/`<T>Max`: dano adicionado, chave de `skillData` e saída.
    pub min: StatId,
    pub max: StatId,
    pub self_min: StatId,
    pub self_max: StatId,
    pub damage: StatId,
    pub added_damage: StatId,
    pub more_min: StatId,
    pub more_max: StatId,
    pub resist: StatId,
    pub penetration: StatId,
    pub damage_taken: StatId,
    pub lucky_chance: StatId,
    pub ignore_resistance: StatId,
    pub self_ignore_resistance: StatId,
    pub min_base: StatId,
    pub max_base: StatId,
    pub hit_average: StatId,
    pub crit_average: StatId,
    pub crit_min: StatId,
    pub crit_max: StatId,
    pub eff_mult: StatId,
    /// Conversão desta origem para cada destino: `Skill<F>DamageConvertTo<T>` e `<F>DamageConvertTo<T>`.
    pub skill_convert_to: [StatId; 5],
    pub convert_to: [StatId; 5],
    /// Ganho desta origem como cada destino.
    pub damage_as: [StatId; 5],
    pub damage_gain_as: [StatId; 5],
    pub skill_damage_gain_as: [StatId; 5],
    /// Sem origem, por destino (índice do destino = este tipo).
    pub any_skill_convert_to: StatId,
    pub any_convert_to: StatId,
    pub elemental_convert_to: StatId,
    pub non_chaos_convert_to: StatId,
    pub any_damage_as: StatId,
    pub any_damage_gain_as: StatId,
    pub elemental_damage_as: StatId,
    pub elemental_damage_gain_as: StatId,
    pub non_chaos_damage_as: StatId,
    pub non_chaos_damage_gain_as: StatId,
    pub any_skill_damage_gain_as: StatId,
    pub skill_elemental_damage_gain_as: StatId,
    pub skill_non_chaos_damage_gain_as: StatId,
    pub config_resist: String,
}

pub struct Ids {
    pub types: [TypeIds; 5],
}

fn id(s: String) -> StatId {
    StatId::of(&s)
}

pub fn ids() -> &'static Ids {
    static IDS: OnceLock<Ids> = OnceLock::new();
    IDS.get_or_init(|| {
        let make = |t: &str| TypeIds {
            min: id(format!("{t}Min")),
            max: id(format!("{t}Max")),
            self_min: id(format!("Self{t}Min")),
            self_max: id(format!("Self{t}Max")),
            damage: id(format!("{t}Damage")),
            added_damage: id(format!("Added{t}Damage")),
            more_min: id(format!("Min{t}Damage")),
            more_max: id(format!("Max{t}Damage")),
            resist: id(format!("{t}Resist")),
            penetration: id(format!("{t}Penetration")),
            damage_taken: id(format!("{t}DamageTaken")),
            lucky_chance: id(format!("{t}LuckyHitsChance")),
            ignore_resistance: id(format!("Ignore{t}Resistance")),
            self_ignore_resistance: id(format!("SelfIgnore{t}Resistance")),
            min_base: id(format!("{t}MinBase")),
            max_base: id(format!("{t}MaxBase")),
            hit_average: id(format!("{t}HitAverage")),
            crit_average: id(format!("{t}CritAverage")),
            crit_min: id(format!("{t}CritMin")),
            crit_max: id(format!("{t}CritMax")),
            eff_mult: id(format!("{t}EffMult")),
            skill_convert_to: DMG.map(|to| id(format!("Skill{t}DamageConvertTo{to}"))),
            convert_to: DMG.map(|to| id(format!("{t}DamageConvertTo{to}"))),
            damage_as: DMG.map(|to| id(format!("{t}DamageAs{to}"))),
            damage_gain_as: DMG.map(|to| id(format!("{t}DamageGainAs{to}"))),
            skill_damage_gain_as: DMG.map(|to| id(format!("Skill{t}DamageGainAs{to}"))),
            any_skill_convert_to: id(format!("SkillDamageConvertTo{t}")),
            any_convert_to: id(format!("DamageConvertTo{t}")),
            elemental_convert_to: id(format!("ElementalDamageConvertTo{t}")),
            non_chaos_convert_to: id(format!("NonChaosDamageConvertTo{t}")),
            any_damage_as: id(format!("DamageAs{t}")),
            any_damage_gain_as: id(format!("DamageGainAs{t}")),
            elemental_damage_as: id(format!("ElementalDamageAs{t}")),
            elemental_damage_gain_as: id(format!("ElementalDamageGainAs{t}")),
            non_chaos_damage_as: id(format!("NonChaosDamageAs{t}")),
            non_chaos_damage_gain_as: id(format!("NonChaosDamageGainAs{t}")),
            any_skill_damage_gain_as: id(format!("SkillDamageGainAs{t}")),
            skill_elemental_damage_gain_as: id(format!("SkillElementalDamageGainAs{t}")),
            skill_non_chaos_damage_gain_as: id(format!("SkillNonChaosDamageGainAs{t}")),
            config_resist: format!("enemy{t}Resist"),
        };
        Ids { types: DMG.map(make) }
    })
}

/// Fire, Cold e Lightning (índices 1 a 3 de `DMG`).
pub fn is_elemental(i: usize) -> bool {
    (1..=3).contains(&i)
}

// --- Parte Ailments ---------------------------------------------------------------------------------------------

/// Ordem dos ailments e debuffs de acúmulo nesta crate (índices de `AilIds`).
pub const AILMENTS: [&str; 9] = ["Bleed", "Poison", "Ignite", "Chill", "Freeze", "Shock", "Electrocute", "HeavyStun", "Pin"];
pub const BLEED: usize = 0;
pub const POISON: usize = 1;
pub const IGNITE: usize = 2;
pub const CHILL: usize = 3;
pub const FREEZE: usize = 4;
pub const SHOCK: usize = 5;
pub const ELECTROCUTE: usize = 6;
pub const HEAVY_STUN: usize = 7;
pub const PIN: usize = 8;

/// Nomes de mod e de saída por ailment (`A` = nome do ailment, `T` = tipo de dano na ordem de `DMG`).
pub struct AilIds {
    /// Chave de `data.gameConstants`: `<A>DamageScale`.
    pub damage_scale: String,
    /// Palavra-chave (`KeywordFlag[A]`) dos ailments de dano.
    pub keyword: String,
    pub cannot: StatId,
    pub can: StatId,
    pub type_cannot: [StatId; 5],
    pub type_can: [StatId; 5],
    pub hit_damage: [StatId; 5],
    pub crit_damage: [StatId; 5],
    pub buildup_more: [StatId; 5],
    pub out_min: [StatId; 5],
    pub out_max: [StatId; 5],
    pub chance: StatId,
    pub self_chance: StatId,
    pub enemy_chance: StatId,
    pub chance_on_hit: StatId,
    pub chance_on_crit: StatId,
    pub chance_per_hit: StatId,
    pub can_stack: StatId,
    pub stacks: StatId,
    pub stacks_max: StatId,
    pub faster: StatId,
    pub self_faster: StatId,
    pub slower: StatId,
    pub duration_is_skill: StatId,
    pub duration_base: StatId,
    pub duration_base_key: String,
    pub percent_base_key: String,
    pub enemy_duration: StatId,
    pub self_duration: StatId,
    pub duration: StatId,
    pub mult_stacks: StatId,
    pub stack_potential: StatId,
    pub stack_potential_percent: StatId,
    pub roll_average: StatId,
    pub magnitude_effect: StatId,
    pub to_chaos: StatId,
    pub to_fire: StatId,
    pub eff_mult: StatId,
    pub unmitigated_damage: StatId,
    pub dps: StatId,
    pub damage: StatId,
    pub total_dps: StatId,
    pub with_dps: StatId,
    pub enemy_magnitude: StatId,
    pub self_magnitude: StatId,
    pub effect_mod: StatId,
    pub as_though_dealing: StatId,
    pub enemy_buildup: StatId,
    pub pin_instead: StatId,
    pub threshold: StatId,
    pub buildup: StatId,
    pub buildup_avg: StatId,
}

/// Nomes de dano ao longo do tempo por tipo de dano.
pub struct DotIds {
    pub deal_no: StatId,
    pub taken_over_time: StatId,
    /// `<T>Dot`: chave de `skillData` e saída.
    pub dot: StatId,
    pub dot_if_decay: StatId,
    pub dot_eff_mult: StatId,
    pub dot_multiplier: StatId,
    /// Palavra-chave `<T>Dot`.
    pub keyword: String,
}

pub struct AilTable {
    pub a: [AilIds; 9],
    pub dot: [DotIds; 5],
}

pub fn ail() -> &'static AilTable {
    static IDS: OnceLock<AilTable> = OnceLock::new();
    IDS.get_or_init(|| {
        let make = |a: &'static str| {
            let lower = a.to_lowercase();
            AilIds {
                damage_scale: format!("{a}DamageScale"),
                keyword: a.to_string(),
                cannot: id(format!("Cannot{a}")),
                can: id(format!("Can{a}")),
                type_cannot: DMG.map(|t| id(format!("{t}Cannot{a}"))),
                type_can: DMG.map(|t| id(format!("{t}Can{a}"))),
                hit_damage: DMG.map(|t| id(format!("{a}{t}HitDamage"))),
                crit_damage: DMG.map(|t| id(format!("{a}{t}CritDamage"))),
                buildup_more: DMG.map(|t| id(format!("{t}{a}Buildup"))),
                out_min: DMG.map(|t| id(format!("{a}{t}Min"))),
                out_max: DMG.map(|t| id(format!("{a}{t}Max"))),
                chance: id(format!("{a}Chance")),
                self_chance: id(format!("Self{a}Chance")),
                enemy_chance: id(format!("Enemy{a}Chance")),
                chance_on_hit: id(format!("{a}ChanceOnHit")),
                chance_on_crit: id(format!("{a}ChanceOnCrit")),
                chance_per_hit: id(format!("{a}ChancePerHit")),
                can_stack: id(format!("{a}CanStack")),
                stacks: id(format!("{a}Stacks")),
                stacks_max: id(format!("{a}StacksMax")),
                faster: id(format!("{a}Faster")),
                self_faster: id(format!("Self{a}Faster")),
                slower: id(format!("{a}Slower")),
                duration_is_skill: id(format!("{lower}DurationIsSkillDuration")),
                duration_base: id(format!("{a}DurationBase")),
                duration_base_key: format!("{a}DurationBase"),
                percent_base_key: format!("{a}PercentBase"),
                enemy_duration: id(format!("Enemy{a}Duration")),
                self_duration: id(format!("Self{a}Duration")),
                duration: id(format!("{a}Duration")),
                mult_stacks: id(format!("Multiplier:{a}Stacks")),
                stack_potential: id(format!("{a}StackPotential")),
                stack_potential_percent: id(format!("{a}StackPotentialPercent")),
                roll_average: id(format!("{a}RollAverage")),
                magnitude_effect: id(format!("{a}MagnitudeEffect")),
                to_chaos: id(format!("{a}ToChaos")),
                to_fire: id(format!("{a}ToFire")),
                eff_mult: id(format!("{a}EffMult")),
                unmitigated_damage: id(format!("{a}UnmitigatedDamage")),
                dps: id(format!("{a}DPS")),
                damage: id(format!("{a}Damage")),
                total_dps: id(format!("Total{a}DPS")),
                with_dps: id(format!("With{a}DPS")),
                enemy_magnitude: id(format!("Enemy{a}Magnitude")),
                self_magnitude: id(format!("Self{a}Magnitude")),
                effect_mod: id(format!("{a}EffectMod")),
                as_though_dealing: id(format!("{a}AsThoughDealing")),
                enemy_buildup: id(format!("Enemy{a}Buildup")),
                pin_instead: id(format!("PinBuildupInsteadOf{a}Buildup")),
                threshold: id(format!("{a}Threshold")),
                buildup: id(format!("{a}Buildup")),
                buildup_avg: id(format!("{a}BuildupAvg")),
            }
        };
        let dot = |t: &str| DotIds {
            deal_no: id(format!("DealNo{t}")),
            taken_over_time: id(format!("{t}DamageTakenOverTime")),
            dot: id(format!("{t}Dot")),
            dot_if_decay: id(format!("{t}DotIfDecay")),
            dot_eff_mult: id(format!("{t}DotEffMult")),
            dot_multiplier: id(format!("{t}DotMultiplier")),
            keyword: format!("{t}Dot"),
        };
        AilTable { a: AILMENTS.map(make), dot: DMG.map(dot) }
    })
}
