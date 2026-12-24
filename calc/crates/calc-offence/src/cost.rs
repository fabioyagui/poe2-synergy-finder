//! Custo da skill por recurso. Porta do bloco de custos de PoB `Modules/CalcOffence.lua` (`calcs.offence`, tabela
//! `costs` e os dois laços por recurso). Path of Building Community, licença MIT.
//!
//! Escreve `<Recurso>Cost` para os custos pagos de uma vez (`Mana`, `Life`, `ES`, `Ward`, `Soul`, `Rage` e os
//! percentuais) e `<Recurso>PerSecondCost` para os contínuos (`...PerMinute` nos dados, já divididos por 60), mais
//! `ManaCostRaw` e `<Recurso>HasCost` (1 ou 0). O que não é portado fica em `unmodelled` e o custo não é escrito.
use crate::db::{floor_dec, round, round_dec, Cfg, Ctx};
use crate::skill::ActiveSkill;
use crate::SkillOutput;
use calc_core::{stat, ModKind, StatId};

struct Res {
    /// Nome nos dados e nos modificadores (`ManaPerMinute`).
    name: &'static str,
    /// Tipo de recurso (`Mana`, `Life`, `ES`...): o dos modificadores `<Tipo>Cost` e `<Tipo>CostEfficiency`.
    kind: &'static str,
    upfront: bool,
    percent: bool,
    base_cost: f64,
    base_cost_raw: Option<f64>,
    total_cost: f64,
    no_mult: f64,
    final_base: f64,
}

const ORDER: [(&str, &str, bool, bool); 17] = [
    ("Mana", "Mana", true, false),
    ("Life", "Life", true, false),
    ("ES", "ES", true, false),
    ("Ward", "Ward", true, false),
    ("Soul", "Soul", true, false),
    ("Rage", "Rage", true, false),
    ("ManaPercent", "Mana", true, true),
    ("ESPercent", "ES", true, true),
    ("LifePercent", "Life", true, true),
    ("WardPercent", "Ward", true, true),
    ("ManaPerMinute", "Mana", false, false),
    ("ESPerMinute", "ES", false, false),
    ("LifePerMinute", "Life", false, false),
    ("WardPerMinute", "Ward", false, false),
    ("ManaPercentPerMinute", "Mana", false, true),
    ("ESPercentPerMinute", "ES", false, true),
    ("LifePercentPerMinute", "Life", false, true),
];

fn id(parts: &[&str]) -> StatId {
    match parts {
        [a] => StatId::of(a),
        [a, b] => StatId::fmt(format_args!("{a}{b}")),
        [a, b, c] => StatId::fmt(format_args!("{a}{b}{c}")),
        _ => StatId::of(&parts.concat()),
    }
}

