//! Defesas primárias (Armour, Evasion, Energy Shield, Ward), Spirit, chance de evadir e deflect.
//! Porta "Primary defences" de `calcs.defence` e `calcs.doActorLifeManaSpirit`/`...Reservation` (só a parte sem
//! skills) do PoB `Modules/CalcDefence.lua`. A base de defesa de cada peça chega dos itens em `Gear:<slot>:<stat>` e
//! leva os modificadores do slot (`SlotName`), como o `basePerSlot` do PoB.
use crate::db::{base, cfg_bool, flag, inc, max_mod, misc, modf, more, over, round, val};
use calc_core::{stat, ActorId, Env, Module, StatId};
use std::sync::OnceLock;

/// Ordem do PoB (`resourceList`).
const RES: [&str; 6] = ["Armour", "Evasion", "EnergyShield", "Life", "Mana", "Ward"];
const DEFENCE: [bool; 6] = [true, true, true, false, false, true];

struct Ids {
    /// [de][para]: "EvasionConvertToArmour" e "EvasionGainAsArmour".
    convert: [[StatId; 6]; 6],
    gain: [[StatId; 6]; 6],
    cannot_convert: [StatId; 6],
    total: [StatId; 6],
    out: [StatId; 6],
}

fn ids() -> &'static Ids {
    static IDS: OnceLock<Ids> = OnceLock::new();
    IDS.get_or_init(|| Ids {
        convert: RES.map(|from| RES.map(|to| StatId::fmt(format_args!("{from}ConvertTo{to}")))),
        gain: RES.map(|from| RES.map(|to| StatId::fmt(format_args!("{from}GainAs{to}")))),
        cannot_convert: RES.map(|r| StatId::fmt(format_args!("{r}CannotBeConverted"))),
        total: RES.map(|r| StatId::fmt(format_args!("{r}Total"))),
        out: RES.map(|r| StatId::of(r)),
    })
}

/// Nomes de modificador de cada recurso (`mods` em `resourceList`).
fn mod_names(i: usize) -> &'static [StatId] {
    static NAMES: OnceLock<[Vec<StatId>; 6]> = OnceLock::new();
    &NAMES.get_or_init(|| {
        let s = |names: &[&str]| names.iter().map(|n| StatId::of(n)).collect::<Vec<_>>();
        [
            s(&["Armour", "ArmourAndEvasion", "Defences"]),
            s(&["Evasion", "ArmourAndEvasion", "Defences"]),
            s(&["EnergyShield", "Defences"]),
            s(&["Life"]),
            s(&["Mana"]),
            s(&["Ward", "Defences"]),
        ]
    })[i]
}

/// Slots cuja peça conta para as defesas (`calcs.defence`: Helmet, Gloves, Boots, Body Armour, Weapon 2, Weapon 3;
/// o motor não tem `Weapon 3`).
pub const SLOTS: [&str; 5] = ["Helmet", "Gloves", "Boots", "Body Armour", "Weapon 2"];
const DEFENCE_IDX: [usize; 4] = [0, 1, 2, 5];

/// Condição que representa `cfg.slotName` do PoB: um modificador com a tag `SlotName` é compilado com
/// `when: [{"flag": "SlotName:<slot>"}]` (ou `any` para `slotNameList`) e só vale enquanto a conta daquele slot
/// liga esta condição. Fora dela (cfg nil no PoB) nunca vale, como em `ModStore:EvalMod`.
pub fn slot_condition(slot: &str) -> StatId {
    StatId::fmt(format_args!("SlotName:{slot}"))
}

