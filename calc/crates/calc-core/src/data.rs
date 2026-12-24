//! Formato dos dados do jogo que o motor lê (`gamedata/<versão>/*.json`).
//! Os arquivos são gerados por `tools/export_data.py`; nada aqui é digitado à mão.
//! Campos novos entram com `#[serde(default)]`: quem lê um arquivo antigo não quebra.
use crate::fast::{FastMap, FastMap as HashMap, Lazy};
use crate::{Mod, ModKind, StatId};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct ClassData {
    pub name: String,
    pub id: u32,
    pub base_str: f64,
    pub base_dex: f64,
    pub base_int: f64,
    #[serde(default)]
    pub ascendancies: Vec<String>,
}

/// `character.json`: o que todo personagem tem antes de árvore, itens e skills.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct CharacterData {
    /// Constantes do jogo (Metadata/Characters/Character.ot), pela chave original.
    pub constants: HashMap<String, f64>,
    pub classes: Vec<ClassData>,
    /// Modificadores inerentes ("2 de Life por Str"), já compilados.
    #[serde(default)]
    pub mods: Vec<Mod>,
    /// De onde cada parte veio (arquivo e versão), para o detalhamento.
    #[serde(default)]
    pub source: HashMap<String, String>,
}

/// Uma linha de stat do jogo: id original e valores.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct StatLine {
    pub id: String,
    #[serde(default)]
    pub value: f64,
    /// Texto do jogo em inglês, quando existe (para a tela e para o que ficar sem modelo).
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub text: String,
}

/// `statmap.json`: stat id do jogo -> modificadores do motor. É o que troca o ModParser de texto.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct StatMapEntry {
    pub stat: StatId,
    pub kind: ModKind,
    /// Valor do motor = valor do jogo × mult (ex.: por minuto -> por segundo).
    #[serde(default = "one")]
    pub mult: f64,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub when: Vec<crate::Cond>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub per: Option<crate::Per>,
    /// `minion` ou `enemy`: o modificador é dado aos minions ou ao inimigo (`Mod::target`).
    #[serde(default)]
    pub target: crate::Target,
    /// `PercentStat` / `limitTotal` do PoB (`Mod::scale`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scale: Option<crate::Scale>,
}

fn one() -> f64 {
    1.0
}

/// `passives.json`: nó da árvore.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct PassiveNode {
    pub id: u32,
    pub name: String,
    #[serde(default)]
    pub stats: Vec<StatLine>,
    #[serde(default)]
    pub ascendancy: Option<String>,
    #[serde(default)]
    pub kind: String,
    /// Stats que trocam os de `stats` conforme a build: num nó `kind = "attribute"` a chave é a escolha
    /// (`Build::attribute_choices`: "Str", "Dex", "Int"); nos outros é a classe ou ascendência que troca o nó.
    #[serde(default, skip_serializing_if = "HashMap::is_empty")]
    pub options: HashMap<String, Vec<StatLine>>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct GameData {
    pub version: String,
    pub character: CharacterData,
    #[serde(default)]
    pub statmap: HashMap<String, Vec<StatMapEntry>>,
    #[serde(default)]
    pub passives: HashMap<u32, PassiveNode>,
    /// `skills.json`, `items.json` e `minions.json` (parte Dados): tipos em `pobdata.rs`, formato em
    /// CONTRATO.md, seção "Formatos".
    #[serde(default)]
    pub skills: crate::SkillsData,
    #[serde(default)]
    pub items: crate::ItemsData,
    #[serde(default)]
    pub minions: crate::MinionsData,
    /// `monster.json` (parte Defesas, `tools/export_monster.py`): tabelas de monstro por nível e `data.misc` do PoB.
    #[serde(default)]
    pub monster: MonsterData,
    /// `itemmap.json` (parte Itens): linha de mod de item -> modificadores. Tipos em `itemmap.rs`.
    #[serde(default)]
    pub itemmap: crate::ItemMap,
    /// `skillstatmap.json` (parte Ataque, `tools/offence/export_skillstatmap.py`): o `Data/SkillStatMap.lua` do
    /// PoB, stat do jogo -> mods, para o stat que a skill não traduz no próprio `stat_map`.
    #[serde(default)]
    pub skillstatmap: SkillStatMapData,
    /// Nome em minúsculas (ASCII) -> notáveis e keystones, montado no primeiro uso (ver `nodes_named`).
    #[serde(skip)]
    pub node_index: Lazy<FastMap<String, Vec<u32>>>,
    /// Nó -> valores de "increased effect of Small Passive Skills" (`setup::small_passive_effect`).
    #[serde(skip)]
    pub small_effect: Lazy<FastMap<u32, Vec<f64>>>,
}

