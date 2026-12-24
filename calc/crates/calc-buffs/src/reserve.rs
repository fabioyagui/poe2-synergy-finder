//! Reserva de Spirit, Life e Mana de uma skill. Porta o laço por skill de
//! `calcs.doActorLifeManaSpiritReservation` (PoB `Modules/CalcDefence.lua`); o total por reserva (o laço final da
//! função) é da parte Defesas, que soma os modificadores `Reserved:<Pool><Base|Percent>` gravados aqui.
//! Path of Building Community, MIT.
use crate::skills::Built;
use calc_core::{stat, Env, Mod, ModKind, StatId};
use calc_offence::db::{floor_dec, round, round_dec, Cfg, Ctx};

struct Pool {
    name: &'static str,
    base_flat: f64,
    base_percent: f64,
}

pub fn skill_reservation(env: &Env, ctx: &Ctx, cfg: &Cfg, b: &Built, out: &mut Vec<Mod>, unmodelled: &mut Vec<(String, String)>) {
    let skill = &b.skill;
    let data = |key: &str| skill.data(StatId::of(key));
    let reserves = (skill.has_type("HasReservation") || data("SupportedByAutoexertion").is_some_and(|v| v != 0.0))
        && !skill.has_type("ReservationBecomesCost");
    let source = format!("Skill:{}", skill.id);
    if skill.has_type("SummonsTotem") && ctx.flag(cfg, stat!("AncestralBond")) {
        unmodelled.push((source.clone(), "reserva de totem com Ancestral Bond".to_string()));
    }
    if !reserves {
        return;
    }
    // Acréscimo da parte Minions 2: "Companion: {0}" reserva `companionReservation` % de Spirit e "Spectre: {0}"
    // reserva `spectreReservation` de Spirit do monstro escolhido (`Build::beasts`/`spectres` + `Build::minions`);
    // sem monstro na biblioteca vale a reserva da própria gem, como no PoB (`activeSkill.minion` não existe).
    let choice = (b.group > 0)
        .then(|| env.build.skills.get(b.group as usize - 1))
        .flatten()
        .and_then(|g| g.gems.iter().enumerate().filter(|(_, x)| x.enabled).nth(b.socket.saturating_sub(1)))
        .and_then(|(i, _)| env.build.minion_choice(b.group, i as u32 + 1));
    let chosen = |list: &[String]| {
        let id = choice.and_then(|c| c.minion.as_ref()).filter(|m| list.contains(m)).or_else(|| list.first())?;
        env.data.minion(id)
    };
    let mut minion_percent = None;
    let mut minion_flat = None;
    if skill.name.starts_with("Companion:") {
        minion_percent = chosen(&env.build.beasts).and_then(|m| m.companion_reservation);
    } else if skill.name.starts_with("Spectre:") {
        minion_flat = chosen(&env.build.spectres).and_then(|m| m.spectre_reservation);
    }
    let level_row = env.data.skill(&skill.id).and_then(|s| s.level(skill.level));
    let mult = floor_dec(ctx.more(cfg, &[stat!("ReservationMultiplier")]), 4);
    let mut mana = Pool { name: "Mana", base_flat: data("manaReservationFlat").unwrap_or(0.0), base_percent: data("manaReservationPercent").unwrap_or(0.0) };
    let mut life = Pool { name: "Life", base_flat: data("lifeReservationFlat").unwrap_or(0.0), base_percent: data("lifeReservationPercent").unwrap_or(0.0) };
    let mut spirit = Pool {
        name: "Spirit",
        base_flat: minion_flat.or(data("spiritReservationFlat")).or(level_row.and_then(|r| r.spirit_reservation_flat)).unwrap_or(0.0)
            + ctx.base(cfg, &[stat!("ExtraSpirit")]),
        base_percent: minion_percent.or(data("spiritReservationPercent")).unwrap_or(0.0),
    };
    let cost = |resource: &str| level_row.and_then(|r| r.cost.get(resource)).copied();
    if ctx.flag(cfg, stat!("ManaCostGainAsReservation")) && level_row.is_some_and(|r| !r.cost.is_empty()) {
        spirit.base_flat = ctx.base(cfg, &[stat!("ManaCostBase")]) + cost("Mana").unwrap_or(0.0);
    }
    if ctx.flag(cfg, stat!("LifeCostGainAsReservation")) && level_row.is_some_and(|r| !r.cost.is_empty()) {
        life.base_flat = ctx.base(cfg, &[stat!("LifeCostBase")]) + cost("Life").unwrap_or(0.0);
    }
    if skill.has_type("IsBlasphemy") && b.meta_instances > 0 {
        let n = b.meta_instances as f64;
        mana.base_flat += data("blasphemyReservationFlatMana").unwrap_or(0.0) * n;
        life.base_flat += data("blasphemyReservationFlatLife").unwrap_or(0.0) * n;
        spirit.base_flat += data("blasphemyReservationFlatSpirit").unwrap_or(0.0) * n;
    }
    for forced in ["ManaReservationFlatForced", "ManaReservationPercentForced", "LifeReservationFlatForced", "LifeReservationPercentForced", "SpiritReservationFlatForced", "SpiritReservationPercentForced"] {
        if data(forced).is_some() {
            unmodelled.push((source.clone(), format!("reserva forçada ({forced})")));
        }
    }
    if ctx.flag(cfg, stat!("BloodMagicReserved")) {
        life.base_flat += mana.base_flat;
        mana.base_flat = 0.0;
        life.base_percent += mana.base_percent;
        mana.base_percent = 0.0;
    }
    let spirit_to_life = ctx.base(cfg, &[stat!("LifeReservePercentPerSpirit")]);
    if spirit_to_life > 0.0 {
        life.base_percent += spirit.base_flat * spirit_to_life + spirit.base_percent * spirit_to_life;
        spirit.base_flat = 0.0;
        spirit.base_percent = 0.0;
    }
    let multiple = skill.has_type("MultipleReservation");
    for pool in [mana, life, spirit] {
        let own = StatId::fmt(format_args!("{}Reserved", pool.name));
        let own_eff = StatId::fmt(format_args!("{}ReservationEfficiency", pool.name));
        let more = ctx.more(cfg, &[own, stat!("Reserved")]);
        let inc = ctx.inc(cfg, &[own, stat!("Reserved")]);
        let efficiency = ctx.inc(cfg, &[own_eff, stat!("ReservationEfficiency")]).max(-100.0);
        let efficiency_more = ctx.more(cfg, &[own_eff, stat!("ReservationEfficiency")]);
        let total = |base: f64| base * mult * (100.0 + inc) / 100.0 * more / (1.0 + efficiency / 100.0) / efficiency_more;
        let usable = more > 0.0 && inc > -100.0;
        let mut flat = if usable && pool.base_flat * mult != 0.0 { round(total(pool.base_flat)).max(0.0) } else { 0.0 };
        let percent = if usable && pool.base_percent * mult != 0.0 { round_dec(total(pool.base_percent), 2).max(0.0) } else { 0.0 };
        if multiple {
            // `calcs.getActiveSkillCount`: a contagem da gem (`count` do XML do PoB, `Build::minions[].count`); sem
            // ela vale 1 (acréscimo da parte Minions 2).
            let count = choice.and_then(|c| c.count).unwrap_or(1) as f64;
            let free = ctx.base(cfg, &[stat!("MinionFreeSpiritCount")]);
            flat *= (count - free).max(0.0);
        }
        if flat != 0.0 {
            out.push(Mod::new(StatId::fmt(format_args!("Reserved:{}Base", pool.name)), ModKind::Base, flat, &source));
        }
        if percent != 0.0 {
            out.push(Mod::new(StatId::fmt(format_args!("Reserved:{}Percent", pool.name)), ModKind::Base, percent, &source));
        }
    }
}
