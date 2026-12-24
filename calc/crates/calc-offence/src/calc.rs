//! Dano de uma skill montada, para qualquer ator. Porta `calcs.offence` (PoB `Modules/CalcOffence.lua`): custo,
//! accuracy e chance de acerto, velocidade, crítico, dano base por tipo, conversão e "gain as extra", inc/more,
//! mitigação do inimigo, média por hit e DPS; dois passes (mão principal e secundária) em ataques, combinados como
//! o `combineStat` do PoB. Modo "effective" do PoB: o crítico leva a chance de acerto e o hit leva a mitigação.
//! Path of Building Community, licença MIT.
use crate::db::{cfg_num, misc, round, round_dec, Cfg, Ctx};
use crate::ids::{ids, is_elemental};
use crate::skill::ActiveSkill;
use calc_core::{stat, ActorId, Env, ModKind, StatId};
use calc_core::fast::FastSet as HashSet;

/// O que `calc_skill` devolve: os campos com o nome do PoB e o que não foi modelado. Nada é escrito no ambiente.
#[derive(Clone, Debug, Default)]
pub struct SkillOutput {
    pub output: calc_core::fast::FastMap<StatId, f64>,
    /// (fonte, o quê): o chamador registra com `Env::note_unmodelled` (ou usa `apply`).
    pub unmodelled: Vec<(String, String)>,
}

impl SkillOutput {
    pub fn get(&self, stat: StatId) -> Option<f64> {
        self.output.get(&stat).copied()
    }

    pub(crate) fn set(&mut self, stat: StatId, v: f64) {
        self.output.insert(stat, v);
    }

    pub(crate) fn note(&mut self, source: &str, what: &str) {
        self.unmodelled.push((source.to_string(), what.to_string()));
    }

    /// Escreve os campos na saída do ator e os avisos em `env.unmodelled`.
    pub fn apply(&self, env: &mut Env, actor: ActorId) {
        for (&k, &v) in &self.output {
            env.set(actor, k, v);
        }
        for (source, what) in &self.unmodelled {
            env.note_unmodelled(source, what);
        }
    }
}

/// De onde vem o dano base de um passe: a arma da mão (ataque) ou o `skillData` (o resto).
struct Source {
    min: [f64; 5],
    max: [f64; 5],
    crit: f64,
    attack_rate: Option<f64>,
}

#[derive(Default, Clone)]
pub(crate) struct Pass {
    /// `PreBifurcateCritChance` e `CritBifurcates`.
    pub(crate) pre_bifurcate: f64,
    pub(crate) crit_bifurcates: Option<f64>,
    pub(crate) accuracy: f64,
    pub(crate) accuracy_hit_chance: f64,
    pub(crate) hit_chance: f64,
    pub(crate) speed: f64,
    pub(crate) channel_time: Option<f64>,
    pub(crate) pre_crit: f64,
    pub(crate) crit_chance: f64,
    pub(crate) crit_multiplier: f64,
    pub(crate) crit_effect: f64,
    pub(crate) dps_multiplier: f64,
    pub(crate) average_hit: f64,
    pub(crate) average_damage: f64,
    pub(crate) min: [f64; 5],
    pub(crate) max: [f64; 5],
    pub(crate) hit_avg: [f64; 5],
    pub(crate) crit_min: [f64; 5],
    pub(crate) crit_max: [f64; 5],
    pub(crate) crit_avg: [f64; 5],
    pub(crate) min_base: [f64; 5],
    pub(crate) max_base: [f64; 5],
    pub(crate) eff_mult: [Option<f64>; 5],
    /// Dano do hit antes da mitigação do inimigo (`<T>StoredHitMin`...): é o que os ailments leem.
    pub(crate) stored_hit_min: [f64; 5],
    pub(crate) stored_hit_max: [f64; 5],
    pub(crate) stored_crit_min: [f64; 5],
    pub(crate) stored_crit_max: [f64; 5],
}

/// "as a random Element" (CalcOffence.lua, antes de `preSkillTypeFunc`): o PoB reparte o valor pelos elementos
/// conforme a opção `physMode` da config (padrão AVERAGE: um terço para cada). Devolve a fração que vai para `to`;
/// `cold_or_lightning` é a variante "as Cold or Lightning" (metade para cada; com FIRE vale a média).
fn random_share(env: &Env, to: usize, cold_or_lightning: bool) -> f64 {
    let mode = crate::db::cfg_str(env, "physMode").unwrap_or("AVERAGE");
    let (lightning, cold, fire) = (1, 2, 3);
    match (mode, cold_or_lightning) {
        ("AVERAGE", false) => if is_elemental(to) { 1.0 / 3.0 } else { 0.0 },
        ("AVERAGE" | "FIRE", true) => if to == cold || to == lightning { 0.5 } else { 0.0 },
        ("FIRE", false) => if to == fire { 1.0 } else { 0.0 },
        ("COLD", _) => if to == cold { 1.0 } else { 0.0 },
        ("LIGHTNING", _) => if to == lightning { 1.0 } else { 0.0 },
        _ => 0.0,
    }
}

/// `processDamageConversion`: para onde vai o dano de `from`, em fração, e o total em %.
fn process_conversion(ctx: &Ctx, cfg: &Cfg, from: usize, skill: bool) -> ([f64; 5], f64) {
    let t = &ids().types;
    let mut conv = [0.0; 5];
    let mut total = 0.0;
    for to in 0..5 {
        let c = if skill {
            ctx.base(cfg, &[t[to].any_skill_convert_to, t[from].skill_convert_to[to]])
        } else {
            let mut c = ctx.base(cfg, &[t[to].any_convert_to, t[from].convert_to[to]]);
            if is_elemental(from) {
                c += ctx.base(cfg, &[t[to].elemental_convert_to]);
            }
            if from != 4 {
                c += ctx.base(cfg, &[t[to].non_chaos_convert_to]);
            }
            if from == 0 && is_elemental(to) {
                c += ctx.base(cfg, &[stat!("PhysicalDamageConvertToRandom")]) * random_share(ctx.env, to, false);
            }
            c
        }
        .max(0.0);
        conv[to] = c / 100.0;
        total += c;
    }
    if total > 100.0 {
        let factor = 100.0 / total;
        for c in &mut conv {
            *c *= factor;
        }
        total = 100.0;
    }
    (conv, total)
}

/// Tabela de conversão do PoB: `table[de][para]` (fração) e `mult[de]` (o que fica no tipo de origem).
fn conversion_table(ctx: &Ctx, cfg: &Cfg) -> ([[f64; 5]; 5], [f64; 5]) {
    let mut table = [[0.0; 5]; 5];
    let mut mult = [1.0; 5];
    // Primeiro a conversão da própria skill.
    for from in 0..5 {
        let (conv, total) = process_conversion(ctx, cfg, from, true);
        table[from] = conv;
        mult[from] = 1.0 - (total / 100.0).min(1.0);
    }
    // Depois a conversão global, sobre o que não foi convertido e sobre o que a skill converteu.
    for dt in 0..5 {
        let mut temp: Vec<(usize, f64, [f64; 5])> = Vec::new();
        if mult[dt] > 0.0 {
            let (conv, total) = process_conversion(ctx, cfg, dt, false);
            if total > 0.0 {
                temp.push((dt, mult[dt] * (1.0 - total / 100.0), conv.map(|c| mult[dt] * c)));
            }
        }
        for to in 0..5 {
            let amount = table[dt][to];
            if amount > 0.0 {
                let (conv, total) = process_conversion(ctx, cfg, to, false);
                if total > 0.0 {
                    temp.push((to, amount * (1.0 - total / 100.0), conv.map(|c| amount * c)));
                }
            }
        }
        for (from, base, conv) in temp {
            if from == dt {
                mult[dt] = base;
            } else {
                table[dt][from] = base;
            }
            for to in 0..5 {
                table[dt][to] += conv[to];
            }
        }
        // O jogo guarda cada destino como um percentual inteiro.
        let mut converted = 0.0;
        for to in 0..5 {
            let pct = round(table[dt][to] * 100.0);
            table[dt][to] = pct / 100.0;
            converted += pct;
        }
        mult[dt] = 1.0 - (converted / 100.0).min(1.0);
    }
    (table, mult)
}