/// `skillstatmap.json`: só `stats` é lido aqui (o arquivo traz também `weapon_types` e `unarmed`).
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct SkillStatMapData {
    #[serde(default)]
    pub stats: HashMap<String, crate::SkillStatMap>,
    /// `data.bossStats` do PoB: `PinnacleArmourMean`, `PinnacleEvasionMean`, `UberArmourMean`, `UberEvasionMean` (%).
    #[serde(default)]
    pub boss_stats: HashMap<String, f64>,
    /// Acréscimo da parte Ataque 2: `Modules/ConfigOptions.lua` do PoB, opção -> o que ela aplica (formato em
    /// CONTRATO.md, "Ataque 2"). Lido por `calc-offence/src/config.rs`.
    #[serde(default)]
    pub config: HashMap<String, serde_json::Value>,
}

/// `monster.json`: tabelas por nível (índice 0 = nível 1) e constantes, pela chave original do PoB.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct MonsterData {
    #[serde(default)]
    pub tables: HashMap<String, Vec<f64>>,
    /// `data.misc` do PoB (ResistFloor, MaxResistCap, ArmourRatio...).
    #[serde(default)]
    pub misc: HashMap<String, f64>,
    /// `data.gameConstants`.
    #[serde(default)]
    pub game: HashMap<String, f64>,
    /// `data.monsterConstants`.
    #[serde(default)]
    pub monster: HashMap<String, f64>,
    #[serde(default)]
    pub source: HashMap<String, String>,
}

impl MonsterData {
    /// Valor da tabela no nível (base 1), preso às pontas; `None` se a tabela não existe.
    pub fn at_level(&self, table: &str, level: u32) -> Option<f64> {
        let t = self.tables.get(table)?;
        t.get((level.max(1) as usize - 1).min(t.len().checked_sub(1)?)).copied()
    }
}

/// `statmap.json` mais os `statmap_*.json` da pasta, em ordem de nome (acréscimo da parte Minions:
/// `statmap_minion.json`). Chave que já existe não é trocada: o `statmap.json` vence.
fn read_statmaps(dir: &Path) -> Result<HashMap<String, Vec<StatMapEntry>>, String> {
    let mut map: HashMap<String, Vec<StatMapEntry>> = read(dir, "statmap.json", false)?.unwrap_or_default();
    let mut extra: Vec<String> = std::fs::read_dir(dir)
        .map(|entries| {
            entries
                .filter_map(|e| e.ok().map(|e| e.file_name().to_string_lossy().to_string()))
                .filter(|n| n.starts_with("statmap_") && n.ends_with(".json"))
                .collect()
        })
        .unwrap_or_default();
    extra.sort();
    for file in extra {
        let more: HashMap<String, Vec<StatMapEntry>> = read(dir, &file, false)?.unwrap_or_default();
        for (key, entries) in more {
            map.entry(key).or_insert(entries);
        }
    }
    Ok(map)
}

