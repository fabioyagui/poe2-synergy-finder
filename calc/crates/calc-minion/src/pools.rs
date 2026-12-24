//! Atributos, Life e Mana de um minion, e os números do bando.
use crate::{LIFE_UNKNOWN, MANA_UNKNOWN, SUMMON_TYPE};
use calc_core::{stat, ActorId, ActorKind, Cond, Env, Mod, ModKind, Module, StatId, Target};

/// `round` do PoB (`Modules/Common.lua`): metade para cima.
pub fn round(v: f64) -> f64 {
    (v + 0.5).floor()
}

/// `modDB:More`: o PoB arredonda o produto a 2 casas (`ModDB:MoreInternal`).
fn more(env: &Env, a: ActorId, s: StatId) -> f64 {
    (env.more(a, s) * 100.0 + 0.5).floor() / 100.0
}

/// Stat do minion com a quantidade que a skill que o invoca dá (soma dos stats de limite dela).
pub const LIMIT_FROM_SKILL: &str = "MinionLimitFromSkill";
/// Prefixo do stat-marca que diz o nome do limite do monstro no PoB (`MinionLimitStat:ActiveSkeletonLimit`).
pub const LIMIT_STAT: &str = "MinionLimitStat:";
/// Stat do minion: quantas cópias da gem estão ativas (`count`), só em skill `MultipleReservation`.
/// Prefixo do `per` que conta no dono (`tools/minion/build_statmap.py`, `inner_mod`).
const OWNER: &str = "Owner:";
pub const GEM_COUNT: &str = "MinionGemCount";
/// Saída que marca o minion como pronto: todo módulo que roda em minion a lê, para rodar depois de `Ready`.
pub const READY: &str = "MinionReady";

/// Primeiro módulo a rodar num minion. Traz do dono os modificadores para minions (`MinionModifier` do PoB,
/// `addMinionModifiers` em `Modules/CalcPerform.lua`) e fecha a quantidade. Fica no `run`, não no `setup`, para
/// enxergar o que os outros `setup` puseram no dono (itens, skills).
pub struct Ready;

