//! O custo da skill como saída do ator **durante** o cálculo do dano.
//!
//! No PoB o custo é escrito em `output` (CalcOffence.lua, "Calculate costs") antes do dano, e as tags que leem a
//! saída o enxergam: `{ type = "StatThreshold", statList = { "LifeCost", "LifePerSecondCost" }, threshold = 1 }`
//! ("with Spells that cost Life", ModParser.lua). `calc_skill` não escreve no ambiente, então a consulta precisa de
//! uma cópia da saída do ator com o que a skill já escreveu.
//!
//! `statList` num limiar é a **soma** das saídas (Classes/ModStore.lua, EvalMod, "StatThreshold"). O `Cond` do
//! motor lê uma saída só; a soma vai numa saída própria, `StatSum:<a>+<b>`, que o statmap cita
//! (`gamedata/<versão>/statmap_custo.json`, gerado por `tools/predamage/build_statmap_custo.py`).
use crate::SkillOutput;
use calc_core::{StatId, stat};

/// Somas de saídas que algum limiar com `statList` lê (hoje uma só no `ModCache.lua` do PoB 0.27.0).
fn sums() -> [(StatId, [StatId; 2]); 1] {
    [(stat!("StatSum:LifeCost+LifePerSecondCost"), [stat!("LifeCost"), stat!("LifePerSecondCost")])]
}

/// Escreve as somas na saída da skill e devolve a saída do ator com tudo o que a skill escreveu até aqui (custo).
pub(crate) fn output_with_costs(actor_output: &calc_core::fast::FastMap<StatId, f64>, out: &mut SkillOutput) -> calc_core::fast::FastMap<StatId, f64> {
    for (sum, parts) in sums() {
        // Saída que a skill não escreveu vale 0, como `output[stat] or 0` em `ModStoreClass:GetStat`.
        let v: f64 = parts.iter().map(|p| out.get(*p).unwrap_or(0.0)).sum();
        out.set(sum, v);
    }
    let mut merged = actor_output.clone();
    merged.extend(out.output.iter().map(|(k, v)| (*k, *v)));
    merged
}
