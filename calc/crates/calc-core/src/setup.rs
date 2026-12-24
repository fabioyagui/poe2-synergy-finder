//! Monta o ambiente inicial: jogador e inimigo com o que não depende de módulo nenhum.
use crate::fast::{FastMap, FastSet as HashSet};
use crate::{Actor, ActorKind, Build, Env, GameData, Mod, ModKind, StatId};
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
        skill_types: HashSet::default(),
        skill_flags: HashSet::default(),
        skill_keywords: HashSet::default(),
        unmodelled: Vec::new(),
        // Ligado por padrão; `CALC_NO_READLOG=1` desliga para buscas em massa (ou mude o campo depois de `build_env`).
        track_reads: std::env::var_os("CALC_NO_READLOG").is_none(),
    };

    // CalcSetup.lua, `buildModListForNodeList`: a soma dos "increased effect of Small Passive Skills" (Hulking Form)
    // de todos os nós alocados escala os modificadores dos nós pequenos.
    let small_effect = small_passive_effect(&data, &env.build);
    for id in env.build.passives.clone() {
        let source = format!("Tree:{id}");
        let node = tree_node_mods(&data, &env.build, id, small_effect, None);
        for what in &node.unmodelled {
            env.note_unmodelled(&source, what);
        }
        env.actors[0].mods.extend(node.mods);
    }
    support_colours(&mut env);
    Ok(env)
}

/// Supports encaixados por cor (CalcSetup.lua, `slotSupportGemSocketsCount`): multiplicadores `<Cor>SupportGems` e as
/// condições de maioria. O PoB conta todos os grupos ligados, de qualquer conjunto de armas.
fn support_colours(env: &mut Env) {
    let mut count = [0.0f64; 3];
    let build = env.build.clone();
    for gem in build.skills.iter().filter(|g| g.enabled).flat_map(|g| &g.gems).filter(|g| g.enabled) {
        let Some(data) = env.data.skills.gems_named(&gem.name).into_iter().next() else { continue };
        let Some(skill) = env.data.skills.skills.get(&data.granted_effect_id) else { continue };
        if let (true, false, Some(c @ 1..=3)) = (skill.support, skill.hidden, skill.color) {
            count[c as usize - 1] += 1.0;
        }
    }
    let most = count.iter().cloned().fold(0.0, f64::max);
    for (i, colour) in ["Red", "Green", "Blue"].iter().enumerate() {
        if count[i] == 0.0 {
            continue;
        }
        let stat = StatId::fmt(format_args!("Multiplier:{colour}SupportGems"));
        let player = &mut env.actors[0];
        player.mods.extend([Mod::new(stat, ModKind::Base, count[i], "Support Gems")]);
        player.mods.mark_read(stat); // contador: a build pode não ter quem o leia
        player.output.insert(stat, count[i]);
        if count[i] == most {
            player.conditions.insert(StatId::fmt(format_args!("MostNumerous{colour}SocketedSupports")));
            if count.iter().filter(|c| **c == most).count() == 1 {
                player.conditions.insert(StatId::fmt(format_args!("Majority{colour}SocketedSupports")));
            }
        }
    }
}

/// O que uma joia de raio acrescenta a um nó alocado (CalcSetup.lua, `buildModListForNode`): os modificadores de
/// "Passive Skills in Radius also grant ..." e o efeito aumentado do nó (`JewelSmallPassiveSkillEffect` /
/// `JewelNotablePassiveSkillEffect`). Quem lê as joias (calc-items) monta isto por nó e refaz a lista do nó.
#[derive(Clone, Debug, Default)]
pub struct NodeJewelEffect {
    /// Modificadores que o nó passa a dar; entram antes da escala, como no PoB.
    pub extra: Vec<Mod>,
    /// `localSmallIncEffect` (%): soma com o "increased effect of Small Passive Skills" da árvore.
    pub small_inc: f64,
    /// `localNotableIncEffect` (%).
    pub notable_inc: f64,
}

/// A lista de modificadores de um nó alocado e o que dele ficou sem tradução.
#[derive(Clone, Debug, Default)]
pub struct NodeMods {
    pub mods: Vec<Mod>,
    pub unmodelled: Vec<String>,
}