impl Module for Ready {
    fn name(&self) -> &'static str {
        "minion-ready"
    }
    fn writes(&self) -> &'static [&'static str] {
        &[READY]
    }
    fn applies_to(&self, kind: ActorKind) -> bool {
        kind == ActorKind::Minion
    }
    fn run(&self, env: &mut Env, a: ActorId) {
        let Some(owner) = env.actor(a).parent else { return };
        // As condições (`when`) passam a ser avaliadas no minion; `SummonSkillType:<tipo>` já está ligada nele.
        let given: Vec<Mod> = env.actor(owner).mods.for_target(Target::Minion).cloned().collect();
        for mut m in given {
            m.target = Target::Own;
            env.add_mod(a, m);
        }
        // Unholy Might no minion ("Minions have Unholy Might"): `doActorMisc` (Modules/CalcPerform.lua,
        // "if modDB:Flag(nil, "UnholyMight")") roda também no minion: ganha 30% do dano como Chaos extra, vezes o
        // efeito de buff nele (`BuffEffectOnSelf`). A magnitude por `Multiplier:UnholyMightMagnitude` vale 100 de base;
        // quem a aumenta ("increased magnitude of Unholy Might buffs you grant") não está portado e fica anotado.
        let unholy = StatId::of("Condition:UnholyMight");
        if env.flag(a, unholy) || env.actor(a).conditions.contains(&unholy) {
            let magnitude = StatId::of("Multiplier:UnholyMightMagnitude");
            if env.sum(a, magnitude, ModKind::Base) != 0.0 || env.sum(a, magnitude, ModKind::Inc) != 0.0 {
                env.note_unmodelled("Minion", "Unholy Might com magnitude alterada (Multiplier:UnholyMightMagnitude): ganho como Chaos não aplicado");
            } else {
                let effect = 1.0 + env.sum(a, StatId::of("BuffEffectOnSelf"), ModKind::Inc) / 100.0;
                env.add_mod(a, Mod::new(StatId::of("DamageGainAsChaos"), ModKind::Base, 30.0 * effect, "Unholy Might"));
            }
        }
        // Onslaught no minion (`doActorMisc`, "if modDB:Flag(nil, "Onslaught")"): 20% increased Attack, Cast e Warcry
        // Speed e 10% increased Movement Speed, vezes o efeito (`floor(10 x (1 + inc))`, dobrado nas três primeiras).
        // Quem liga: a config `minionBuffOnslaught` ("Do your minions have Onslaught?") ou um modificador dos minions.
        let onslaught = StatId::of("Condition:Onslaught");
        let asked = env.build.config.get("minionBuffOnslaught").and_then(|v| v.as_bool()).unwrap_or(false);
        let given = env.flag(a, onslaught);
        if env.flag(a, stat!("Onslaught")) || given || asked {
            env.actor_mut(a).conditions.insert(stat!("Onslaught"));
            let inc = env.sum(a, StatId::of("OnslaughtEffect"), ModKind::Inc) + env.sum(a, StatId::of("BuffEffectOnSelf"), ModKind::Inc);
            let effect = (10.0 * (1.0 + inc / 100.0)).floor();
            for flag in ["Attack", "Cast"] {
                let mut m = Mod::new(stat!("Speed"), ModKind::Inc, 2.0 * effect, "Onslaught");
                m.when = vec![Cond::ModFlag(flag.to_string())];
                env.add_mod(a, m);
            }
            env.add_mod(a, Mod::new(StatId::of("WarcrySpeed"), ModKind::Inc, 2.0 * effect, "Onslaught"));
            env.add_mod(a, Mod::new(stat!("MovementSpeed"), ModKind::Inc, effect, "Onslaught"));
        }
        // Contador do dono (`actor = "player"` / `actor = "parent"` nas tags `Multiplier` e `PerStat` do PoB: "per Idol
        // in your Equipment", "Every Rage also grants you ...", "1% attack speed per N player Dexterity"): o `per` lê a
        // saída de quem tem o mod, então o valor do dono é copiado para a saída do minion com o prefixo `Owner:`. Sem
        // o contador calculado no dono a linha vale 0 e fica anotada.
        let wanted: Vec<(String, String, String)> = {
            let db = &env.actor(a).mods;
            let mut list: Vec<(String, String, String)> = db.stats().flat_map(|s| db.peek(s).iter())
                .filter_map(|m| m.per.as_ref().map(|p| (p.stat.name(), m.stat.name(), m.source.clone())))
                .filter(|(per, _, _)| per.starts_with(OWNER))
                .collect();
            list.sort();
            list.dedup_by(|x, y| x.0 == y.0);
            list
        };
        for (name, stat, source) in wanted {
            let of_owner = &name[OWNER.len()..];
            let id = StatId::of(of_owner);
            match env.get(owner, id) {
                Some(v) => env.set(a, StatId::of(&name), v),
                // Contador (`Multiplier:<X>`) que nenhum módulo gravou no dono: vale a soma dos `Base` dele no banco do
                // dono, zero se não há nenhum. É o `GetMultiplier` do PoB (soma os mods `Multiplier:<X>` do ator) e a
                // mesma regra que o núcleo usa no `per` do próprio ator. Ex.: "per Idol in your Equipment" sem ídolo
                // nenhum no equipamento do dono vale 0 no PoB, não é falta de cálculo.
                None if of_owner.starts_with("Multiplier:") => {
                    let v = env.sum(owner, id, ModKind::Base);
                    env.set(a, StatId::of(&name), v);
                }
                None => env.note_unmodelled(&source, &format!("{stat}: o dono não tem {of_owner} calculado; a linha vale 0")),
            }
        }
        // `doActorMisc` (Modules/CalcPerform.lua): "Gigantic" (Hulking Minions) dá 20% more Life e 20% more Damage.
        if env.flag(a, StatId::of("Gigantic")) {
            env.add_mod(a, Mod::new(stat!("Life"), ModKind::More, 20.0, "Gigantic"));
            env.add_mod(a, Mod::new(stat!("Damage"), ModKind::More, 20.0, "Gigantic"));
        }
        // Quantidade. `output.ActiveMinionLimit` do PoB (Modules/CalcOffence.lua, "Calculate skill type stats"):
        // `floor(Override(limite) or val(skillModList, limite) + val(skillModList, "ActiveMinionLimit"))`, com o limite
        // do monstro (`minionData.limit`); `val` = base × (1 + inc) × more. Skill `MultipleReservation` (esqueletos,
        // espectros) não tem stat de limite: cada cópia ativa da gem (`count`) é um minion.
        let limit: Option<String> = env.actor(a).mods.stats().map(|s| s.text()).find(|n| n.starts_with(LIMIT_STAT)).map(str::to_string);
        let copies = env.sum(a, StatId::of(GEM_COUNT), ModKind::Base);
        let mut count = 0.0;
        if let Some(name) = &limit {
            let limit = StatId::of(&name[LIMIT_STAT.len()..]);
            let _ = env.flag(a, StatId::of(name));
            let q = env.query(owner);
            let db = &env.actor(owner).mods;
            let val = |stat: StatId, extra: f64| (db.sum(stat, ModKind::Base, &q) + extra) * (1.0 + db.sum(stat, ModKind::Inc, &q) / 100.0) * db.more(stat, &q);
            let total = match db.override_value(limit, &q) {
                Some(v) => v,
                None => val(limit, env.sum(a, StatId::of(LIMIT_FROM_SKILL), ModKind::Base)) + val(stat!("ActiveMinionLimit"), 0.0),
            };
            count = total.floor();
            env.set(owner, stat!("ActiveMinionLimit"), count);
        }
        if count < 1.0 && copies >= 1.0 {
            count = copies;
        }
        if count >= 1.0 {
            env.actor_mut(a).count = count as u32;
        } else if let Some(name) = &limit {
            let who = env.actor(a).name.clone();
            env.note_unmodelled("Minion", &format!("quantidade de {who}: nenhum stat lido dá {}; contado 1", &name[LIMIT_STAT.len()..]));
        }
        env.set(a, StatId::of(READY), 1.0);
    }
}