/// `gainTable`: fração do dano de `de` ganha como `para`.
fn gain_table(ctx: &Ctx, cfg: &Cfg) -> [[f64; 5]; 5] {
    let t = &ids().types;
    let mut gain = [[0.0; 5]; 5];
    for from in 0..5 {
        for to in 0..5 {
            let mut global =
                ctx.base(cfg, &[t[to].any_damage_as, t[to].any_damage_gain_as, t[from].damage_as[to], t[from].damage_gain_as[to]]);
            let mut skill = ctx.base(cfg, &[t[to].any_skill_damage_gain_as, t[from].skill_damage_gain_as[to]]);
            if is_elemental(from) {
                global += ctx.base(cfg, &[t[to].elemental_damage_as, t[to].elemental_damage_gain_as]);
                skill += ctx.base(cfg, &[t[to].skill_elemental_damage_gain_as]);
            }
            if from != 4 {
                global += ctx.base(cfg, &[t[to].non_chaos_damage_as, t[to].non_chaos_damage_gain_as]);
                skill += ctx.base(cfg, &[t[to].skill_non_chaos_damage_gain_as]);
            }
            if is_elemental(to) {
                global += ctx.base(cfg, &[stat!("DamageGainAsRandom")]) * random_share(ctx.env, to, false);
                if from == 0 {
                    global += ctx.base(cfg, &[stat!("PhysicalDamageGainAsRandom")]) * random_share(ctx.env, to, false)
                        + ctx.base(cfg, &[stat!("PhysicalDamageGainAsColdOrLightning")]) * random_share(ctx.env, to, true);
                }
            }
            gain[from][to] = (global.max(0.0) + skill.max(0.0)) / 100.0;
        }
    }
    gain
}

/// `calcs.hitChance` (PoB `Modules/CalcDefence.lua`).
fn hit_chance(evasion: f64, accuracy: f64) -> f64 {
    if accuracy < 0.0 {
        return 5.0;
    }
    let denom = accuracy + evasion * 0.3;
    if denom <= 0.0 {
        return 100.0;
    }
    round(accuracy * 1.25 / denom * 100.0).clamp(5.0, 100.0)
}

/// `calcResistForType`.
pub(crate) fn enemy_resist(ctx: &Ctx, cfg: &Cfg, i: usize) -> f64 {
    let t = &ids().types[i];
    let env = ctx.env;
    let enemy_max = misc(env, "EnemyMaxResist", 75.0);
    let max_resist = cfg_num(env, &t.config_resist).unwrap_or(enemy_max).max(enemy_max).min(misc(env, "MaxResistCap", 90.0));
    let resist = match ctx.enemy_over(cfg, t.resist) {
        Some(r) => r,
        None => {
            let (names, n): ([StatId; 2], usize) =
                if is_elemental(i) { ([t.resist, stat!("ElementalResist")], 2) } else { ([t.resist, t.resist], 1) };
            let names = &names[..n];
            let m = (1.0 + ctx.enemy_sum(cfg, ModKind::Inc, names) / 100.0) * ctx.enemy_more(cfg, names);
            ctx.enemy_sum(cfg, ModKind::Base, names) * m.max(0.0)
        }
    };
    resist.min(max_resist).max(misc(env, "ResistFloor", -200.0))
}

/// `calcSkillCooldown`: (recarga, arredondada ao tick do servidor?).
fn cooldown(ctx: &Ctx, cfg: &Cfg, skill: &ActiveSkill) -> Option<f64> {
    let added = ctx.base(cfg, &[stat!("CooldownRecovery")]);
    if skill.cooldown.is_none() && added <= 0.0 {
        return None;
    }
    let base = skill.cooldown.unwrap_or(0.0) + added;
    let cd = match ctx.over(cfg, stat!("CooldownRecovery")) {
        Some(v) => v,
        None => base / ctx.modf(cfg, &[stat!("CooldownRecovery")]).max(0.0),
    };
    if skill.stored_uses.unwrap_or(0.0) > 1.0 || ctx.base(cfg, &[stat!("AdditionalCooldownUses")]) > 0.0 {
        Some(cd)
    } else {
        let tick = misc(ctx.env, "ServerTickRate", 1.0 / 0.033);
        Some((cd * tick).ceil() / tick)
    }
}

struct Reload {
    bolts: f64,
    time: f64,
}

/// `calcCrossbowAmmoStats` e `calcCrossbowReloadTime`: virotes por pente e tempo de recarga do tiro de besta. `None`
/// quando a skill não gasta virote ou a arma não recarrega.
fn crossbow_reload(ctx: &Ctx, cfg: &Cfg, skill: &ActiveSkill) -> Option<Reload> {
    let min = skill.min_bolts?;
    let base = skill.weapon1.as_ref().map(|w| w.reload_time).filter(|t| *t > 0.0)?;
    let time = base / ctx.modf(cfg, &[stat!("ReloadSpeed"), stat!("Speed")]);
    Some(Reload { bolts: ctx.base(cfg, &[stat!("CrossbowBoltCount")]).max(min), time })
}

/// Calcula a skill para o ator. Lê o banco do ator e o do inimigo; não escreve nada no ambiente.
pub fn calc_skill(env: &Env, actor: ActorId, skill: &ActiveSkill) -> SkillOutput {
    calc_with_bolts(env, actor, skill, None)
}

/// Contadores de Fresh Clip e Rapid Clip: virotes recarregados nos últimos 8 e 4 segundos.
fn bolt_counters() -> [(StatId, f64); 2] {
    [(stat!("Multiplier:BoltsReloadedPastFourSeconds"), 4.0), (stat!("Multiplier:BoltsReloadedPastEightSeconds"), 8.0)]
}

