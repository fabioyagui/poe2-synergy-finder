//! Importador de builds do Path of Building 2.
//!
//! ```ignore
//! let build = calc_import::build_from_xml(&xml)?;       // XML salvo pelo PoB (<PathOfBuilding2>)
//! let build = calc_import::build_from_code(&codigo)?;   // código de importação (base64 url-safe + zlib do XML)
//! let mut lido = calc_import::import_xml(&xml)?;        // o mesmo, com os avisos
//! lido.resolve_gems(&data);                             // nomes de gem como o PoB os resolve (pede os dados)
//! let saida = calc_import::export_build(&build, &data)?; // o caminho de volta: saida.xml, saida.code, saida.warnings
//! ```
//!
//! `build_from_xml` e `build_from_code` não pedem os dados do jogo e deixam o nome da gem como está no XML
//! (`nameSpec`). Quem tem `GameData` deve usar `import_xml` + [`Imported::resolve_gems`]: o PoB acha a gem pelo
//! `gemId`, e um XML antigo traz nomes que mudaram.
//!
//! O que entra na build: classe, ascendência, nível; o Spec ativo (nós, `<AttributeOverride>` ->
//! `attribute_choices`, nós de conjunto de armas do conjunto ativo); o ItemSet ativo (texto de cada `<Item>` por
//! slot, com frascos, charms, os três conjuntos de arma e as joias dos `<Sockets>` do Spec como `Jewel <nó>`); o
//! SkillSet ativo (todos os grupos, na ordem do PoB, com os concedidos por item; nível, qualidade e `enabled` das
//! gems; `mainSocketGroup` e `<StatSetIndex>` -> `main`); o ConfigSet ativo (`<Input>` -> `config`, mods
//! personalizados em `config.customMods`).
//!
//! O que o XML tem e a build não representa volta em [`Imported::warnings`] (outros loadouts, itens fora do
//! conjunto ativo, notas, contagem de gems, minion escolhido por gem, variante de nó...). Ficam de fora sem aviso
//! só o cache do último cálculo do PoB (`<PlayerStat>`, `<MinionStat>`, `<Buffs>`), o estado da interface
//! (`<Calcs>`, `<TreeView>`, `<Import>`, `<TradeSearchWeights>`, `<TimelessData>`, `<URL>`) e os `<Placeholder>`
//! da config, que o PoB recalcula ao abrir.
//!
//! Nós trocados por classe (`isSwitchable`) não têm marca no XML: o PoB e o motor escolhem pela classe e pela
//! ascendência da build.
mod code;
mod export;
mod pob;
pub mod xml;

pub use calc_core::Build;
pub use code::{base64_decode, base64_encode, code_from_xml, xml_from_code};
pub use export::{export_build, Exported};

/// De onde o PoB tira uma gem do XML: `gemId` + `variantId` (o que ele usa primeiro) e `skillId`.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct GemRef {
    pub gem_id: String,
    pub variant_id: String,
    pub skill_id: String,
    /// A gem está num grupo concedido (`source` no XML: item, nó da árvore, ataque básico).
    pub granted: bool,
}

/// Uma build importada e o que ficou de fora.
#[derive(Debug, Clone, Default)]
pub struct Imported {
    pub build: Build,
    /// O que o XML tem e a build não representa, em português.
    pub warnings: Vec<String>,
    /// `treeVersion` do Spec ativo (`"1_0"`). O PoB abre a árvore dessa versão; quem calcula confere com a
    /// versão dos seus dados.
    pub tree_version: Option<String>,
    /// Conjunto de armas ativo no PoB (1 a 3).
    pub weapon_set: u32,
    /// Referência de cada gem, na mesma ordem de `build.skills[..].gems`.
    pub gem_refs: Vec<Vec<GemRef>>,
    /// Índices (base 0) dos grupos de `build.skills` que o XML marca como concedidos (`source`): o PoB os recria
    /// da fonte ao abrir. Quem passar a criar skills concedidas no motor usa esta lista para não duplicar.
    pub granted_groups: Vec<usize>,
    /// Nós alocados só para um conjunto de armas que não é o ativo: ficam fora de `build.passives`.
    pub inactive_weapon_set_nodes: Vec<u32>,
}

impl Imported {
    /// Troca o nome da gem pelo `skillId` do XML onde `ambiguous(nome, skillId)` for verdadeiro. Devolve quantas
    /// mudaram. Prefira [`Imported::resolve_gems`], que faz o que o PoB faz.
    pub fn pin_ambiguous(&mut self, ambiguous: impl Fn(&str, &str) -> bool) -> usize {
        let mut changed = 0;
        for (group, refs) in self.build.skills.iter_mut().zip(&self.gem_refs) {
            for (gem, r) in group.gems.iter_mut().zip(refs) {
                if !r.skill_id.is_empty() && gem.name != r.skill_id && ambiguous(&gem.name, &r.skill_id) {
                    gem.name = r.skill_id.clone();
                    changed += 1;
                }
            }
        }
        changed
    }

    /// Nome antigo de [`Imported::resolve_gems`] (a parte Interface já chama este): mesmo efeito.
    pub fn pin_ambiguous_with(&mut self, data: &calc_core::GameData) -> usize {
        self.resolve_gems(data)
    }

