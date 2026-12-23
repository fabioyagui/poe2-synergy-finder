//! Monta o ambiente inicial: jogador e inimigo com o que não depende de módulo nenhum.
use crate::{Actor, ActorKind, Build, Env, GameData, Mod, ModKind, StatId};
use std::collections::HashSet;
use std::sync::Arc;

fn base(stat: &str, value: f64, source: &str) -> Mod {
    Mod::new(StatId::of(stat), ModKind::Base, value, source)
}

/// Jogador com atributos da classe, constantes por nível, modificadores inerentes e os nós alocados.
/// Itens, skills e minions entram no `setup` dos módulos.
pub fn build_env(data: Arc<GameData>, build: Build) -> Result<Env, String> {
    let class = data.class(&build.class).ok_or_else(|| format!("classe desconhecida: {}", build.class))?.clone();
    let level = build.level as f64;
    let mut player = Actor::new(ActorKind::Player, &class.name, build.level);
    let constant = |key: &str| data.constant(key).ok_or_else(|| format!("character.json sem a constante {key}"));

    player.mods.extend([
        base("Str", class.base_str, "Base"),
        base("Dex", class.base_dex, "Base"),
        base("Int", class.base_int, "Base"),
        base("Life", constant("base_life")? + constant("life_per_level")? * level, "Base"),
        base("Mana", constant("base_mana")? + constant("mana_per_level")? * level, "Base"),
    ]);
    player.mods.extend(data.character.mods.iter().cloned());
    player.mods.extend(build.mods.iter().cloned());
    player.output.insert(StatId::of("Level"), level);

    let enemy_level = build.config.get("enemyLevel").and_then(|v| v.as_f64()).unwrap_or(level) as u32;
    let mut env = Env {
        data: data.clone(),
        build: Arc::new(build),
        actors: vec![player, Actor::new(ActorKind::Enemy, "Enemy", enemy_level)],
        player: crate::ActorId(0),
        enemy: crate::ActorId(1),
        minions: Vec::new(),
        skill_types: HashSet::new(),
        skill_flags: HashSet::new(),
        skill_keywords: HashSet::new(),
        unmodelled: Vec::new(),
        // Ligado por padrão; `CALC_NO_READLOG=1` desliga para buscas em massa (ou mude o campo depois de `build_env`).
        track_reads: std::env::var_os("CALC_NO_READLOG").is_none(),
    };

    // CalcSetup.lua, `buildModListForNodeList`: a soma dos "increased effect of Small Passive Skills" (Hulking Form)
    // de todos os nós alocados escala os modificadores dos nós pequenos.
    let small_effect = small_passive_effect(&data, &env.build);
    for id in env.build.passives.clone() {
        let source = format!("Tree:{id}");
        match data.passives.get(&id) {
            None => env.note_unmodelled(&source, "nó fora de passives.json"),
            Some(node) => {
                // Nó com opções: a escolha de atributo da build, ou a classe/ascendência que troca o nó.
                let choice = env.build.attribute_choices.get(&id).cloned();
                let stats = match &choice {
                    Some(key) => match node.options.get(key) {
                        Some(stats) => stats,
                        None => {
                            env.note_unmodelled(&source, &format!("escolha desconhecida: {key}"));
                            continue;
                        }
                    },
                    None if node.kind == "attribute" => {
                        env.note_unmodelled(&source, "+5 to any Attribute sem escolha em attribute_choices");
                        continue;
                    }
                    None => env.build.ascendancy.as_ref().and_then(|a| node.options.get(a))
                        .or_else(|| node.options.get(&env.build.class))
                        .unwrap_or(&node.stats),
                };
                let scale = if small_effect > 0.0 && node.kind == "small" && node.ascendancy.is_none() {
                    1.0 + small_effect / 100.0
                } else {
                    1.0
                };
                for line in stats {
                    match data.compile(line, &source) {
                        Some(mut mods) => {
                            if scale != 1.0 {
                                mods.iter_mut().for_each(|m| scale_node_mod(m, scale));
                            }
                            env.actors[0].mods.extend(mods)
                        }
                        None => env.note_unmodelled(&source, if line.id.is_empty() { &line.text } else { &line.id }),
                    }
                }
            }
        }
    }
    Ok(env)
}

/// Soma dos INC de `SmallPassiveSkillEffect` nos nós alocados (o PoB soma sem condição: `node.modList:Sum`).
/// O efeito vindo de joias (`JewelSmallPassiveSkillEffect`, por raio) não entra aqui.
fn small_passive_effect(data: &GameData, build: &Build) -> f64 {
    let stat = crate::stat!("SmallPassiveSkillEffect");
    let mut inc = 0.0;
    for id in &build.passives {
        let Some(node) = data.passives.get(id) else { continue };
        for line in &node.stats {
            for m in data.compile(line, "Tree").unwrap_or_default() {
                if m.stat == stat && m.kind == ModKind::Inc {
                    inc += m.value;
                }
            }
        }
    }
    inc
}

/// `ModStore:ScaleAddMod` sem `roundToNearest`: valor inteiro vira `trunc(round(v × escala, 2))`; valor com casas (ou
/// stat de `data.highPrecisionMods`) é cortado na precisão (`defaultHighPrecision` = 1). Flags não escalam.
fn scale_node_mod(m: &mut Mod, scale: f64) {
    if m.kind == ModKind::Flag {
        return;
    }
    let name = m.stat.name();
    let high = if m.kind != ModKind::Base {
        None
    } else if matches!(name.as_str(), "CritChance" | "SelfCritChance") || name.ends_with("RegenPercent")
        || name.ends_with("DegenPercent") || name.ends_with("Leech")
    {
        Some(2)
    } else if name.ends_with("Regen") || name.ends_with("Degen") {
        Some(1)
    } else {
        None
    };
    let precision = high.or(if m.value.fract() != 0.0 { Some(1) } else { None });
    m.value = match precision {
        Some(p) => {
            let power = 10f64.powi(p);
            (m.value * scale * power + 1e-9).floor() / power
        }
        None => ((m.value * scale * 100.0 + 0.5).floor() / 100.0).trunc(),
    };
}