/// "Armour defence types for conditionals" e os totais `Gear:*` de `calcs.defence`: o que as peças dão antes dos
/// modificadores globais, para os mods "por X na peça" (`PerStat` com `ArmourOnBody Armour`...).
fn gear_totals(env: &mut Env, a: ActorId, slot_base: &[[f64; 6]; SLOTS.len()]) {
    let double = flag(env, a, stat!("DoubleBodyArmourDefence"));
    let unbreakable = flag(env, a, stat!("Unbreakable"));
    let iron_reflexes = flag(env, a, stat!("IronReflexes"));
    let es_to_ward = flag(env, a, stat!("EnergyShieldToWard"));
    let es_to_life = flag(env, a, stat!("ConvertArmourESToLife"));
    let to_ward = if flag(env, a, stat!("ConvertBodyArmourArmourEvasionToWard")) {
        1.0 - base(env, a, &[stat!("BodyArmourArmourEvasionToWardPercent")]) / 100.0
    } else {
        1.0
    };
    let names = [(0usize, "Armour"), (1, "Evasion"), (2, "EnergyShield"), (5, "Ward")];
    let mut gear = [0.0f64; 6];
    let mut all = [0.0f64; 6];
    for (i, slot) in SLOTS.iter().enumerate() {
        let is_body = *slot == "Body Armour";
        let mut on = [0.0f64; 6];
        for (r, name) in names {
            let raw = slot_base[i][r];
            if raw <= 0.0 {
                continue;
            }
            all[r] += raw;
            let mut v = raw;
            if is_body && double {
                v *= 2.0;
            }
            if is_body && ((r == 0 && unbreakable) || (r == 1 && unbreakable && iron_reflexes)) {
                v *= 2.0;
            }
            on[r] = v;
            env.set(a, StatId::fmt(format_args!("{name}On{slot}")), v);
            // Os totais `Gear:*` levam ainda a conversão do corpo para Ward e não contam o ES convertido em Life.
            let counted = match r {
                0 | 1 if is_body => v * to_ward,
                2 if !es_to_ward && es_to_life => 0.0,
                _ => v,
            };
            gear[r] += counted;
        }
        if DEFENCE_IDX.iter().any(|&r| slot_base[i][r] > 0.0) {
            env.set(a, StatId::fmt(format_args!("LowestOfArmourAndEvasionOn{slot}")), on[0].min(on[1]));
        }
    }
    for (r, name) in names {
        if all[r] > 0.0 {
            env.set(a, StatId::fmt(format_args!("{name}OnAllArmourItems")), all[r]);
        }
        env.set(a, StatId::fmt(format_args!("Gear:{name}")), gear[r]);
    }
}

/// Buff do Karui Standard (Armour) e do Maraketh Standard (Evasion): "Buff grants +4 to Total Armour per 10 Item
/// Armour on your Equipped Armour Items". O PoB 0.27.0 não lê esses stats (não estão no SkillStatMap). Vem de um
/// Warcry perto do que o Standard cria e dura 8 s, então só conta com `standardBuffActive` na config; desligado, sai
/// um aviso com o valor. O texto diz "Buffs Allies": se vale para quem usa é [pendente de teste no jogo].
fn standard_buff(env: &mut Env, a: ActorId) -> Vec<(usize, f64)> {
    const STATS: [(usize, &str, &str); 2] = [
        (0, "Armour", "cultural_banner_karui_buff_base_total_armour_+_per_10_base_armour_on_equipped_armour_items"),
        (1, "Evasion", "cultural_banner_maraketh_buff_base_total_evasion_+_per_10_base_evasion_rating_on_equipped_armour_items"),
    ];
    if a != env.player {
        return Vec::new();
    }
    let data = env.data.clone();
    let mut found: Vec<(usize, &str, String, f64)> = Vec::new();
    for gem in env.build.skills.iter().filter(|g| g.enabled).flat_map(|g| g.gems.iter()).filter(|g| g.enabled) {
        for gd in data.skills.gems_named(&gem.name) {
            for skill in gd.additional_granted_effect_ids.iter().filter_map(|id| data.skill(id)) {
                for c in skill.stat_sets.iter().flat_map(|s| s.constant_stats.iter()) {
                    if let Some((s, name, _)) = STATS.iter().find(|(_, _, id)| *id == c.id) {
                        if !found.iter().any(|f| f.0 == *s) {
                            found.push((*s, *name, gem.name.clone(), c.value));
                        }
                    }
                }
            }
        }
    }
    let on = cfg_bool(env, "standardBuffActive");
    let mut out = Vec::new();
    for (s, name, gem, per_ten) in found {
        let items = env.get(a, StatId::fmt(format_args!("{name}OnAllArmourItems"))).unwrap_or(0.0);
        let value = (items / 10.0).floor() * per_ten;
        if on {
            out.push((s, value));
        } else if value > 0.0 {
            env.note_unmodelled("Defence", &format!("buff do {gem} desligado na Config: daria +{value} de {name}"));
        }
    }
    out
}