pub struct MinionPools;

impl Module for MinionPools {
    fn name(&self) -> &'static str {
        "minion-pools"
    }
    fn reads(&self) -> &'static [&'static str] {
        &[READY]
    }
    fn writes(&self) -> &'static [&'static str] {
        &["Str", "Dex", "Int", "Life", "Mana", "Toughness"]
    }
    fn applies_to(&self, kind: ActorKind) -> bool {
        kind == ActorKind::Minion
    }
    fn run(&self, env: &mut Env, a: ActorId) {
        // Atributos que o dono empresta (`initMinionModDB`, fim: "StrengthAddedToMinions"...). O jogador já foi
        // calculado: o pipeline roda inimigo, jogador, minions.
        if let Some(owner) = env.actor(a).parent {
            let companion = env.actor(a).conditions.contains(&StatId::fmt(format_args!("{SUMMON_TYPE}Companion")));
            let gifts: [(&str, &str, f64, bool, &str); 5] = [
                ("StrengthAddedToMinions", "Str", 1.0, true, "Player"),
                ("StrengthAddedToCompanions", "Str", 1.0, companion, "Sturdy Ally"),
                ("HalfStrengthAddedToMinions", "Str", 0.5, true, "Player"),
                ("DexterityAddedToMinions", "Dex", 1.0, true, "Dead can Dance"),
                ("DexterityAddedToCompanions", "Dex", 1.0, companion, "Tandem Assault"),
            ];
            // Squire: "Companions gain your Strength/Dexterity" chegar a ele é hipótese (docs/squire.md). O teste no
            // jogo que a derrubar entra como `squireSturdyAlly: false` na config.
            let squire_off = env.get(a, StatId::of(crate::hooks::COMPANION)).is_some()
                && env.build.config.get("squireSturdyAlly").and_then(|v| v.as_bool()) == Some(false);
            for (flag, attr, mult, applies, source) in gifts {
                // A flag é consultada mesmo quando o minion não é Companion: o PoB também a lê e não a aplica
                // (`modDB:Flag(nil, "StrengthAddedToCompanions") and activeSkill.skillTypes[SkillType.Companion]`).
                if !env.flag(owner, StatId::of(flag)) || !applies {
                    continue;
                }
                if squire_off && flag.ends_with("AddedToCompanions") {
                    env.note_unmodelled("Squire: Config", &format!("{flag} não aplicado ao Squire (config squireSturdyAlly: false)"));
                    continue;
                }
                match env.get(owner, StatId::of(attr)) {
                    Some(v) => {
                        env.add_mod(a, Mod::new(StatId::of(attr), ModKind::Base, round(v * mult), source));
                        // Parcela à parte, para o detalhamento e para o caso do Squire.
                        let part = StatId::fmt(format_args!("{attr}FromOwner"));
                        let had = env.get(a, part).unwrap_or(0.0);
                        env.set(a, part, had + round(v * mult));
                    }
                    None => env.note_unmodelled("Minion", &format!("{flag}: o dono não tem {attr} calculado")),
                }
            }
        }
        for s in [stat!("Str"), stat!("Dex"), stat!("Int")] {
            let v = round(env.total(a, s));
            env.set(a, s, v);
        }

        // As travas do bônus inerente (Iron Will, Iron Grip...) chegam como mod Flag; `Cond::Flag` lê as condições do
        // ator, então viram condição antes da conta de Life e Mana.
        for lock in ["NoAttributeBonuses", "NoStrengthAttributeBonuses", "NoStrBonusToLife", "NoIntelligenceAttributeBonuses", "NoIntBonusToMana"] {
            let id = StatId::of(lock);
            if env.flag(a, id) {
                env.actor_mut(a).conditions.insert(id);
            }
        }
        // "Increases and Reductions to maximum Life instead apply to Toughness" (Summon Squire): os `inc` de Life
        // não entram na Life e vão para `Toughness`, em %, na proporção do stat da skill.
        let life = stat!("Life");
        let to_toughness = env.sum(a, stat!("LifeIncAppliesToToughness"), ModKind::Base);
        let mut inc = env.sum(a, life, ModKind::Inc);
        if to_toughness != 0.0 {
            env.set(a, stat!("Toughness"), inc * to_toughness / 100.0);
            inc = 0.0;
        }
        // Sem a base do monstro não há Life nem Mana: o campo não é escrito (não vira zero).
        let unknown = |env: &Env, c: &str| env.actor(a).conditions.contains(&StatId::of(c));
        let (no_life, no_mana) = (unknown(env, LIFE_UNKNOWN), unknown(env, MANA_UNKNOWN));
        // `calcs.doActorLifeManaSpirit` (Modules/CalcDefence.lua).
        if !no_life {
            let over = env.actor(a).mods.override_value(life, &env.query(a));
            let conv = [stat!("LifeConvertToEnergyShield"), stat!("LifeConvertToArmour"), stat!("LifeConvertToEvasion")]
                .iter()
                .map(|&s| env.sum(a, s, ModKind::Base))
                .sum::<f64>()
                .min(100.0);
            let v = over.unwrap_or_else(|| {
                let base = env.sum(a, life, ModKind::Base) * (1.0 - conv / 100.0) + env.sum(a, stat!("ExtraLife"), ModKind::Base);
                round(base * (1.0 + inc / 100.0) * more(env, a, life) + env.sum(a, stat!("LifeTotal"), ModKind::Base)).max(1.0)
            });
            env.set(a, life, v);
        }
        if !no_mana {
            let mana = stat!("Mana");
            let m = env.actor(a).mods.override_value(mana, &env.query(a)).unwrap_or_else(|| {
                let base = env.sum(a, mana, ModKind::Base);
                round(base * (1.0 + env.sum(a, mana, ModKind::Inc) / 100.0) * more(env, a, mana)).max(1.0)
            });
            env.set(a, mana, m);
        }
    }
}