/// Calcula e escreve os custos. `false` quando a skill não tem custo (`HasNoCost`): quem chama escreve os zeros.
pub(crate) fn write(ctx: &Ctx, cfg: &Cfg, skill: &ActiveSkill, out: &mut SkillOutput) {
    let source = "Skill";
    if skill.has_type("ReservationBecomesCost") {
        out.note(source, "custo de skill cuja reserva vira custo (ReservationBecomesCost): custos não escritos");
        return;
    }
    if let Some((r, _)) = skill.cost.iter().find(|(r, _)| !ORDER.iter().any(|o| o.0 == r)) {
        out.note(source, &format!("custo em {r}: recurso fora da tabela de custos do PoB, não escrito"));
    }
    let mut costs: Vec<Res> = ORDER
        .iter()
        .map(|&(name, kind, upfront, percent)| Res {
            name,
            kind,
            upfront,
            percent,
            base_cost: 0.0,
            base_cost_raw: if name == "Mana" { Some(0.0) } else { None },
            total_cost: 0.0,
            no_mult: 0.0,
            final_base: 0.0,
        })
        .collect();
    let has_no_cost = ctx.flag(cfg, stat!("HasNoCost"));
    let hybrid_life = ctx.base(cfg, &[stat!("HybridManaAndLifeCost_Life")]).min(100.0) / 100.0;
    if !has_no_cost {
        let mut mult = floor_dec(ctx.more(cfg, &[stat!("SupportManaMultiplier")]), 4);
        let additional_life = ctx.base(cfg, &[stat!("BaseManaCostAsLifeCost")]) / 100.0;
        let additional_es = ctx.base(cfg, &[stat!("ManaCostAsEnergyShieldCost")]) / 100.0;
        let ward_of_life = ctx.base(cfg, &[stat!("WardCostAsPercentOfLifeCost")]) / 100.0;
        let ward_of_mana = ctx.base(cfg, &[stat!("WardCostAsPercentOfManaCost")]) / 100.0;
        let life_instead = ctx.flag(cfg, stat!("CostLifeInsteadOfMana"));
        let es_instead = ctx.flag(cfg, stat!("SpellCostESInsteadOfMana")) && skill.has_type("Spell");
        let position = |name: &str| ORDER.iter().position(|o| o.0 == name);
        for i in 0..costs.len() {
            let name = costs[i].name;
            let skill_cost = ctx
                .over(cfg, id(&["Base", name, "CostOverride"]))
                .or_else(|| skill.cost.iter().find(|(r, _)| r == name).map(|(_, v)| *v));
            let mut base = round_dec(skill_cost.unwrap_or(0.0), 2);
            let no_mult = ctx.base(cfg, &[id(&[name, "CostNoMult"])]);
            if costs[i].upfront {
                base += ctx.base(cfg, &[id(&[name, "CostBase"])]);
                costs[i].total_cost = ctx.base(cfg, &[id(&[name, "Cost"]), stat!("Cost")]);
            }
            costs[i].base_cost += base;
            costs[i].no_mult += no_mult;
            let final_raw = costs[i].base_cost * mult + costs[i].no_mult;
            costs[i].final_base = final_raw.floor();
            if costs[i].base_cost_raw.is_some() {
                costs[i].base_cost_raw = Some(final_raw);
            }
            // O recurso de Mana correspondente ("Life" -> "Mana", "LifePerMinute" -> "ManaPerMinute").
            let mana_of = |from: &str| position(&name.replace(from, "Mana"));
            match costs[i].kind {
                "Life" => {
                    let Some(m) = mana_of("Life") else { continue };
                    if life_instead {
                        move_mana(ctx, cfg, &mut costs, i, m);
                    } else if additional_life > 0.0 || hybrid_life > 0.0 {
                        costs[i].base_cost = costs[m].base_cost;
                        costs[i].final_base =
                            round(final_raw + round(costs[m].final_base * hybrid_life) + (costs[i].base_cost * mult).floor() * additional_life);
                        if costs[i].upfront && hybrid_life > 0.0 {
                            let mana_flat = ctx.base(cfg, &[id(&[ORDER[m].0, "Cost"])]).max(0.0);
                            costs[i].total_cost += round(mana_flat * hybrid_life);
                        }
                    }
                }
                "ES" => {
                    let Some(m) = mana_of("ES") else { continue };
                    if es_instead {
                        move_mana(ctx, cfg, &mut costs, i, m);
                    } else if additional_es > 0.0 {
                        costs[i].base_cost = costs[m].base_cost;
                        costs[i].final_base = round(final_raw + round(costs[m].final_base * additional_es));
                    }
                }
                "Ward" if name == "Ward" => {
                    let mut from_others = 0.0;
                    if ward_of_mana != 0.0 {
                        from_others += round(costs[0].final_base * ward_of_mana);
                    }
                    if ward_of_life != 0.0 {
                        from_others += round(costs[1].final_base * ward_of_life);
                    }
                    if from_others > 0.0 {
                        costs[i].base_cost += from_others;
                        costs[i].final_base += from_others;
                    }
                }
                "Rage" => {
                    if ctx.flag(cfg, stat!("CostRageInsteadOfSouls")) {
                        let soul = position("Soul").unwrap();
                        costs[i].base_cost = costs[soul].base_cost;
                        costs[i].no_mult += costs[soul].no_mult;
                        costs[i].final_base = costs[soul].base_cost;
                        mult = 1.0;
                        costs[soul].base_cost = 0.0;
                        costs[soul].no_mult = 0.0;
                        costs[soul].final_base = 0.0;
                    }
                }
                _ => {}
            }
        }
    }
    for c in &costs {
        let out_name = if c.upfront { c.name.to_string() } else { c.name.replace("Minute", "Second") };
        let has_cost = c.base_cost > 0.0 || c.total_cost > 0.0 || c.no_mult > 0.0 || c.final_base > 0.0;
        out.set(id(&[&out_name, "HasCost"]), if has_cost { 1.0 } else { 0.0 });
        if has_no_cost {
            // Com `HasNoCost` o PoB não passa pelo cálculo; o motor mantém os zeros dos dois custos que já escrevia.
            if c.name == "Mana" || c.name == "Life" {
                out.set(id(&[&out_name, "Cost"]), 0.0);
            }
            continue;
        }
        let efficiency = ctx.modf(cfg, &[id(&[c.kind, "CostEfficiency"]), stat!("CostEfficiency")]);
        let type_cost = id(&[c.kind, "Cost"]);
        let more_type = ctx.more(cfg, &[type_cost]);
        let step = |v: f64, m: f64, down: bool| if down { (m * v).ceil() } else { (m * v).floor() }.max(0.0);
        let mut v;
        let mut raw;
        if c.kind != "Soul" {
            let more_cost = ctx.more(cfg, &[stat!("Cost")]);
            let inc = ctx.sum(cfg, ModKind::Inc, &[type_cost, stat!("Cost")]);
            raw = c.base_cost_raw.map(|r| (((1.0 + inc / 100.0) * r * more_type * more_cost / efficiency).max(0.0) + c.total_cost).max(0.0));
            v = step(c.final_base, 1.0 + inc / 100.0, inc < 0.0);
            v = step(v, more_type, more_type < 1.0);
            v = step(v, more_cost, more_cost < 1.0);
            v = (v / efficiency).max(0.0);
            if c.upfront && !c.percent {
                v = round(v);
            }
            v = (v + c.total_cost).max(0.0);
            if c.kind == "Mana" && hybrid_life > 0.0 {
                v = ((1.0 - hybrid_life) * v).floor().max(0.0);
                raw = raw.map(|r| ((1.0 - hybrid_life) * r).max(0.0));
            }
        } else {
            // Souls: fora dos multiplicadores genéricos de custo.
            let inc = ctx.sum(cfg, ModKind::Inc, &[type_cost]);
            v = (c.base_cost + c.no_mult).floor();
            v = ((1.0 + inc / 100.0) * v).max(0.0);
            v = (more_type * v).max(0.0);
            v = (v / efficiency).max(0.0);
            if c.upfront && !c.percent {
                v = round(v);
            }
            v = (v + c.total_cost).max(0.0);
            raw = c.base_cost_raw.map(|r| (((1.0 + inc / 100.0) * (r + c.no_mult) * more_type / efficiency).max(0.0) + c.total_cost).max(0.0));
        }
        out.set(id(&[&out_name, "Cost"]), v);
        if let Some(r) = raw {
            out.set(id(&[&out_name, "CostRaw"]), r);
        }
    }
}