/// `bolts`: os contadores de virotes recarregados, que o PoB põe na lista da skill depois da velocidade e antes do
/// dano. Quando a skill tem quem os leia, o cálculo recomeça com eles (a velocidade não depende deles).
fn calc_with_bolts(env: &Env, actor: ActorId, skill: &ActiveSkill, bolts: Option<[f64; 2]>) -> SkillOutput {
    let original = skill;
    let mut out = SkillOutput { output: Default::default(), unmodelled: skill.unmodelled.clone() };
    let source_name: &str = "Skill";
    if let Some(reason) = &skill.disabled {
        out.note(source_name, reason);
        // CalcOffence.lua, calcs.offence: skill desligada (`skillFlags.disable`) sai só com `CombinedDPS = 0`.
        // O motivo próprio do motor (ator sem arma nenhuma) não é um `disable` do PoB: fica sem escrever.
        if !reason.starts_with("ator sem arma") {
            out.set(stat!("CombinedDPS"), 0.0);
        }
        return out;
    }
    // `runSkillFunc("preDamageFunc")`: a skill com o que a função dela escreve em `skillData` (registro em
    // `predamage.rs`).
    let patched: ActiveSkill;
    let skill: &ActiveSkill = match crate::predamage::apply(env, actor, skill) {
        Some(s) => {
            patched = s;
            &patched
        }
        None => skill,
    };
    // Os avisos da skill já com os do `preDamageFunc` e dos estágios (nada foi anotado em `out` até aqui).
    out.unmodelled = skill.unmodelled.clone();
    let t = &ids().types;
    let ctx = Ctx::new(env, actor, &skill.mods);
    let actor_ref = env.actor(actor);
    let base_conds: &calc_core::fast::FastSet<StatId> = &actor_ref.conditions;
    let skill_cfg = Cfg { conds: base_conds, types: &skill.types, flags: &skill.cfg_flags, keywords: &skill.keywords };

    // Custo.
    crate::cost::write(&ctx, &skill_cfg, skill, &mut out);
    // No PoB o custo já está em `output` quando o dano é calculado ("with Spells that cost Life" lê `LifeCost`):
    // daqui em diante as consultas enxergam a saída do ator mais o custo desta skill (`predamage_cost.rs`).
    
    let mut output_with_costs = crate::predamage_cost::output_with_costs(&actor_ref.output, &mut out);
    if let Some(counts) = bolts {
        for ((id, _), n) in bolt_counters().iter().zip(counts) {
            if n > 0.0 {
                output_with_costs.insert(*id, n);
            }
        }
    }
    let ctx = Ctx { output: &output_with_costs, ..ctx };

    if !skill.custom_logic.is_empty() && !crate::predamage::covers(skill) {
        out.note(source_name, "lógica própria da skill no PoB (preDamageFunc e afins) não portada: dano não escrito");
        return out;
    }
    // Skill sem hit (dano ao longo do tempo, buff): o PoB roda o mesmo passe com o dano do hit em zero.
    let has_hit = skill.has_flag("hit");
    let fake_hit = skill.has_flag("fakeHit");
    if skill.has_flag("trap") || skill.has_flag("mine") {
        out.note(source_name, "skill de trap ou mine: dano não calculado");
        return out;
    }
    let totem = skill.has_flag("totem");
    // calcs.triggers (CalcTriggers.lua): só as skills da `configTable` e as apoiadas por uma meta gem de energia
    // são calculadas como gatilho; as outras o PoB calcula como uso próprio. O cálculo do gatilho (a skill de
    // origem, a taxa, a energia) não foi portado.
    if TRIGGER_CONFIG.contains(&skill.id.as_str()) {
        out.note(source_name, "skill de gatilho com taxa calculada pela skill de origem (CalcTriggers.lua): dano não calculado");
        return out;
    }
    // Gancho da parte Gatilhos: `trigger::resolve` já resolveu a meta gem (taxa em `skillData.triggerRate`).
    let trigger_handled = crate::trigger::handled(skill);
    if skill.triggered_by.is_some() && skill.data(stat!("energyPerCastTimeMs")).is_some() && !trigger_handled {
        out.note(source_name, "skill disparada por meta gem de energia (CalcTriggers.lua): dano não calculado");
        return out;
    }
    if !trigger_handled && (skill.data(stat!("triggered")).is_some() || skill.data(stat!("triggerTime")).is_some() || skill.data(stat!("triggerRate")).is_some()) {
        out.note(source_name, "skillData de gatilho (triggered, triggerTime, triggerRate): dano não calculado");
        return out;
    }
    if skill.data(stat!("timeOverride")).is_some() || skill.data(stat!("fixedCastTime")).is_some() || (skill.data(stat!("castTimeOverridesAttackTime")).is_some() && skill.data(stat!("castTimeOverride")).is_none()) {
        out.note(source_name, "tempo de uso fixado pela skill (timeOverride, fixedCastTime, castTimeOverridesAttackTime sem o tempo): dano não calculado");
        return out;
    }
    let warcry_time = if skill.has_flag("warcry") {
        // calcWarcryCastTime.
        let base_speed = 1.0 / ctx.base(&skill_cfg, &[stat!("WarcryCastTime")]);
        let per_second = (base_speed * ctx.modf(&skill_cfg, &[stat!("WarcrySpeed")]) * action_speed_of(env, actor))
            .min(misc(env, "ServerTickRate", 1.0 / 0.033));
        let time = if ctx.flag(&skill_cfg, stat!("InstantWarcry")) || skill.data(stat!("SupportedByAutoexertion")).is_some() {
            0.0
        } else {
            1.0 / per_second
        };
        out.set(stat!("WarcryCastTime"), time);
        Some(time)
    } else {
        None
    };

    let is_attack = skill.has_flag("attack");
    let cd = cooldown(&ctx, &skill_cfg, skill);
    let trigger_rate = skill.data(stat!("triggerRate")).filter(|_| trigger_handled && skill.data(stat!("triggered")).is_some());
    if let Some(cd) = cd {
        out.set(stat!("Cooldown"), cd);
    }
    let action_speed = action_speed_of(env, actor);
    // Totem (CalcOffence.lua, "if skillFlags.totem then"): tempo de colocação e limite de totens.
    let mut totem_action_speed = 1.0;
    // O PoB escreve o modificador em toda skill (CalcOffence.lua, "Totem duration").
    let totem_duration_mod = ctx.modf(&skill_cfg, &[stat!("TotemDuration")]).max(0.0);
    out.set(stat!("TotemDurationMod"), totem_duration_mod);
    if totem {
        let time = if skill.has_flag("ballista") { stat!("BallistaPlacementTime") } else { stat!("TotemPlacementTime") };
        let placement = 1.0 / ctx.base(&skill_cfg, &[time]) * ctx.modf(&skill_cfg, &[stat!("TotemPlacementSpeed")]) * action_speed;
        out.set(stat!("TotemPlacementSpeed"), placement);
        out.set(stat!("TotemPlacementTime"), 1.0 / placement);
        let limit_names = [stat!("ActiveTotemLimit"), stat!("ActiveBallistaLimit")];
        let limit = ctx
            .over(&skill_cfg, limit_names[0])
            .or_else(|| ctx.over(&skill_cfg, limit_names[1]))
            .unwrap_or_else(|| ctx.base(&skill_cfg, &limit_names) * ctx.modf(&skill_cfg, &[stat!("ActiveTotemLimit")]));
        out.set(stat!("ActiveTotemLimit"), limit);
        out.set(stat!("TotemsSummoned"), ctx.over(&skill_cfg_nil(&skill_cfg), stat!("TotemsSummoned")).unwrap_or(limit));
        totem_action_speed = 1.0 + env.sum(actor, stat!("TotemActionSpeed"), ModKind::Inc) / 100.0;
        out.set(stat!("TotemActionSpeed"), totem_action_speed);
        let life_mod = ctx.modf(&skill_cfg, &[stat!("TotemLife")]);
        out.set(stat!("TotemLifeMod"), life_mod);
        match skill.totem_base_life {
            Some(life) => out.set(stat!("TotemLife"), round(life * life_mod)),
            None => out.note(source_name, "vida do totem (TotemLife): nível ou tipo do totem fora dos dados"),
        }
        for id in [stat!("TotemEnergyShield"), stat!("TotemBlockChance"), stat!("TotemArmour")] {
            out.set(id, ctx.base(&skill_cfg, &[id]));
        }
        let duration = stat!("TotemDuration");
        let server_tick = misc(env, "ServerTickRate", 1.0 / 0.033);
        let base = ctx.base(&skill_cfg, &[duration]) + 0.0;
        out.set(duration, (base * totem_duration_mod * server_tick).ceil() / server_tick);
    }
    // Seals (Unleash e parecidos). CalcOffence.lua, bloco `HasSeals`: tempo por Seal, máximo e o more de DPS do
    // uso contínuo (um Seal a cada `SealCooldown`, 10% de tempo a mais por uso). O modo "full unleash"
    // (`UseMaxUnleash`) e o Seal de área não são portados.
    let nil_cfg = skill_cfg_nil(&skill_cfg);
    let mut seal_more = 1.0;
    if ctx.flag(&nil_cfg, stat!("HasSeals")) && !ctx.flag(&nil_cfg, stat!("NoRepeatBonuses")) {
        let Some(cast_time) = skill.cast_time.filter(|t| *t > 0.0) else {
            out.note(source_name, "Seals em skill sem tempo de uso: não calculado");
            return out;
        };
        let total_cast_speed = 1.0 / cast_time * ctx.modf(&skill_cfg, &[stat!("Speed")]);
        let frequency = stat!("SealGainFrequency");
        let seal_cooldown = cast_time * ctx.base(&skill_cfg, &[frequency]) / ctx.modf(&skill_cfg, &[frequency]) / 100.0;
        let seal_max = ctx.base(&skill_cfg, &[stat!("SealCount")]);
        out.set(stat!("SealCooldown"), seal_cooldown);
        out.set(stat!("SealMax"), seal_max);
        out.set(stat!("TimeMaxSeals"), seal_cooldown * seal_max);
        if ctx.flag(&nil_cfg, stat!("UseMaxUnleash")) {
            out.note(source_name, "Seals no modo full unleash (UseMaxUnleash): não portado, dano não escrito");
            return out;
        }
        if ctx.flag(&nil_cfg, stat!("DamageSeal")) && skill.data(stat!("hitTimeOverride")).is_none() {
            if seal_cooldown <= 0.0 {
                out.note(source_name, "Seals com tempo zero por Seal: não calculado");
                return out;
            }
            let penalty = ctx.modf(&skill_cfg, &[stat!("SealRepeatPenalty")]);
            seal_more = 1.0 + round_dec(1.0 / seal_cooldown / (total_cast_speed * 1.1) * penalty * 100.0, 2) / 100.0;
        }
    }
    let (conv, conv_mult) = conversion_table(&ctx, &skill_cfg);
    let tick = misc(env, "ServerTickRate", 1.0 / 0.033);

    // Passes.
    let mut passes: Vec<(Source, &HashSet<String>, Option<StatId>)> = Vec::new();
    if is_attack {
        let hands = [
            (&skill.weapon1, &skill.weapon1_flags, stat!("MainHandAttack")),
            (&skill.weapon2, &skill.weapon2_flags, stat!("OffHandAttack")),
        ];
        // CalcOffence.lua, "Configure damage passes": `WeaponBaseCritChance` (OVERRIDE) troca o crítico de base da
        // arma, menos no desarmado (`source.type ~= "None"`); o `critChance` da própria skill vence os dois.
        let weapon_crit = ctx.over(&skill_cfg, stat!("WeaponBaseCritChance"));
        for (weapon, flags, cond) in hands {
            if let (Some(w), Some(flags)) = (weapon, flags) {
                let mut rate = w.attack_rate;
                let (mut min, mut max) = (w.min, w.max);
                if cond == stat!("OffHandAttack") {
                    // `skillData.attackTime` só troca a velocidade da mão secundária (skills de escudo): o passe
                    // "Main Hand" do PoB não o lê.
                    if let Some(ms) = skill.attack_time {
                        rate = 1000.0 / ms;
                    }
                    // CalcOffence.lua, passe "Off Hand": `setOffHand<Tipo>Min/Max` da skill trocam o dano da mão.
                    for (i, name) in [(0, "Physical"), (3, "Fire"), (2, "Cold")] {
                        let lo = skill.data(StatId::fmt(format_args!("setOffHand{name}Min")));
                        let hi = skill.data(StatId::fmt(format_args!("setOffHand{name}Max")));
                        if let (Some(lo), Some(hi)) = (lo, hi) {
                            min[i] = lo;
                            max[i] = hi;
                        }
                    }
                }
                passes.push((
                    Source {
                        min,
                        max,
                        crit: skill.crit_chance.or(weapon_crit.filter(|_| w.kind != "None")).unwrap_or(w.crit_chance),
                        attack_rate: Some(rate),
                    },
                    flags,
                    Some(cond),
                ));
            }
        }
        if passes.is_empty() {
            out.note(source_name, "ataque sem arma utilizável");
            return out;
        }
    } else {
        let mut s = Source { min: [0.0; 5], max: [0.0; 5], crit: skill.crit_chance.unwrap_or(0.0), attack_rate: None };
        for i in 0..5 {
            s.min[i] = skill.data(t[i].min).unwrap_or(0.0);
            s.max[i] = skill.data(t[i].max).unwrap_or(0.0);
        }
        passes.push((s, &skill.cfg_flags, None));
    }

    let enemy_distance = cfg_num(env, "enemyDistance").unwrap_or(0.0);
    let falloff_start = misc(env, "AccuracyFalloffStart", 20.0);
    let falloff_end = misc(env, "AccuracyFalloffEnd", 90.0);
    let base_multiplier = skill.base_multiplier.or(skill.data(stat!("baseMultiplier"))).unwrap_or(1.0);
    let mut results: Vec<Pass> = Vec::with_capacity(passes.len());
    // "Off Hand Accuracy is equal to Main Hand Accuracy" (`Condition:OffHandAccuracyIsMainHandAccuracy`): o passe da
    // mão secundária usa a accuracy guardada do passe da principal.
    let off_uses_main_accuracy = ctx.flag(&nil_cfg, stat!("Condition:OffHandAccuracyIsMainHandAccuracy"));
    let mut stored_main_accuracy: Option<(f64, f64)> = None;

    let pass_conds: Vec<(calc_core::fast::FastSet<StatId>, calc_core::fast::FastSet<StatId>)> = passes
        .iter()
        .map(|(_, _, cond)| {
            let mut conds_hit: calc_core::fast::FastSet<StatId> = base_conds.clone();
            if let Some(c) = cond {
                conds_hit.insert(*c);
            }
            let mut conds_crit = conds_hit.clone();
            conds_crit.insert(stat!("CriticalStrike"));
            (conds_hit, conds_crit)
        })
        .collect();
    for ((source, flags, hand_cond), (conds_hit, conds_crit)) in passes.iter().zip(&pass_conds) {
        let cfg = Cfg { conds: conds_hit, types: &skill.types, flags, keywords: &skill.keywords };
        let cfg_crit = Cfg { conds: conds_crit, types: &skill.types, flags, keywords: &skill.keywords };
        let mut p = Pass::default();

        // Accuracy e chance de acerto.
        let acc = stat!("Accuracy");
        let acc_vs = [acc, stat!("AccuracyVsEnemy")];
        p.accuracy = (ctx.base(&cfg, &[acc]) * (1.0 + ctx.inc(&cfg, &[acc]) / 100.0) * ctx.more(&cfg, &[acc])).floor().max(0.0);
        let mut accuracy_vs_enemy =
            (ctx.base(&cfg, &acc_vs) * (1.0 + ctx.inc(&cfg, &acc_vs) / 100.0) * ctx.more(&cfg, &acc_vs)).floor().max(0.0);
        let capped = enemy_distance.min(falloff_end).max(falloff_start);
        let penalty_mod = (misc(env, "MaxAccuracyRangePenalty", 90.0) * ctx.modf(&cfg, &[stat!("AccuracyPenalty")])).floor();
        let penalty = 1.0 - ((capped - falloff_start) / (falloff_end - falloff_start)) * penalty_mod / 100.0;
        if !ctx.flag(&cfg, stat!("NoAccuracyDistancePenalty")) {
            accuracy_vs_enemy = (accuracy_vs_enemy * penalty).floor();
        }
        if off_uses_main_accuracy {
            if *hand_cond == Some(stat!("MainHandAttack")) {
                stored_main_accuracy = Some((p.accuracy, accuracy_vs_enemy));
            } else if let (Some(stat_off), Some((acc, vs))) = (*hand_cond, stored_main_accuracy) {
                if stat_off == stat!("OffHandAttack") {
                    p.accuracy = acc;
                    accuracy_vs_enemy = vs;
                }
            }
        }
        if !is_attack || fake_hit {
            p.accuracy_hit_chance = 100.0;
        } else {
            let evasion = round(ctx.enemy_val(&skill_cfg_nil(&cfg), stat!("Evasion"))).max(0.0);
            let cannot_be_evaded = ctx.flag(&cfg, stat!("CannotBeEvaded"))
                || skill.data(stat!("cannotBeEvaded")).is_some()
                || ctx.enemy_flag(&cfg, stat!("CannotEvade"));
            p.accuracy_hit_chance = if cannot_be_evaded {
                100.0
            } else {
                hit_chance(evasion, accuracy_vs_enemy) * ctx.modf(&cfg, &[stat!("HitChance")])
            };
        }
        let mut block = (ctx.enemy_sum(&cfg, ModKind::Base, &[stat!("BlockChance")]).min(100.0)
            - ctx.base(&cfg, &[stat!("reduceEnemyBlock")]))
        .max(0.0);
        if (is_attack && ctx.enemy_flag(&cfg, stat!("CannotBlockAttacks"))) || fake_hit {
            block = 0.0;
        }
        p.hit_chance = p.accuracy_hit_chance * (1.0 - block / 100.0);

        // Velocidade.
        if let Some(rate) = trigger_rate {
            // Gancho da parte Gatilhos: `skillData.triggerRate and skillData.triggered` (sem action speed nem recarga).
            p.speed = rate;
        } else if skill.cast_time == Some(0.0) && skill.data(stat!("castTimeOverride")).is_none() {
            p.speed = 0.0;
        } else {
            let speed = stat!("Speed");
            let fixed = skill.data(stat!("castTimeOverridesAttackTime")).and(skill.data(stat!("castTimeOverride")));
            let base_time = if let Some(time) = fixed.filter(|_| is_attack) {
                time
            } else if is_attack {
                let asm = skill.attack_speed_multiplier.unwrap_or(0.0) + skill.data(stat!("attackSpeedFinal")).unwrap_or(0.0);
                let rate = source.attack_rate.unwrap_or(1.0) * (1.0 + asm / 100.0);
                let extra = skill.additional_attack_time.unwrap_or(0.0) / (1.0 + asm / 100.0);
                let time = 1.0 / rate + extra + ctx.base(&cfg, &[speed]);
                let skill_time = ctx.modf(&skill_cfg, &[stat!("SkillAttackTime")]);
                if skill_time > 0.0 {
                    time * skill_time
                } else {
                    time
                }
            } else {
                skill.data(stat!("castTimeOverride")).or(skill.cast_time).unwrap_or(1.0) + ctx.base(&cfg, &[speed])
            };
            let speed_mod = round_dec((1.0 + ctx.inc(&cfg, &[speed]) / 100.0) * ctx.more(&cfg, &[speed]), 2);
            p.speed = match warcry_time {
                Some(t) => 1.0 / t,
                None => 1.0 / (base_time / speed_mod + ctx.base(&cfg, &[stat!("TotalAttackTime"), stat!("TotalCastTime")])),
            };
            if skill.has_flag("selfCast") {
                p.speed *= action_speed;
            }
            if totem {
                p.speed *= totem_action_speed;
            }
            let channel_time = |speed: f64| {
                let mult = skill.data(stat!("channelTimeMultiplier"))?;
                let min_time = skill.data(stat!("minChannelTime")).unwrap_or(0.0);
                let channel = skill.data(stat!("channelTimeOverride")).map_or(speed, |t| 1.0 / t);
                Some((mult / channel).max(min_time))
            };
            p.channel_time = channel_time(p.speed);
            if let Some(cd) = cd {
                if cd > 0.0 && !ctx.flag(&skill_cfg, stat!("CooldownDoesNotLimitSkillSpeed")) {
                    p.speed = p.speed.min(1.0 / cd);
                }
            }
            if !skill.has_type("Channel") {
                p.speed = p.speed.min(tick);
            }
            // Besta: a velocidade vira a média de um pente inteiro mais a recarga (CalcOffence.lua, "Crossbows").
            if let Some(reload) = crossbow_reload(&ctx, &skill_cfg, skill) {
                let firing_rate = p.speed;
                let empty = ctx.base(&skill_cfg, &[stat!("ChanceToNotConsumeAmmo")]);
                let instant = ctx.base(&skill_cfg, &[stat!("InstantReloadChance")]).min(100.0);
                let endless = empty >= 100.0;
                let effective = if empty > 0.0 { if endless { f64::INFINITY } else { reload.bolts / (1.0 - empty / 100.0) } } else { reload.bolts };
                let firing_time = if endless { 0.0 } else { 1.0 / firing_rate * effective };
                let reload_time = reload.time * (1.0 - instant / 100.0);
                if !endless {
                    p.speed = 1.0 / ((firing_time + reload_time) / effective);
                }
                p.channel_time = channel_time(p.speed).or(p.channel_time);
                let counts = bolt_counters().map(|(id, seconds)| {
                    ctx.over(&skill_cfg, id).unwrap_or(if endless { 0.0 } else { reload.bolts * seconds / (firing_time + reload_time) })
                });
                let is_read = |id: StatId| {
                    skill.mods.stats().any(|s| skill.mods.peek(s).iter().any(|m| m.per.as_ref().is_some_and(|p| p.stat == id)))
                };
                if bolts.is_none() && bolt_counters().iter().any(|(id, _)| is_read(*id)) {
                    return calc_with_bolts(env, actor, original, Some(counts));
                }
                out.set(stat!("FiringRate"), firing_rate);
                out.set(stat!("BoltCount"), reload.bolts);
                if effective.is_finite() {
                    out.set(stat!("EffectiveBoltCount"), effective);
                }
                out.set(stat!("ChanceToNotConsumeAmmo"), empty);
                out.set(stat!("ChanceToReloadInstantly"), instant);
                out.set(stat!("TotalFiringTime"), firing_time);
                out.set(stat!("ReloadRate"), 1.0 / reload.time);
                out.set(stat!("ReloadTime"), reload.time);
                out.set(stat!("EffectiveReloadTime"), reload_time);
            }
        }

        // Crítico.
        if ctx.flag(&cfg, stat!("NeverCrit")) {
            p.crit_effect = 1.0;
        } else {
            let crit = stat!("CritChance");
            let over = ctx.over(&cfg, crit);
            let base_crit = ctx.over(&cfg, stat!("CritChanceBase")).or(over).unwrap_or(source.crit);
            if over == Some(100.0) {
                p.pre_crit = 100.0;
                p.crit_chance = 100.0;
            } else {
                let (mut base, mut inc, mut more, mut enemy) = (0.0, 0.0, 1.0, 0.0);
                if over.is_none() {
                    base = ctx.base(&cfg, &[crit]);
                    enemy = ctx.enemy_sum(&cfg, ModKind::Base, &[stat!("SelfCritChance")]);
                    inc = ctx.inc(&cfg, &[crit]) + ctx.enemy_sum(&cfg, ModKind::Inc, &[stat!("SelfCritChance")]);
                    more = ctx.more(&cfg, &[crit]);
                }
                let mut c = round(((base_crit + base) * (1.0 + inc / 100.0) * more + enemy) * 100.0) / 100.0;
                let cap = ctx.over(&cfg, stat!("CritChanceCap")).unwrap_or_else(|| ctx.base(&cfg, &[stat!("CritChanceCap")]));
                c = c.min(cap);
                if base_crit + base > 0.0 {
                    c = c.max(0.0);
                }
                p.pre_crit = c;
                p.crit_chance = c * p.accuracy_hit_chance / 100.0;
            }
            // CalcOffence.lua (bloco do crítico): `BifurcateCrit` rola o crítico duas vezes; com
            // `InevitableCriticalHits` todo hit vira crítico e cada nova rolagem tira bônus de crítico
            // (`data.inevitableCritDamageBonusPerReroll` de Data/Misc.lua), o que entra como um
            // `CritMultiplier` more na lista da skill.
            let bifurcate = ctx.flag(&cfg, stat!("BifurcateCrit"));
            let mut inevitable_more = 1.0;
            let mut inevitable = false;
            if over != Some(100.0) {
                p.pre_bifurcate = p.crit_chance;
                if bifurcate {
                    p.crit_chance = (1.0 - (1.0 - p.crit_chance / 100.0).powi(2)) * 100.0;
                }
                if ctx.flag(&cfg, stat!("InevitableCriticalHits")) && p.crit_chance > 0.0 {
                    inevitable = true;
                    let chance = p.crit_chance / 100.0;
                    let per_reroll = misc(env, "inevitableCritDamageBonusPerReroll", -50.0);
                    let mut bonus_mult = 0.0;
                    for rerolls in 0..100 {
                        let bonus = 1.0 + per_reroll / 100.0 * rerolls as f64;
                        if bonus <= 0.0 {
                            break;
                        }
                        bonus_mult += bonus * (1.0 - chance).powi(rerolls) * chance;
                    }
                    if bifurcate {
                        bonus_mult *= 2.0 * p.pre_bifurcate / p.crit_chance;
                        p.crit_bifurcates = Some(p.pre_bifurcate.powi(2) / p.crit_chance);
                    }
                    inevitable_more = 1.0 + round((1.0 - bonus_mult) * -100.0) / 100.0;
                    p.crit_chance = 100.0;
                }
            } else {
                p.pre_bifurcate = 100.0;
            }
            if ctx.flag(&cfg, stat!("NoCritMultiplier")) {
                p.crit_multiplier = 1.0;
            } else {
                let cm = stat!("CritMultiplier");
                let more = if inevitable {
                    // O more novo entra no produto da lista da skill, arredondado a 2 casas com os outros.
                    let q = ctx.query(&cfg);
                    let skill_more: f64 = skill
                        .mods
                        .list(cm)
                        .iter()
                        .filter(|m| m.kind == ModKind::More)
                        .filter_map(|m| q.value_in(m, Some(&skill.mods)))
                        .map(|v| 1.0 + v / 100.0)
                        .product::<f64>()
                        * inevitable_more;
                    round_dec(skill_more, 2) * round_dec(ctx.actor_mods.more(cm, &q), 2)
                } else {
                    ctx.more(&cfg, &[cm])
                };
                let mut extra = ctx.base(&cfg, &[cm]) / 100.0 * (1.0 + ctx.inc(&cfg, &[cm]) / 100.0) * more;
                if let Some(v) = ctx.over(&skill_cfg, cm) {
                    extra = v / 100.0;
                }
                if bifurcate && !inevitable {
                    let conditional = if p.crit_chance > 0.0 { p.pre_bifurcate.powi(2) / 100.0 / p.crit_chance } else { 0.0 };
                    p.crit_bifurcates = Some(1.0 + conditional);
                    extra += conditional * extra;
                }
                let self_cm = [stat!("SelfCritMultiplier")];
                let enemy_inc = 1.0 + ctx.enemy_sum(&cfg, ModKind::Inc, &self_cm) / 100.0;
                extra += ctx.enemy_sum(&cfg, ModKind::Base, &self_cm) / 100.0;
                extra = round_dec(extra * enemy_inc, 2);
                p.crit_multiplier = 1.0 + extra.max(0.0);
            }
            let c = p.crit_chance / 100.0;
            p.crit_effect = 1.0 - c + c * p.crit_multiplier;
        }

        // Dano em dobro/triplo e multiplicador de DPS.
        let triple_on_crit = ctx.base(&cfg, &[stat!("TripleDamageChanceOnCrit")]).min(100.0);
        let triple = (ctx.base(&cfg, &[stat!("TripleDamageChance")]) + triple_on_crit * p.crit_chance / 100.0).min(100.0);
        let double_on_crit = ctx.base(&cfg, &[stat!("DoubleDamageChanceOnCrit")]).min(100.0);
        let mut double = (ctx.base(&cfg, &[stat!("DoubleDamageChance")])
            + ctx.enemy_sum(&cfg, ModKind::Base, &[stat!("SelfDoubleDamageChance")])
            + double_on_crit * p.crit_chance / 100.0)
            .min(100.0);
        if triple > 0.0 {
            double = (double - triple * double / 100.0).max(0.0);
        }
        let scaled_effect = 1.0 + double / 100.0 + 2.0 * triple / 100.0;
        let aftershock = if skill.has_type("Slam") && skill.data(stat!("cannotCauseAftershock")).is_none() {
            1.0 + ctx.base(&cfg, &[stat!("AftershockChance")]) / 100.0
        } else {
            1.0
        };
        // "Dual wield DPS multiplier": a skill bate com as duas armas a cada uso (mod `DPS` more 100 no PoB).
        let double_hits =
            if passes.len() == 2 && skill.data(stat!("doubleHitsWhenDualWielding")).is_some() { 2.0 } else { 1.0 };
        // `calcLib.mod(skillModList, skillCfg, "DPS")` com o more dos Seals dentro do produto da skill (o PoB o
        // acrescenta a `skillModList` antes de ler; o produto de cada banco é arredondado a 2 casas).
        let dps_mod = {
            let q = ctx.query(&skill_cfg);
            let skill_more: f64 = skill
                .mods
                .list(stat!("DPS"))
                .iter()
                .filter(|m| m.kind == ModKind::More)
                .filter_map(|m| q.value_in(m, Some(&skill.mods)))
                .map(|v| 1.0 + v / 100.0)
                .product::<f64>()
                * seal_more;
            (1.0 + ctx.inc(&skill_cfg, &[stat!("DPS")]) / 100.0) * round_dec(skill_more, 2) * round_dec(ctx.actor_mods.more(stat!("DPS"), &q), 2)
        };
        p.dps_multiplier = skill.data(stat!("dpsMultiplier")).unwrap_or(1.0) * dps_mod * double_hits * aftershock;

        // Dano base por tipo, conversão e ganho.
        let gain = gain_table(&ctx, &skill_cfg);
        for i in 0..5 {
            let added_mult = ctx.modf(&cfg, &[t[i].added_damage, stat!("AddedDamage")]);
            let added_min = ctx.base(&cfg, &[t[i].min]) + ctx.enemy_sum(&cfg, ModKind::Base, &[t[i].self_min]);
            let added_max = ctx.base(&cfg, &[t[i].max]) + ctx.enemy_sum(&cfg, ModKind::Base, &[t[i].self_max]);
            p.min_base[i] = (source.min[i] + added_min * added_mult) * base_multiplier;
            p.max_base[i] = (source.max[i] + added_max * added_mult) * base_multiplier;
        }
        let converted = |base: &[f64; 5], to: usize| -> f64 { (0..5).map(|other| base[other] * conv[other][to]).sum() };
        let summed = |base: &[f64; 5], i: usize| -> f64 {
            let gained: f64 = (0..5)
                .filter(|&other| gain[other][i] > 0.0)
                .map(|other| (base[other] * conv_mult[other] + converted(base, other)) * gain[other][i])
                .sum();
            base[i] * conv_mult[i] + converted(base, i) + gained
        };
        let unscalable = skill.data(stat!("unscalableDamage")).is_some();

        let (mut total_hit, mut total_crit) = (0.0, 0.0);
        for (is_crit, c) in [(true, &cfg_crit), (false, &cfg)] {
            for i in 0..5 {
                // CalcOffence.lua: `canDeal[tipo]` (flags `DealNo<Tipo>` e `DealNoDamage`).
                let can_deal = !(ctx.flag(&skill_cfg, crate::ids::ail().dot[i].deal_no) || ctx.flag(&skill_cfg, stat!("DealNoDamage")));
                let (mut lo, mut hi) = if !has_hit || !can_deal {
                    (0.0, 0.0)
                } else if unscalable {
                    (source.min[i], source.max[i])
                } else {
                    let (smin, smax) = (summed(&p.min_base, i), summed(&p.max_base, i));
                    if smin == 0.0 && smax == 0.0 {
                        (0.0, 0.0)
                    } else {
                        // calcDamage: "Damage", "<Tipo>Damage" e, nos elementais, "ElementalDamage".
                        let (names, n): ([StatId; 3], usize) = if is_elemental(i) {
                            ([stat!("Damage"), t[i].damage, stat!("ElementalDamage")], 3)
                        } else {
                            ([stat!("Damage"), t[i].damage, t[i].damage], 2)
                        };
                        let names = &names[..n];
                        let inc = 1.0 + ctx.inc(c, names) / 100.0;
                        let more = ctx.more(c, names);
                        (
                            round(smin * inc * more * ctx.more(c, &[t[i].more_min])),
                            round(smax * inc * more * ctx.more(c, &[t[i].more_max])),
                        )
                    }
                };
                if !unscalable {
                    let all = scaled_effect * if is_crit { p.crit_multiplier } else { 1.0 };
                    lo *= all;
                    hi *= all;
                }
                let lucky = if ctx.flag(&skill_cfg, stat!("LuckyHits")) || (is_crit && ctx.flag(&skill_cfg, stat!("CritLucky"))) || (is_elemental(i) && ctx.flag(&skill_cfg, stat!("ElementalLuckHits"))) {
                    1.0
                } else {
                    ctx.base(&skill_cfg, &[t[i].lucky_chance, stat!("LuckyHitsChance")]).min(100.0) / 100.0
                };
                let mut avg = (lo / 2.0 + hi / 2.0) * (1.0 - lucky) + (lo / 3.0 + 2.0 * hi / 3.0) * lucky;
                // Store pre-resist/armour/penetration hit damage for ailment calculations.
                if is_crit {
                    p.stored_crit_min[i] = lo;
                    p.stored_crit_max[i] = hi;
                } else {
                    p.stored_hit_min[i] = lo;
                    p.stored_hit_max[i] = hi;
                }

                if lo != 0.0 || hi != 0.0 {
                    let mut taken_inc = ctx.enemy_sum(c, ModKind::Inc, &[stat!("DamageTaken"), t[i].damage_taken]);
                    let taken_more = ctx.enemy_more(c, &[stat!("DamageTaken"), t[i].damage_taken]);
                    let mut resist;
                    let (mut pen, mut min_pen) = (0.0, 0.0);
                    if i == 0 {
                        let armour = ctx.enemy_over(c, stat!("Armour")).unwrap_or_else(|| ctx.enemy_val(c, stat!("Armour")).max(0.0));
                        let ignore_chance = (ctx.base(c, &[stat!("ChanceToIgnoreEnemyArmour")]) / 100.0).min(1.0);
                        let armour = if ctx.flag(c, stat!("IgnoreEnemyArmour")) { 0.0 } else { armour };
                        let raw = avg * ctx.more(c, &[stat!("CalcArmourAsThoughDealing")]);
                        // calcs.armourReductionF (PoB Modules/CalcDefence.lua).
                        // Armour negativa ("Break Enemy Armour to below 0") aumenta o dano pela mesma conta.
                        let denom = armour.abs() + raw * misc(env, "ArmourRatio", 10.0);
                        let reduction = if denom > 0.0 { armour / denom * 100.0 } else { 0.0 };
                        let ignore_pdr = ctx.base(c, &[stat!("ChanceToIgnoreEnemyPhysicalDamageReduction")]).min(100.0);
                        if ctx.flag(c, stat!("IgnoreEnemyPhysicalDamageReduction")) || ignore_pdr >= 100.0 {
                            resist = 0.0;
                        } else {
                            resist = (ctx.enemy_sum(c, ModKind::Base, &[stat!("PhysicalDamageReduction")])
                                + ctx.base(c, &[stat!("EnemyPhysicalDamageReduction")])
                                + reduction * (1.0 - ignore_chance))
                                .max(-misc(env, "NegArmourDmgBonusCap", 100.0))
                                .min(misc(env, "EnemyPhysicalDamageReductionCap", 75.0));
                            if resist > 0.0 {
                                resist *= 1.0
                                    - (ctx.base(c, &[stat!("PartialIgnoreEnemyPhysicalDamageReduction")]) / 100.0
                                        + ignore_pdr / 100.0);
                            }
                        }
                    } else {
                        resist = enemy_resist(&ctx, c, i);
                        if is_elemental(i) {
                            pen = ctx.base(c, &[t[i].penetration, stat!("ElementalPenetration")]);
                            min_pen = ctx.base(c, &[stat!("ElementalPenetrationMinimum")]);
                            taken_inc += ctx.enemy_sum(c, ModKind::Inc, &[stat!("ElementalDamageTaken")]);
                        } else {
                            pen = ctx.base(c, &[stat!("ChaosPenetration")]);
                        }
                    }
                    if skill.has_flag("projectile") {
                        taken_inc += ctx.enemy_sum(c, ModKind::Inc, &[stat!("ProjectileDamageTaken")]);
                        if is_attack {
                            taken_inc += ctx.enemy_sum(c, ModKind::Inc, &[stat!("ProjectileAttackDamageTaken")]);
                        }
                    }
                    // calcHitResist / calcPenResist.
                    let ignored = ctx.flag(c, t[i].ignore_resistance)
                        || (is_elemental(i) && ctx.flag(c, stat!("IgnoreElementalResistances")))
                        || ctx.enemy_flag(&nil_cfg, t[i].self_ignore_resistance);
                    let effective = if ignored {
                        0.0
                    } else if i == 0 {
                        resist
                    } else if resist > min_pen {
                        (resist - pen).max(min_pen)
                    } else {
                        resist
                    };
                    let eff = (1.0 + taken_inc / 100.0) * taken_more * (1.0 - effective / 100.0);
                    lo *= eff;
                    hi *= eff;
                    avg *= eff;
                    p.eff_mult[i] = Some(eff);
                }
                if is_crit {
                    p.crit_min[i] = lo;
                    p.crit_max[i] = hi;
                    p.crit_avg[i] = avg;
                    total_crit += avg;
                } else {
                    p.min[i] = lo;
                    p.max[i] = hi;
                    p.hit_avg[i] = avg;
                    total_hit += avg;
                }
            }
        }
        let c = p.crit_chance / 100.0;
        // Fake hit damage is only used for Ailments.
        p.average_hit = if fake_hit { 0.0 } else { total_hit * (1.0 - c) + total_crit * c };
        p.average_damage = p.average_hit * p.hit_chance / 100.0;
        results.push(p);
    }

    // Junta os passes (`combineStat`) e fecha o DPS.
    let main = &results[0];
    let both = results.len() == 2;
    let avg = |f: fn(&Pass) -> f64| if both { (f(&results[0]) + f(&results[1])) / 2.0 } else { f(main) };
    let speed = if both {
        if results[0].speed == 0.0 || results[1].speed == 0.0 {
            0.0
        } else {
            2.0 / (1.0 / results[0].speed + 1.0 / results[1].speed)
        }
    } else {
        main.speed
    };
    // `combinesHitsWhenDualWielding`: as duas armas batem juntas (soma em vez de média).
    let combines = both && skill.data(stat!("combinesHitsWhenDualWielding")).is_some();
    let dps = |f: fn(&Pass) -> f64| {
        if both {
            (f(&results[0]) + f(&results[1])) / if combines { 1.0 } else { 2.0 }
        } else {
            f(main)
        }
    };
    // HitTime/HitSpeed (CalcOffence.lua, depois dos passes): a skill bate num ritmo próprio, não a cada uso.
    let triggered_on_death = skill.data(stat!("triggeredOnDeath")).is_some();
    let max_rate = skill.data(stat!("maxHitRatePerEnemy"));
    let mut hit_time: Option<f64> = None;
    let mut hit_speed: Option<f64> = None;
    if (skill.data(stat!("hitTimeOverride")).is_some() && !triggered_on_death) || max_rate.is_some() {
        let over = match (skill.data(stat!("hitTimeOverride")), max_rate) {
            (None, Some(m)) => m,
            (Some(h), Some(m)) if h < m => m,
            (Some(h), _) => h,
            (None, None) => unreachable!(),
        };
        hit_time = Some(over);
        hit_speed = Some(1.0 / over);
        if skill.has_flag("brand") {
            out.note(source_name, "BrandTicks não escrito");
        }
    } else if skill.data(stat!("hitRateLimitedByDetonation")).is_some() && !triggered_on_death {
        out.note(source_name, "ritmo de hit limitado pela detonação (hitRateLimitedByDetonation) não portado: DPS não escrito");
        return out;
    } else if let (Some(mult), false) = (skill.data(stat!("hitTimeMultiplier")), triggered_on_death) {
        if speed > 0.0 {
            let mut ht = 1.0 / speed * mult;
            if skill.has_flag("channelRelease") {
                if let Some(min) = skill.data(stat!("minChannelTime")) {
                    ht = ht.max(min);
                }
            }
            hit_time = Some(ht);
            hit_speed = Some(match cd {
                // Ataque: o PoB refaz a conta depois de juntar as mãos ("Recompute from the combined attack time"),
                // com a recarga da saída global e o teto do tick do servidor.
                Some(cd) if is_attack && skill.data(stat!("triggered")).is_some() => 1.0 / ht.max(cd),
                Some(cd) if is_attack => 1.0 / (ht + cd),
                _ if is_attack => (1.0 / ht).min(tick),
                Some(cd) if skill.data(stat!("triggered")).is_some() => 1.0 / ht.max(cd),
                Some(cd) if !skill.has_flag("channelRelease") => 1.0 / (ht + cd),
                _ => 1.0 / ht,
            });
        }
    }
    if let (Some(ht), Some(hs)) = (hit_time, hit_speed) {
        out.set(stat!("HitTime"), ht);
        out.set(stat!("HitSpeed"), hs);
    }
    // `skillData.showAverage` cai quando a skill tem recarga e uso próprio, ou ritmo de hit próprio.
    let mut show_average = skill.data(stat!("showAverage")).is_some_and(|v| v != 0.0);
    if (cd.is_some() && skill.has_flag("selfCast"))
        || trigger_rate.is_some()
        || max_rate.is_some()
        || skill.data(stat!("hitTimeOverride")).is_some()
        || skill.data(stat!("hitRateLimitedByDetonation")).is_some()
        // Tiro de besta nunca mostra a média ("doesn't make sense for PoB (e.g. Explosive Shot)").
        || (is_attack && skill.has_type("CrossbowSkill") && !skill.has_type("Grenade"))
    {
        show_average = false;
    }
    let rate = hit_speed.unwrap_or(speed);
    let quantity = ctx.base(&skill_cfg, &[stat!("QuantityMultiplier")]).max(1.0);
    if quantity > 1.0 {
        out.set(stat!("QuantityMultiplier"), quantity);
    }
    let dps_multiplier = dps(|p| p.dps_multiplier);
    let average_damage = dps(|p| p.average_damage);
    // TotalDPS de cada passe usa a velocidade já combinada (`globalOutput.Speed`).
    let total_dps = if both {
        (results[0].average_damage * results[0].dps_multiplier + results[1].average_damage * results[1].dps_multiplier) * rate
            * quantity
            / if combines { 1.0 } else { 2.0 }
    } else {
        main.average_damage * rate * main.dps_multiplier * quantity
    };
    let crit_chance = if combines {
        results[0].crit_chance + results[1].crit_chance - results[0].crit_chance * results[1].crit_chance / 100.0
    } else {
        avg(|p| p.crit_chance)
    };
    if let (Some(ct), false) = (main.channel_time, both) {
        out.set(stat!("ChannelTime"), ct);
        out.set(stat!("ChannelSpeed"), speed);
    }
    out.set(stat!("Speed"), speed);
    out.set(stat!("Time"), if speed == 0.0 { 0.0 } else { 1.0 / speed });
    if trigger_rate.is_some() && speed > 0.0 {
        out.set(stat!("TriggerTime"), 1.0 / speed);
    }
    out.set(stat!("HitChance"), avg(|p| p.hit_chance));
    out.set(stat!("AccuracyHitChance"), avg(|p| p.accuracy_hit_chance));
    out.set(stat!("PreEffectiveCritChance"), avg(|p| p.pre_crit));
    out.set(stat!("PreBifurcateCritChance"), avg(|p| p.pre_bifurcate));
    // combineStat("CritBifurcates", "AVERAGE"): com as duas mãos, a média (mão sem o campo conta 0).
    if both && (results[0].crit_bifurcates.is_some() || results[1].crit_bifurcates.is_some()) {
        out.set(stat!("CritBifurcates"), (results[0].crit_bifurcates.unwrap_or(0.0) + results[1].crit_bifurcates.unwrap_or(0.0)) / 2.0);
    } else if let Some(b) = results[0].crit_bifurcates {
        out.set(stat!("CritBifurcates"), b);
    }
    out.set(stat!("CritChance"), crit_chance);
    out.set(stat!("CritMultiplier"), avg(|p| p.crit_multiplier));
    out.set(stat!("DpsMultiplier"), dps_multiplier);
    out.set(stat!("AverageDamage"), average_damage);
    out.set(stat!("TotalDPS"), total_dps);
    // `AverageBurstHits`/`AverageBurstDamage` das skills cujo `preDamageFunc` escreve `averageBurstHits`.
    if let Some((hits, damage)) = crate::predamage::burst(&ctx, &skill_cfg, &nil_cfg, skill, results[results.len() - 1].average_damage) {
        out.set(stat!("AverageBurstHits"), hits);
        out.set(stat!("AverageBurstDamage"), damage);
    }
    // `skillFlags.DotCanStack` (CalcOffence.lua, dano ao longo do tempo da skill): o Full DPS lê para contar o
    // `TotalDot` uma vez por cópia da skill (`fulldps.rs`). Não é campo da saída do PoB.
    if ctx.flag(&nil_cfg, stat!("DotCanStack")) {
        out.set(stat!("SkillFlag.DotCanStack"), 1.0);
    }
    if is_attack {
        // `output.MainHand` / `output.OffHand` do PoB: os campos de cada passe, na tabela da sua mão (`hands.rs`).
        for (p, (_, _, cond)) in results.iter().zip(&passes) {
            let hand = if *cond == Some(stat!("OffHandAttack")) { crate::hands::Hand::Off } else { crate::hands::Hand::Main };
            crate::hands::write(&mut out, hand, p, rate, quantity);
        }
    }
    // Gancho da parte Gatilhos: `<Tipo>StoredCritAvg` / `<Tipo>StoredCombinedAvg` (a energia das meta gems os lê).
    let off_hands: Vec<bool> = passes.iter().map(|(_, _, cond)| *cond == Some(stat!("OffHandAttack"))).collect();
    crate::trigger::write_stored(&ctx, &skill_cfg, skill, is_attack, &results, &off_hands, &mut out);
    if !is_attack {
        // Campos que o PoB só tem por passe: em ataque ficam em `MainHand`/`OffHand` e não são escritos aqui.
        out.set(stat!("Accuracy"), main.accuracy);
        out.set(stat!("CritEffect"), main.crit_effect);
        out.set(stat!("AverageHit"), main.average_hit);
        for i in 0..5 {
            out.set(t[i].min_base, main.min_base[i]);
            out.set(t[i].max_base, main.max_base[i]);
            out.set(t[i].min, main.min[i]);
            out.set(t[i].max, main.max[i]);
            out.set(t[i].hit_average, main.hit_avg[i]);
            out.set(t[i].crit_min, main.crit_min[i]);
            out.set(t[i].crit_max, main.crit_max[i]);
            out.set(t[i].crit_average, main.crit_avg[i]);
            if let Some(e) = main.eff_mult[i] {
                out.set(t[i].eff_mult, e);
            }
        }
    }
    crate::cost::write_per_second(&ctx, &skill_cfg, skill, &mut out);
    // Ailments, dano ao longo do tempo e DPS combinado.
    let pass_in: Vec<crate::ailment::PassIn> = results
        .iter()
        .zip(&passes)
        .zip(&pass_conds)
        .map(|((p, (_, flags, _)), (conds_hit, conds_crit))| crate::ailment::PassIn { p, flags, conds_hit, conds_crit })
        .collect();
    let timing = crate::ailment::Timing { speed, hit_speed, show_average };
    // Área, projéteis, alcance, leech e afins (`extras.rs`): campos que não entram na conta do dano.
    crate::extras::write(&crate::extras::In { ctx: &ctx, skill_cfg: &skill_cfg, skill, passes: &pass_in, is_attack, combines, timing: &timing }, &mut out);
    crate::ailment::run(&ctx, skill, base_conds, &pass_in, is_attack, cd, combines, timing, &mut out);
    // Registro de leitura (acréscimo da parte Núcleo): modificador da lista da skill cujo stat o cálculo inteiro
    // não consultou. Só no cálculo completo: as saídas antecipadas acima já dizem o que ficou de fora.
    for u in calc_core::readlog::unread_lines(&skill.mods, &format!(" [skill {}]", skill.name)) {
        out.unmodelled.push((u.source, u.what));
    }
    out
}