/// Flags do dono que só fazem algo com um minion calculado (`initMinionModDB`, fim).
const GIFT_FLAGS: [&str; 5] =
    ["StrengthAddedToMinions", "StrengthAddedToCompanions", "HalfStrengthAddedToMinions", "DexterityAddedToMinions", "DexterityAddedToCompanions"];

/// O que a skill que invoca escreve na saída do **dono**. Porta de `Modules/CalcOffence.lua` (`calcs.offence`,
/// "if skillModList:Flag(skillCfg, "RevivingMinion")"): `MinionRevivalSpeed` = tempo de base (o `BaseReviveTime` da
/// skill, senão 15 s para Companion e 7,5 s para os outros: `data.misc.CompanionRevivalTimeBase` /
/// `MinionRevivalTimeBase`) dividido pelo modificador `MinionRevivalSpeed` ("Minions Revive N% faster").
/// Só existe quando a skill principal é a que invoca, como no PoB.
pub struct Owner;

impl Module for Owner {
    fn name(&self) -> &'static str {
        "minion-owner"
    }
    // Roda depois do cálculo da skill principal do jogador, para tirar da lista o aviso de `RevivingMinion` sem leitor.
    fn reads(&self) -> &'static [&'static str] {
        &["TotalDPS"]
    }
    fn writes(&self) -> &'static [&'static str] {
        &["MinionRevivalSpeed"]
    }
    fn applies_to(&self, kind: ActorKind) -> bool {
        kind == ActorKind::Player
    }
    fn run(&self, env: &mut Env, a: ActorId) {
        let data = std::sync::Arc::clone(&env.data);
        let build = std::sync::Arc::clone(&env.build);
        let revival = stat!("MinionRevivalSpeed");
        // `RevivingMinion` tem um leitor só no PoB, o passe da skill principal, portado aqui embaixo numa cópia da
        // skill. O aviso "lido e não usado" que o cálculo de cada skill deixou para essa flag sai: na principal ela
        // é usada aqui; nas outras o PoB também não a usa (o tempo de reviver só aparece para a skill escolhida).
        env.unmodelled.retain(|u| !(u.what.starts_with(calc_core::readlog::UNREAD) && u.what.contains(" [skill ") && u.what.contains("]: RevivingMinion (")));
        if env.minions.is_empty() {
            // Sem minion calculado estas linhas não têm para quem valer (no PoB também não mudam nada): não são
            // entrada ignorada. Mesma regra do núcleo para os modificadores com `target: minion`.
            for flag in GIFT_FLAGS {
                env.actor(a).mods.mark_read(StatId::of(flag));
            }
        }
        let Some(sm) = crate::summon::summoner(env, &data, &build) else {
            env.actor(a).mods.mark_read(revival);
            return;
        };
        let Some(group) = build.skills.get(sm.group as usize - 1) else { return };
        let active = calc_offence::build_active_skill(env, a, group, build.main.part.max(1));
        let conds = env.actor(a).conditions.clone();
        let time = {
            let ctx = calc_offence::db::Ctx::new(env, a, &active.mods);
            let cfg = calc_offence::db::Cfg { conds: &conds, types: &active.types, flags: &active.cfg_flags, keywords: &active.keywords };
            let speed = ctx.modf(&cfg, &[revival]);
            if !ctx.flag(&cfg, stat!("RevivingMinion")) {
                return;
            }
            let key = if active.has_type("CreatesCompanion") { "CompanionRevivalTimeBase" } else { "MinionRevivalTimeBase" };
            let base = ctx.over(&cfg, stat!("BaseReviveTime")).unwrap_or_else(|| calc_offence::db::misc(env, key, f64::NAN));
            (base, speed, key)
        };
        let (base, speed, key) = time;
        if base.is_nan() {
            env.note_unmodelled(&format!("Skill:{}", sm.skill.id), &format!("MinionRevivalSpeed: {key} fora de monster.json; campo não escrito"));
            return;
        }
        env.set(a, revival, base * (1.0 / speed));
    }
}