/// `calcs.monsterHitChance`.
pub fn monster_hit_chance(evasion: f64, accuracy: f64) -> f64 {
    if accuracy < 0.0 {
        return 5.0;
    }
    let raw = (1.0 - (0.95 * evasion) / (evasion + 4.0 * accuracy)) * 100.0;
    round(raw).min(100.0).max(5.0)
}

/// `calcs.deflectChance`.
fn deflect_chance(deflection: f64, accuracy: f64, cap: f64) -> f64 {
    if deflection < 1.0 {
        return 0.0;
    }
    let not = accuracy / (accuracy + deflection * 0.12) * 150.0 - 50.0;
    (100.0 - round(not)).min(cap).max(0.0)
}

pub struct Spirit;

impl Module for Spirit {
    fn name(&self) -> &'static str {
        "spirit-reservation"
    }
    fn reads(&self) -> &'static [&'static str] {
        &["Life", "Mana", "Str", "Dex", "Int"]
    }
    fn writes(&self) -> &'static [&'static str] {
        &["Spirit", "LifeReserved", "LifeUnreserved", "LifeReservedPercent", "LifeUnreservedPercent",
          "ManaReserved", "ManaUnreserved", "ManaReservedPercent", "ManaUnreservedPercent",
          "SpiritReserved", "SpiritUnreserved", "SpiritReservedPercent", "SpiritUnreservedPercent",
          "LowestOfMaximumLifeAndMaximumMana"]
    }
    fn run(&self, env: &mut Env, a: ActorId) {
        // doActorLifeManaSpirit, só o Spirit (Life e Mana são de calc-base).
        let s = stat!("Spirit");
        let conv = base(env, a, &[stat!("SpiritConvertToEnergyShield"), stat!("SpiritConvertToArmour"), stat!("SpiritConvertToEvasion")]).min(100.0);
        let spirit = over(env, a, &[s]).unwrap_or_else(|| {
            let v = (base(env, a, &[s]) * (1.0 - conv / 100.0) + base(env, a, &[stat!("ExtraSpirit")]))
                * (1.0 + inc(env, a, &[s]) / 100.0)
                * more(env, a, &[s])
                + base(env, a, &[stat!("SpiritTotal")]);
            round(v).max(0.0)
        });
        env.set(a, s, spirit);
        if let (Some(life), Some(mana)) = (env.get(a, stat!("Life")), env.get(a, stat!("Mana"))) {
            env.set(a, stat!("LowestOfMaximumLifeAndMaximumMana"), life.min(mana));
        }

        // doActorLifeManaSpiritReservation sem skills: só "ExtraLifeReserved". Com skills a reserva é de quem as
        // monta; aqui o campo não é escrito.
        // Acréscimo da parte Buffs: a soma por skill (`actor.reserved_<Pool>Base/Percent` do PoB) chega em
        // modificadores `Reserved:<Pool><Base|Percent>`, com a flag `ReservationModelled`. Sem a flag (pipeline sem
        // a parte Buffs) vale o comportamento antigo: com skills, o campo não é escrito.
        if !env.build.skills.is_empty() && !flag(env, a, stat!("ReservationModelled")) {
            env.note_unmodelled("Defence", "reserva de Life/Mana/Spirit pelas skills: *Unreserved não é escrito");
            return;
        }
        let pools = [
            (stat!("Life"), base(env, a, &[stat!("ExtraLifeReserved"), stat!("Reserved:LifePercent")]), base(env, a, &[stat!("Reserved:LifeBase")]), stat!("LifeReserved"), stat!("LifeUnreserved"), stat!("LifeReservedPercent"), stat!("LifeUnreservedPercent")),
            (stat!("Mana"), base(env, a, &[stat!("Reserved:ManaPercent")]), base(env, a, &[stat!("Reserved:ManaBase")]), stat!("ManaReserved"), stat!("ManaUnreserved"), stat!("ManaReservedPercent"), stat!("ManaUnreservedPercent")),
            (s, base(env, a, &[stat!("Reserved:SpiritPercent")]), base(env, a, &[stat!("Reserved:SpiritBase")]), stat!("SpiritReserved"), stat!("SpiritUnreserved"), stat!("SpiritReservedPercent"), stat!("SpiritUnreservedPercent")),
        ];
        for (pool, percent, flat, reserved_id, unreserved_id, rp, up) in pools {
            let pct = Some((rp, up));
            let Some(max) = env.get(a, pool) else { continue };
            let reserved = flat + (max * percent / 100.0).ceil();
            env.set(a, reserved_id, reserved.min(max));
            env.set(a, unreserved_id, max - reserved);
            if let (Some((rp, up)), true) = (pct, max > 0.0) {
                env.set(a, rp, (reserved / max * 100.0).min(100.0));
                env.set(a, up, (max - reserved) / max * 100.0);
            }
        }
    }
}

