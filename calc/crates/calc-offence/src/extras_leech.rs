//! Leech e ganho por hit e por morte. Porta de PoB `Modules/CalcOffence.lua`: os ajudantes `getEffectiveRoll`,
//! `calcEffectiveInstanceRoll`, `getDmgTypeLeechPercent`, `calcHandEffectiveLeech` e `calcPooledDualWieldLeech`, o
//! bloco "Leech (per-hand)" de cada passe e o bloco "Leech (combined)" depois dos passes.
//! Em ataque o PoB deixa os campos de cada mão em `MainHand`/`OffHand`; aqui só saem os que ele junta.
use crate::calc::SkillOutput;
use crate::db::{misc, Cfg};
use crate::extras::In;
use crate::ids::is_elemental;
use crate::skill::DMG;
use calc_core::{stat, ModKind, StatId};

const RES: [&str; 3] = ["Life", "Mana", "EnergyShield"];

/// `getEffectiveRoll`: rolagem esperada quando há mais instâncias do que cabem ativas.
fn effective_roll(roll_min: f64, roll_max: f64, instances: f64, cap: f64) -> f64 {
    if roll_max <= 0.0 || instances <= 0.0 || cap <= 0.0 {
        return 0.0;
    }
    if instances <= cap {
        return (roll_min + roll_max) / 2.0;
    }
    let factor = (instances - (cap - 1.0) / 2.0) / (instances + 1.0);
    roll_min + factor * (roll_max - roll_min)
}

/// `calcEffectiveInstanceRoll` com `instanceCap` 1: (valor efetivo, instâncias ativas, chance de a ativa ser crítico).
fn effective_instance_roll(hit: (f64, f64), crit: (f64, f64), crit_chance: f64, total: f64) -> (f64, f64, f64) {
    if total <= 0.0 {
        return (0.0, 0.0, 0.0);
    }
    let crit_instances = if crit.1 > 0.0 { total * crit_chance } else { 0.0 };
    let non_crit_instances = if hit.1 > 0.0 { total * (1.0 - crit_chance) } else { 0.0 };
    let active = crit_instances + non_crit_instances;
    if active <= 0.0 {
        return (0.0, 0.0, 0.0);
    }
    let crit_active = 1.0 - (1.0 - crit_instances / active).powf(active.max(1.0));
    let crit_effective = effective_roll(crit.0, crit.1, crit_instances, 1.0);
    let non_crit_effective = effective_roll(hit.0, hit.1, if hit.1 > 0.0 { active } else { 0.0 }, 1.0);
    (crit_active * crit_effective + (1.0 - crit_active) * non_crit_effective, active, crit_active)
}

/// Os campos de leech de uma mão, por recurso.
#[derive(Default, Clone, Copy)]
struct Hand {
    /// `<R>LeechAmount{Hit,Crit}{Avg,Min,Max}`: [avg, min, max].
    hit: [[f64; 3]; 3],
    crit: [[f64; 3]; 3],
    /// `<R>LeechFrom<Tipo>` (o do passe sem crítico, o último que o PoB escreve).
    from: [[f64; 5]; 3],
    instant: [f64; 3],
    duration: [f64; 3],
    instances: [f64; 3],
    amount_avg: [f64; 3],
    /// `CritChance` da mão, de 0 a 1.
    crit_chance: f64,
    average_hit: f64,
    on_hit: [f64; 3],
    on_hit_rate: [f64; 3],
    on_kill: [f64; 3],
}

impl Hand {
    /// `calcHandEffectiveLeech`.
    fn effective(&self, r: usize) -> (f64, f64, f64) {
        if self.duration[r] <= 0.0 || self.instances[r] <= 0.0 {
            return (0.0, 0.0, 0.0);
        }
        effective_instance_roll((self.hit[r][1], self.hit[r][2]), (self.crit[r][1], self.crit[r][2]), self.crit_chance, self.instances[r])
    }
}

