//! Campos de `calcs.offence` (PoB `Modules/CalcOffence.lua`) que não entram na conta do dano: quebra de armadura,
//! alcance, área, projéteis e cadeias, leech, ganho por hit, knockback e velocidade de movimento ao usar a skill.
//! Cada um é escrito com o nome de campo do PoB. O que o PoB muda no meio do cálculo por um caminho que o motor não
//! porta (warcries, repetições, conversões de leech) fica sem escrever, com aviso. Path of Building Community, MIT.
use crate::ailment::{PassIn, Timing};
use crate::calc::SkillOutput;
use crate::db::{round, Cfg, Ctx};
use crate::skill::ActiveSkill;
use calc_core::{stat, ActorId, Env, Mod, ModKind, Module, StatId};
use calc_core::fast::FastSet as HashSet;

/// O que os extras precisam do cálculo do hit.
pub(crate) struct In<'a> {
    pub ctx: &'a Ctx<'a>,
    pub skill_cfg: &'a Cfg<'a>,
    pub skill: &'a ActiveSkill,
    pub passes: &'a [PassIn<'a>],
    pub is_attack: bool,
    /// `skillData.combinesHitsWhenDualWielding` com as duas mãos batendo.
    pub combines: bool,
    pub timing: &'a Timing,
}

impl<'a> In<'a> {
    pub fn both(&self) -> bool {
        self.passes.len() == 2
    }
    /// `cfg` sem flags, tipos nem palavras-chave (`skillModList:Flag(nil, ...)`).
    pub fn nil(&self) -> Cfg<'a> {
        static EMPTY: std::sync::OnceLock<HashSet<String>> = std::sync::OnceLock::new();
        let empty = EMPTY.get_or_init(HashSet::default);
        Cfg { conds: self.skill_cfg.conds, types: empty, flags: empty, keywords: empty }
    }
    /// `calcLib.val(skillModList, name, cfg)`.
    pub fn val(&self, cfg: &Cfg, s: StatId) -> f64 {
        let b = self.ctx.base(cfg, &[s]);
        if b != 0.0 {
            b * self.ctx.modf(cfg, &[s])
        } else {
            0.0
        }
    }
    /// `combineStat(stat, "DPS")` de um valor por mão.
    pub fn combine_dps(&self, v: &[f64]) -> f64 {
        if self.both() {
            (v[0] + v[1]) / if self.combines { 1.0 } else { 2.0 }
        } else {
            v[0]
        }
    }
    /// `combineStat(stat, "AVERAGE")`.
    pub fn combine_avg(&self, v: &[f64]) -> f64 {
        if self.both() {
            (v[0] + v[1]) / 2.0
        } else {
            v[0]
        }
    }
}

/// Stats cujo leitor é o cálculo do hit ou dos ailments e que esse cálculo, como o do PoB, só consulta quando o
/// caminho existe (tipo de dano com base, skill com hit de verdade). Com o cálculo completo eles foram lidos por
/// quem devia; a condição é que não valeu (CONTRATO, "Registro de leitura": condição que não valeu não é "não
/// usado"). Motivo por grupo:
/// - `<Tipo>Damage` e `ElementalDamage`: `calcDamage` volta 0 antes de ler quando o tipo não tem dano base;
/// - `AilmentMagnitude`, `CannotChill`/`CannotFreeze`/`CannotShock`/`CannotElectrocute`: lidos no bloco de ailments
///   (`"Cannot"..ailment`), que o PoB encurta em skill sem hit ou de hit simulado (`fakeHit`);
/// - penetração: lida só no tipo que tem dano.
const READ_BY_HIT_CALC: &[&str] = &[
    "PhysicalDamage",
    "LightningDamage",
    "ColdDamage",
    "FireDamage",
    "ChaosDamage",
    "ElementalDamage",
    "AilmentMagnitude",
    "CannotChill",
    "CannotFreeze",
    "CannotShock",
    "CannotElectrocute",
    "LightningPenetration",
    "ColdPenetration",
    "FirePenetration",
    "ElementalPenetration",
    "ChaosPenetration",
];

