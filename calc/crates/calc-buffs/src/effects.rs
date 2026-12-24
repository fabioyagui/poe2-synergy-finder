//! Efeitos que o PoB liga no fim da montagem dos buffs, fora da `buffList` das skills (parte Buffs 2):
//! Warcry Power, Valour do banner plantado, Arcane Surge e Blind.
//! Portado do PoB 0.27.0 (Path of Building Community, licença MIT):
//! - `Modules/CalcPerform.lua`, `calcs.perform`: "Banners" (`Multiplier:BannerValour`) e `output.WarcryPower`;
//! - `Modules/CalcPerform.lua`, `doActorMisc`: Blind (`Accuracy` e `Evasion` more em quem está cego);
//! - `Modules/CalcDefence.lua`, `calcs.defence`: Arcane Surge ("Stormweaver's Force of Will ...") e `BlindEffectMod`.
use calc_core::{stat, ActorId, Cond, Env, Mod, ModKind, StatId};

/// Condição do ator: ligada direto ou por um modificador FLAG `Condition:<nome>` (`ModDB:GetCondition`).
pub fn has_cond(env: &Env, actor: ActorId, name: &str) -> bool {
    env.flag(actor, StatId::fmt(format_args!("Condition:{name}"))) || env.actor(actor).conditions.contains(&StatId::of(name))
}

/// `modDB:Max(nil, stat)`: no motor um modificador MAX do PoB entra como `Override` e vale o maior (mesma regra da
/// parte Defesas, `calc_defence::db::max_mod`).
fn max_mod(env: &Env, actor: ActorId, stat: StatId) -> Option<f64> {
    let q = env.query(actor);
    let mut best: Option<f64> = None;
    for m in env.actor(actor).mods.list(stat) {
        if m.kind == ModKind::Override {
            if let Some(v) = q.value(m) {
                if v > best.unwrap_or(0.0) {
                    best = Some(v);
                }
            }
        }
    }
    best
}

fn override_of(env: &Env, actor: ActorId, stat: StatId) -> Option<f64> {
    let q = env.query(actor);
    env.actor(actor).mods.override_value(stat, &q)
}

/// O Warcry Power que os warcries contam: `modDB:Override(nil, "WarcryPower") or max(base × (1 + inc), mínimo)`
/// (a conta do trecho de Warcry de `calcs.perform` e de `calcs.offence`).
pub fn warcry_power(env: &Env, actor: ActorId) -> f64 {
    override_of(env, actor, stat!("WarcryPower")).unwrap_or_else(|| {
        let power = env.sum(actor, stat!("WarcryPower"), ModKind::Base) * (1.0 + env.sum(actor, stat!("WarcryPower"), ModKind::Inc) / 100.0);
        power.max(env.sum(actor, stat!("MinimumWarcryPower"), ModKind::Base))
    })
}

/// "Banners" e `output.WarcryPower` de `calcs.perform`. Roda antes de montar os buffs: a aura do banner lê
/// `Multiplier:BannerValour` e os warcries leem `WarcryPower`.
pub fn before_buffs(env: &mut Env, player: ActorId) {
    // CalcSetup.lua, `calcs.initModDB`: Valour máximo de base.
    env.add_mod(player, Mod::new(stat!("MaximumValour"), ModKind::Base, 50.0, "Base"));
    if has_cond(env, player, "BannerPlanted") {
        let max = env.sum(player, stat!("MaximumValour"), ModKind::Base);
        let stacks = env.sum(player, stat!("Multiplier:ValourStacks"), ModKind::Base);
        let valour = stacks.min(max);
        env.add_mod(player, Mod::new(stat!("Multiplier:BannerValour"), ModKind::Base, valour, "Base"));
        // O `per` do motor lê a saída do contador.
        env.set(player, stat!("Multiplier:BannerValour"), valour);
        env.actor(player).mods.mark_read(stat!("Multiplier:BannerValour"));
    }
    if env.flag(player, stat!("CryWolfMinimumPower")) && env.sum(player, stat!("WarcryPower"), ModKind::Base) < 10.0 {
        env.add_mod(player, Mod::new(stat!("WarcryPower"), ModKind::Override, 10.0, "Minimum Warcry Power from CryWolf"));
    }
    if env.flag(player, stat!("WarcryInfinitePower")) {
        env.add_mod(player, Mod::new(stat!("WarcryPower"), ModKind::Override, 999999.0, "Warcries have infinite power"));
    }
    let power = override_of(env, player, stat!("WarcryPower")).unwrap_or_else(|| env.sum(player, stat!("WarcryPower"), ModKind::Base));
    env.set(player, stat!("WarcryPower"), power);
    // `modDB.multipliers["WarcryPower"]`: contador lido por `Multiplier`/`PerStat` com `var = "WarcryPower"`.
    env.set(player, stat!("Multiplier:WarcryPower"), power);
}