/// `getDmgTypeLeechPercent`. `None`: a build usa a conversão de leech entre tipos (`<R>LeechBasedOn...`), que o
/// PoB faz reescrevendo modificadores e não foi portada.
fn leech_percent(x: &In, cfg: &Cfg, res: &str, i: usize) -> Option<f64> {
    let ctx = x.ctx;
    let ty = DMG[i];
    let id = |s: std::fmt::Arguments| StatId::fmt(s);
    let cond = |name: std::fmt::Arguments| ctx.flag(cfg, id(format_args!("Condition:{name}"))) || cfg.conds.contains(&id(name));
    if cond(format_args!("No{res}LeechFrom{ty}Damage")) || (is_elemental(i) && ctx.flag(cfg, id(format_args!("No{res}LeechFromElementalDamage")))) {
        return Some(0.0);
    }
    if (is_elemental(i) && ctx.flag(cfg, id(format_args!("{res}LeechBasedOnElementalDamage")))) || ctx.flag(cfg, id(format_args!("{res}LeechBasedOn{ty}Damage"))) {
        return None;
    }
    let mut names = vec![id(format_args!("Damage{res}Leech")), id(format_args!("{ty}Damage{res}Leech"))];
    if is_elemental(i) {
        names.push(id(format_args!("ElementalDamage{res}Leech")));
    }
    Some(ctx.base(cfg, &names) + ctx.enemy_sum(cfg, ModKind::Base, &[id(format_args!("SelfDamage{res}Leech"))]) / 100.0)
}