/// Modificadores de um nó da árvore para esta build (fonte `Tree:<id>`): a escolha de atributo ou a troca por
/// classe/ascendência, o que a joia de raio acrescenta e a escala de efeito (CalcSetup.lua, `buildModListForNode`:
/// nó pequeno fora de ascendência escala por `small_effect + jewel.small_inc` quando a soma é > 0; notável fora de
/// ascendência por `jewel.notable_inc` quando > 0). `small_effect` = `small_passive_effect(data, build)`.
pub fn tree_node_mods(data: &GameData, build: &Build, id: u32, small_effect: f64, jewel: Option<&NodeJewelEffect>) -> NodeMods {
    let mut out = NodeMods::default();
    let source = format!("Tree:{id}");
    let Some(node) = data.passives.get(&id) else {
        out.unmodelled.push("nó fora de passives.json".to_string());
        return out;
    };
    // Nó com opções: a escolha de atributo da build, ou a classe/ascendência que troca o nó.
    let stats = match build.attribute_choices.get(&id) {
        Some(key) => match node.options.get(key) {
            Some(stats) => stats,
            None => {
                out.unmodelled.push(format!("escolha desconhecida: {key}"));
                return out;
            }
        },
        None if node.kind == "attribute" => {
            out.unmodelled.push("+5 to any Attribute sem escolha em attribute_choices".to_string());
            return out;
        }
        None if node.stats.is_empty() && !node.options.is_empty() && node.options.keys().all(|k| k.bytes().all(|b| b.is_ascii_digit())) => {
            out.unmodelled.push(format!("{}: nó de escolha sem opção em attribute_choices, não dá nada", node.name));
            return out;
        }
        None => build.ascendancy.as_ref().and_then(|a| node.options.get(a)).or_else(|| node.options.get(&build.class)).unwrap_or(&node.stats),
    };
    for line in stats {
        match data.compile(line, &source) {
            Some(mods) => out.mods.extend(mods),
            None => out.unmodelled.push(if line.id.is_empty() { line.text.clone() } else { line.id.clone() }),
        }
    }
    let mut inc = 0.0;
    if node.ascendancy.is_none() {
        if node.kind == "small" {
            inc = small_effect + jewel.map_or(0.0, |j| j.small_inc);
        } else if node.kind == "notable" {
            inc = jewel.map_or(0.0, |j| j.notable_inc);
        }
    }
    if let Some(j) = jewel {
        out.mods.extend(j.extra.iter().cloned());
    }
    if inc > 0.0 {
        let scale = 1.0 + inc / 100.0;
        out.mods.iter_mut().for_each(|m| scale_mod(m, scale));
    }
    out
}

/// Soma dos INC de `SmallPassiveSkillEffect` nos nós alocados (o PoB soma sem condição: `node.modList:Sum`).
/// O efeito vindo de joias (`JewelSmallPassiveSkillEffect`, por raio) não entra aqui: vai em `NodeJewelEffect`.
pub fn small_passive_effect(data: &GameData, build: &Build) -> f64 {
    let by_node = data.small_effect.get(|| {
        let stat = crate::stat!("SmallPassiveSkillEffect");
        let mut found: FastMap<u32, Vec<f64>> = FastMap::default();
        for (id, node) in &data.passives {
            for line in &node.stats {
                for e in data.entries_of(line).unwrap_or_default() {
                    if e.stat == stat && e.kind == ModKind::Inc {
                        found.entry(*id).or_default().push(line.value * e.mult);
                    }
                }
            }
        }
        found
    });
    let mut inc = 0.0;
    for id in &build.passives {
        for value in by_node.get(id).into_iter().flatten() {
            inc += value;
        }
    }
    inc
}

/// `ModStore:ScaleAddMod` sem `roundToNearest`: valor inteiro vira `trunc(round(v × escala, 2))`; valor com casas (ou
/// stat de `data.highPrecisionMods`) é cortado na precisão (`defaultHighPrecision` = 1). Flags não escalam.
pub fn scale_mod(m: &mut Mod, scale: f64) {
    if m.kind == ModKind::Flag {
        return;
    }
    let name = m.stat.text();
    let high = if m.kind != ModKind::Base {
        None
    } else if matches!(name, "CritChance" | "SelfCritChance") || name.ends_with("RegenPercent")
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