/// Escreve os campos extras de uma skill calculada até o fim.
pub(crate) fn write(x: &In, out: &mut SkillOutput) {
    let (ctx, cfg, skill) = (x.ctx, x.skill_cfg, x.skill);
    // CalcOffence.lua, "Calculate armour break".
    out.set(stat!("ArmourBreakPerHit"), x.val(cfg, stat!("ArmourBreakPerHit")));

    crate::extras_proj::chain(x, out);
    crate::extras_proj::projectiles(x, out);
    let ranges = crate::extras_proj::melee(x, out);
    crate::extras_area::write(x, ranges, out);
    crate::extras_leech::write(x, out);

    // CalcOffence.lua, "Calculate knockback chance/distance" (bloco de ailments, por passe: em ataque fica só em
    // MainHand/OffHand).
    if !x.is_attack {
        let p = &x.passes[0];
        let hit_cfg = Cfg { conds: p.conds_hit, types: &skill.types, flags: p.flags, keywords: &skill.keywords };
        let on = if ctx.flag(&hit_cfg, stat!("Knockback")) { 100.0 } else { 0.0 };
        let chance = (on + ctx.enemy_sum(&x.nil(), ModKind::Base, &[stat!("SelfKnockbackChance")])).min(100.0);
        out.set(stat!("KnockbackChanceOnHit"), on);
        out.set(stat!("KnockbackChanceOnCrit"), on);
        out.set(stat!("KnockbackChance"), chance);
        if chance > 0.0 {
            out.set(stat!("KnockbackDistance"), round(4.0 * ctx.modf(&hit_cfg, &[stat!("EnemyKnockbackDistance")])));
        }
    }

    // CalcOffence.lua, depois de HitTime/HitSpeed: velocidade de movimento ao usar a skill.
    if skill.has_type("UsableWhileMoving") {
        let penalty = stat!("MovementSpeedPenalty");
        let penalty_mod = ctx.over(cfg, penalty).unwrap_or_else(|| ctx.modf(cfg, &[penalty])).max(0.0);
        let base = ctx.modf(cfg, &[stat!("SkillMovementSpeed")]);
        let total = (1.0 - base) * penalty_mod;
        out.set(stat!("MovementSpeedWhileUsingSkillPercent"), (1.0 - total) * 100.0);
        // `output.MovementSpeedMod` é da Defesa (`movement`), que no PoB já rodou.
        match ctx.output.get(&stat!("MovementSpeedMod")) {
            Some(m) => out.set(stat!("MovementSpeedWhileUsingSkill"), (1.0 - total) * m),
            None => out.note("Skill", "MovementSpeedWhileUsingSkill não escrito: MovementSpeedMod ainda não existe na saída do ator"),
        }
    }

    for name in READ_BY_HIT_CALC {
        let id = StatId::of(name);
        skill.mods.mark_read(id);
        ctx.actor_mods.mark_read(id);
    }
    // Stats da própria skill com leitor acima, que o PoB só consulta conforme a arma ou o tipo da skill
    // (alcance desarmado com arma na mão, velocidade ao usar skill sem `UsableWhileMoving`, Seal de área sem área).
    for name in ["UnarmedRange", "UnarmedRangeMetre", "SkillMovementSpeed", "MovementSpeedPenalty", "AreaSeal", "SealRepeatPenalty"] {
        skill.mods.mark_read(StatId::of(name));
    }
}

/// Inerentes do jogador que só estes campos leem (PoB `Modules/CalcSetup.lua`, `calcs.initEnv`).
pub struct Extras;

impl Module for Extras {
    fn name(&self) -> &'static str {
        "offence-extras"
    }
    fn writes(&self) -> &'static [&'static str] {
        &[]
    }
    fn setup(&self, env: &mut Env) {
        // `modDB:NewMod("ProjectileCount", "BASE", 1, "Base")`. Os minions recebem o deles em `calc-minion`.
        env.add_mod(env.player, Mod::new(stat!("ProjectileCount"), ModKind::Base, 1.0, "Base"));
    }
    fn run(&self, _env: &mut Env, _actor: ActorId) {}
}