fn read<T: for<'de> Deserialize<'de>>(dir: &Path, file: &str, required: bool) -> Result<Option<T>, String> {
    let path = dir.join(file);
    if !path.exists() {
        return if required { Err(format!("falta {}", path.display())) } else { Ok(None) };
    }
    let text = std::fs::read_to_string(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    serde_json::from_str(&text).map(Some).map_err(|e| format!("{}: {e}", path.display()))
}

impl GameData {
    /// Skills ativas que a gem concede, na ordem do PoB (vazia num support que só apoia).
    pub fn effects_of(&self, gem: &crate::GemData) -> Vec<&crate::Skill> {
        gem.granted_effects().into_iter().filter_map(|id| self.skill(id)).filter(|s| !s.support && !s.stat_sets.is_empty()).collect()
    }

    /// Lê a pasta de uma versão. Só `character.json` é obrigatório.
    pub fn load(dir: &Path) -> Result<GameData, String> {
        let version = dir.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        let passives: Vec<PassiveNode> = read(dir, "passives.json", false)?.unwrap_or_default();
        Ok(GameData {
            version,
            character: read(dir, "character.json", true)?.unwrap(),
            statmap: read_statmaps(dir)?,
            passives: passives.into_iter().map(|n| (n.id, n)).collect(),
            skills: read(dir, "skills.json", false)?.unwrap_or_default(),
            items: read(dir, "items.json", false)?.unwrap_or_default(),
            minions: read(dir, "minions.json", false)?.unwrap_or_default(),
            monster: read(dir, "monster.json", false)?.unwrap_or_default(),
            itemmap: read(dir, "itemmap.json", false)?.unwrap_or_default(),
            skillstatmap: read(dir, "skillstatmap.json", false)?.unwrap_or_default(),
            node_index: Lazy::default(),
            small_effect: Lazy::default(),
        })
    }

    /// Notáveis ou keystones (`kind`) com esse nome, sem olhar maiúsculas ASCII, em ordem de id.
    pub fn nodes_named(&self, kind: &str, name: &str) -> Vec<&PassiveNode> {
        let index = self.node_index.get(|| {
            let mut found: FastMap<String, Vec<u32>> = FastMap::default();
            for n in self.passives.values().filter(|n| n.kind == "notable" || n.kind == "keystone") {
                found.entry(n.name.to_ascii_lowercase()).or_default().push(n.id);
            }
            found.values_mut().for_each(|ids| ids.sort_unstable());
            found
        });
        let ids = index.get(&name.to_ascii_lowercase()).map_or(&[][..], |v| v.as_slice());
        ids.iter().filter_map(|id| self.passives.get(id)).filter(|n| n.kind == kind).collect()
    }

    /// Como `load`, mas a partir de textos JSON já lidos (WASM, testes): `(nome do arquivo, conteúdo)`.
    /// O nome sem `.json` é o campo de `GameData`; `passives.json` é a lista de nós, como no arquivo.
    /// Só `character.json` é obrigatório; arquivo que não corresponde a campo nenhum é ignorado.
    pub fn from_json_parts(version: &str, parts: &[(&str, &str)]) -> Result<GameData, String> {
        let mut root = serde_json::Map::new();
        root.insert("version".to_string(), serde_json::Value::String(version.to_string()));
        let mut extra_statmaps: Vec<(&str, HashMap<String, Vec<StatMapEntry>>)> = Vec::new();
        for (name, text) in parts {
            let key = name.strip_suffix(".json").unwrap_or(name);
            if key.starts_with("statmap_") {
                // `statmap_*.json` (ex.: `statmap_minion.json`): junta ao statmap sem trocar chave que já existe.
                extra_statmaps.push((key, serde_json::from_str(text).map_err(|e| format!("{name}: {e}"))?));
                continue;
            }
            let value = if key == "passives" {
                let nodes: Vec<PassiveNode> = serde_json::from_str(text).map_err(|e| format!("{name}: {e}"))?;
                let by_id: HashMap<u32, PassiveNode> = nodes.into_iter().map(|n| (n.id, n)).collect();
                serde_json::to_value(by_id).map_err(|e| format!("{name}: {e}"))?
            } else {
                serde_json::from_str(text).map_err(|e| format!("{name}: {e}"))?
            };
            root.insert(key.to_string(), value);
        }
        if !root.contains_key("character") {
            return Err("falta character.json".to_string());
        }
        let mut data: GameData =
            serde_json::from_value(serde_json::Value::Object(root)).map_err(|e| format!("dados do jogo: {e}"))?;
        extra_statmaps.sort_by(|a, b| a.0.cmp(b.0));
        for (_, more) in extra_statmaps {
            for (key, entries) in more {
                data.statmap.entry(key).or_insert(entries);
            }
        }
        Ok(data)
    }

    /// Skill ou support pelo id do efeito no PoB (`"FallingThunderPlayer"`).
    pub fn skill(&self, id: &str) -> Option<&crate::Skill> {
        self.skills.skills.get(id)
    }

    /// Minion pelo id do PoB (`"RaisedZombie"`).
    pub fn minion(&self, id: &str) -> Option<&crate::Minion> {
        self.minions.minions.get(id)
    }

    /// Base de item pelo id de metadata do jogo.
    pub fn item_base(&self, id: &str) -> Option<&crate::ItemBase> {
        self.items.bases.get(id)
    }

    /// `data.gameConstants` do PoB (em `skills.json`).
    pub fn game_constant(&self, key: &str) -> Option<f64> {
        self.skills.game_constants.get(key).copied()
    }

    pub fn class(&self, name: &str) -> Option<&ClassData> {
        self.character.classes.iter().find(|c| c.name == name)
    }

    pub fn constant(&self, key: &str) -> Option<f64> {
        self.character.constants.get(key).copied()
    }

    /// Chave do statmap para uma linha sem stat id: `texto:` + o texto em minúsculas com um espaço entre palavras.
    /// `tools/statmap/build_statmap.py` (`key_norm`) grava as chaves do mesmo jeito.
    pub fn text_key(text: &str) -> String {
        format!("texto:{}", text.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase())
    }

    /// As entradas do statmap para uma linha, sem compilar (ver `compile`).
    pub fn entries_of(&self, line: &StatLine) -> Option<&[StatMapEntry]> {
        let entries = if line.id.is_empty() && !line.text.is_empty() {
            self.statmap.get(&Self::text_key(&line.text))?
        } else {
            self.statmap.get(&line.id)?
        };
        Some(entries)
    }

    /// Compila uma linha de stat do jogo. `None` = o statmap não conhece o id (fica como não modelado).
    /// Linha sem id (`id` vazio) é procurada pelo texto (`text_key`), com o valor que a linha traz.
    pub fn compile(&self, line: &StatLine, source: &str) -> Option<Vec<Mod>> {
        let entries = self.entries_of(line)?;
        Some(
            entries
                .iter()
                .map(|e| Mod {
                    stat: e.stat,
                    kind: e.kind,
                    value: line.value * e.mult,
                    when: e.when.clone(),
                    per: e.per.clone(),
                    source: source.to_string(),
                    target: e.target,
                    scale: e.scale.clone(),
                })
                .collect(),
        )
    }
}