pub struct Primary;

impl Module for Primary {
    fn name(&self) -> &'static str {
        "primary-defences"
    }
    fn reads(&self) -> &'static [&'static str] {
        // `MainSkillState`: marca que `offence-main-skill` escreve. A config tardia, Rage e as cargas finais mexem no
        // banco antes das defesas, como `calcs.perform` antes de `calcs.defence` no PoB (antes a ordem saía por acaso).
        &["Life", "Mana", "Str", "Dex", "Int", "Spirit",
          "FireResistTotal", "ColdResistTotal", "LightningResistTotal",
          "FireResistOverCap", "ColdResistOverCap", "LightningResistOverCap", "MainSkillState"]
    }
    fn writes(&self) -> &'static [&'static str] {
        &["Armour", "Evasion", "EnergyShield", "MaximumEnergyShield", "Ward", "ArmourDefense",
          "MeleeEvasion", "ProjectileEvasion", "SpellEvasion", "SpellProjectileEvasion", "LowestOfArmourAndEvasion",
          "EnergyShieldRecoveryCap",
          "EvadeChance", "MeleeEvadeChance", "ProjectileEvadeChance", "SpellEvadeChance", "SpellProjectileEvadeChance",
          "DeflectionRating", "DeflectChance", "DeflectEffect"]
    }
    fn run(&self, env: &mut Env, a: ActorId) {
        let ids = ids();
        // Base de defesa de cada peça (`item:GetArmourDataValue` do PoB), por slot, na ordem de `resourceList`.
        let mut slot_base = [[0.0f64; 6]; SLOTS.len()];
        for (i, slot) in SLOTS.iter().enumerate() {
            for (r, name) in [(0, "Armour"), (1, "Evasion"), (2, "EnergyShield"), (5, "Ward")] {
                slot_base[i][r] = base(env, a, &[StatId::fmt(format_args!("Gear:{slot}:{name}"))]);
            }
        }
        gear_totals(env, a, &slot_base);
        let body = SLOTS.iter().position(|s| *s == "Body Armour").unwrap();
        if flag(env, a, stat!("DoubleBodyArmourDefence")) {
            slot_base[body][5] *= 2.0;
        }

        // Conversões e ganhos entre recursos, na ordem do PoB.
        let mut global = [0.0f64; 6];
        let mut total_base = [0.0f64; 6];
        let mut rate = [[0.0f64; 6]; 6];
        let mut total_conv = [0.0f64; 6];
        for s in 0..6 {
            let cannot = flag(env, a, ids.cannot_convert[s]);
            for t in 0..6 {
                let r = if cannot { 0.0 } else { base(env, a, &[ids.convert[s][t]]) };
                rate[s][t] = r.min(100.0);
                total_conv[s] += rate[s][t];
            }
            // No PoB o ajuste das taxas acima de 100% não tem efeito (ipairs numa tabela por nome): só o total é preso.
            total_conv[s] = total_conv[s].min(100.0);
            total_base[s] = base(env, a, &[ids.total[s]]);
        }
        for (s, v) in standard_buff(env, a) {
            total_base[s] += v;
        }
        for s in 0..6 {
            let names = mod_names(s);
            let global_base = over(env, a, names).unwrap_or_else(|| base(env, a, names) + global[s]);
            let tb = total_base[s];
            for t in 0..6 {
                if s == t {
                    continue;
                }
                let r = rate[s][t] + base(env, a, &[ids.gain[s][t]]);
                if r > 0.0 {
                    if DEFENCE[s] {
                        for slot in slot_base.iter_mut() {
                            if slot[s] > 0.0 {
                                let target = slot[s] * r / 100.0;
                                if DEFENCE[t] {
                                    slot[t] += target;
                                } else {
                                    global[t] += target;
                                }
                                // Como no PoB: a parte convertida sai a cada alvo com taxa (não uma vez só).
                                slot[s] = slot[s] * (100.0 - total_conv[s]) / 100.0;
                            }
                        }
                        global[t] += global_base * r / 100.0;
                        total_base[t] += tb * r / 100.0;
                    } else {
                        global[t] += round(global_base * r / 100.0);
                        total_base[t] += round(tb * r / 100.0);
                    }
                }
            }
            if DEFENCE[s] {
                global[s] = global_base * (100.0 - total_conv[s]) / 100.0;
                total_base[s] = tb * (100.0 - total_conv[s]) / 100.0;
            }
        }
        // Life e Mana que recebem de outro recurso (ExtraLife/LifeTotal no PoB) ou que são convertidos: o Life e o
        // Mana finais são de calc-base, que ainda não lê isso.
        for s in [3, 4] {
            if global[s] != 0.0 || total_base[s] != base(env, a, &[ids.total[s]]) || total_conv[s] != 0.0 {
                env.note_unmodelled("Defence", if s == 3 { "conversão de/para Life (ExtraLife, LifeConvertTo*)" } else { "conversão de/para Mana (ExtraMana, ManaConvertTo*)" });
            }
        }

        // Modificadores que o PoB cria no meio da conta a partir das resistências.
        let g = |env: &Env, s: StatId| env.get(a, s).unwrap_or(0.0);
        let mut extra_inc = [0.0f64; 6];
        if flag(env, a, stat!("ArmourIncreasedByUncappedFireRes")) {
            extra_inc[0] += g(env, stat!("FireResistTotal"));
        }
        if flag(env, a, stat!("ArmourIncreasedByOvercappedFireRes")) {
            extra_inc[0] += g(env, stat!("FireResistOverCap"));
        }
        if flag(env, a, stat!("EvasionRatingIncreasedByUncappedColdRes")) {
            extra_inc[1] += g(env, stat!("ColdResistTotal"));
        }
        if flag(env, a, stat!("EvasionRatingIncreasedByUncappedLightningRes")) {
            extra_inc[1] += g(env, stat!("LightningResistTotal"));
        }
        if flag(env, a, stat!("EvasionRatingIncreasedByOvercappedColdRes")) {
            extra_inc[1] += g(env, stat!("ColdResistOverCap"));
        }
        if flag(env, a, stat!("EvasionRatingIncreasedByOvercappedLightningRes")) {
            extra_inc[1] += g(env, stat!("LightningResistOverCap"));
        }
        if flag(env, a, stat!("EnergyShieldIncreasedByOvercappedColdRes")) {
            extra_inc[2] += g(env, stat!("ColdResistOverCap"));
        }
        if flag(env, a, stat!("EnergyShieldIncreasedByUncappedColdRes")) {
            extra_inc[2] += g(env, stat!("ColdResistTotal"));
        }
        let es_to_ward = flag(env, a, stat!("EnergyShieldToWard"));
        let mut value = [0.0f64; 6];
        // Cada peça leva os modificadores do slot dela (`{ slotName = slot }` no PoB: valem os globais e os que têm
        // a tag `SlotName` daquele slot); a base global leva só os globais.
        for (i, slot) in SLOTS.iter().enumerate() {
            if !DEFENCE_IDX.iter().any(|&s| slot_base[i][s] != 0.0) {
                continue;
            }
            let cond = slot_condition(slot);
            let added = env.actor_mut(a).conditions.insert(cond);
            for s in DEFENCE_IDX {
                let names = mod_names(s);
                let mut n = 1.0 + (inc(env, a, names) + extra_inc[s]) / 100.0;
                if s == 5 && es_to_ward {
                    n += inc(env, a, &[stat!("EnergyShield")]) / 100.0;
                }
                value[s] += slot_base[i][s] * n * more(env, a, names);
            }
            if added {
                env.actor_mut(a).conditions.remove(&cond);
            }
        }
        for s in DEFENCE_IDX {
            let names = mod_names(s);
            let mut n = 1.0 + (inc(env, a, names) + extra_inc[s]) / 100.0;
            if s == 5 && es_to_ward {
                n += inc(env, a, &[stat!("EnergyShield")]) / 100.0;
            }
            value[s] += global[s] * n * more(env, a, names) + total_base[s];
        }

        let max_es = over(env, a, &[stat!("EnergyShield")]).unwrap_or_else(|| round(value[2]).max(0.0));
        let es = if flag(env, a, stat!("CannotHaveES")) { 0.0 } else { max_es };
        let armour = round(value[0]).max(0.0);
        let evasion = round(value[1]).max(0.0);
        let ward = round(value[5]).max(0.0);
        let armour_defense = max_mod(env, a, stat!("ArmourDefense")).unwrap_or(0.0) / 100.0;
        let part = |env: &Env, s: StatId| round(evasion * modf(env, a, &[s])).max(0.0);
        let melee = part(env, stat!("MeleeEvasion"));
        let projectile = part(env, stat!("ProjectileEvasion"));
        let spell = part(env, stat!("SpellEvasion"));
        let spell_projectile = part(env, stat!("SpellProjectileEvasion"));
        env.set(a, stat!("MaximumEnergyShield"), max_es);
        env.set(a, ids.out[2], es);
        env.set(a, ids.out[0], armour);
        env.set(a, ids.out[1], evasion);
        env.set(a, ids.out[5], ward);
        env.set(a, stat!("ArmourDefense"), armour_defense);
        env.set(a, stat!("MeleeEvasion"), melee);
        env.set(a, stat!("ProjectileEvasion"), projectile);
        env.set(a, stat!("SpellEvasion"), spell);
        env.set(a, stat!("SpellProjectileEvasion"), spell_projectile);
        env.set(a, stat!("LowestOfArmourAndEvasion"), armour.min(evasion));

        // Teto de recuperação de Energy Shield.
        let armour_cap = flag(env, a, stat!("ArmourESRecoveryCap"));
        let evasion_cap = flag(env, a, stat!("EvasionESRecoveryCap"));
        let low_es = cfg_bool(env, "conditionLowEnergyShield");
        let capping = (armour_cap && armour < es) || (evasion_cap && evasion < es) || low_es;
        let mut recovery_cap = es;
        if capping {
            recovery_cap = if armour_cap && evasion_cap {
                armour.min(evasion)
            } else if armour_cap {
                armour
            } else if evasion_cap {
                evasion
            } else {
                es
            };
            if low_es {
                recovery_cap = recovery_cap.min(es * misc(env, "LowPoolThreshold", 0.35));
            }
        }
        env.set(a, stat!("EnergyShieldRecoveryCap"), recovery_cap);

        // Chance de evadir contra a accuracy do inimigo.
        let enemy = env.enemy;
        let mut accuracy = round(val(env, enemy, stat!("Accuracy")));
        if flag(env, a, stat!("EnemyAccuracyDistancePenalty")) {
            let distance = base(env, a, &[stat!("Multiplier:enemyDistance")]).min(120.0).max(20.0);
            let penalty = 1.0 - ((distance - 20.0) / 100.0) * (1.0 - 0.1);
            accuracy = (accuracy * penalty).floor();
        }
        let chances: [f64; 5]; // geral, melee, projétil, spell, projétil de spell
        if flag(env, a, stat!("CannotEvade")) || flag(env, enemy, stat!("CannotBeEvaded")) {
            chances = [0.0; 5];
        } else if flag(env, a, stat!("AlwaysEvade")) {
            chances = [100.0; 5];
        } else {
            let evade_base = base(env, a, &[stat!("EvadeChance")]);
            let hit = modf(env, enemy, &[stat!("HitChance")]);
            let evade_max = max_mod(env, a, stat!("EvadeChanceMax")).unwrap_or_else(|| misc(env, "EvadeChanceCap", 95.0));
            let raw = |ev: f64| 100.0 - (monster_hit_chance(ev, accuracy) - evade_base) * hit;
            let capped = |v: f64| v.min(evade_max).max(0.0);
            let mut all = raw(evasion);
            let ec = stat!("EvadeChance");
            let mut m = capped(raw(melee) * modf(env, a, &[ec, stat!("MeleeEvadeChance")]));
            let mut p = capped(raw(projectile) * modf(env, a, &[ec, stat!("ProjectileEvadeChance")]));
            let mut sp = capped(raw(spell) * modf(env, a, &[ec, stat!("SpellEvadeChance")]));
            let mut spp = capped(raw(spell_projectile) * modf(env, a, &[ec, stat!("ProjectileEvadeChance"), stat!("SpellProjectileEvadeChance")]));
            if !(m != p && m != sp && m != spp) {
                all = m;
            }
            all = all.min(evade_max);
            if flag(env, a, stat!("UnluckyEvade")) {
                all = all * all / 100.0;
                m = m * m / 100.0;
                p = p * p / 100.0;
                sp = sp * sp / 100.0;
                spp = spp * spp / 100.0;
            }
            chances = [all, m, p, sp, spp];
        }
        env.set(a, stat!("EvadeChance"), chances[0]);
        env.set(a, stat!("MeleeEvadeChance"), chances[1]);
        env.set(a, stat!("ProjectileEvadeChance"), chances[2]);
        env.set(a, stat!("SpellEvadeChance"), chances[3]);
        env.set(a, stat!("SpellProjectileEvadeChance"), chances[4]);

        // Deflect. No PoB só a parte ganha de Evasion/Armour leva o multiplicador de DeflectionRating.
        let dr = stat!("DeflectionRating");
        let rating = base(env, a, &[dr])
            + (evasion * base(env, a, &[stat!("EvasionGainAsDeflection")]) / 100.0 + armour * base(env, a, &[stat!("ArmourGainAsDeflection")]) / 100.0)
                * modf(env, a, &[dr]);
        let mut deflect = deflect_chance(rating, accuracy, misc(env, "DeflectionChanceCap", 95.0));
        if flag(env, a, stat!("DeflectIsLucky")) {
            let not = 1.0 - deflect / 100.0;
            deflect = (1.0 - not * not) * 100.0;
        }
        env.set(a, dr, rating);
        env.set(a, stat!("DeflectChance"), deflect);
        env.set(a, stat!("DeflectEffect"), (misc(env, "DeflectEffect", 40.0) + base(env, a, &[stat!("DeflectEffect")])).max(0.0).min(100.0));
    }
}