/// Blind (`doActorMisc`): quem tem a flag `Blind` (o mod de base com a condição `Blinded`, CalcSetup.lua) perde 20%
/// de Accuracy e de Evasion, vezes o efeito do Blind. Vale para o jogador e para o inimigo.
fn blind(env: &mut Env, actor: ActorId) -> bool {
    if !(has_cond(env, actor, "Blinded") || env.flag(actor, stat!("Blind"))) {
        return false;
    }
    if env.flag(actor, stat!("CannotBeBlinded")) {
        return true;
    }
    if !env.flag(actor, stat!("IgnoreBlindHitChance")) {
        let mut effect =
            1.0 + (env.sum(actor, stat!("BlindEffect"), ModKind::Inc) + env.sum(actor, stat!("BuffEffectOnSelf"), ModKind::Inc)) / 100.0;
        if let Some(over) = override_of(env, actor, stat!("BlindEffect")) {
            effect = effect.min(over / 100.0);
        }
        let base = if env.flag(actor, stat!("BlindEffectReversed")) { 20.0 } else { -20.0 };
        let value = (base * effect).floor();
        env.add_mod(actor, Mod::new(stat!("Accuracy"), ModKind::More, value, "Blind"));
        env.add_mod(actor, Mod::new(stat!("Evasion"), ModKind::More, value, "Blind"));
    }
    true
}

/// Depois de aplicar buffs e debuffs: Blind nos dois atores e Arcane Surge no jogador. As condições são as
/// conhecidas no `setup` (config, itens, árvore, buffs); `check_late` confere no `run`.
pub fn after_buffs(env: &mut Env, player: ActorId, enemy: ActorId) {
    blind(env, player);
    if blind(env, enemy) {
        // CalcDefence.lua: `output.BlindEffectMod = calcLib.mod(enemyDB, nil, "BlindEffect", "BuffEffectOnSelf") * 100`.
        let names = [stat!("BlindEffect"), stat!("BuffEffectOnSelf")];
        let inc: f64 = names.iter().map(|&s| env.sum(enemy, s, ModKind::Inc)).sum();
        let more: f64 = names.iter().map(|&s| env.more(enemy, s)).product();
        env.set(player, stat!("BlindEffectMod"), (1.0 + inc / 100.0) * more * 100.0);
    }
    if arcane_surge_on(env, player) {
        env.actor_mut(player).conditions.insert(stat!("AffectedByArcaneSurge"));
        let effect =
            1.0 + (env.sum(player, stat!("ArcaneSurgeEffect"), ModKind::Inc) + env.sum(player, stat!("BuffEffectOnSelf"), ModKind::Inc)) / 100.0;
        let regen = max_mod(env, player, stat!("ArcaneSurgeManaRegen")).unwrap_or(20.0) * effect;
        let target = if env.flag(player, stat!("ArcaneSurgeLifeRegen")) { stat!("LifeRegen") } else { stat!("ManaRegen") };
        env.add_mod(player, Mod::new(target, ModKind::More, regen, "Arcane Surge"));
        let speed = max_mod(env, player, stat!("ArcaneSurgeCastSpeed")).unwrap_or(15.0) * effect;
        let mut m = Mod::new(stat!("Speed"), ModKind::Inc, speed, "Arcane Surge");
        m.when.push(Cond::ModFlag("Cast".to_string()));
        env.add_mod(player, m);
        let damage = max_mod(env, player, stat!("ArcaneSurgeDamage")).unwrap_or(0.0);
        if damage != 0.0 {
            let mut m = Mod::new(stat!("Damage"), ModKind::More, damage * effect, "Arcane Surge");
            m.when.push(Cond::ModFlag("Spell".to_string()));
            env.add_mod(player, m);
        }
        // Marca para a parte Defesas (`recovery`) não avisar que o Arcane Surge ficou sem modelo, e para `check_late`.
        env.add_mod(player, Mod::new(stat!("ArcaneSurgeModelled"), ModKind::Flag, 1.0, "Buffs"));
        env.actor(player).mods.mark_read(stat!("ArcaneSurgeModelled"));
    }
}

fn arcane_surge_on(env: &Env, player: ActorId) -> bool {
    // A config do motor liga `Condition:<X>` direto na condição do ator (`ArcaneSurge`).
    env.actor(player).conditions.contains(&stat!("AffectedByArcaneSurge")) || has_cond(env, player, "ArcaneSurge")
}

/// No `run`: o que foi decidido no `setup` com as condições daquela hora continua valendo? Se uma condição que só
/// existe depois (limiar de um valor calculado, config da segunda passada) mudou a resposta, o efeito fica sem
/// modelo e o aviso diz qual.
pub fn check_late(env: &mut Env, player: ActorId) {
    let applied = env.flag(player, stat!("ArcaneSurgeModelled"));
    if !applied && arcane_surge_on(env, player) {
        env.note_unmodelled("Buffs", "Arcane Surge ligado por uma condição que só vale depois do setup: buff não aplicado");
    }
    for (actor, who) in [(player, "jogador"), (env.enemy, "inimigo")] {
        let on = has_cond(env, actor, "Blinded");
        let applied = env.actor(actor).mods.peek(stat!("Accuracy")).iter().any(|m| m.source == "Blind");
        if on && !applied && !env.flag(actor, stat!("CannotBeBlinded")) && !env.flag(actor, stat!("IgnoreBlindHitChance")) {
            env.note_unmodelled("Buffs", &format!("Blind no {who} ligado por uma condição que só vale depois do setup: não aplicado"));
        }
    }
}