/// calcs.actionSpeedMod (PoB Modules/CalcPerform.lua), sem os limites de Temporal Chains.
fn action_speed_of(env: &Env, actor: ActorId) -> f64 {
    (1.0 + env.sum(actor, stat!("ActionSpeed"), ModKind::Inc) / 100.0).max(0.0)
}

/// Skills da `configTable` de CalcTriggers.lua: a taxa de uso vem da skill que as dispara.
const TRIGGER_CONFIG: &[&str] = &[
    "PlagueBearerNovaPlayer",
    "ElementalExpressionTriggeredPlayer",
    "ElementalStormPlayer",
    "HollowResonancePlayer",
    "RainOfBladesTriggeredPlayer",
    "UniqueBreachLightningBoltPlayer",
    "UniqueDuskVigilTriggeredBlazingClusterPlayer",
    "UniqueEarthboundTriggeredSparkPlayer",
    "TriggeredManaFlarePlayer",
    "TriggeredManaFlareAttackPlayer",
    "TriggeredBloodNovaPlayer",
    "DoomBlastPlayer",
    "DoomBlastPlayerTwo",
    "ChaosFrogExplosionPlayer",
    "TriggeredDecayingHexPlayer",
    "TriggeredCorruptingCryPlayer",
    "TriggeredCorruptingCryTwoPlayer",
    "TriggeredCorruptingCryThreePlayer",
    "TriggeredFieryDeathPlayer",
    "TriggeredLightningDetonateDeadPlayer",
    "TriggeredSupportFrozenSpiteIceFragmentPlayer",
    "TriggeredBoneShrapnelPlayer",
    "TriggeredVolcanicEruptionPlayer",
    "TriggeredFanTheFlamesPlayer",
    "TriggeredFanTheFlamesPlayerTwo",
    "TriggeredFanTheFlamesSpellPlayer",
    "TriggeredFanTheFlamesSpellPlayerTwo",
    "TriggeredBrambleslamPlayer",
    "TriggeredCraterPlayer",
];

/// O PoB lê a evasão do inimigo sem `cfg` (`calcLib.val(enemyDB, "Evasion")`): mesmas condições, sem flags.
fn skill_cfg_nil<'a>(cfg: &'a Cfg<'a>) -> Cfg<'a> {
    static EMPTY: std::sync::OnceLock<HashSet<String>> = std::sync::OnceLock::new();
    let empty = EMPTY.get_or_init(HashSet::default);
    Cfg { conds: cfg.conds, types: empty, flags: empty, keywords: empty }
}
