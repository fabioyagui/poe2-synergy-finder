//! Avisos de "não modelado" que são falsos para minions: o efeito entrou na conta por outro caminho, ou não tem a quem
//! valer. Roda depois do registro de leitura (`Env::note_unread`), porque cada passagem do motor por uma skill anota o
//! que ela mesma não leu, sem saber o que esta parte já entregou ao minion.
use crate::squire;
use calc_core::Env;
use calc_core::fast::FastSet as HashSet;
use std::sync::Arc;

pub fn tidy(env: &mut Env) {
    let data = Arc::clone(&env.data);
    let build = Arc::clone(&env.build);
    // Skill que invoca e supports dela: `summon::main_skill_minion` já entregou cada `MinionModifier` ao minion (o que
    // não coube tem aviso próprio, com outro texto). O `SupportedGemProperty` o PoB também não aplica às skills do
    // minion: o nível delas vem do nível dele.
    let mut given: HashSet<String> = HashSet::default();
    if !env.minions.is_empty() {
        if let Some(sm) = crate::summon::summoner(env, &data, &build) {
            given.insert(sm.skill.id.clone());
            given.extend(sm.supports.iter().map(|s| s.skill.id.clone()));
        }
    }
    let squire = env.minions.iter().any(|&a| squire::is_squire(env, a));
    env.unmodelled.retain(|u| {
        let Some((owner, id)) = u.source.rsplit_once("Skill:").or_else(|| u.source.strip_prefix("Skill:").map(|id| ("", id))) else { return true };
        let of_squire = squire && owner.starts_with(squire::PREFIX);
        let to_minion = u.what.ends_with(": MinionModifier (LIST)");
        let level = u.what.ends_with(": SupportedGemProperty (LIST)") && owner.starts_with("Minion:");
        if (to_minion && (given.contains(id) || of_squire)) || (level && given.contains(id)) {
            return false; // o Squire não invoca ninguém: um support dele que melhora minions não tem a quem valer
        }
        !(squire && id == squire::SKILL && squire::HANDLED.contains(&u.what.as_str()))
    });
}