/// `CostLifeInsteadOfMana` / `SpellCostESInsteadOfMana`: o custo de Mana passa inteiro para o recurso `i`.
fn move_mana(ctx: &Ctx, cfg: &Cfg, costs: &mut [Res], i: usize, m: usize) {
    costs[i].base_cost += costs[m].base_cost;
    costs[i].no_mult += costs[m].no_mult;
    costs[i].final_base += costs[m].final_base;
    if costs[i].upfront {
        let mana_total = ctx.base(cfg, &[id(&[ORDER[m].0, "Cost"])]);
        costs[i].total_cost += mana_total.max(0.0);
        costs[m].total_cost -= mana_total;
    }
    costs[m].base_cost = 0.0;
    if costs[m].base_cost_raw.is_some() {
        costs[m].base_cost_raw = Some(0.0);
    }
    costs[m].final_base = 0.0;
    costs[m].no_mult = 0.0;
}

/// Custo por segundo dos custos pagos de uma vez (o fim de `calcs.offence`: "cost per second for skills that don't
/// already have one"): custo x usos por segundo. Chamado depois de `Speed`, `Cooldown` e do totem estarem escritos.
pub(crate) fn write_per_second(ctx: &Ctx, cfg: &Cfg, skill: &ActiveSkill, out: &mut SkillOutput) {
    let source = "Skill";
    let Some(speed) = out.get(stat!("Speed")) else { return };
    let nil = Cfg { conds: cfg.conds, types: cfg.types, flags: empty(), keywords: empty() };
    let eb = ctx.flag(&nil, stat!("EnergyShieldProtectsMana"));
    let repeats_ok = !["Instant", "Channel", "Triggered", "Retaliation", "NonRepeatable"].iter().any(|t| skill.has_type(t))
        && !ctx.flag(&nil, stat!("CannotRepeat"))
        && (skill.has_type("Attack") || skill.has_type("Spell"));
    let unported = if repeats_ok && ctx.base(cfg, &[stat!("RepeatCount")]) != 0.0 {
        Some("repetições (RepeatCount)")
    } else if skill.has_flag("trap") || skill.has_flag("mine") {
        Some("trap ou mine")
    } else {
        None
    };
    let cooldown = out.get(stat!("Cooldown")).filter(|c| *c > 0.0);
    let per_cooldown = |rate: f64| match cooldown {
        Some(cd) => if rate > 0.0 { rate } else { 1.0 / cd },
        None => rate,
    };
    let use_speed = if skill.has_flag("totem") {
        per_cooldown(out.get(stat!("TotemPlacementSpeed")).unwrap_or(0.0))
    } else if let Some(reload) = out.get(stat!("EffectiveReloadTime")) {
        // Besta: o custo é pago na recarga, uma vez por pente.
        1.0 / (out.get(stat!("TotalFiringTime")).unwrap_or(0.0) + reload)
    } else {
        per_cooldown(speed)
    };
    for &(name, _, upfront, _) in ORDER.iter() {
        if !upfront {
            continue;
        }
        let cost = out.get(id(&[name, "Cost"])).unwrap_or(0.0);
        let has = out.get(id(&[name, "HasCost"])) == Some(1.0);
        let already = out.get(id(&[name, "PerSecondHasCost"])) == Some(1.0);
        if !(has && cost > 0.0 && !(already && !eb)) {
            continue;
        }
        if let Some(why) = unported {
            out.note(source, &format!("custo por segundo de {name} com {why}: não escrito"));
            continue;
        }
        let used = if eb && name == "Mana" { "ES" } else { name };
        let key = id(&[used, "PerSecondCost"]);
        let before = out.get(key).unwrap_or(0.0);
        out.set(id(&[used, "PerSecondHasCost"]), 1.0);
        out.set(key, before + cost * use_speed);
    }
}

fn empty() -> &'static calc_core::fast::FastSet<String> {
    static EMPTY: std::sync::OnceLock<calc_core::fast::FastSet<String>> = std::sync::OnceLock::new();
    EMPTY.get_or_init(Default::default)
}