    /// Põe em cada gem o nome que o PoB lhe dá ao abrir o XML (`SkillsTab:LoadSkill`): a gem é achada por
    /// `gemId` + `variantId` (ou só `gemId`), senão por `skillId`; o `nameSpec` do XML só vale quando nenhum dos
    /// dois existe nos dados. Gems renomeadas entre versões ("Blind I" -> "Surprise Attack") passam a ter o nome
    /// atual. Onde o nome não diz qual gem é (mais de uma gem com ele: "Unleash" skill e support, "Spark" e a
    /// versão de um unique), o nome vira o id do efeito, que o motor também aceita. Devolve quantas mudaram e
    /// acrescenta um aviso com as trocas.
    pub fn resolve_gems(&mut self, data: &calc_core::GameData) -> usize {
        let gems = &data.skills.gems;
        let mut renamed: Vec<String> = Vec::new();
        let mut unknown: Vec<String> = Vec::new();
        let mut changed = 0;
        for (group, refs) in self.build.skills.iter_mut().zip(&self.gem_refs) {
            for (gem, r) in group.gems.iter_mut().zip(refs) {
                let by_game_id = || {
                    let mut same: Vec<&calc_core::GemData> = gems.values().filter(|g| g.game_id == r.gem_id).collect();
                    same.sort_by(|a, b| a.id.cmp(&b.id));
                    same.iter().find(|g| g.variant_id == r.variant_id).or(same.first()).copied()
                };
                let found = if !r.gem_id.is_empty() {
                    by_game_id().or_else(|| gems.get(&r.gem_id))
                } else if !r.skill_id.is_empty() {
                    let mut same: Vec<&calc_core::GemData> = gems.values().filter(|g| g.granted_effect_id == r.skill_id).collect();
                    same.sort_by(|a, b| a.id.cmp(&b.id));
                    same.first().copied()
                } else {
                    None
                };
                // Num grupo concedido a gem é a skill: um XML antigo pode ter ligado o nome a um support homônimo.
                let found = found.map(|g| {
                    if r.granted && data.skill(&g.granted_effect_id).is_some_and(|s| s.support) {
                        data.skills.gems_named(&g.name).into_iter()
                            .find(|o| data.skill(&o.granted_effect_id).is_some_and(|s| !s.support))
                            .unwrap_or(g)
                    } else {
                        g
                    }
                });
                let (name, effect) = match found {
                    Some(g) => (g.name.clone(), g.granted_effect_id.clone()),
                    None => {
                        // Sem referência que os dados conheçam: vale o nome. Num grupo concedido o nome é de uma
                        // skill, nunca de um support de mesmo nome.
                        let named = data.skills.gems_named(&gem.name);
                        let pick = named
                            .iter()
                            .find(|g| !r.granted || data.skill(&g.granted_effect_id).is_some_and(|s| !s.support))
                            .or(named.first());
                        match pick {
                            Some(g) => (g.name.clone(), g.granted_effect_id.clone()),
                            None => {
                                if data.skill(&gem.name).is_none() && !(r.skill_id.is_empty() && gem.name.is_empty()) {
                                    if data.skill(&r.skill_id).is_some() {
                                        // Skill sem gem (concedida por nó ou item): o motor a acha pelo id.
                                        if gem.name != r.skill_id {
                                            gem.name = r.skill_id.clone();
                                            changed += 1;
                                        }
                                    } else {
                                        unknown.push(gem.name.clone());
                                    }
                                }
                                continue;
                            }
                        }
                    }
                };
                let wanted = if data.skills.gems_named(&name).len() > 1 && data.skill(&effect).is_some() { effect } else { name.clone() };
                if gem.name != wanted {
                    if gem.name != name {
                        renamed.push(format!("{} -> {}", gem.name, name));
                    }
                    gem.name = wanted;
                    changed += 1;
                }
            }
        }
        if !renamed.is_empty() {
            renamed.sort();
            renamed.dedup();
            self.warnings.push(format!("gems com outro nome nos dados atuais (achadas pelo gemId, como no PoB): {}", renamed.join(", ")));
        }
        if !unknown.is_empty() {
            unknown.sort();
            unknown.dedup();
            self.warnings.push(format!("gems que os dados do motor não conhecem: {}", unknown.join(", ")));
        }
        changed
    }
}

/// XML de build do PoB 2, com os avisos.
pub fn import_xml(text: &str) -> Result<Imported, String> {
    pob::import(&xml::parse(text)?)
}

/// Código de importação do PoB 2, com os avisos.
pub fn import_code(code: &str) -> Result<Imported, String> {
    import_xml(&xml_from_code(code)?)
}

/// XML ou código: decide pelo primeiro caractere.
pub fn import_any(text: &str) -> Result<Imported, String> {
    if text.trim_start_matches('\u{feff}').trim_start().starts_with('<') {
        import_xml(text)
    } else {
        import_code(text)
    }
}

/// A build de um XML do PoB 2. Os avisos ficam em [`import_xml`].
pub fn build_from_xml(text: &str) -> Result<Build, String> {
    import_xml(text).map(|i| i.build)
}

/// A build de um código de importação do PoB 2. Os avisos ficam em [`import_code`].
pub fn build_from_code(code: &str) -> Result<Build, String> {
    import_code(code).map(|i| i.build)
}
