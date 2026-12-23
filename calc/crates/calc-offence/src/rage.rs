//! Rage do jogador. Porta do trecho de Rage de PoB `Modules/CalcPerform.lua` (`doActorMisc`): quantas cargas valem
//! (config `multiplierRage`, entre o mínimo e o máximo), o efeito e o `Damage` more que ele dá a ataques (ou a
//! spells com `Condition:RageSpellDamage`). Path of Building Community, licença MIT.
use calc_core::{stat, ActorId, Cond, Env, Mod, ModKind, StatId};

pub fn apply(env: &mut Env, actor: ActorId) {
    let can_gain = env.actor(actor).conditions.contains(&stat!("CanGainRage")) || env.flag(actor, stat!("Condition:CanGainRage"));
    if !can_gain && env.sum(actor, stat!("RageRegen"), ModKind::Base) <= 0.0 {
        return;
    }
    let modf = |env: &Env, s: StatId| (1.0 + env.sum(actor, s, ModKind::Inc) / 100.0) * env.more(actor, s);
    let max_stacks = env.sum(actor, stat!("MaximumRage"), ModKind::Base) * modf(env, stat!("MaximumRage"));
    let min_stacks = env.sum(actor, stat!("MinimumRage"), ModKind::Base).min(max_stacks);
    let configured = env.sum(actor, stat!("Multiplier:RageStack"), ModKind::Base);
    let stacks = configured.min(max_stacks).max(if min_stacks > 0.0 { min_stacks } else { 0.0 });
    let effect = {
        let q = env.query(actor);
        env.actor(actor).mods.override_value(stat!("RageEffect"), &q)
    }
    .unwrap_or_else(|| (stacks * modf(env, stat!("RageEffect"))).floor());
    env.set(actor, stat!("RageEffect"), effect);
    env.set(actor, stat!("Rage"), stacks);
    env.set(actor, stat!("MaximumRage"), max_stacks);
    // `Multiplier:<X>` vale pela saída do ator (o `per` dos modificadores lê dali).
    env.set(actor, stat!("Multiplier:RageEffect"), effect);
    env.set(actor, stat!("Multiplier:Rage"), stacks);
    env.add_mod(actor, Mod::new(stat!("Multiplier:RageEffect"), ModKind::Base, effect, "Base"));
    env.add_mod(actor, Mod::new(stat!("Multiplier:Rage"), ModKind::Base, stacks, "Base"));
    let spell = env.actor(actor).conditions.contains(&stat!("RageSpellDamage")) || env.flag(actor, stat!("Condition:RageSpellDamage"));
    if effect != 0.0 {
        let mut m = Mod::new(stat!("Damage"), ModKind::More, effect, "Rage");
        m.when.push(Cond::ModFlag(if spell { "Spell" } else { "Attack" }.to_string()));
        env.add_mod(actor, m);
    }
    if stacks == max_stacks {
        env.actor_mut(actor).conditions.insert(stat!("HaveMaximumRage"));
    }
    env.set(actor, stat!("InherentRageLossDelay"), 2.0 + env.sum(actor, stat!("InherentRageLossDelay"), ModKind::Base));
    let loss = if env.flag(actor, stat!("InherentRageLossIsPrevented")) {
        0.0
    } else {
        10.0 * (1.0 + env.sum(actor, stat!("InherentRageLoss"), ModKind::Inc) / 100.0)
    };
    env.set(actor, stat!("InherentRageLoss"), loss);
}