/// Números do bando, sempre separados do "por minion" que o PoB mostra: `PackCount` (quantos existem,
/// `Actor::count`), `PackTotalLife` e, quando o dano do minion foi calculado, `PackTotalDPS` (só hits) e
/// `PackCombinedDPS` (hits + DoT, como o `CombinedDPS` do PoB).
pub struct Pack;

impl Module for Pack {
    fn name(&self) -> &'static str {
        "minion-pack"
    }
    fn reads(&self) -> &'static [&'static str] {
        &["Life", "TotalDPS", "CombinedDPS"]
    }
    fn writes(&self) -> &'static [&'static str] {
        &["PackCount", "PackTotalLife", "PackTotalDPS", "PackCombinedDPS"]
    }
    fn applies_to(&self, kind: ActorKind) -> bool {
        kind == ActorKind::Minion
    }
    fn run(&self, env: &mut Env, a: ActorId) {
        let count = env.actor(a).count as f64;
        env.set(a, stat!("PackCount"), count);
        if let Some(life) = env.get(a, stat!("Life")) {
            env.set(a, stat!("PackTotalLife"), life * count);
        }
        if let Some(dps) = env.get(a, stat!("TotalDPS")) {
            env.set(a, stat!("PackTotalDPS"), dps * count);
        }
        // O mesmo com DoT, ailments, cull e reserva: `CombinedDPS` do PoB (por minion) x quantidade.
        if let Some(dps) = env.get(a, stat!("CombinedDPS")) {
            env.set(a, stat!("PackCombinedDPS"), dps * count);
        }
    }
}
