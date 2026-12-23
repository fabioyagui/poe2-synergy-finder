//! Base do personagem: atributos e reservas (Life, Mana). Serve de exemplo de módulo para as outras partes.
use calc_core::{stat, ActorId, Env, Module};

/// Arredonda como o PoB (`round`): metade para cima.
fn round(v: f64) -> f64 {
    (v + 0.5).floor()
}

struct Attributes;

impl Module for Attributes {
    fn name(&self) -> &'static str {
        "attributes"
    }
    fn writes(&self) -> &'static [&'static str] {
        &["Str", "Dex", "Int"]
    }
    fn run(&self, env: &mut Env, actor: ActorId) {
        for s in [stat!("Str"), stat!("Dex"), stat!("Int")] {
            let v = round(env.total(actor, s));
            env.set(actor, s, v);
        }
        // Travas dos bônus inerentes de atributo (PoB CalcPerform.lua, "Add attribute bonuses"): a flag do
        // banco vira condição do ator, e os modificadores inerentes de character.json dependem dela.
        for f in [
            stat!("NoAttributeBonuses"),
            stat!("NoStrengthAttributeBonuses"),
            stat!("NoStrBonusToLife"),
            stat!("HalvesLifeFromStrength"),
            stat!("NoIntelligenceAttributeBonuses"),
            stat!("NoIntBonusToMana"),
            stat!("DoubledInherentAttributeBonuses"),
        ] {
            if env.flag(actor, f) {
                env.actor_mut(actor).conditions.insert(f);
            }
        }
    }
}

struct Pools;

impl Module for Pools {
    fn name(&self) -> &'static str {
        "pools"
    }
    fn reads(&self) -> &'static [&'static str] {
        &["Str", "Dex", "Int"]
    }
    fn writes(&self) -> &'static [&'static str] {
        &["Life", "Mana"]
    }
    fn run(&self, env: &mut Env, actor: ActorId) {
        for s in [stat!("Life"), stat!("Mana")] {
            let v = round(env.total(actor, s)).max(1.0);
            env.set(actor, s, v);
        }
    }
}

pub fn modules() -> Vec<Box<dyn Module>> {
    vec![Box::new(Attributes), Box::new(Pools)]
}
