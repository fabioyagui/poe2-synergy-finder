//! A build de entrada (`build.json`). Nomes de gem, base e nó como no jogo, em inglês.
use crate::{Mod, StatLine};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Item {
    /// Slot do PoB: "Weapon 1", "Helmet", "Ring 2", "Weapon 1 Swap"...
    pub slot: String,
    /// Texto do item como o PoB importa (o gabarito usa este).
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub base: String,
    #[serde(default)]
    pub rarity: String,
    /// Stats já resolvidos por id; quem cuida de itens os preenche a partir de `text` quando vierem vazios.
    #[serde(default)]
    pub stats: Vec<StatLine>,
    /// O texto veio de uma build salva (o `<Item>` de um XML do PoB): vale a qualidade escrita nele. Sem isto o
    /// item é tratado como colado na build, e o PoB sobe a qualidade para 20% (`ItemClass:NormaliseQuality`,
    /// como a ponte do Finder em `add_item_text`). Acréscimo da parte Itens 4.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub saved: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Gem {
    pub name: String,
    #[serde(default = "one")]
    pub level: u32,
    #[serde(default)]
    pub quality: u32,
    #[serde(default = "yes")]
    pub enabled: bool,
}

fn one() -> u32 {
    1
}

fn yes() -> bool {
    true
}

/// Grupo de skill: a primeira gem é a ativa, as outras são supports.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct SkillGroup {
    pub gems: Vec<Gem>,
    #[serde(default = "yes")]
    pub enabled: bool,
    #[serde(default)]
    pub slot: Option<String>,
    /// De onde o grupo vem quando é concedido (`source` do XML do PoB: `Item:<id>:<nome>`, `Tree:<nó>`,
    /// `Default Attack`). Acréscimo da parte Interface: sem isto o PoB duplica o grupo ao abrir a build exportada.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
}

/// Companion com equipamento e skills próprios (ex.: Summon Squire do Knight).
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Companion {
    /// Skill que o invoca, pelo nome do jogo.
    pub skill: String,
    #[serde(default)]
    pub items: Vec<Item>,
    #[serde(default)]
    pub skills: Vec<SkillGroup>,
    /// Nível e qualidade da gem que o invoca (acréscimo da parte Minions; o Squire ganha atributos por nível).
    #[serde(default = "one")]
    pub level: u32,
    #[serde(default)]
    pub quality: u32,
}

/// Qual skill é medida: grupo (base 1, na ordem de `skills`) e parte (base 1).
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct MainSkill {
    #[serde(default = "one")]
    pub group: u32,
    #[serde(default = "one")]
    pub part: u32,
}

/// Um grupo marcado para o Full DPS: grupo (base 1, na ordem de `skills`), quantas vezes conta (`groupCount` do
/// grupo ou `count` da gem no PoB) e a parte da skill (`skillPart` da gem; sem valor, a parte de `main` se for o
/// grupo principal, senão a primeira).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct FullDpsGroup {
    pub group: u32,
    #[serde(default = "one")]
    pub count: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub part: Option<u32>,
}

impl Build {
    /// A escolha de minion gravada para a gem `gem` (base 1) do grupo `group` (base 1), se houver.
    pub fn minion_choice(&self, group: u32, gem: u32) -> Option<&MinionChoice> {
        self.minions.iter().find(|c| c.group == group && c.gem == gem)
    }
}

impl Default for MainSkill {
    fn default() -> Self {
        MainSkill { group: 1, part: 1 }
    }
}

/// Escolhas de uma gem que invoca minions, como o PoB as guarda na gem (acréscimo da parte Minions 2):
/// `skillMinion` (qual monstro, id de `minions.json`), `skillMinionSkill` (qual skill do minion é medida, base 1) e
/// `count` (quantas vezes a gem está ativa: skills `MultipleReservation` reservam Spirit por minion).
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct MinionChoice {
    /// Grupo (base 1, na ordem de `Build::skills`) e gem dentro do grupo (base 1).
    pub group: u32,
    #[serde(default = "one")]
    pub gem: u32,
    #[serde(default)]
    pub minion: Option<String>,
    #[serde(default)]
    pub skill: Option<u32>,
    #[serde(default)]
    pub count: Option<u32>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Build {
    pub class: String,
    #[serde(default)]
    pub ascendancy: Option<String>,
    pub level: u32,
    #[serde(default)]
    pub passives: Vec<u32>,
    #[serde(default)]
    pub items: Vec<Item>,
    #[serde(default)]
    pub skills: Vec<SkillGroup>,
    #[serde(default)]
    pub companions: Vec<Companion>,
    #[serde(default)]
    pub main: MainSkill,
    /// Grupos marcados para o Full DPS (`includeInFullDPS` do PoB), com a contagem de cada um. Vazio = nenhum grupo
    /// marcado (o PoB escreve `FullDPS = 0`). Acréscimo da parte Ataque 3.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub full_dps: Vec<FullDpsGroup>,
    /// Escolhas por gem de minion (monstro, skill do minion, contagem). Acréscimo da parte Minions 2.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub minions: Vec<MinionChoice>,
    /// Biblioteca de espectros e de feras (Tame Beast) da build, ids de `minions.json` na ordem do PoB
    /// (`<Spectre id>` e `<BeastCompanion id>` do XML): é a `minionList` das skills "Spectre: {0}" e "Companion: {0}".
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub spectres: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub beasts: Vec<String>,
    /// Escolha dos nós "+5 to any Attribute": id do nó -> "Str", "Dex" ou "Int" (chave de `PassiveNode::options`).
    /// Sem escolha o nó não dá nada, como no PoB sem `<AttributeOverride>`. Nos nós com variante (Bannerlord, Tattoos,
    /// Clan Relics) o valor é o `effectId` do `<VariantOverride>` do PoB, em texto.
    #[serde(default)]
    pub attribute_choices: HashMap<u32, String>,
    /// Modificadores do motor postos direto no jogador (testes e "e se"). No gabarito, o par no PoB é
    /// `config.customMods` com o mesmo efeito em texto do jogo.
    #[serde(default)]
    pub mods: Vec<Mod>,
    /// Config como no PoB (`enemyLevel`, `usePowerCharges`, `conditionEnemyShocked`...): número ou verdadeiro/falso.
    #[serde(default)]
    pub config: HashMap<String, serde_json::Value>,
}