pub(crate) fn write(x: &In, out: &mut SkillOutput) {
    let (ctx, skill_cfg, skill) = (x.ctx, x.skill_cfg, x.skill);
    let env = ctx.env;
    let nil = x.nil();
    let id = |s: std::fmt::Arguments| StatId::fmt(s);
    let has_hit = skill.has_flag("hit");
    let fake_hit = skill.has_flag("fakeHit");
    let totem = skill.has_flag("totem");
    let show_average = x.timing.show_average;
    let rate = x.timing.hit_speed.unwrap_or(x.timing.speed);
    let cap = misc(env, "LeechDmgCap", 40000.0);
    let base_duration = misc(env, "LeechBaseDuration", 1.0);
    let ghost_reaver = ctx.flag(&nil, stat!("GhostReaver"));
    let can_deal: Vec<bool> = (0..5)
        .map(|i| !(ctx.flag(skill_cfg, crate::ids::ail().dot[i].deal_no) || ctx.flag(skill_cfg, stat!("DealNoDamage"))))
        .collect();

    // Leech (per-hand).
    let mut hands: Vec<Hand> = Vec::with_capacity(x.passes.len());
    for pass in x.passes {
        let p = pass.p;
        let mut h = Hand { crit_chance: p.crit_chance / 100.0, average_hit: p.average_hit, ..Hand::default() };
        for (is_crit, conds) in [(true, pass.conds_crit), (false, pass.conds_hit)] {
            let cfg = Cfg { conds, types: &skill.types, flags: pass.flags, keywords: &skill.keywords };
            let no: Vec<bool> = RES
                .iter()
                .map(|res| {
                    fake_hit
                        || ctx.flag(&cfg, id(format_args!("CannotLeech{res}")))
                        || ctx.enemy_flag(&nil, id(format_args!("CannotLeech{res}FromSelf")))
                        || ctx.flag(&cfg, id(format_args!("CannotGain{res}")))
                })
                .collect();
            let (avgs, mins, maxs) = if is_crit { (&p.crit_avg, &p.crit_min, &p.crit_max) } else { (&p.hit_avg, &p.min, &p.max) };
            let all_avg: f64 = avgs.iter().sum();
            let amount = if is_crit { &mut h.crit } else { &mut h.hit };
            *amount = [[0.0; 3]; 3];
            for i in 0..5 {
                if !(has_hit && can_deal[i]) {
                    continue;
                }
                let mut from = [0.0; 3];
                if totem {
                    from[0] = if no[0] { 0.0 } else { ctx.base(&cfg, &[stat!("DamageLifeLeechToPlayer")]) };
                } else {
                    for r in 0..3 {
                        if no[r] {
                            continue;
                        }
                        match leech_percent(x, &cfg, RES[r], i) {
                            Some(v) => from[r] = v,
                            None => {
                                out.note("Skill", "leech não escrito: conversão de leech entre tipos de dano (LeechBasedOn...) não portada");
                                return;
                            }
                        }
                    }
                }
                if ghost_reaver && !no[0] {
                    from[2] += from[0];
                    from[0] = 0.0;
                }
                for r in 0..3 {
                    h.from[r][i] = from[r];
                }
                let (t_avg, t_min, t_max) = (avgs[i], mins[i], maxs[i]);
                if t_max > 0.0 {
                    let assumed_min = all_avg - (t_avg - t_min);
                    let assumed_max = all_avg + (t_max - t_avg);
                    let leechable = [
                        cap.min(all_avg) * (t_avg / all_avg),
                        cap.min(assumed_min) * if assumed_min > 0.0 { t_min / assumed_min } else { 0.0 },
                        cap.min(assumed_max) * (t_max / assumed_max),
                    ];
                    for r in 0..3 {
                        let pct = from[r] / 100.0;
                        if pct > 0.0 {
                            for k in 0..3 {
                                amount[r][k] += leechable[k] * pct;
                            }
                        }
                    }
                }
            }
        }
        // `cfg` do passe sem crítico (o último `skillCond` que o PoB deixa).
        let cfg = Cfg { conds: pass.conds_hit, types: &skill.types, flags: pass.flags, keywords: &skill.keywords };
        let hit_rate = p.hit_chance / 100.0 * rate * p.dps_multiplier;
        let hand_hit_rate = if x.both() && !x.combines { hit_rate / 2.0 } else { hit_rate };
        for (r, res) in RES.iter().enumerate() {
            h.instant[r] = ctx.base(&cfg, &[id(format_args!("Instant{res}Leech"))]).clamp(0.0, 100.0) / 100.0;
            let rate_mod = ctx.modf(&cfg, &[id(format_args!("{res}LeechRate"))]).max(0.01);
            h.duration[r] = base_duration / rate_mod;
            h.instances[r] = if show_average { 1.0 } else { h.duration[r] * hand_hit_rate };
            h.amount_avg[r] = h.crit_chance * h.crit[r][0] + (1.0 - h.crit_chance) * h.hit[r][0];
        }
        if ctx.flag(&cfg, stat!("ManaLeechRecoversEnergyShield")) {
            h.instant[2] = (h.instant[2] + h.instant[1]).min(1.0);
        }
        for r in 0..3 {
            if h.instant[r] >= 1.0 {
                h.duration[r] = 0.0;
                h.instances[r] = 0.0;
            }
        }
        // Ganho por hit e por morte.
        let cannot_gain: Vec<bool> = RES.iter().map(|res| ctx.flag(&cfg, id(format_args!("CannotGain{res}")))).collect();
        let outside_leech = ctx.flag(&cfg, stat!("CannotRecoverLifeOutsideLeech"));
        for (r, res) in RES.iter().enumerate() {
            let blocked = cannot_gain[r] || (r == 0 && outside_leech);
            if !(totem || fake_hit) && !blocked {
                h.on_hit[r] = ctx.base(&cfg, &[id(format_args!("{res}OnHit"))]) + ctx.enemy_sum(&cfg, ModKind::Base, &[id(format_args!("Self{res}OnHit"))]);
            }
            h.on_hit_rate[r] = h.on_hit[r] * hit_rate;
            if !totem && !blocked {
                h.on_kill[r] = ctx.base(&cfg, &[id(format_args!("{res}OnKill"))]).floor();
            }
        }
        hands.push(h);
    }

    // Leech (combined).
    let hit_chance = x.combine_avg(&x.passes.iter().map(|p| p.p.hit_chance).collect::<Vec<_>>());
    let dps_multiplier = x.combine_dps(&x.passes.iter().map(|p| p.p.dps_multiplier).collect::<Vec<_>>());
    let hit_rate = hit_chance / 100.0 * rate * dps_multiplier;
    // `data.monsterLeechResistanceTable[env.enemyLevel] / 100`.
    let Some(resistance) = env.data.minions.at_level("monster_leech_resistance", env.enemy_level()) else {
        out.note("Skill", "leech não escrito: tabela monster_leech_resistance fora dos dados");
        return;
    };
    let res_mod = ((100.0 - resistance / 100.0) / 100.0).max(0.0);
    let actor_q = ctx.query(&nil);
    let actor_mod = |s: StatId| (1.0 + ctx.actor_mods.sum(s, ModKind::Inc, &actor_q) / 100.0) * ctx.actor_mods.more(s, &actor_q);
    let double_hits = skill.data(stat!("doubleHitsWhenDualWielding")).is_some();
    let (mut amount_total, mut rate_total, mut amount_per_hit) = ([0.0; 3], [0.0; 3], [0.0; 3]);
    let (mut amount_instant, mut rate_instant, mut rate_over_time, mut instances_out) = ([0.0; 3], [0.0; 3], [0.0; 3], [0.0; 3]);
    let mh = hands[0];
    let oh = hands.get(1).copied();
    for (r, res) in RES.iter().enumerate() {
        let amount_mod = ctx.modf(skill_cfg, &[id(format_args!("{res}LeechAmount"))]).max(0.0);
        // `output[res .. "RecoveryRateMod"]` é da Defesa (CalcDefence.lua, "Recovery modifiers"), que no PoB já rodou.
        let recovery = ctx.output.get(&id(format_args!("{res}RecoveryRateMod"))).copied().unwrap_or_else(|| {
            if r == 0 && ctx.actor_mods.flag(stat!("CannotRecoverLifeOutsideLeech"), &actor_q) {
                1.0
            } else {
                actor_mod(id(format_args!("{res}RecoveryRate")))
            }
        });
        let mut instant = mh.instant[r];
        let mut amount_avg = mh.amount_avg[r];
        let mut duration = mh.duration[r];
        let (effective_raw, active);
        if x.is_attack {
            if let Some(oh) = &oh {
                instant = (mh.instant[r] + oh.instant[r]) / 2.0;
                amount_avg = x.combine_dps(&[mh.amount_avg[r], oh.amount_avg[r]]);
                if instant < 1.0 && duration <= 0.0 {
                    duration = mh.duration[r].max(oh.duration[r]);
                }
            }
            let (mh_amount, mut mh_instances, _) = mh.effective(r);
            let (oh_amount, mut oh_instances, _) = oh.map_or((0.0, 0.0, 0.0), |o| o.effective(r));
            match &oh {
                Some(oh) if x.combines => {
                    // Both weapons combine into a single hit capped at LeechDmgCap.
                    let (mh_hit, oh_hit) = (mh.average_hit, oh.average_hit);
                    let combined = mh_hit + oh_hit;
                    if combined > cap && mh_hit > 0.0 && oh_hit > 0.0 {
                        let mh_scale = mh_hit / cap.min(mh_hit);
                        let oh_scale = oh_hit / cap.min(oh_hit);
                        let scale = cap / combined;
                        effective_raw = (mh_amount * mh_scale + oh_amount * oh_scale) * scale;
                        amount_avg = (mh.amount_avg[r] * mh_scale + oh.amount_avg[r] * oh_scale) * scale;
                    } else {
                        effective_raw = mh_amount + oh_amount;
                    }
                    active = mh_instances.max(oh_instances);
                }
                Some(oh) if double_hits => {
                    // calcPooledDualWieldLeech.
                    let pooled = if mh_amount > 0.0 && oh_amount > 0.0 {
                        let half = |a: f64, b: f64| (a + b) / 2.0;
                        effective_instance_roll(
                            (half(mh.hit[r][1], oh.hit[r][1]), half(mh.hit[r][2], oh.hit[r][2])),
                            (half(mh.crit[r][1], oh.crit[r][1]), half(mh.crit[r][2], oh.crit[r][2])),
                            half(mh.crit_chance, oh.crit_chance),
                            mh_instances.max(1.0) + oh_instances.max(1.0),
                        )
                        .0
                    } else {
                        0.0
                    };
                    effective_raw = mh_amount.max(oh_amount).max(pooled);
                    active = mh_instances.max(oh_instances);
                    if show_average {
                        amount_avg = mh.amount_avg[r] + oh.amount_avg[r];
                    }
                }
                Some(_) => {
                    // Alternating weapons.
                    if show_average {
                        mh_instances *= 0.5;
                        oh_instances *= 0.5;
                    }
                    active = mh_instances + oh_instances;
                    effective_raw = if active > 0.0 && (active < 1.0 || show_average) {
                        (mh_amount * mh_instances + oh_amount * oh_instances) / active
                    } else {
                        mh_amount.max(oh_amount)
                    };
                }
                None => {
                    effective_raw = mh_amount;
                    active = mh_instances;
                }
            }
        } else {
            let e = mh.effective(r);
            effective_raw = e.0;
            active = e.1;
        }
        // Hit-based leech (affected by the damage cap & enemy leech resistance).
        let hit_avg_scaled = amount_avg * amount_mod * res_mod;
        let instant_per_hit = hit_avg_scaled * instant;
        let instant_rate = if show_average { 0.0 } else { instant_per_hit * hit_rate };
        let over_time_amount = effective_raw * amount_mod * res_mod * (1.0 - instant);
        let over_time_rate = if duration > 0.0 { over_time_amount / duration * recovery * active.min(1.0) } else { 0.0 };
        amount_instant[r] = instant_per_hit;
        rate_instant[r] = instant_rate;
        rate_over_time[r] = over_time_rate;
        instances_out[r] = active;
        amount_total[r] = over_time_amount + instant_per_hit;
        rate_total[r] = instant_rate + over_time_rate;
        amount_per_hit[r] =
            instant_per_hit + if show_average { over_time_amount * active.min(1.0) } else { hit_avg_scaled * (1.0 - instant) } * recovery;
        out.set(id(format_args!("{res}LeechInstantProportion")), instant);
        out.set(id(format_args!("{res}LeechAmountAvg")), amount_avg);
        out.set(id(format_args!("{res}LeechDuration")), duration);
    }
    // Disable non-instant life leech if necessary.
    if ctx.flag(&nil, stat!("UnaffectedByNonInstantLifeLeech")) {
        rate_over_time[0] = 0.0;
        instances_out[0] = 0.0;
        amount_total[0] = amount_instant[0];
        rate_total[0] = rate_instant[0];
        amount_per_hit[0] = amount_instant[0];
    }
    // On full life, Immortal Ambition treats life leech as energy shield leech.
    if ctx.flag(&nil, stat!("ImmortalAmbition")) {
        rate_total[2] += rate_total[0];
        amount_total[2] += amount_total[0];
        amount_per_hit[2] += amount_per_hit[0];
        rate_total[0] = 0.0;
        amount_total[0] = 0.0;
        amount_per_hit[0] = 0.0;
    }
    for (r, res) in RES.iter().enumerate() {
        let per_hand = |f: fn(&Hand) -> [f64; 3]| x.combine_dps(&hands.iter().map(|h| f(h)[r]).collect::<Vec<_>>());
        let on_hit = per_hand(|h| h.on_hit);
        let on_hit_rate = per_hand(|h| h.on_hit_rate);
        out.set(id(format_args!("{res}LeechInstances")), instances_out[r]);
        out.set(id(format_args!("{res}LeechAmountInstant")), amount_instant[r]);
        out.set(id(format_args!("{res}LeechRateInstant")), rate_instant[r]);
        out.set(id(format_args!("{res}LeechRateOverTime")), rate_over_time[r]);
        out.set(id(format_args!("{res}LeechAmountTotal")), amount_total[r]);
        out.set(id(format_args!("{res}LeechRateTotal")), rate_total[r]);
        out.set(id(format_args!("{res}LeechAmountPerHit")), amount_per_hit[r]);
        out.set(id(format_args!("{res}OnHit")), on_hit);
        out.set(id(format_args!("{res}OnHitRate")), on_hit_rate);
        out.set(id(format_args!("{res}OnKill")), per_hand(|h| h.on_kill));
        if show_average {
            out.set(id(format_args!("{res}LeechGainPerHit")), amount_per_hit[r] + on_hit);
        } else {
            out.set(id(format_args!("{res}LeechGainRate")), rate_total[r] + on_hit_rate);
        }
        if !x.is_attack {
            // Campos que o PoB só tem por passe.
            let (e, active, crit_active) = mh.effective(r);
            out.set(id(format_args!("{res}LeechActiveInstances")), active);
            out.set(id(format_args!("{res}LeechCritActiveChance")), crit_active);
            out.set(id(format_args!("{res}LeechBaseEffective")), if mh.instant[r] >= 1.0 { mh.amount_avg[r] } else { e });
            let (hit, crit) = (mh.hit[r], mh.crit[r]);
            let (base_min, base_max) = if mh.crit_chance >= 1.0 || (hit[2] <= 0.0 && crit[2] > 0.0) {
                (crit[1], crit[2])
            } else if mh.crit_chance <= 0.0 {
                (hit[1], hit[2])
            } else {
                (hit[1].min(crit[1]), hit[2].max(crit[2]))
            };
            out.set(id(format_args!("{res}LeechBaseMin")), base_min);
            out.set(id(format_args!("{res}LeechBaseMax")), base_max);
            for (k, tag) in ["Avg", "Min", "Max"].iter().enumerate() {
                out.set(id(format_args!("{res}LeechAmountHit{tag}")), hit[k]);
                out.set(id(format_args!("{res}LeechAmountCrit{tag}")), crit[k]);
            }
            if has_hit {
                for i in 0..5 {
                    if can_deal[i] {
                        out.set(id(format_args!("{res}LeechFrom{}", DMG[i])), mh.from[r][i]);
                    }
                }
            }
        }
    }
}
